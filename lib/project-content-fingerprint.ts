import {createHash} from "node:crypto";
import type {Hearing} from "./localities/types";
export function projectContentFingerprint(h:Hearing,docs:{id:string;hash?:string}[],facts:unknown=[] ){
 return createHash("sha256").update("resident-content-v3-hearing-status"+JSON.stringify([h.displayTitle,h.appScope,h.description,h.appStatus,h.appPhaseRaw,h.decisionRecorded,h.meetings,docs.map(d=>[d.id,d.hash]),facts])).digest("hex");
}
