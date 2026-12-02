import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({old:{status:'deferred',fingerprint:'same',retryAt:'2099-01-01T00:00:00Z'},ai:vi.fn(),save:vi.fn(),docs:{} as import('./timeline/types').EvidenceState['documents']}));
vi.mock('./project-content-fingerprint',()=>({projectContentFingerprint:()=> 'same'}));
vi.mock('./maps/jurisdictions',()=>({JURISDICTIONS:{nampa:{id:'nampa',area:{status:'live',sources:{cases:'https://official.example/case'}},loadCases:async()=>({active:[{appId:'CASE',appTypeLabel:'Subdivision',appScope:'151 homes',description:'The applicant proposes 151 homes.',meetings:[]}],completed:[]})}}}));
vi.mock('./timeline/store',()=>({getEvidenceStore:()=>({readCase:async()=>({documents:h.docs,fields:{}})}),acquireLease:async()=> 'lease',releaseLease:vi.fn()}));
vi.mock('./maps/decision-backfill',()=>({backfillDecisionDates:vi.fn()}));
vi.mock('./maps/popup-model',()=>({popupApplicationCopy:()=>({explanation:'Previously verified prose'})}));
vi.mock('./project-content-store',()=>({readProjectContent:async()=>({CASE:h.old}),saveProjectContent:h.save,cacheContentPages:vi.fn()}));
vi.mock('./timeline/extract',()=>({structuredResponse:h.ai,normalizeQuote:(s:string)=>s,extractNativePdfChunk:vi.fn(),ocrMissingPages:vi.fn()}));
vi.mock('./project-content-diagnostics-store',()=>({saveContentDiagnostic:vi.fn()}));
import {enrichProjectContent} from './project-content-worker';
import {saveContentDiagnostic} from './project-content-diagnostics-store';
beforeEach(()=>{vi.stubEnv('OPENAI_API_KEY','test');h.old={status:'deferred',fingerprint:'same',retryAt:'2099-01-01T00:00:00Z'};vi.clearAllMocks();h.docs={};const fact=(value:string)=>({sourceId:'S1',value,page:1,quote:'The applicant proposes 151 homes.',confidence:1});h.ai.mockResolvedValue({headline:fact('151 proposed homes'),explanation:fact('The applicant proposes 151 homes.')});});
afterEach(()=>vi.unstubAllEnvs());
it('normally respects deferred retryAt, then regenerates that same case with the explicit override',async()=>{
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE'})).areas[0]).toMatchObject({cached:1,generated:0});expect(h.ai).not.toHaveBeenCalled();
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true})).areas[0]).toMatchObject({checked:1,generated:1});
 expect(h.ai).toHaveBeenCalledOnce();expect(h.save).toHaveBeenCalledWith('nampa','CASE',expect.objectContaining({status:'ready',aiGenerated:true,explanation:'The applicant proposes 151 homes.'}));
});
it('does not bypass the ready cache or suppress AI errors and retry scheduling',async()=>{
 h.old.status='ready';await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(h.ai).not.toHaveBeenCalled();
 h.old.status='deferred';h.ai.mockRejectedValue(Error('Extraction API HTTP 401 (invalid_api_key)'));
 const result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(result.errors[0]).toContain('invalid_api_key');expect(h.save).toHaveBeenCalledWith('nampa','CASE',expect.objectContaining({status:'deferred',retryAt:expect.any(String)}));
});

it('keeps rejected AI copy retryable and allows the override to recover an existing fallback',async()=>{
 h.ai.mockResolvedValue({headline:{sourceId:'unknown',value:'Unsupported headline',page:1,quote:'Not in the source',confidence:1},explanation:{sourceId:'unknown',value:'Unsupported explanation',page:1,quote:'Not in the source',confidence:1}});
 let result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});
 expect(result.areas[0]).toMatchObject({generated:0,deferred:1,fallback:0});expect(result.errors[0]).toContain('source-quote or copy validation');expect(h.save).toHaveBeenLastCalledWith('nampa','CASE',expect.objectContaining({status:'deferred',retryAt:expect.any(String)}));
 h.old.status='fallback';h.ai.mockResolvedValue({headline:{sourceId:'S1',value:'151 proposed homes',page:1,quote:'The applicant proposes 151 homes.',confidence:1},explanation:{sourceId:'S1',value:'The applicant proposes 151 homes.',page:1,quote:'The applicant proposes 151 homes.',confidence:1}});
 result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(result.areas[0].generated).toBe(1);
 expect(h.ai.mock.calls.at(-1)?.[3]).toContain('Do not include application or case numbers');
});

