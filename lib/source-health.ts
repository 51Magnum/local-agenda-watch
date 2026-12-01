import type {FetchHealth} from "./source-health-store";
import type {HearingFeed} from "./localities/types";
import type {ScheduleState} from "./timeline/schedule";
export function sourceHealth(feed:HearingFeed|undefined,sweep:NonNullable<ScheduleState["sweeps"]>[string]|undefined){
 const useFeed=!!feed?.lastAttemptAt&&(!sweep?.lastAttemptAt||feed.lastAttemptAt>=sweep.lastAttemptAt);
 return {lastSuccessAt:latestSuccess(feed?.lastSuccessAt,sweep?.lastSuccessAt),lastAttemptAt:useFeed?feed?.lastAttemptAt:sweep?.lastAttemptAt,failed:useFeed?!!(feed?.dataUnavailable||feed?.scheduleUnavailable):!!sweep?.warning,lastFailureAt:useFeed?feed?.lastFailureAt:sweep?.lastFailureAt,lastError:useFeed?feed?.lastError:sweep?.lastError};
}

const latestSuccess=(...values:(string|undefined)[])=>values.filter((v):v is string=>Boolean(v)&&Number.isFinite(Date.parse(v!))).sort().at(-1);
/** Attempt status and historical successes are independent: a new failure must not erase history. */
export function mergeSourceHealth(fallback:ReturnType<typeof sourceHealth>,saved:FetchHealth|undefined){
 const latest=saved&&(!fallback.lastAttemptAt||saved.lastAttemptAt>=fallback.lastAttemptAt)?saved:fallback;
 return {...latest,lastSuccessAt:latestSuccess(fallback.lastSuccessAt,saved?.lastSuccessAt)};
}

export function mergeCaseChecks(scheduled:Record<string,string>={},collected:{case_id:string;checked_at:string}[]=[]){
 const checks={...scheduled};
 for(const c of collected)if(Number.isFinite(Date.parse(c.checked_at))&&(!checks[c.case_id]||c.checked_at>checks[c.case_id]))checks[c.case_id]=c.checked_at;
 return Object.entries(checks).sort((a,b)=>a[1].localeCompare(b[1]));
}
