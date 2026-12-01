import type {HearingFeed} from "./localities/types";
import type {ScheduleState} from "./timeline/schedule";
export function sourceHealth(feed:HearingFeed|undefined,sweep:NonNullable<ScheduleState["sweeps"]>[string]|undefined){
 const useFeed=!!feed?.lastAttemptAt&&(!sweep?.lastAttemptAt||feed.lastAttemptAt>=sweep.lastAttemptAt);
 return {lastSuccessAt:useFeed?feed?.lastSuccessAt:sweep?.lastSuccessAt??feed?.lastSuccessAt,lastAttemptAt:useFeed?feed?.lastAttemptAt:sweep?.lastAttemptAt,failed:useFeed?!!(feed?.dataUnavailable||feed?.scheduleUnavailable):!!sweep?.warning,lastFailureAt:useFeed?feed?.lastFailureAt:sweep?.lastFailureAt,lastError:useFeed?feed?.lastError:sweep?.lastError};
}
