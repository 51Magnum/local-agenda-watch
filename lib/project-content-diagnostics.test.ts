import {expect,it} from 'vitest';
import {failureDiagnostic,type FailureInput} from './project-content-diagnostics';
const input:FailureInput={areaId:'nampa',caseId:'ANN-00370-2026',model:'gpt-4.1-mini',document:{id:'document-id',hash:'source-hash',url:'https://official.example/files/Jane-Smith-123-Main-St.pdf?email=jane@example.com'},pages:[{page:1,text:'Jane Smith at 123 Main St, Nampa, ID 83651. jane@example.com (208) 555-1212. Original Concept: 151 single-\nfamily lots with “shared” space.',method:'native'}],response:{explanation:{value:'Jane Smith requests 151 single-family lots.',quote:'151 single-family lots',page:1,confidence:.99}},checks:{explanation:['source-quote-not-found']}};
it('never retains names, contacts, addresses, or private URL components and preserves useful source provenance',()=>{
 const diagnostic=failureDiagnostic(input),text=JSON.stringify(diagnostic);
 for(const value of ['Jane','Smith','123 Main','jane@example.com','555-1212','83651'])expect(text).not.toContain(value);
 expect(diagnostic.document).toMatchObject({id:'document-id',hash:'source-hash',url:'https://official.example/[PATH REDACTED]',urlRedacted:true});
 const field=diagnostic.fields[0];expect(field.reasons).toEqual(['source-quote-not-found']);expect(field.match).toMatchObject({normalized:false,lineHyphenation:true});
 const snippet=field.snippets[0];expect(snippet).toMatchObject({page:1,start:0,end:input.pages[0].text.length,offsetUnit:'UTF-16'});
 expect(snippet.text).toContain('151');expect(field.quote).toContain('151');expect(diagnostic.redaction).toBe('all-word-tokens-v1');
});
it('classifies typography and page errors without relaxing source validation',()=>{
 const d=failureDiagnostic({...input,pages:[{page:1,text:'A “shared” space.',method:'native'},{page:2,text:'The missing quote.',method:'native'}],response:{headline:{value:'The missing quote.',quote:'The missing quote.',page:1,confidence:.99},explanation:{value:'A shared space.',quote:'A "shared" space.',page:1,confidence:.99}},checks:{headline:['source-quote-not-found'],explanation:['source-quote-not-found']}});
 expect(d.fields.find(f=>f.key==='headline')?.match.otherPages).toEqual([2]);expect(d.fields.find(f=>f.key==='explanation')?.match).toMatchObject({normalized:false,punctuation:true});
});
it('uses the same opaque tokens across rejected values, quotes and source; bounds retained excerpts',()=>{
 const d=failureDiagnostic({...input,pages:[{page:1,text:'Single-family housing. '+ 'large '.repeat(4000),method:'native'}],response:{explanation:{value:'Single-family housing.',quote:'Single-family housing.',page:1,confidence:.94}},checks:{explanation:['low-confidence']}});
 const f=d.fields[0];expect(f.value).toBe(f.quote);expect(f.snippets[0].text).toContain(f.quote!);expect(f.snippets[0].end-f.snippets[0].start).toBeLessThanOrEqual(1400);expect(f.match).toMatchObject({exact:true,normalized:true});
});
