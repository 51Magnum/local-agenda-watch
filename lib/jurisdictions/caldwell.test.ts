import {expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
import {jurisdiction} from "./registry";
import {parseCaldwellApplications,parseOpenCitiesDockets,parseCivicClerkEvents,readCaldwellPdf} from "./adapters/caldwell";
const pdfMock=vi.hoisted(()=>({get:vi.fn()}));
vi.mock("unpdf",()=>({getDocumentProxy:pdfMock.get}));
const fixture=(name:string)=>readFileSync(new URL("./fixtures/"+name,import.meta.url),"utf8");
it("keeps Caldwell private and parses current official application rows and revised plans",()=>{
 const d=jurisdiction("caldwell");expect(d.launchStatus).toBe("admin_only");const rows=parseCaldwellApplications(fixture("caldwell-applications.html"),String(d.applications.params.url),d);
 const app=rows.find(a=>a.recordId==="SPP25-000019")!;expect(app.name).toContain("Covington Square");expect(app.relatedCaseNumbers).toContain("DEV25-000010");expect(app.sourceFields.documents).toHaveLength(3);expect(app.address).toBe("");expect(app.parcel).toContain("R2798301000");
 expect(rows.some(a=>a.recordId==="SPP26-000019")).toBe(true);
});
it("reads current P&Z dockets and Council agendas without treating compiled packets as individual reports",()=>{
 const d=jurisdiction("caldwell"),pz=d.agenda[1];expect(parseOpenCitiesDockets(fixture("caldwell-pz.html"),String(pz.params.baseUrl),"P&Z",2026)).toMatchObject([{date:"2026-11-10",attachments:[{kind:"packet"}]}]);
 const meetings=parseCivicClerkEvents(JSON.parse(fixture("caldwell-events.json")),d,d.agenda[0]);expect(meetings.some(m=>m.date==="2026-11-16")).toBe(true);expect(meetings.flatMap(m=>m.attachments).some(a=>a.kind==="agenda"&&a.url.includes("GetMeetingFileStream"))).toBe(true);
});

it("preserves PDF lines, bounds identity reads, and releases the PDF proxy",async()=>{
 const {getDocumentProxy}=await import("unpdf"),cleanup=vi.fn(),destroy=vi.fn(),getPage=vi.fn(async()=>({getTextContent:async()=>({items:[{str:"Case heading",hasEOL:true},{str:"Proposal",hasEOL:true}]}),cleanup}));
 const proxy=vi.mocked(getDocumentProxy);proxy.mockResolvedValue({numPages:30,getPage,cleanup:async()=>{},loadingTask:{destroy}} as unknown as Awaited<ReturnType<typeof getDocumentProxy>>);
 const memory=vi.spyOn(process,"memoryUsage").mockReturnValue({...process.memoryUsage(),rss:1000000});
 try{const result=await readCaldwellPdf(new Uint8Array(),Date.now()+10000,2);expect(result).toEqual({complete:false,pages:[{page:1,text:"Case heading\nProposal\n"},{page:2,text:"Case heading\nProposal\n"}]});expect(getPage.mock.calls).toHaveLength(2);expect(destroy).toHaveBeenCalledOnce();}finally{memory.mockRestore();proxy.mockReset();}
});