it('uses the descriptive official feed during a retry when a portal record only names the project',async()=>{
 h.docs.record={id:'record',areaId:'nampa',url:'https://official.example/case',title:'Official case record',caseIds:['CASE'],kind:'case-record',hash:'minimal',checkedAt:'2026-12-01',state:'complete',pages:[{page:1,text:'{"Description":"Resting Rock"}',method:'structured'}]};
 const result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(result.areas[0].generated).toBe(1);
 expect(h.ai.mock.calls[0][2][0].text).toContain('The applicant proposes 151 homes.');
});

it('retains a source-verified explanation when only the AI headline exceeds its word limit',async()=>{
 h.ai.mockResolvedValue({headline:{sourceId:'S1',value:'This headline contains far too many words to be accepted as a short resident headline for this application today',page:1,quote:'The applicant proposes 151 homes.',confidence:1},explanation:{sourceId:'S1',value:'The applicant proposes 151 homes.',page:1,quote:'The applicant proposes 151 homes.',confidence:1}});
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true})).areas[0].generated).toBe(1);
 expect(h.save).toHaveBeenCalledWith('nampa','CASE',expect.objectContaining({headline:'151 Homes',explanation:'The applicant proposes 151 homes.',status:'ready',aiGenerated:true}));
});
it('still defers an explanation with insufficient confidence even when the headline is verified',async()=>{
 h.ai.mockResolvedValue({headline:{sourceId:'S1',value:'151 proposed homes',page:1,quote:'The applicant proposes 151 homes.',confidence:1},explanation:{sourceId:'S1',value:'The applicant proposes 151 homes.',page:1,quote:'The applicant proposes 151 homes.',confidence:.9}});
 const result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(result.areas[0]).toMatchObject({generated:0,deferred:1});expect(h.save).toHaveBeenCalledWith('nampa','CASE',expect.objectContaining({status:'deferred'}));
});

it('preserves original-concept attribution for numeric claims in the explanation',async()=>{
 h.docs.report={id:'report',areaId:'nampa',url:'https://official.example/report.pdf',title:'Staff report',caseIds:['CASE'],kind:'staff-report',hash:'report',checkedAt:'2026-12-01',state:'complete',pages:[{page:1,text:'Original Concept: 151 single-family detached lots.',method:'native'}]};
 const headline={sourceId:'S1',page:1,quote:'Original Concept: 151 single-family detached lots.',value:'Original concept: 151 single-family detached lots',confidence:1};
 h.ai.mockResolvedValue({headline,explanation:{...headline,value:'The current proposal contains 151 detached lots.'}});
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true})).areas[0]).toMatchObject({generated:0,deferred:1});
 h.ai.mockResolvedValue({headline,explanation:{...headline,value:'The proposal describes 151 single-family detached lots.'}});
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true})).areas[0].generated).toBe(1);
});

it('makes at most one bounded correction pass for failed copy while retaining the initial redacted diagnostic',async()=>{
 const good={sourceId:'S1',value:'The applicant proposes 151 homes.',confidence:1};
 h.ai.mockResolvedValueOnce({headline:good,explanation:{...good,value:'The parcel has 151 homes.'}}).mockResolvedValueOnce({headline:good,explanation:good});
 const result=await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true});expect(result.areas[0]).toMatchObject({generated:1,deferred:0});expect(h.ai).toHaveBeenCalledTimes(2);expect(saveContentDiagnostic).toHaveBeenCalledWith(expect.objectContaining({checks:expect.objectContaining({explanation:['disallowed-copy']})}));expect(h.ai.mock.calls[1][0]).toBe('resident_project_content_retry');expect(h.ai.mock.calls[1][2][0].text).toContain('disallowed-copy');
 h.ai.mockClear();h.ai.mockResolvedValue({headline:good,explanation:{...good,value:'The parcel has 151 homes.'}});
 expect((await enrichProjectContent({areaId:'nampa',caseId:'CASE',retryDeferred:true})).areas[0]).toMatchObject({generated:0,deferred:1});expect(h.ai).toHaveBeenCalledTimes(2);
});
