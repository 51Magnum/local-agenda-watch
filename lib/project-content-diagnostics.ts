import {createHash,randomUUID} from "node:crypto";
import {normalizeQuote} from "./timeline/extract";
import type {ContentFact,ContentCheck} from "./project-content-validation";
import type {PageText} from "./timeline/types";
const keys=["headline","explanation","traffic","schools","density","height","parks","timing"];
export type FailureInput={areaId:string;caseId:string;document:{id:string;url:string;hash:string};pages:PageText[];response:Record<string,ContentFact>;checks:Record<string,ContentCheck[]>;model:string};
const punctuation=(s:string)=>normalizeQuote(s).replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[‐‑–—]/g,"-");
const dehyphenate=(s:string)=>s.replace(/(\p{L})[-\u00ad]\s*\r?\n\s*(?=\p{L})/gu,"$1");
/** No name recognizer can guarantee privacy: tokenize ALL words, not just suspected names.
 * A fresh in-memory dictionary preserves equality across answer/source, and is never stored. */
export function failureDiagnostic(input:FailureInput){
 const tokens=new Map<string,string>();
 const redact=(value:string)=>value
  .replace(/[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}/g,"[EMAIL]")
  .replace(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|\b\d{10,11}\b/g,"[PHONE]")
  .replace(/\b\d{1,6}\s+(?:(?:[\p{L}\d.'’-]+)\s+){0,7}(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|way|court|ct|boulevard|blvd|place|pl|circle|cir|highway|hwy|trail|terrace)\b(?:\s+(?:apt|unit|suite|#)\s*\w+)?/giu,"[ADDRESS]")
  .replace(/\b\d{5}(?:-\d{4})?\b/g,"[POSTCODE]")
  .replace(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu,word=>{let token=tokens.get(word);if(!token){token="⟦"+(tokens.size+1)+"⟧";tokens.set(word,token);}return token;});
 const sourceUrl=new URL(input.document.url),safePath=/^\/(?:api\/compilemeetingattachmenthistory\/historyattachment\/?|Apps\/SelfService\/?|api\/[a-z]+\/\d+\/?|event\/\d+\/?)$/i.test(sourceUrl.pathname);
 const url=safePath?sourceUrl.origin+sourceUrl.pathname+([...sourceUrl.searchParams].filter(([k,v])=>/^(?:historyId|id|fileId|attachmentId)$/i.test(k)&&/^[a-f\d-]+$/i.test(v)).length?"?"+new URLSearchParams([...sourceUrl.searchParams].filter(([k,v])=>/^(?:historyId|id|fileId|attachmentId)$/i.test(k)&&/^[a-f\d-]+$/i.test(v))).toString():""):sourceUrl.origin+"/[PATH REDACTED]";
 const fields=keys.filter(key=>input.response[key]||input.checks[key]?.length).map(key=>{
  const fact=input.response[key],quote=fact?.quote??"",page=input.pages.find(p=>p.page===fact?.page),normalized=normalizeQuote(quote);
  const checks=input.checks[key]??["missing-value"];
  const candidates=page?[page]:input.pages.slice(0,1);
  const snippets=candidates.flatMap(p=>{
   const found=quote?p.text.indexOf(quote):-1;
   // Exact match context when possible; otherwise preserve a prefix plus the best literal anchor.
   const anchor=found>=0?found:quote.split(/\s+/).filter(w=>w.length>5).map(w=>p.text.indexOf(w)).find(n=>n>=0)??0;
   const spans=[{start:Math.max(0,anchor-200),end:Math.min(p.text.length,Math.max(0,anchor-200)+1400)}];
   if(spans[0].start>0)spans.unshift({start:0,end:Math.min(500,spans[0].start)});
   return spans.map(span=>({page:p.page,...span,offsetUnit:"UTF-16" as const,text:redact(p.text.slice(span.start,span.end))}));
  });
  return {key,sourceId:fact?.sourceId&&/^S\d+$/.test(fact.sourceId)?fact.sourceId:null,reasons:checks,page:fact?.page??null,confidence:fact?.confidence??null,value:fact?.value?redact(fact.value.slice(0,5000)):null,quote:quote?redact(quote.slice(0,5000)):null,
   wordCount:fact?.value?.trim().split(/\s+/).length??0,disallowedCopy:[...fact?.value?.matchAll(/parcel|township|\b[A-Z]{2,5}-\d{4}/gi)??[]].map(m=>/^parcel$/i.test(m[0])?"parcel":/^township$/i.test(m[0])?"township":"case-id"),
   match:{exact:!!quote&&!!page?.text.includes(quote),normalized:!!normalized&&!!page&&normalizeQuote(page.text).includes(normalized),punctuation:!!normalized&&!!page&&punctuation(page.text).includes(punctuation(quote)),lineHyphenation:!!normalized&&!!page&&(normalizeQuote(dehyphenate(page.text)).includes(normalizeQuote(dehyphenate(quote)))||normalizeQuote(page.text.replace(/-\s*\r?\n\s*/g,"-")).includes(normalized)),otherPages:quote?input.pages.filter(p=>p.page!==fact?.page&&normalizeQuote(p.text).includes(normalized)).map(p=>p.page):[]},snippets};
 });
 return {id:randomUUID(),createdAt:new Date().toISOString(),areaId:input.areaId,caseId:input.caseId,model:input.model,redaction:"all-word-tokens-v1",document:{id:input.document.id,hash:input.document.hash,url,urlHash:createHash("sha256").update(input.document.url).digest("hex"),urlRedacted:url!==input.document.url},pages:input.pages.map(p=>({page:p.page,characters:p.text.length})),fields};
}
export type FailureDiagnostic=ReturnType<typeof failureDiagnostic>;
