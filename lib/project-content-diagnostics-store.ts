import "server-only";
import {Pool} from "./database-pool";
import {databaseUrl,isPreview,isReadOnly} from "./runtime-environment";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {failureDiagnostic,type FailureInput,type FailureDiagnostic} from "./project-content-diagnostics";
let pool:Pool|undefined,ready:Promise<unknown>|undefined;
async function db(){pool??=new Pool({connectionString:databaseUrl(),max:1,connectionTimeoutMillis:10000});ready??=pool.query("CREATE TABLE IF NOT EXISTS law_content_diagnostics(id uuid PRIMARY KEY,area_id text NOT NULL,case_id text NOT NULL,created_at timestamptz NOT NULL,data jsonb NOT NULL); CREATE INDEX IF NOT EXISTS law_content_diagnostics_case ON law_content_diagnostics(area_id,case_id,created_at DESC)").catch(e=>{ready=undefined;throw e;});await ready;return pool;}
const file=()=>path.join(process.cwd(),".data","content-diagnostics.json"),cutoff=()=>new Date(Date.now()-30*86400000).toISOString();
async function local():Promise<FailureDiagnostic[]>{try{return JSON.parse(await readFile(file(),"utf8"));}catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return [];throw error;}}
/** Raw answers/source text are never passed to a persistence method. */
export async function saveContentDiagnostic(input:FailureInput){
 if(isPreview()||isReadOnly())throw Error("Diagnostics writes are disabled in preview/read-only mode");
 const record=failureDiagnostic(input);
 if(databaseUrl()){const database=await db();await database.query("INSERT INTO law_content_diagnostics VALUES($1,$2,$3,$4,$5)",[record.id,record.areaId,record.caseId,record.createdAt,JSON.stringify(record)]);await database.query("DELETE FROM law_content_diagnostics WHERE created_at<$1 OR id IN (SELECT id FROM law_content_diagnostics WHERE area_id=$2 AND case_id=$3 ORDER BY created_at DESC OFFSET 5)",[cutoff(),record.areaId,record.caseId]);}
 else{const existing=await local();const rows=existing.filter(r=>r.createdAt>=cutoff()&&!(r.areaId===record.areaId&&r.caseId===record.caseId)).concat(existing.filter(r=>r.createdAt>=cutoff()&&r.areaId===record.areaId&&r.caseId===record.caseId).slice(-4),record).slice(-200);await mkdir(path.dirname(file()),{recursive:true});await writeFile(file(),JSON.stringify(rows),{mode:0o600});}
 return record.id;
}
export async function readContentDiagnostics(areaId:string,caseId:string){if(isPreview())return [];if(databaseUrl())return (await(await db()).query("SELECT data FROM law_content_diagnostics WHERE area_id=$1 AND case_id=$2 AND created_at>=$3 ORDER BY created_at DESC LIMIT 5",[areaId,caseId,cutoff()])).rows.map(r=>r.data) as FailureDiagnostic[];return (await local()).filter(r=>r.areaId===areaId&&r.caseId===caseId&&r.createdAt>=cutoff()).slice(-5).reverse();}
