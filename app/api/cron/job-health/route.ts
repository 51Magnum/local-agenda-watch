import {previewMutationResponse} from "@/lib/runtime-environment";
import {secretMatches} from "@/lib/timeline/auth";
import {saveScheduledJobs,type ScheduledJob} from "@/lib/admin-health";
export const dynamic="force-dynamic";
export async function POST(request:Request){
 const disabled=previewMutationResponse();if(disabled)return disabled;
 if(!secretMatches(request.headers.get("authorization")??"",process.env.CRON_SECRET?"Bearer "+process.env.CRON_SECRET:undefined))return new Response("Unauthorized",{status:401});
 const body=await request.json().catch(()=>null),jobs=body?.jobs as ScheduledJob[]|undefined;
 if(!Array.isArray(jobs)||jobs.length>20||jobs.some(j=>!j||!/^[-a-z]+\.yml$/.test(j.name)||!/^\d+$/.test(j.runId)||!["success","failure","cancelled","timed_out","skipped","action_required","neutral","stale","startup_failure"].includes(j.status)||!Number.isFinite(Date.parse(j.startedAt))||!Number.isFinite(Date.parse(j.finishedAt))||!/^https:\/\/github\.com\/51Magnum\/local-agenda-watch\/actions\/runs\/\d+$/.test(j.url)))return Response.json({error:"Invalid job health"},{status:400});
 await saveScheduledJobs(jobs);return Response.json({recorded:jobs.length});
}
