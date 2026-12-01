import {expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {jurisdiction} from "./registry";
import {parseCaldwellApplications,parseOpenCitiesDockets,parseCivicClerkEvents} from "./adapters/caldwell";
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
