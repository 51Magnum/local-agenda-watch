import {normalizeQuote} from "./timeline/extract";
import type {PageText} from "./timeline/types";
export type ContentFact={sourceId?:string|null;value:string|null;page:number|null;quote:string|null;confidence:number};
export type ContentCheck="missing-value"|"low-confidence"|"missing-page"|"missing-quote"|"source-quote-not-found"|"original-concept-attribution"|"word-limit"|"disallowed-copy"|"numeric-claim-not-in-source"|"original-concept-current-claim";
/** Explain rejections without putting source prose or private document text in job logs. */
export function checkContentFact(f:ContentFact|undefined,pages:PageText[],limit?:number):ContentCheck[]{
 const errors:ContentCheck[]=[];
 if(!f?.value)errors.push("missing-value");
 if(!f||!Number.isFinite(f.confidence)||f.confidence<.95)errors.push("low-confidence");
 if(!f?.page||!Number.isInteger(f.page)||!pages.some(p=>p.page===f.page))errors.push("missing-page");
 if(!f?.quote?.trim())errors.push("missing-quote");
 else if(!pages.some(p=>p.page===f.page&&normalizeQuote(p.text).includes(normalizeQuote(f.quote!))))errors.push("source-quote-not-found");
 if(f?.quote&&f.value&&/original concept/i.test(f.quote)&&/\d/.test(f.value)&&!/original concept/i.test(f.value))errors.push("original-concept-attribution");
 if(f?.quote&&f.value&&/original concept/i.test(f.quote)&&/\b(?:current|approved|adopted|completed)\b/i.test(f.value))errors.push("original-concept-current-claim");
 if(limit&&f?.value){
  const sourceNumbers=new Set((f.quote?.match(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g)??[]).map(n=>n.replaceAll(",","")));
  if((f.value.match(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g)??[]).some(n=>!sourceNumbers.has(n.replaceAll(",",""))))errors.push("numeric-claim-not-in-source");if(f.value.split(/\s+/).length>limit)errors.push("word-limit");if(/parcel|township|\b[A-Z]{2,5}-\d{4}/i.test(f.value))errors.push("disallowed-copy");}
 return errors;
}
