import {connection} from "next/server";
import {readSourceFetch} from "@/lib/source-health-store";
import {readSchedule} from "@/lib/timeline/schedule-store";
import {readSourceFeed} from "@/lib/localities/source-cache";
import {sourceHealth} from "@/lib/source-health";
export default async function SourceFreshness({areaId}:{areaId:string}){
 await connection();
 const [schedule,feed]=await Promise.all([readSchedule().catch(()=>undefined),readSourceFeed(areaId,{metadataOnly:true}).catch(()=>undefined)]);
 const saved=await readSourceFetch(areaId).catch(()=>undefined),fallback=sourceHealth(feed,schedule?.sweeps?.[areaId]);
 const health=saved&&(!fallback.lastAttemptAt||saved.lastAttemptAt>=fallback.lastAttemptAt)?saved:fallback;
 const date=(value:string)=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Boise",dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
 return <aside className="mx-auto w-full max-w-7xl space-y-2 px-6 py-3 text-sm"><p>Last checked {health.lastSuccessAt?date(health.lastSuccessAt):"not recorded"}</p>{health.failed&&<p role="status" className="rounded border border-amber-400 p-3">Some official sources are temporarily unavailable. Last succeeded {health.lastSuccessAt?date(health.lastSuccessAt):"not recorded"}.</p>}</aside>;
}
