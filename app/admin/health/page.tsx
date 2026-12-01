import {headers} from "next/headers";
import {authorizedReviewer} from "@/lib/timeline/auth";
import {readSchedule} from "@/lib/timeline/schedule-store";
import {readAdminHealth} from "@/lib/admin-health";
import {JURISDICTION_REGISTRY} from "@/lib/jurisdictions/registry";
import {visibilityDrift} from "@/lib/jurisdictions/visibility-drift";
import {sourceHealth} from "@/lib/source-health";
export const dynamic="force-dynamic";
export default async function Health(){
 if(!authorizedReviewer((await headers()).get("authorization")))return <main>Admin access required.</main>;
 const [schedule,data]=await Promise.all([readSchedule().catch(()=>undefined),readAdminHealth()]);
 return <main className="space-y-6 p-6"><h1 className="text-3xl font-semibold">Collection health</h1>{data.error&&<p role="alert">{data.error}</p>}{!schedule&&<p role="alert">Schedule storage unavailable.</p>}<div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>{["Jurisdiction","Last successful fetch","Last failure / error","Cases","Oldest case check","Visibility"].map(s=><th key={s} className="p-2">{s}</th>)}</tr></thead><tbody>{Object.values(JURISDICTION_REGISTRY).filter(d=>d.enabled).map(d=>{
 const sweep=schedule?.sweeps?.[d.id],fallback=sourceHealth(data.sources.find(s=>s.area===d.id)?.snapshot,sweep),saved=data.fetches.find(f=>f.area_id===d.id)?.data,health=saved&&(!fallback.lastAttemptAt||saved.lastAttemptAt>=fallback.lastAttemptAt)?saved:fallback,checks=Object.entries(schedule?.recordChecks?.[d.id]??{}).sort((a,b)=>a[1].localeCompare(b[1]));
 const drift=d.legacyPublic?undefined:visibilityDrift(d,data.publications.find(p=>p.area_id===d.id)?.status);
 return <tr key={d.id}><th className="p-2">{d.name}</th><td>{health.lastSuccessAt??"Not recorded"}</td><td>{health.lastFailureAt??"None recorded"}{health.lastError&&<p>{health.lastError}</p>}</td><td>{data.counts.find(c=>c.area_id===d.id)?.count??saved?.cases??sweep?.cases??"Not recorded"}</td><td>{checks[0]?checks[0][0]+" · "+(checks[0][1].startsWith("1970")?"Never checked":checks[0][1]):"Not recorded"}</td><td>{drift?<p role="alert">{drift}</p>:d.launchStatus}</td></tr>;
 })}</tbody></table></div><h2 className="text-xl font-semibold">Scheduled jobs</h2>{!data.jobs.length&&<p>No workflow reports recorded yet.</p>}<ul className="space-y-3">{data.jobs.map(j=><li key={j.name}><a href={j.url} className="underline">{j.name}</a> · {j.status} · Started {j.startedAt} · Finished {j.finishedAt}</li>)}</ul></main>;
}
