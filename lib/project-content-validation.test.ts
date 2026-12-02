import {expect,it} from 'vitest';
import {checkContentFact,type ContentFact} from './project-content-validation';
const pages=[{page:1,text:'Original Concept: 151 single-family detached lots.',method:'native' as const}];
const fact:ContentFact={value:'The original concept proposes 151 single-family detached lots.',quote:pages[0].text,page:1,confidence:.99};
it('identifies each independent copy/evidence failure without including source text',()=>{
 expect(checkContentFact(fact,pages,60)).toEqual([]);
 expect(checkContentFact({...fact,quote:'151 homes are approved'},pages,60)).toEqual(['source-quote-not-found']);
 expect(checkContentFact({...fact,page:2},pages,60)).toEqual(['missing-page','source-quote-not-found']);
 expect(checkContentFact({...fact,confidence:.94},pages,60)).toEqual(['low-confidence']);
 expect(checkContentFact({...fact,value:'The current plan has 151 lots.'},pages,60)).toEqual(['original-concept-attribution','original-concept-current-claim']);
 expect(checkContentFact({...fact,value:'parcel '.repeat(61)},pages,60)).toEqual(['word-limit','disallowed-copy']);
 expect(checkContentFact({...fact,quote:' '},pages,60)).toEqual(['missing-quote','numeric-claim-not-in-source']);
});
it('normalizes Unicode compatibility and whitespace but does not guess changed wording, typography, or pages',()=>{
 const source=[{page:1,text:'A  proposal\nfor １５１ homes with “shared” space and single-\nfamily lots.',method:'native' as const}];
 expect(checkContentFact({...fact,quote:'A proposal for 151 homes',value:'151 proposed homes'},source,16)).toEqual([]);
 expect(checkContentFact({...fact,quote:'151 homes with "shared" space'},source)).toEqual(['source-quote-not-found']);
 expect(checkContentFact({...fact,quote:'single-family lots.'},source)).toEqual(['source-quote-not-found']);
 expect(checkContentFact({...fact,quote:'151 approved homes'},source)).toEqual(['source-quote-not-found']);
});

