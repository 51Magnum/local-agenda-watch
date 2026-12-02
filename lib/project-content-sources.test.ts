import {expect,it} from 'vitest';
import concepts from './fixtures/project-content-concepts.json';
import {projectContentSources,resolveContentAnswer,contentSchema} from './project-content-sources';
import {checkContentFact} from './project-content-validation';
it('retains exact official concept spans and server-applies their qualifier without reconstructing a quotation',()=>{
 for(const fixture of concepts){
  const saved=fixture.sources[0],page={page:1,text:' '.repeat(saved.start)+saved.text+'( Action: Recommendation )',method:'native' as const},sources=projectContentSources([page]);
  const source=sources[0];expect(source).toMatchObject({page:1,start:saved.start,end:saved.end,text:saved.text,role:'summary'});
  const answer=resolveContentAnswer({sourceId:source.id,value:fixture.name==='braeburn'?'487 single-family homes and 34 common area lots.':'151 single-family lots and 22 common area lots on approximately 36.65 acres.',confidence:.99},sources,true);
  expect(answer.value).toMatch(/^Original concept:/);expect(answer.quote).toBe(page.text.slice(source.start,source.end));expect(checkContentFact(answer,[page],60)).toEqual([]);
 }
});
it('cannot select an unknown source, join passages, cite an impact as the summary, or invent unsupported numeric claims',()=>{
 const pages=[{page:1,text:'Original Concept: 151 lots. ( Action: Recommendation ) Traffic study proposes a signal.',method:'native' as const}],sources=projectContentSources(pages);
 const invalid=resolveContentAnswer({sourceId:'S1...S2',value:'151 lots.',confidence:1},sources,true);expect(checkContentFact(invalid,pages,60)).toContain('missing-quote');
 const impact=sources.find(s=>s.role==='impact')!;expect(resolveContentAnswer({sourceId:impact.id,value:'A signal.',confidence:1},sources,true).quote).toBeNull();
 expect(contentSchema(['explanation'],sources).properties.explanation.properties.sourceId.enum).toEqual(['S1',null]);
 const unsupported=resolveContentAnswer({sourceId:'S1',value:'200 lots.',confidence:1},sources,true);expect(checkContentFact(unsupported,pages,60)).toContain('numeric-claim-not-in-source');
 const current=resolveContentAnswer({sourceId:'S1',value:'The current plan has 151 lots.',confidence:1},sources,true);expect(checkContentFact(current,pages,60)).toContain('original-concept-current-claim');
});
it('bounds long documents and omits correspondence from impact candidates',()=>{
 const pages=Array.from({length:342},(_,i)=>({page:i+1,text:i===0?'Original Concept: 151 lots. ( Action: Recommendation )':'Traffic road school '+ 'study '.repeat(1000),method:'native' as const}));
 pages[1].text='From: jane@example.com Subject: Traffic concerns';
 const sources=projectContentSources(pages);expect(sources.length).toBeLessThanOrEqual(40);expect(sources.every(s=>s.page<=16&&s.page!==2)).toBe(true);expect(sources.reduce((n,s)=>n+s.text.length,0)).toBeLessThanOrEqual(40400);
 for(const source of sources)expect(source.text).toBe(pages.find(p=>p.page===source.page)!.text.slice(source.start,source.end));
});
