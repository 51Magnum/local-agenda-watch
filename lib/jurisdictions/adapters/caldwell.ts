import {load} from "cheerio";
import {extractNativePdfChunk} from "../../timeline/extract";
import type {JurisdictionDefinition,AgendaSource} from "../types";
import type {SourceHttp} from "../http";
import type {Application,ApplicationAdapter,AgendaAdapter,Meeting,Attachment} from "./types";
import {caseNumbers,clean,attachmentKind,bodyKey} from "./common";
export function parseCaldwellApplications(html:string,url:string,config:JurisdictionDefinition):Application[]{
 const $=load(html),table=$("table").filter((_,e)=>/Original Application Submittal Information/.test($(e).text())).first();
 if(!table.length)throw Error("Caldwell application table missing");
 return table.find("tr").toArray().flatMap(row=>{
  const cells=$(row).children("td");if(cells.length<3)return [];
  const ids=caseNumbers(config,cells.eq(0).text());if(!ids.length)return [];
  const documents=cells.eq(0).find("a[href]").toArray().flatMap(a=>{const link=new URL($(a).attr("href")!,url);return link.origin===new URL(url).origin&&/\.pdf$/i.test(link.pathname)?[{title:clean($(a).text()),url:link.href,kind:"application"}]:[];});
  const recordUrl=documents[0]?.url??url,location=clean(cells.eq(2).text()),name=clean(cells.eq(1).text());
  return ids.map(recordId=>({recordId,relatedCaseNumbers:ids.filter(id=>id!==recordId),name,type:recordId.match(/^[A-Z]+/)![0],status:"Application listed; outcome not established",address:/^R\d/.test(location)?"":location,parcel:location.match(/\bR[A-Z0-9]+\b/g)??[],description:name,recordUrl,sourceUrl:url,sourceFields:{caseNumber:recordId,documents}}));
 });
}
export function officialHtmlApplications(config:JurisdictionDefinition,http:SourceHttp):ApplicationAdapter{
 const url=String(config.applications.params.url),list=async()=>parseCaldwellApplications(await http.text(url),url,config);
 return {listApplications:list,getApplication:async id=>(await list()).find(a=>a.recordId===id),healthcheck:async()=>{await list();return http.checks;}};
}
type CivicFile={fileId:number;name:string;type:string};
type CivicEvent={id:number;agendaId:number;eventName:string;eventDate:string;categoryName:string;publishedFiles?:CivicFile[]};
type CivicItem={id:number;agendaObjectItemName:string;agendaObjectItemDescription?:string;agendaObjectItemHtmlContent?:string;childItems?:CivicItem[]};
const file=(base:string,f:CivicFile):Attachment=>({title:f.name||f.type,url:base+"/Meetings/GetMeetingFileStream(fileId="+f.fileId+",plainText=false)",kind:/packet/i.test(f.type)?"packet":attachmentKind(f.type)});
export function parseCivicClerkEvents(events:CivicEvent[],config:JurisdictionDefinition,source:AgendaSource):Meeting[]{
 const base=String(source.params.baseUrl),portal=String(source.params.portalUrl);
 return events.flatMap(e=>{const body=bodyKey(config,e.categoryName);if(!body||!source.bodies.includes(body)||/cancel/i.test(e.eventName))return [];
  return [{id:String(e.id),title:e.eventName,body,date:e.eventDate.slice(0,10),meetingPageUrl:portal+"/event/"+e.id,attachments:(e.publishedFiles??[]).map(f=>file(base,f)),items:[]}];});
}
export function civicClerkAdapter(config:JurisdictionDefinition,source:AgendaSource,http:SourceHttp):AgendaAdapter{
 const base=String(source.params.baseUrl),known=new Map<string,{meeting:Meeting;agendaId:number}>();
 return {listMeetings:async range=>{
  const events:CivicEvent[]=[],seen=new Set<number>();let cursor=0;
  for(let page=0;page<100;page++){
   const path="/Events/GetEventsList(fromDate='"+range.start+"',toDate='"+range.end+"',categoryIds="+JSON.stringify(source.params.categoryIds??[])+",skip=0,sortDescending=false,cursorId="+cursor+")";
   const result=await http.json<{items:CivicEvent[];hasMore:boolean}>(base+path);
   if(!Array.isArray(result.items))throw Error("CivicClerk event list missing");
   for(const event of result.items){if(seen.has(event.id))throw Error("CivicClerk pagination did not advance");seen.add(event.id);events.push(event);}
   if(!result.hasMore)break;if(!result.items.length||page===99)throw Error("CivicClerk event traversal incomplete");cursor=result.items.at(-1)!.id;
  }
  const meetings=parseCivicClerkEvents(events,config,source);for(const meeting of meetings)known.set(meeting.id,{meeting,agendaId:events.find(e=>String(e.id)===meeting.id)!.agendaId});return meetings;
 },getMeeting:async id=>{
  const entry=known.get(id);if(!entry)throw Error("List meetings first");const m=entry.meeting;if(entry.agendaId<=0)return m;
  const data=await http.json<{id:number;items:CivicItem[]}>(base+"/Meetings/"+entry.agendaId);if(data.id!==entry.agendaId||!Array.isArray(data.items))throw Error("CivicClerk agenda unavailable");
  const visit=(items:CivicItem[])=>{for(const item of items){const title=clean(load(item.agendaObjectItemName+" "+(item.agendaObjectItemDescription??"")+" "+(item.agendaObjectItemHtmlContent??""))("body").text()),ids=caseNumbers(config,title);if(ids.length)m.items.push({itemId:String(item.id),title,caseNumbers:ids,body:m.body,meetingDateTime:m.date,meetingPageUrl:m.meetingPageUrl,attachments:[]});visit(item.childItems??[]);}};visit(data.items);return m;
 },healthcheck:async()=>{await http.json(base+"/EventCategories");return http.checks;}};
}
export function parseOpenCitiesDockets(html:string,url:string,body:string,year:number):Meeting[]{
 const $=load(html),meetings:Meeting[]=[];
 for(const a of $("a[href]").toArray()){
  const title=clean($(a).text()),match=title.match(/^(\d{1,2})\/(\d{1,2}) .*Docket/i);if(!match)continue;
  const link=new URL($(a).attr("href")!,url);if(link.origin!==new URL(url).origin||!link.pathname.endsWith(".pdf"))continue;
  const date=year+"-"+match[1].padStart(2,"0")+"-"+match[2].padStart(2,"0");
  meetings.push({id:body+":"+date,title,body,date,meetingPageUrl:url,attachments:[{title,url:link.href,kind:"packet"}],items:[]});
 }
 if(!meetings.length)throw Error("No P&Z dockets found; calendar discovery needs review");return meetings;
}
export function openCitiesDocketAdapter(config:JurisdictionDefinition,source:AgendaSource,http:SourceHttp):AgendaAdapter{
 const base=String(source.params.baseUrl),known=new Map<string,Meeting>();
 return {listMeetings:async range=>{const rows=parseOpenCitiesDockets(await http.text(base),base,source.bodies[0],Number(source.params.year)).filter(m=>m.date>=range.start&&m.date<=range.end);rows.forEach(m=>known.set(m.id,m));return rows;},getMeeting:async id=>{
  const m=known.get(id);if(!m)throw Error("List meetings first");const result=await http.request(m.attachments[0].url,{},config.documents.maxBytes);
  if(new TextDecoder().decode(result.bytes.subarray(0,5))!=="%PDF-")throw Error("Expected P&Z docket PDF");
  // Native text only; the compiled docket is never submitted as an AI packet.
  const chunk=await extractNativePdfChunk(new Uint8Array(result.bytes),{maxPages:2});
  const text=chunk.pages.map(p=>p.text).join("\n");
  for(const line of text.split(/\n+/)){const ids=caseNumbers(config,line);if(!ids.length)continue;m.items.push({itemId:ids.join("+"),title:clean(line),caseNumbers:ids,body:m.body,meetingDateTime:m.date,meetingPageUrl:base,attachments:[]});}
  if(!m.items.length)throw Error("P&Z docket has no readable case identities; needs bounded OCR review");return m;
 },healthcheck:async()=>{parseOpenCitiesDockets(await http.text(base),base,source.bodies[0],Number(source.params.year));return http.checks;}};
}
