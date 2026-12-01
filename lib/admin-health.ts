import {databaseUrl} from "./runtime-environment";
import {jurisdictionDb} from "./jurisdictions/store";
export type ScheduledJob={name:string;runId:string;status:string;startedAt:string;finishedAt:string;url:string};
export async function readAdminHealth(){
 if(!databaseUrl())return {caseChecks:[] as {area_id:string;case_id:string;checked_at:string}[],fetches:[] as {area_id:string;data:import("./source-health-store").FetchHealth}[],jobs:[] as ScheduledJob[],publications:[] as {area_id:string;status:string}[],sources:[] as {area:string;snapshot:import("./localities/types").HearingFeed}[],counts:[] as {area_id:string;count:string}[],error:"Database is not configured"};
 const db=await jurisdictionDb(),errors:string[]=[];
 async function rows<T>(sql:string):Promise<T[]>{try{return (await db.query(sql)).rows;}catch{errors.push("Health storage unavailable for "+sql.split(" FROM ")[1]?.split(" ")[0]);return [];}}
 const [fetches,jobs,publications,sources,counts,caseChecks]=await Promise.all([
 rows<{area_id:string;data:import("./source-health-store").FetchHealth}>("SELECT area_id,data FROM law_source_fetch_health"),
 rows<ScheduledJob>("SELECT data AS job FROM law_scheduled_jobs").then(r=>r.map(r=>(r as unknown as {job:ScheduledJob}).job)),
 rows<{area_id:string;status:string}>("SELECT area_id,status FROM law_jurisdiction_publications"),
 rows<{area:string;snapshot:import("./localities/types").HearingFeed}>("SELECT area,snapshot-'active'-'completed'-'agendaMeetings'-'pdfCache' AS snapshot FROM law_source_cache"),
 rows<{area_id:string;count:string}>("SELECT area_id,count(*)::text AS count FROM law_map_cases GROUP BY area_id"),
 rows<{area_id:string;case_id:string;checked_at:string}>("SELECT area_id,a->>'recordId' AS case_id,a->>'lastCheckedAt' AS checked_at FROM law_jurisdiction_snapshots CROSS JOIN LATERAL jsonb_array_elements(data->'applications') a WHERE a->>'lastCheckedAt' IS NOT NULL")]);
 return {caseChecks,fetches,jobs,publications,sources,counts,error:errors.join("; ")};
}
export async function saveScheduledJobs(jobs:ScheduledJob[]){
 const db=await jurisdictionDb();await db.query("CREATE TABLE IF NOT EXISTS law_scheduled_jobs(name text PRIMARY KEY,data jsonb NOT NULL)");
 for(const job of jobs)await db.query("INSERT INTO law_scheduled_jobs VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET data=excluded.data WHERE law_scheduled_jobs.data->>'finishedAt'<=excluded.data->>'finishedAt'",[job.name,JSON.stringify(job)]);
}
