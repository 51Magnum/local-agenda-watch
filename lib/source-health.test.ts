import {expect,it} from "vitest";
import {sourceHealth} from "./source-health";
import {visibilityDrift} from "./jurisdictions/visibility-drift";
it("uses the latest attempt and removes the warning after recovery while retaining failure history",()=>{
 const sweep={lastAttemptAt:"2026-11-29T12:00:00Z",lastSuccessAt:"2026-11-20T12:00:00Z",lastFailureAt:"2026-11-29T12:00:00Z",warning:"HTTP 403",cases:1,documents:1};
 const feed={active:[],completed:[],lastAttemptAt:"2026-11-30T12:00:00Z",lastSuccessAt:"2026-11-30T12:00:00Z",lastFailureAt:sweep.lastFailureAt,lastError:"HTTP 403"};
 expect(sourceHealth(feed,sweep)).toMatchObject({failed:false,lastSuccessAt:feed.lastSuccessAt,lastFailureAt:sweep.lastFailureAt});
 expect(sourceHealth({...feed,scheduleUnavailable:true,lastSuccessAt:sweep.lastSuccessAt},sweep)).toMatchObject({failed:true,lastSuccessAt:sweep.lastSuccessAt});
});
it("reports registry/database publication disagreement in either direction",()=>{
 expect(visibilityDrift({enabled:true,launchStatus:"public"},"review")).toContain("disagrees");
 expect(visibilityDrift({enabled:true,launchStatus:"admin_only"},"public")).toContain("disagrees");
 expect(visibilityDrift({enabled:true,launchStatus:"public"},"public")).toBeUndefined();
});
