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
