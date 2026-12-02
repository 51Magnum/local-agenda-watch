import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {jurisdiction} from './registry';
import {caldwellLinkReader} from './adapters/caldwell-evidence';
import {parseCaldwellApplications,parseCaldwellDocketItems} from './adapters/caldwell';
import {hasPublicFieldProjection} from './public-fields';
import {accountForAgenda} from './agenda-projects';
import {selfCheck} from './self-check';
import {SourceFailure} from "./http";
import type {SourceHttp} from './http';
import type {StagingSnapshot} from './store';
const h=vi.hoisted(()=>({pdf:vi.fn()}));
vi.mock('./adapters/caldwell',async original=>({...await original<typeof import('./adapters/caldwell')>(),readCaldwellPdf:h.pdf}));
const d=jurisdiction('caldwell'),source=String(d.applications.params.url),portal='https://caldwellid.portal.civicclerk.com/event/1015',file='https://www.cityofcaldwell.org/files/assets/city/v/1/planning-amp-zoning/documents/current-cases/proposal.pdf';
const html='<table><tr><th>Original Application Submittal Information</th></tr><tr><td><a href="'+file+'">ANN25-000015</a></td><td>Proposed neighborhood</td><td>R123456</td></tr></table>';
const event={id:1015,agendaId:2037,eventDate:'2026-11-16',categoryName:'City Council',isPublished:'Published',publishedFiles:[{fileId:6290,name:'Agenda',type:'Agenda'}]};
const item={id:8453,agendaObjectItemName:'Case No. ANN25-000015',showOnPublishAgenda:true,childItems:[]};
const snapshot=()=>({areaId:'caldwell',launchStatus:'admin_only',checkedAt:'2026-12-01',range:{start:'2026-09-01',end:'2026-12-31'},applications:parseCaldwellApplications(html,source,d),meetings:[{id:'1015',date:'2026-11-16',body:'City Council',title:'Council',meetingPageUrl:portal,attachments:[],items:[]}],health:[],skipped:[],complete:true}) as StagingSnapshot;
function client(agenda={id:2037,agendaIsPublish:true,items:[item]},over={}){return {json:vi.fn(async(url:string)=>url.endsWith('/Events/1015')?event:agenda),text:vi.fn(async()=>html),request:vi.fn(async()=>({bytes:new TextEncoder().encode('%PDF-fixture'),headers:{'content-type':'application/pdf','content-length':'164000000'},health:{status:200}})),...over} as unknown as SourceHttp;}
beforeEach(()=>h.pdf.mockReset().mockResolvedValue({pages:[{page:1,text:'City Council Agenda\nCase No. ANN25-000015'}],complete:true}));
afterEach(()=>vi.clearAllMocks());
it('maps only configured public fields and captures the exact description used in resident copy',()=>{
 const app=snapshot().applications[0];expect(app.sourceFields).toMatchObject({caseNumber:'ANN25-000015',caseType:'ANN',description:app.description,location:'R123456'});expect(hasPublicFieldProjection(d,app.sourceFields)).toBe(true);expect(hasPublicFieldProjection(d,{...app.sourceFields,owner:'not-public'})).toBe(false);expect(d.launchStatus).toBe('admin_only');
});
it('binds the portal event to its published agenda API instead of reading the SPA shell',async()=>{
 const http=client(),read=caldwellLinkReader(d,snapshot(),http,Date.now()+10000),proof=await read(portal);
 expect(proof).toMatchObject({status:200,text:'ANN25-000015',identityComplete:true});expect(http.json).toHaveBeenCalledWith('https://caldwellid.api.civicclerk.com/v1/Meetings/2037');expect(http.request).not.toHaveBeenCalled();expect(http.text).not.toHaveBeenCalled();
});
it('requires the published agenda PDF for unmarked API items, without downloading the packet',async()=>{
 const http=client({id:2037,agendaIsPublish:true,items:[{...item,showOnPublishAgenda:false}]});const proof=await caldwellLinkReader(d,snapshot(),http,Date.now()+10000)(portal);
 expect(proof?.text).toBe('ANN25-000015');expect(http.request).toHaveBeenCalledExactlyOnceWith('https://caldwellid.api.civicclerk.com/v1/Meetings/GetMeetingFileStream(fileId=6290,plainText=false)',{},d.documents.maxBytes);
});
it('does not verify unrelated event/agenda IDs or an unprinted API-only case',async()=>{
 const mismatch=client({id:999,agendaIsPublish:true,items:[item]});expect((await caldwellLinkReader(d,snapshot(),mismatch,Date.now()+10000)(portal))?.text).toBe('');expect(mismatch.request).not.toHaveBeenCalled();
 h.pdf.mockResolvedValue({pages:[{page:1,text:'Case No. ANN26-000001'}],complete:true});const http=client({id:2037,agendaIsPublish:true,items:[{...item,showOnPublishAgenda:false}]});expect((await caldwellLinkReader(d,snapshot(),http,Date.now()+10000)(portal))?.text).toBe('');
});
it('uses fresh table ownership plus PDF HEAD availability for oversized application files',async()=>{
 const http=client(),proof=await caldwellLinkReader(d,snapshot(),http,Date.now()+10000)(file);expect(proof).toMatchObject({status:200,text:'ANN25-000015'});expect(proof?.evidenceHash).toMatch(/^[a-f0-9]{64}$/);expect(http.request).toHaveBeenCalledExactlyOnceWith(file,{method:'HEAD'},Number.MAX_SAFE_INTEGER);expect(h.pdf).not.toHaveBeenCalled();
 const unowned=client();expect(await caldwellLinkReader(d,snapshot(),unowned,Date.now()+10000)(file.replace('proposal.pdf','unrelated.pdf'))).toBeUndefined();expect(unowned.request).not.toHaveBeenCalled();
});
it('keeps partial identity reads pending instead of inventing a negative case match',async()=>{
 const s=snapshot(),report=await selfCheck(d,s,{links:async()=>({status:200,text:'OTHER',identityComplete:false,reason:'Page budget reached'})});const check=report.records[0].checks.find(c=>c.check==='link-resolves-to-case');expect(check).toMatchObject({status:'uncertain',retry:true});
});
it('takes current hearing IDs from docket headers and excludes historical references and footer contacts',()=>{
 const parsed=parseCaldwellDocketItems(d,[{page:2,text:'ACTION ITEM: Public Hearing for Case Number ANN26-000018:\nA request to change the Maple Hill subdivision.\nOriginally annexed as ANN21-000007.\nStaff contact: planner@example.test\nACTION ITEM: Hearing for Case Number ANN26-000013\nA request for annexation.\nADJOURNMENT\nACTION ITEM: Appendix Case Number ANN21-000007'}],file,'P&Z','2026-11-10');
 expect(parsed.complete).toBe(true);expect(parsed.items.map(i=>i.caseNumbers)).toEqual([['ANN26-000018'],['ANN26-000013']]);expect(parsed.items.map(i=>i.title).join(' ')).not.toContain('@');expect(parsed.items[0].itemUrl).toBe(file+'#page=2');
 const s=snapshot();s.applications=[];s.meetings=[{id:'pz',body:'P&Z',date:'2026-11-10',title:'P&Z',meetingPageUrl:source,attachments:[],items:parsed.items}];accountForAgenda(d,s);expect(s.applications.some(a=>a.recordId==='ANN21-000007')).toBe(false);
});

