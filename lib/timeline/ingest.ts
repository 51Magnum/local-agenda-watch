import {applicantNeedsReview} from "../applicant-privacy";
import {jurisdiction} from "../jurisdictions/registry";
import {caseReportPages} from "./report-pages";
import { allowedSource, sourceRequest, isBlockedSource } from "./source-access";
import { checkpointRun, recordHost, withDocument, withRun } from "./telemetry";
import { parseEnerGovDocumentReference, downloadEnerGovReference } from "@/lib/sources/energov-document";
import { correctedKey, bodyLabel, speakerPosition, countSpeakers, verifyCandidate, canAutoApprove, reconcileFields } from "./verification";
import { explicitReportFacts } from "./report-facts";
import { createHash } from "node:crypto";
import { DECISION_KEYS, type EvidenceField, type IngestionRun, type PageText, type SourceDocument, type EvidenceState } from "./types";
import type { EvidenceStore } from "./store";
import { extractFields, extractNativePdfPages, ocrMissingPages, validateExtraction, EXTRACTION_VERSION, verifySecondPass, type Extraction } from "./extract";
export const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export const officialDocumentUrl = allowedSource;
export async function downloadDocument(url: string, areaId = "nampa",options:{maxBytes?:number;timeoutMs?:number}={}): Promise<Uint8Array> {
  const maxBytes=options.maxBytes??45000000;
  if (!officialDocumentUrl(url, areaId)) throw new Error("Document is outside the official source allowlist");
  const energov = parseEnerGovDocumentReference(url);
  if (energov) {try{const bytes=await downloadEnerGovReference(energov,{timeoutMs:options.timeoutMs});recordHost(areaId,url,"worked");return bytes;}catch(error){recordHost(areaId,url,isBlockedSource(error)?"blocked":"unavailable");throw error;}}
  const response = await sourceRequest(url,areaId,"application/pdf",options.timeoutMs??15000);
  if (Number(response.headers.get("content-length")) > maxBytes) throw new Error("Document exceeds configured download limit");
  const reader=response.body?.getReader();if(!reader)throw new Error("Empty document response");
  const chunks:Uint8Array[]=[];let length=0;
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxBytes){await reader.cancel();throw new Error("Document exceeds configured download limit");}chunks.push(value);}
  const bytes=new Uint8Array(Buffer.concat(chunks));
  if(!Buffer.from(bytes.subarray(0,1024)).includes(Buffer.from("%PDF-")))throw new Error("Expected PDF; received HTML or unsupported file");
  return bytes;
}
export const documentId = (document:Pick<SourceDocument,"areaId"|"url">) => digest((document.areaId && document.areaId!=="nampa" ? document.areaId+":" : "")+document.url);
export const retryDue = (document:{failCount?:number;lastAttemptAt?:string;deferredUntil?:string;state:string},now=Date.now()) => document.state!=="failed-permanent" && (!document.deferredUntil||now>=Date.parse(document.deferredUntil)) && (!document.failCount || !document.lastAttemptAt || now-Date.parse(document.lastAttemptAt)>=86400000);
export type IngestDependencies = {
  download?: typeof downloadDocument;
  text?: (bytes: Uint8Array) => Promise<PageText[]>;
  ocr?: typeof ocrMissingPages;
  extract?: (document: SourceDocument, caseId: string, pages: PageText[]) => Promise<Extraction>;
  secondPass?: typeof verifySecondPass;
  budgetMs?: number;
  onChecked?: (document:SourceDocument)=>void;
  run?: IngestionRun;
  /** Separate checkpoint for native-only previews; never suppresses full extraction. */
  extractionVersion?: string;
};
function saveFact(state:EvidenceState,field:EvidenceField){
 const existing=state.fields[field.id]??Object.values(state.fields).find(f=>f.documentId===field.documentId&&f.documentHash===field.documentHash&&f.caseId===field.caseId&&f.key===field.key);
 if(!existing)state.fields[field.id]=field;
 else if(existing.status==="pending")state.fields[existing.id]={...field,id:existing.id};
}
async function ingestDocumentsInRun(store: EvidenceStore, documents: SourceDocument[], dependencies: IngestDependencies = {}): Promise<IngestionRun> {
  const run: IngestionRun = dependencies.run!;
  const deadline = Date.now() + (dependencies.budgetMs ?? 190000);
  const extractionVersion = dependencies.extractionVersion ?? EXTRACTION_VERSION;
  const legacy=await store.read();if(reconcileFields(legacy))await store.mutate(reconcileFields);
  const unique = [...new Map(documents.map((d) => [documentId(d), d])).values()];
  for (const document of unique) {
    if (Date.now() > deadline) { run.errors.push("Processing budget reached; remaining documents will be retried on the next run."); break; }
    const id = documentId(document); run.checked++;
    const areaId = document.areaId ?? "nampa";
    let replaced = false;
    const priorState=await store.read();
    const previous=priorState.documents[id]??Object.values(priorState.documents).find(d=>(d.areaId??"nampa")===areaId&&d.title===document.title&&d.kind===document.kind&&d.caseIds.some(c=>document.caseIds.includes(c)));
    await withDocument(areaId,id,async()=>{
    try {
      const stored=previous;
      if(stored?.deferredUntil&&Date.now()<Date.parse(stored.deferredUntil)){run.skipped++;return;}
      if(stored&&!stored.hash&&stored.state!=="failed-permanent"&&!retryDue(stored)){run.skipped++;return;}
      if (!officialDocumentUrl(document.url,areaId)) throw new Error("Invalid official source URL");
      if(document.content===undefined&&!jurisdiction(areaId)?.legacyPublic&&/compiled|meeting[ _-]*packet|agenda[ _-]*(?:packet|package)/i.test(document.title))throw new Error("AI work deferred: compiled packet requires a per-item report or bounded page OCR; whole packets are not sent to OpenAI");
      if(document.content===undefined&&stored?.structured&&store.pages){const cached=await store.pages(id);document.content=cached[0]?.text;}
      const bytes = document.content === undefined ? await (dependencies.download ?? downloadDocument)(document.url,areaId) : new TextEncoder().encode(document.content);
      const hash = digest(bytes);
      dependencies.onChecked?.(document);
      const currentState=await store.read();
      const before = currentState.documents[id]??Object.values(currentState.documents).find(d=>(d.areaId??"nampa")===areaId&&d.hash===hash&&d.kind===document.kind&&d.caseIds.some(c=>document.caseIds.includes(c)))??previous;
      const same = before?.hash === hash && before.extractionVersion === extractionVersion;
      if(before?.hash===hash&&!retryDue(before)){run.skipped++;return;}
      const failCount=before?.hash===hash?before.failCount??0:0;
      if (same && before.state === "complete" && document.caseIds.every((caseId) => before.caseIds.includes(caseId))) {
        run.skipped++; return;
      }
      if(before?.hash===hash&&store.pages&&!before.pages.length)before.pages=await store.pages(id);
      // Invalidate previous evidence before extracting changed bytes, even if extraction later fails.
      await store.mutate((state) => { state.documents[id] = { ...document, id, hash, failCount, lastAttemptAt:new Date().toISOString(), pages: before?.hash === hash ? before.pages : [], checkedAt: new Date().toISOString(), extractionVersion, processedCaseIds: same ? before.processedCaseIds ?? [] : [], state: "processing" }; });
      replaced = true;
      let pages: PageText[] = document.content !== undefined
        ? [{ page: 1, text: document.content, method: "structured" }]
        : before?.hash === hash && before.pages.length ? before.pages : await (dependencies.text ?? extractNativePdfPages)(bytes);
      await store.mutate((state) => { if (state.documents[id]?.hash === hash) state.documents[id].pages = pages; });
      if (document.content === undefined) {
        if (pages.some((page) => page.method === "native" && page.text.trim().length < 30) && deadline - Date.now() < 50000) throw new Error("OCR deferred to next run: processing budget reached");
        const relevant=jurisdiction(areaId)?.legacyPublic&&/packet/i.test(document.title)?new Set(document.caseIds.flatMap(caseId=>caseReportPages(pages,caseId,true).map(p=>p.page))):undefined;
        const ocrInput=relevant?.size?pages.filter(p=>relevant.has(p.page)):pages;
        const ocrPages=await (dependencies.ocr ?? ocrMissingPages)(bytes,ocrInput),byPage=new Map(ocrPages.map(p=>[p.page,p]));
        pages=pages.map(p=>byPage.get(p.page)??p);
        await store.mutate((state) => { if (state.documents[id]?.hash === hash) state.documents[id].pages = pages; });
        if(ocrPages.some(p=>p.method==="native"&&p.text.trim().length<30))throw Error("OCR deferred to next run: bounded page images saved; remaining scanned pages retained");
      }
      if(document.content===undefined&&pages.some(p=>p.method==="ocr"))await store.flush?.();
      const facts: EvidenceField[] = [];
      const now = new Date().toISOString();
      for (const caseId of document.caseIds) {
        if (same && before.processedCaseIds?.includes(caseId)) continue;
        if (document.fields) {
          for (const field of document.fields) {
            if (DECISION_KEYS.has(field.key)) throw new Error("Decision fields must pass through document extraction and manual review");
            facts.push({ ...field, areaId, caseId, id: digest(id + hash + caseId + field.key + field.value), documentId: id, documentHash: hash, sourceUrl: document.url, sourceKind: document.kind, confidence: 1, status: field.key==="applicantCompany"&&applicantNeedsReview(field.value)?"pending":"auto_published", createdAt: now });
          }
        } else if (document.kind !== "agenda" && document.kind !== "case-record") {
          if (deadline - Date.now() < 50000) throw new Error("Case extraction deferred to next run: processing budget reached");
          const warnings: string[] = [];
          const casePages=caseReportPages(pages,caseId,!!jurisdiction(areaId)?.legacyPublic&&/packet/i.test(document.title));
          if(!casePages.length)continue;
          const candidates = await (dependencies.extract ?? extractFields)(document, caseId, casePages);
          const extracted = validateExtraction(candidates, pages, { warnings, retainFlagged: true });
          const explicit = validateExtraction(explicitReportFacts(document, caseId, pages), pages);
          for (const key of Object.keys(explicit) as (keyof Extraction)[]) {
            if (explicit[key].value !== null && (extracted[key].value === null || warnings.some(w=>w.endsWith(" for "+key)))) {
              extracted[key] = explicit[key];
              for (let i = warnings.length - 1; i >= 0; i--) if (warnings[i].endsWith(" for " + key)) warnings.splice(i, 1);
            }
          }
          if (warnings.length) {
            console.warn("[timeline:ingest] Omitted unsupported fields for " + caseId, warnings);
            await store.mutate((state) => {
              if (state.documents[id]?.hash === hash) state.documents[id].validationWarnings = [...(state.documents[id].validationWarnings ?? []), ...warnings.map((warning) => caseId + ": " + warning)];
            });
          }
          const decisionKeys = Object.keys(extracted).filter(k=>DECISION_KEYS.has(k as EvidenceField["key"]) && extracted[k as keyof Extraction].value!==null) as (keyof Extraction)[];
          let second:Partial<Extraction>={};
          if(decisionKeys.length && (dependencies.secondPass || (!dependencies.extract && process.env.OPENAI_API_KEY)) && deadline-Date.now()>45000){
            try{second=await (dependencies.secondPass??verifySecondPass)(document,caseId,pages,decisionKeys);}catch(error){if(error instanceof Error&&/AI work deferred/.test(error.message))throw error;warnings.push("Independent pass unavailable; manual review required");}
          }
          for (const [key, value] of Object.entries(extracted)) {
            if (value.value === null || value.page === null || !value.quote) continue;
            const fieldKey = correctedKey(key as EvidenceField["key"],document);
            if (/Speakers(?:For|Against|Neutral)$/.test(fieldKey) && document.kind !== "minutes") continue;
            if (/Conditions$/.test(fieldKey) && !["pz-decision", "council-decision", "findings", "minutes"].includes(document.kind)) continue;
            if (fieldKey === "decisionDate" && document.kind === "pz-decision") continue;
            if (["popupHeadline", "popupExplanation"].includes(fieldKey) && !["staff-report", "case-record"].includes(document.kind)) continue;
            if (DECISION_KEYS.has(fieldKey) && !["pz-decision", "council-decision", "findings", "minutes"].includes(document.kind)) continue;
            const ocr = pages.find((p) => p.page === value.page)?.method === "ocr";
            const position=speakerPosition(fieldKey);
            if(position && value.speakers && value.complete)value.value=String(countSpeakers(value.speakers,position));
            const independent=second[key as keyof Extraction];
            const independentValue=independent && position && independent.complete && independent.speakers ? String(countSpeakers(independent.speakers,position)) : independent?.value;
            const independentChecks=independent?.value && independent.quote ? verifyCandidate({areaId,id:"check",documentId:id,documentHash:hash,caseId,key:fieldKey,value:independentValue??"",page:independent.page,quote:independent.quote,confidence:independent.confidence,sourceUrl:document.url,sourceKind:document.kind,status:"pending",createdAt:now},document,pages,{speakers:independent.speakers,complete:independent.complete,secondPass:true}) : undefined;
            const agrees=!!independentChecks?.case && !!independentChecks.body && !!independentChecks.quote && !!independentChecks.value && !!independent && independent.confidence>=.9 && independentValue===value.value && !!independent.quote && pages.some(p=>p.page===independent.page&&p.text.replace(/\s+/g," ").includes(independent.quote!.replace(/\s+/g," "))) && correctedKey(key as EvidenceField["key"],document)===(key as EvidenceField["key"]);
            const candidate:EvidenceField={ areaId, body:bodyLabel(document), id: digest(id + hash + caseId + fieldKey + value.value + value.page), documentId: id, documentHash: hash, caseId, key: fieldKey, value: value.value, page: document.content === undefined ? value.page : null, quote: value.quote,
              sourceUrl: document.url, sourceKind: document.kind, confidence: value.confidence,
              status: "pending", createdAt: now };
            candidate.verification=verifyCandidate(candidate,document,pages,{speakers:value.speakers,complete:value.complete,secondPass:agrees});
            if(!(fieldKey==="applicantCompany"&&applicantNeedsReview(value.value))&&(canAutoApprove(candidate) || (!DECISION_KEYS.has(fieldKey)&&!ocr&&value.confidence>=.95&&candidate.verification.case&&candidate.verification.quote&&candidate.verification.body)))candidate.status="auto_published";
            facts.push(candidate);
          }
        }
        await store.mutate((state) => {
          if (state.documents[id]?.hash !== hash) throw new Error("Document changed during extraction");
          for (const field of facts.filter((f) => f.caseId === caseId)) saveFact(state,field);
          state.documents[id].processedCaseIds = [...new Set([...(state.documents[id].processedCaseIds ?? []), caseId])];
        });
      }
      await store.mutate((state) => {
        if (state.documents[id]?.hash !== hash) throw new Error("Document changed during extraction");
        for (const field of facts) saveFact(state,field);
        state.documents[id].failCount=0; state.documents[id].state = "complete"; state.documents[id].extractedAt = now; delete state.documents[id].error;
      });
      run.processed++;
      if(run.areas?.[areaId]){run.areas[areaId].processed=(run.areas[areaId].processed??0)+1;if(!document.fields&&!["case-record","agenda"].includes(document.kind))run.areas[areaId].extracted++;}
    } catch (error) {
      const message = document.title + ": " + (error instanceof Error ? error.message : "Processing failed"); run.errors.push(message);
      console.error("[timeline:ingest]", message);
      if(isBlockedSource(error)){recordHost(areaId,document.url,"blocked","Access challenge; no retry consumed");run.skipped++;return;}
      const deferred=/deferred to next run|processing budget reached|AI work deferred/i.test(message);
      await store.mutate((state) => {
        const current=state.documents[id];
        if(deferred){const doc=current??(state.documents[id]={...document,id,hash:"",pages:[],checkedAt:new Date().toISOString(),state:"error",failCount:0});doc.error=message;doc.lastAttemptAt=new Date().toISOString();doc.deferredUntil=new Date(Date.now()+86400000).toISOString();return;}
        // Failed downloads never invalidate a previously published document version.
        if(!current)state.documents[id]={...document,id,hash:"",pages:[],checkedAt:new Date().toISOString(),state:"error",failCount:previous?.failCount??0,lastAttemptAt:previous?.lastAttemptAt};
        const doc=state.documents[id];
        doc.failCount=Math.min(3,(doc.failCount??0)+1);doc.lastAttemptAt=new Date().toISOString();doc.error=message;
        if(doc.failCount>=3)doc.state="failed-permanent";else if(replaced||doc.state!=="complete")doc.state="error";
      });
    }
    });
    if(run.checked%25===0){await checkpointRun(store,run);await store.flush?.();}
  }
  run.finishedAt = new Date().toISOString();
  await checkpointRun(store,run);
  return run;
}
export async function ingestDocuments(store:EvidenceStore,documents:SourceDocument[],dependencies:IngestDependencies={}):Promise<IngestionRun>{
 const run=dependencies.run??{startedAt:new Date().toISOString(),checked:0,processed:0,skipped:0,errors:[]};
 if(dependencies.run)return ingestDocumentsInRun(store,documents,{...dependencies,run});
 return withRun(store,run,()=>ingestDocumentsInRun(store,documents,{...dependencies,run}));
}
