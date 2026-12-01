import {expect,it} from "vitest";
import {projectTimelineRows} from "./project-timeline";
import {buildTimeline} from "./timeline/public";
import {emptyEvidenceState} from "./timeline/types";
it("keeps every known P&Z and Council appearance after a later hearing is added",()=>{
 const data=buildTimeline(emptyEvidenceState(),{caseIds:["CASE"],stage:"Under review"});data.appearances=[{date:"2026-09-01",body:"P&Z",sourceUrl:"https://official.test/pz",isHearing:true},{date:"2026-10-01",body:"P&Z",sourceUrl:"https://official.test/pz2",isHearing:true},{date:"2026-11-02",body:"City Council",sourceUrl:"https://official.test/cc",isHearing:true}];
 const rows=projectTimelineRows(data,"2026-11-30");expect(rows.map(r=>r.date)).toEqual(["2026-09-01","2026-10-01","2026-11-02"]);expect(rows.every(r=>r.source&&r.text.includes("result pending"))).toBe(true);
});
