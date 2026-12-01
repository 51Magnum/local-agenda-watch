import {readFileSync} from "node:fs";
import {afterEach,expect,it,vi} from "vitest";
const script=readFileSync(".github/workflows/scheduled-job-health.yml","utf8").split("          script: |\n")[1].split("\n").map(l=>l.replace(/^ {12}/,"")).join("\n");
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function run(status:string,existing:boolean){
 vi.stubEnv("CRON_SECRET","fixture");vi.stubGlobal("fetch",vi.fn(async()=>({ok:true})));
 const create=vi.fn(),update=vi.fn(),github={paginate:vi.fn(async()=>existing?[{number:9,title:"LAW scheduled job failing"}]:[]),rest:{issues:{listForRepo:vi.fn(),create,update},actions:{listWorkflowRuns:vi.fn(async()=>({data:{workflow_runs:[{id:5,conclusion:status,run_started_at:"2026-11-30T12:00:00Z",updated_at:"2026-11-30T12:01:00Z",html_url:"https://github.com/51Magnum/local-agenda-watch/actions/runs/5"}]}}))}}};
 const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;await new AsyncFunction("github","context",script)(github,{repo:{owner:"51Magnum",repo:"local-agenda-watch"}});return {create,update};
}
it("opens a single failure issue and updates the existing issue on repeated failures",async()=>{
 const first=await run("failure",false);expect(first.create).toHaveBeenCalledOnce();expect(first.update).not.toHaveBeenCalled();
 const repeated=await run("failure",true);expect(repeated.create).not.toHaveBeenCalled();expect(repeated.update).toHaveBeenCalledOnce();expect(repeated.update.mock.calls[0][0]).toMatchObject({issue_number:9});
});
it("closes the tracked issue when the latest scheduled jobs have recovered",async()=>{
 const recovered=await run("success",true);expect(recovered.create).not.toHaveBeenCalled();expect(recovered.update).toHaveBeenCalledWith(expect.objectContaining({issue_number:9,state:"closed"}));
});
