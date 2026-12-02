import {load} from "cheerio";
import {getDocumentProxy} from "unpdf";
import type {JurisdictionDefinition,AgendaSource} from "../types";
import type {SourceHttp} from "../http";
import type {Application,ApplicationAdapter,AgendaAdapter,Meeting,Attachment} from "./types";
import {caseNumbers,clean,attachmentKind,bodyKey} from "./common";
export const caldwellCaseNumbers=(config:JurisdictionDefinition,text:string)=>caseNumbers(config,text.replace(/\b(ANN|SPP|SFP|SSP|ZON|SUP|VAC|DEV|ZOA|TE)\s*(\d{2})\s*[-\u2013\u2014]\s*(\d{6})\b/gi,"$1$2-$3"));
export function parseCaldwellApplications(html:string,url:string,config:JurisdictionDefinition):Application[]{
 const $=load(html),table=$("table").filter((_,e)=>/Original Application Submittal Information/.test($(e).text())).first();
 if(!table.length)throw Error("Caldwell application table missing");
 return table.find("tr").toArray().flatMap(row=>{
  const cells=$(row).children("td");if(cells.length<3)return [];
  const ids=caldwellCaseNumbers(config,cells.eq(0).text());if(!ids.length)return [];
  const documents=cells.eq(0).find("a[href]").toArray().flatMap(a=>{const link=new URL($(a).attr("href")!,url);return link.origin===new URL(url).origin&&/\.pdf$/i.test(link.pathname)?[{title:clean($(a).text()),url:link.href,kind:"application"}]:[];});
  const recordUrl=documents[0]?.url??url,location=clean(cells.eq(2).text()),name=clean(cells.eq(1).text());
  return ids.map(recordId=>({recordId,relatedCaseNumbers:ids.filter(id=>id!==recordId),name,type:recordId.match(/^[A-Z]+/)![0],status:"Application listed; outcome not established",address:/^R\d/.test(location)?"":location,parcel:location.match(/\bR[A-Z0-9]+\b/g)??[],description:name,recordUrl,sourceUrl:url,sourceFields:{caseNumber:recordId,caseType:recordId.match(/^[A-Z]+/)![0],description:name,location,documents}}));
 });
}
export function officialHtmlApplications(config:JurisdictionDefinition,http:SourceHttp):ApplicationAdapter{
 const url=String(config.applications.params.url),list=async()=>parseCaldwellApplications(await http.text(url),url,config);
 return {listApplications:list,getApplication:async id=>(await list()).find(a=>a.recordId===id),healthcheck:async()=>{await list();return http.checks;}};
}
export type CivicFile={fileId:number;name:string;type:string};
export type CivicEvent={id:number;agendaId:number;eventName:string;eventDate:string;categoryName:string;publishedFiles?:CivicFile[]};
export type CivicItem={id:number;agendaObjectItemName:string;agendaObjectItemDescription?:string;agendaObjectItemHtmlContent?:string;showOnPublishAgenda?:boolean;isDeleted?:boolean;childItems?:CivicItem[]};
export const civicFile=(base:string,f:CivicFile):Attachment=>({title:f.name||f.type,url:base+"/Meetings/GetMeetingFileStream(fileId="+f.fileId+",plainText=false)",kind:/packet/i.test(f.type)?"packet":attachmentKind(f.type)});
export function parseCivicClerkEvents(events:CivicEvent[],config:JurisdictionDefinition,source:AgendaSource):Meeting[]{
 const base=String(source.params.baseUrl),portal=String(source.params.portalUrl);
 return events.flatMap(e=>{const body=bodyKey(config,e.categoryName);if(!body||!source.bodies.includes(body)||/cancel/i.test(e.eventName))return [];
  return [{id:String(e.id),title:e.eventName,body,date:e.eventDate.slice(0,10),meetingPageUrl:portal+"/event/"+e.id,attachments:(e.publishedFiles??[]).map(f=>civicFile(base,f)),items:[]}];});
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
  const visit=(items:CivicItem[])=>{for(const item of items){if(item.isDeleted)continue;const title=clean(load(item.agendaObjectItemName+" "+(item.agendaObjectItemDescription??"")+" "+(item.agendaObjectItemHtmlContent??""))("body").text()),ids=caldwellCaseNumbers(config,clean(load(item.agendaObjectItemName)("body").text()));if(!ids.length)ids.push(...caldwellCaseNumbers(config,title));if(ids.length)m.items.push({itemId:String(item.id),title,caseNumbers:ids,body:m.body,meetingDateTime:m.date,meetingPageUrl:m.meetingPageUrl,attachments:[]});visit(item.childItems??[]);}};visit(data.items);return m;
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
  const native=await readCaldwellPdf(result.bytes,Date.now()+15000,8),parsed=parseCaldwellDocketItems(config,native.pages,m.attachments[0].url,m.body,m.date);
  if(!parsed.items.length||!parsed.complete&&!native.complete)throw Error("P&Z docket identity traversal incomplete; resume on the next refresh");m.items=parsed.items;return m;
 },healthcheck:async()=>{parseOpenCitiesDockets(await http.text(base),base,source.bodies[0],Number(source.params.year));return http.checks;}};
}