const fixture=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
it('verifies the live-captured API-to-published-PDF relationship despite false item publication flags',async()=>{
 const event=fixture('caldwell-civic-event.json'),agenda=fixture('caldwell-civic-agenda.json'),s=snapshot();s.meetings[0].date=event.eventDate.slice(0,10);
 h.pdf.mockResolvedValue(fixture('caldwell-agenda-identity-pages.json'));
 const http=client(agenda,{json:vi.fn(async(url:string)=>url.endsWith('/Events/1015')?event:agenda)});
 const proof=await caldwellLinkReader(d,s,http,Date.now()+10000)(portal);expect(proof?.identityComplete).toBe(true);expect(proof?.text.split('\n')).toEqual(expect.arrayContaining(['ANN25-000015','SPP25-000017','SUP25-000019']));
});
it('parses the current live docket headings without promoting ANN21-000007 from the narrative',()=>{
 const f=fixture('caldwell-docket-identity-lines.json'),parsed=parseCaldwellDocketItems(d,f.pages,f.source,'P&Z','2026-11-10');
 expect(parsed.items.flatMap(i=>i.caseNumbers)).toEqual(['ANN26-000018','ANN26-000013','ANN26-000016','ZON26-000005']);
});

it('uses a published agenda PDF when the API has no case items, and never bypasses an API challenge',async()=>{
 const empty=client({id:2037,agendaIsPublish:true,items:[]});expect((await caldwellLinkReader(d,snapshot(),empty,Date.now()+10000)(portal))?.text).toBe('ANN25-000015');
 const blocked=client(undefined,{json:vi.fn(async(url:string)=>{if(url.endsWith('/Events/1015'))return event;throw new SourceFailure({url,state:'blocked',status:403,latencyMs:1,checkedAt:'2026-12-01',reason:'Access challenge'});})});
 await expect(caldwellLinkReader(d,snapshot(),blocked,Date.now()+10000)(portal)).rejects.toBeInstanceOf(SourceFailure);expect(blocked.request).not.toHaveBeenCalled();
});
it('rejects HTML headers on an owned PDF instead of treating a successful HEAD as identity proof',async()=>{
 const http=client(undefined,{request:vi.fn(async()=>({bytes:new Uint8Array(),headers:{'content-type':'text/html'},health:{status:200}}))});
 expect(await caldwellLinkReader(d,snapshot(),http,Date.now()+10000)(file)).toMatchObject({text:'',readable:false});
});

it('keeps optional document identity work pending when its native read is incomplete',async()=>{
 const s=snapshot(),reportUrl=file.replace('proposal.pdf','staff-report.pdf');s.meetings[0].items=[{itemId:'item',caseNumbers:['ANN25-000015'],body:'City Council',meetingDateTime:'2026-11-16',meetingPageUrl:portal,title:'Case No. ANN25-000015',attachments:[{title:'Staff report',kind:'staff_report',url:reportUrl}]}];
 const report=await selfCheck(d,s,{links:async(url:string)=>url===reportUrl?{status:200,text:'OTHER',identityComplete:false}:{status:200,text:'ANN25-000015'}});
 expect(report.documentsPending).toBe(1);expect(report.records[0].withheldDocuments).toEqual([expect.objectContaining({url:reportUrl,pending:true})]);
});
