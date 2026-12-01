import {expect,it,vi} from "vitest";
import {PGlite} from "@electric-sql/pglite";
const h=vi.hoisted(()=>({db:undefined as unknown as PGlite}));
vi.mock("./jurisdictions/store",()=>({jurisdictionDb:async()=>h.db}));
vi.mock("./runtime-environment",()=>({databaseUrl:()=>"fixture",productionWritesAllowed:()=>true}));
import {recordSourceFetch,readSourceFetch,backfillSourceSuccesses} from "./source-health-store";
it("retains success and failure history across recovery and ignores late older workers",async()=>{
 h.db=new PGlite();try{
  await recordSourceFetch("meridian",false,"HTTP 403",228,"2026-12-01T12:00:00Z");
  await backfillSourceSuccesses({meridian:{lastAttemptAt:"2026-11-30T12:00:00Z",lastSuccessAt:"2026-10-26T12:30:00Z",warning:"HTTP 403",cases:228,documents:225}});
  expect(await readSourceFetch("meridian")).toMatchObject({lastAttemptAt:"2026-12-01T12:00:00Z",lastSuccessAt:"2026-10-26T12:30:00Z",failed:true,lastError:"HTTP 403",cases:228});
  await backfillSourceSuccesses({meridian:{lastAttemptAt:"2026-11-29T12:00:00Z",lastSuccessAt:"2026-10-01T12:00:00Z",cases:200,documents:200}});
  expect((await readSourceFetch("meridian"))?.lastSuccessAt).toBe("2026-10-26T12:30:00Z");
  await recordSourceFetch("star",true,undefined,3,"2026-11-20T12:00:00Z");
  await recordSourceFetch("star",false,"HTTP 403",3,"2026-11-21T12:00:00Z");
  expect(await readSourceFetch("star")).toMatchObject({failed:true,lastSuccessAt:"2026-11-20T12:00:00Z",lastFailureAt:"2026-11-21T12:00:00Z",lastError:"HTTP 403"});
  await recordSourceFetch("star",true,undefined,4,"2026-11-22T12:00:00Z");await recordSourceFetch("star",false,"old failure",2,"2026-11-19T12:00:00Z");
  expect(await readSourceFetch("star")).toMatchObject({failed:false,cases:4,lastSuccessAt:"2026-11-22T12:00:00Z",lastFailureAt:"2026-11-21T12:00:00Z",lastError:"HTTP 403"});
 }finally{await h.db.close();}
});
