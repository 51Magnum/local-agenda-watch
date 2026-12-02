import {load} from "cheerio";
import {createHash} from "node:crypto";
import {contentHash} from "../snapshot-hash";
import {SourceFailure,type SourceHttp} from "../http";
import type {JurisdictionDefinition} from "../types";
import type {StagingSnapshot} from "../store";
import type {LinkEvidence} from "../self-check";
import {bodyKey} from "./common";
import {caldwellCaseNumbers,parseCaldwellApplications,parseOpenCitiesDockets,parseCaldwellDocketItems,readCaldwellPdf,civicFile,type CivicFile,type CivicItem} from "./caldwell";
const cleanUrl=(url:string)=>{const u=new URL(url);u.hash="";return u.href;};
function itemIds(d:JurisdictionDefinition,items:CivicItem[],markedOnly=false):string[]{
 return [...new Set(items.flatMap(item=>{
  if(item.isDeleted)return [];
  const visible=!markedOnly||(item as CivicItem&{showOnPublishAgenda?:boolean}).showOnPublishAgenda===true;
  const title=load(item.agendaObjectItemName)("body").text();
  return [...visible?caldwellCaseNumbers(d,title):[],...itemIds(d,item.childItems??[],markedOnly)];
 }))];
}
/** Fresh official relationships establish identity; a successful HEAD alone never does. */
export function caldwellLinkReader(d:JurisdictionDefinition,snapshot:StagingSnapshot,http:SourceHttp,deadline:number){
 const applicationsUrl=String(d.applications.params.url),pz=d.agenda.find(s=>s.adapter==="openCitiesDocket"),civic=d.agenda.find(s=>s.adapter==="civicclerk");
 let applications:Promise<ReturnType<typeof parseCaldwellApplications>>|undefined,calendar:Promise<ReturnType<typeof parseOpenCitiesDockets>>|undefined;
 const pdfs=new Map<string,Promise<Awaited<ReturnType<typeof readCaldwellPdf>> & {hash:string}>>();
 const pdf=(url:string)=>{const key=cleanUrl(url);let pending=pdfs.get(key);if(!pending){pending=(async()=>{const result=await http.request(key,{},d.documents.maxBytes);if(!Buffer.from(result.bytes.subarray(0,1024)).includes(Buffer.from('%PDF-')))throw Error('Expected an official agenda PDF');const read=await readCaldwellPdf(result.bytes,Math.min(deadline,Date.now()+20000),d.documents.maxPages);return {...read,hash:createHash('sha256').update(result.bytes).digest('hex')};})();pdfs.set(key,pending);}return pending;};
 return async(url:string):Promise<LinkEvidence|undefined>=>{
  const u=new URL(url),plain=cleanUrl(url);
  if(civic&&u.origin===new URL(String(civic.params.portalUrl)).origin&&/^\/event\/\d+\/?$/.test(u.pathname)){
   const staged=snapshot.meetings.find(m=>cleanUrl(m.meetingPageUrl)===plain);if(!staged)return {status:200,text:'',reason:'Event is not in the staged hearing inventory.'};
   const id=Number(u.pathname.match(/\d+/)![0]),base=String(civic.params.baseUrl);
   const event=await http.json<{id:number;agendaId:number;eventDate:string;categoryName:string;isPublished:string|boolean;isDeleted?:boolean;publishedFiles?:CivicFile[]}>(base+'/Events/'+id);
   if(event.id!==id||event.isDeleted||![true,'Published'].includes(event.isPublished)||event.eventDate.slice(0,10)!==staged.date||bodyKey(d,event.categoryName)!==staged.body||!Number.isSafeInteger(event.agendaId)||event.agendaId<=0)return {status:200,text:'',reason:'CivicClerk event identity/publication does not match the staged meeting.'};
   let agenda:{id:number;agendaIsPublish?:boolean;items:CivicItem[]}|undefined;
   try{agenda=await http.json(base+'/Meetings/'+event.agendaId);}catch(error){if(error instanceof SourceFailure&&error.health.state==='blocked')throw error;}
   if(agenda&&(agenda.id!==event.agendaId||agenda.agendaIsPublish===false||!Array.isArray(agenda.items)))return {status:200,text:'',reason:'CivicClerk agenda identity/publication does not match the event.'};
   const marked=agenda?itemIds(d,agenda.items,true):[],all=agenda?itemIds(d,agenda.items):[];
   if(marked.length&&marked.length===all.length)return {status:200,text:marked.join('\n'),evidenceHash:contentHash([id,event.agendaId,marked]),identityComplete:true};
   const published=(event.publishedFiles??[]).find(f=>/^agenda$/i.test(f.type)&&Number.isSafeInteger(f.fileId)&&f.fileId>0);
   if(!published)return {status:200,text:'',identityComplete:false,reason:'No published agenda PDF establishes the unmarked API items.'};
   const source=civicFile(base,published).url,read=await pdf(source),text=read.pages.map(p=>p.text).join('\n'),printed=caldwellCaseNumbers(d,text);
   // Unmarked items are verified against the immutable published agenda, not the SPA shell.
   const ids=all.length?all.filter(id=>printed.includes(id)):caldwellCaseNumbers(d,read.pages.flatMap(p=>p.text.split('\n').filter(line=>/\bcase\s+(?:no\.?|nos\.?|numbers?)\b/i.test(line))).join('\n'));
   return {status:200,text:ids.join('\n'),evidenceHash:contentHash([id,event.agendaId,source,read.hash,ids]),identityComplete:read.complete,reason:read.complete?undefined:'Published agenda identity read is incomplete; remaining cases need another verification pass.'};
  }
  if(u.origin!==new URL(applicationsUrl).origin)return;
  if(/\.pdf$/i.test(u.pathname)||plain===applicationsUrl){
   applications??=http.text(applicationsUrl).then(html=>parseCaldwellApplications(html,applicationsUrl,d));const rows=await applications;
   const owned=rows.filter(a=>(a.sourceFields.documents as {url:string}[]).some(doc=>cleanUrl(doc.url)===plain));
   if(plain===applicationsUrl)return {status:200,text:rows.map(a=>a.recordId).join('\n'),evidenceHash:contentHash(rows.map(a=>[a.recordId,a.sourceFields])),identityComplete:true};
   if(owned.length){const head=await http.request(plain,{method:'HEAD'},Number.MAX_SAFE_INTEGER);if(!/application\/pdf/i.test(head.headers['content-type']??''))return {status:200,text:'',readable:false,reason:'Official case file did not return PDF headers.'};
    return {status:head.health.status===304?200:head.health.status??0,text:owned.map(a=>a.recordId).join('\n'),evidenceHash:contentHash([applicationsUrl,owned.map(a=>[a.recordId,a.sourceFields]),plain,head.headers.etag,head.headers['last-modified'],head.headers['content-length']]),identityComplete:true};}
  }
  if(pz&&(plain===String(pz.params.baseUrl)||snapshot.meetings.some(m=>m.body===pz.bodies[0]&&m.attachments.some(a=>cleanUrl(a.url)===plain)))){const page=String(pz.params.baseUrl);calendar??=http.text(page).then(html=>parseOpenCitiesDockets(html,page,pz.bodies[0],Number(pz.params.year)));const meetings=await calendar;
   const matches=meetings.filter(m=>(plain===page||cleanUrl(m.attachments[0].url)===plain)&&snapshot.meetings.some(staged=>staged.date===m.date&&staged.body===m.body));
   if(matches.length){const ids:string[]=[],hashes:string[]=[];let complete=true;const physical=u.hash.match(/^#page=(\d+)$/)?.[1];for(const m of matches){const read=await pdf(m.attachments[0].url),parsed=parseCaldwellDocketItems(d,read.pages,m.attachments[0].url,m.body,m.date);ids.push(...parsed.items.filter(i=>!physical||i.sourcePage===Number(physical)).flatMap(i=>i.caseNumbers));hashes.push(read.hash);complete&&=parsed.complete||read.complete;}
    return {status:200,text:[...new Set(ids)].join('\n'),evidenceHash:contentHash([plain,hashes,ids]),identityComplete:complete,reason:complete?undefined:'Docket identity read is incomplete; remaining cases need another verification pass.'};}
  }
 };
}
