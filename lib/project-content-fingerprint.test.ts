import {expect,it} from "vitest";
import {projectContentFingerprint} from "./project-content-fingerprint";
import type {Hearing} from "./localities/types";
it("invalidates resident copy when hearings, outcomes or status change despite unchanged documents",()=>{
 const h={appId:"CASE",appStatus:"In review",appPhaseRaw:"Review",meetings:[]} as unknown as Hearing,docs=[{id:"report",hash:"same"}];const original=projectContentFingerprint(h,docs);
 h.meetings=[{body:"City Council",date:"2026-11-02",dateLabel:"Nov 2",bodyLabel:"City Council",sourceUrl:"https://www.cityofnampa.us/agenda",continuedNote:null}];expect(projectContentFingerprint(h,docs)).not.toBe(original);
 const hearing=projectContentFingerprint(h,docs);h.meetings[0].result="Approved";expect(projectContentFingerprint(h,docs)).not.toBe(hearing);
 const outcome=projectContentFingerprint(h,docs);h.appStatus="Approved";expect(projectContentFingerprint(h,docs)).not.toBe(outcome);
});
