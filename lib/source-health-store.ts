import {databaseUrl,productionWritesAllowed} from "./runtime-environment";
import {jurisdictionDb} from "./jurisdictions/store";
export type FetchHealth={lastAttemptAt:string;lastSuccessAt?:string;lastFailureAt?:string;lastError?:string;failed:boolean;cases?:number};
let ready:Promise<unknown>|undefined;
export async function recordSourceFetch(areaId:string,success:boolean,error?:string,cases?:number,at=new Date().toISOString()){
 if(!databaseUrl()||!productionWritesAllowed())return;
 const db=await jurisdictionDb();ready??=db.query("CREATE TABLE IF NOT EXISTS law_source_fetch_health(area_id text PRIMARY KEY,data jsonb NOT NULL)").catch(e=>{ready=undefined;throw e;});await ready;
 await db.query(`INSERT INTO law_source_fetch_health VALUES($1,$2::jsonb) ON CONFLICT(area_id) DO UPDATE SET data=jsonb_strip_nulls(law_source_fetch_health.data||excluded.data||jsonb_build_object('lastSuccessAt',CASE WHEN (excluded.data->>'failed')::boolean THEN law_source_fetch_health.data->>'lastSuccessAt' ELSE excluded.data->>'lastAttemptAt' END,'lastFailureAt',CASE WHEN (excluded.data->>'failed')::boolean THEN excluded.data->>'lastAttemptAt' ELSE law_source_fetch_health.data->>'lastFailureAt' END,'lastError',CASE WHEN (excluded.data->>'failed')::boolean THEN excluded.data->>'lastError' ELSE law_source_fetch_health.data->>'lastError' END)) WHERE law_source_fetch_health.data->>'lastAttemptAt'<=excluded.data->>'lastAttemptAt'`,[areaId,JSON.stringify({lastAttemptAt:at,failed:!success,...success?{lastSuccessAt:at}:{lastFailureAt:at,lastError:error??"Official source fetch failed"},...cases!==undefined?{cases}:{}})]);
}
export async function readSourceFetch(areaId:string):Promise<FetchHealth|undefined>{
 if(!databaseUrl())return;
 const db=await jurisdictionDb();const exists=await db.query("SELECT to_regclass('law_source_fetch_health') AS name");if(!exists.rows[0]?.name)return;
 return (await db.query("SELECT data FROM law_source_fetch_health WHERE area_id=$1",[areaId])).rows[0]?.data;
}

/** Fill only missing/older success history; do not rewrite attempts, failures or case counts. */
export async function backfillSourceSuccesses(sweeps:import("./timeline/schedule").ScheduleState["sweeps"]){
 if(!databaseUrl()||!productionWritesAllowed())return;
 const db=await jurisdictionDb();
 await db.query("CREATE TABLE IF NOT EXISTS law_source_fetch_health(area_id text PRIMARY KEY,data jsonb NOT NULL)");
 for(const [area,sweep] of Object.entries(sweeps??{}))if(sweep.lastSuccessAt&&Number.isFinite(Date.parse(sweep.lastSuccessAt))){
  await db.query(`INSERT INTO law_source_fetch_health VALUES($1,$2::jsonb) ON CONFLICT(area_id) DO UPDATE SET data=law_source_fetch_health.data||jsonb_build_object('lastSuccessAt',$3::text) WHERE coalesce(law_source_fetch_health.data->>'lastSuccessAt','')<$3`,[area,JSON.stringify({lastAttemptAt:sweep.lastAttemptAt,lastSuccessAt:sweep.lastSuccessAt,failed:!!sweep.warning,...sweep.lastFailureAt?{lastFailureAt:sweep.lastFailureAt,lastError:sweep.lastError}:{}}),sweep.lastSuccessAt]);
 }
}
