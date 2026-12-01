import {expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {parseMeridianNotices} from "./meridian";
import {parseStarMeetings} from "./municipal";
const fixture=(area:string)=>readFileSync(new URL("./fixtures/"+area+"-blocked-2026-11-30.html",import.meta.url),"utf8");
it("identifies the current Meridian challenge response as blocked, rather than an empty notice table",()=>expect(()=>parseMeridianNotices(fixture("meridian"))).toThrow("access blocked"));
it("identifies the current Star challenge response as blocked, rather than no hearings",()=>expect(()=>parseStarMeetings(fixture("star"),"https://meetings.municode.com/")).toThrow("access blocked"));
