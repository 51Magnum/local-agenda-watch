import {afterEach,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>({cached:vi.fn(),feed:vi.fn()}));
vi.mock("@/lib/areas/registry",()=>({visibleAreas:async()=>[{id:"star",country:"us",state:"id",slug:"star",status:"live"},{id:"kuna",country:"us",state:"id",slug:"kuna",status:"live"}],areaPath:(a:{id:string})=>"/us/id/"+a.id}));
vi.mock("@/lib/localities",()=>({getLocality:(id:string)=>({getHearings:()=>h.feed(id)})}));
vi.mock("@/lib/localities/source-cache",()=>({readSourceFeed:h.cached}));
import sitemap from "./sitemap";
afterEach(()=>vi.restoreAllMocks());
it("retains cached case URLs and other jurisdictions during an official-source outage",async()=>{
 vi.spyOn(console,"warn").mockImplementation(()=>{});h.feed.mockImplementation(async(id:string)=>{if(id==="star")throw Error("HTTP 403");return {active:[{appId:"26-06-AN"}],completed:[]};});h.cached.mockResolvedValue({active:[{appId:"RZ-26-051"}],completed:[]});
 const urls=(await sitemap()).map(s=>s.url);expect(urls).toContain("https://www.localagendawatch.com/us/id/star/plan/RZ-26-051");expect(urls).toContain("https://www.localagendawatch.com/us/id/kuna/plan/26-06-AN");expect(h.cached).toHaveBeenCalledWith("star",{omitPdfCache:true});
});
it("keeps jurisdiction index URLs when no cached records are available on a clean build",async()=>{
 vi.spyOn(console,"warn").mockImplementation(()=>{});h.feed.mockRejectedValue(Error("HTTP 403"));h.cached.mockResolvedValue(undefined);const urls=(await sitemap()).map(s=>s.url);expect(urls).toContain("https://www.localagendawatch.com/us/id/star");expect(urls).toContain("https://www.localagendawatch.com/us/id/kuna/meetings");
});