/** Preserve native PDF line boundaries so footer contacts never become hearing descriptions. */
export async function readCaldwellPdf(bytes:Uint8Array,deadline:number,maxPages=8){
 const pdf=await getDocumentProxy(bytes.slice()),pages:{page:number;text:string}[]=[],memoryMb=Number(process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE??(process.env.VERCEL?2048:1000))*.7;
 try{for(let n=1;n<=Math.min(maxPages,pdf.numPages)&&Date.now()<deadline&&process.memoryUsage().rss<memoryMb*1024*1024;n++){
  const p=await pdf.getPage(n),text=await p.getTextContent();pages.push({page:n,text:text.items.map(i=>"str" in i?i.str+(i.hasEOL?"\n":" "):"").join("")});p.cleanup();await pdf.cleanup();
 }return {pages,complete:pages.length===pdf.numPages};}finally{await pdf.loadingTask.destroy();}
}
export function parseCaldwellDocketItems(config:JurisdictionDefinition,pages:{page:number;text:string}[],url:string,body:string,date:string){
 const sections:{page:number;lines:string[]}[]=[],contact=/(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{3}[ .-]\d{3}[ .-]\d{4}\b|^staff contact|accommodation|americans with disabilities)/i;
 let current:typeof sections[number]|undefined,complete=false;
 agenda:for(const p of pages)for(const raw of p.text.split(/\n+/)){
  const line=clean(raw);if(/\bADJOURN(?:MENT)?\b/i.test(line)){complete=true;current=undefined;break agenda;}
  if(/^ACTION\s*ITEM\b/i.test(line)){current={page:p.page,lines:[line]};sections.push(current);}
  else if(current){if(contact.test(line)){current=undefined;continue;}if(line)current.lines.push(line);}
 }
 const items=sections.flatMap(s=>{
  const first=s.lines.findIndex(line=>caldwellCaseNumbers(config,line).length>0);if(first<0||first>2)return [];
  let last=first;while(last+1<s.lines.length&&/^(?:and\s+)?(?:ANN|SPP|SFP|SSP|ZON|SUP|VAC|DEV|ZOA|TE)\s*\d{2}/i.test(s.lines[last+1]))last++;
  const ids=[...new Set(s.lines.slice(0,last+1).flatMap(line=>caldwellCaseNumbers(config,line)))];if(!ids.length)return [];
  const title=clean(s.lines.slice(last+1).join(" ")||s.lines.slice(0,last+1).join(" "));
  return [{itemId:ids.join("+"),title,caseNumbers:ids,body,meetingDateTime:date,meetingPageUrl:url,sourcePage:s.page,itemUrl:url+"#page="+s.page,attachments:[]}];
 });return {items,complete};
}
