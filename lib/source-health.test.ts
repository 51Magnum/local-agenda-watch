import {expect,it} from "vitest";
import {sourceHealth,mergeSourceHealth,mergeCaseChecks} from "./source-health";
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

it('restores an older good sweep without changing a newer failed attempt',()=>{
 const sweep={lastAttemptAt:'2026-11-30T12:00:00Z',lastSuccessAt:'2026-11-14T12:00:00Z',warning:'HTTP 403',cases:11,documents:50};
 const fallback=sourceHealth({active:[],completed:[],lastAttemptAt:'2026-12-01T12:00:00Z',dataUnavailable:true},sweep);
 expect(fallback.lastSuccessAt).toBe(sweep.lastSuccessAt);
 const saved={lastAttemptAt:'2026-12-01T13:00:00Z',lastFailureAt:'2026-12-01T13:00:00Z',lastError:'HTTP 403',failed:true};
 expect(mergeSourceHealth(fallback,saved)).toEqual({...saved,lastSuccessAt:sweep.lastSuccessAt});
 expect(mergeSourceHealth(fallback,{...saved,lastSuccessAt:'2026-11-20T12:00:00Z'}).lastSuccessAt).toBe('2026-11-20T12:00:00Z');
});

it('merges collection timestamps with discovery checks without erasing older unvisited cases',()=>{
 expect(mergeCaseChecks({old:'1970-01-01T00:00:00Z',fresh:'2026-12-01T12:00:00Z'},[{case_id:'fresh',checked_at:'2026-11-01T12:00:00Z'},{case_id:'collected',checked_at:'2026-12-01T11:00:00Z'}])).toEqual([['old','1970-01-01T00:00:00Z'],['collected','2026-12-01T11:00:00Z'],['fresh','2026-12-01T12:00:00Z']]);
});
