import type {PageText} from "./timeline/types";
import type {ContentFact} from "./project-content-validation";
export type ContentSource={id:string;role:"summary"|"impact";page:number;start:number;end:number;text:string};
/** Supply bounded literal source spans. The model selects an ID; it never reconstructs a quote. */
export function projectContentSources(pages:PageText[]):ContentSource[]{
 const sources:ContentSource[]=[];
 const add=(p:PageText,start:number,end:number,role:ContentSource['role'])=>{if(end<=start||sources.some(s=>s.page===p.page&&s.start===start&&s.end===end))return;sources.push({id:'S'+(sources.length+1),role,page:p.page,start,end,text:p.text.slice(start,end)});};
 for(const p of pages.slice(0,3)){
  const match=/\boriginal\s+concept\s*:/i.exec(p.text);if(!match)continue;
  const tail=p.text.slice(match.index),stop=/\(\s*Action\s*:|PROPERTY\s*\/\s*PROJECT\s+DETAILS|\bUPDATES\s*:/i.exec(tail);
  add(p,match.index,match.index+Math.min(stop?.index??tail.length,1400),'summary');break;
 }
 if(!sources.length&&pages[0])add(pages[0],0,Math.min(pages[0].text.length,1400),'summary');
 for(const p of pages.slice(0,16))for(let start=0;start<p.text.length&&sources.length<40;start+=900){
  const end=Math.min(start+1000,p.text.length),text=p.text.slice(start,end);
  if(/traffic|roads?|school|density|height|parks?|pathway|construction|phasing|open space|signals?|roundabout/i.test(text)&&!/@|\b(?:From|Sent|To|Subject):|sign.?in|attendance|public comment|testimony/i.test(text))add(p,start,end,'impact');
 }
 return sources;
}
export type SourceAnswer={sourceId:string|null;value:string|null;confidence:number};
export function resolveContentAnswer(answer:SourceAnswer,sources:ContentSource[],summaryOnly=false):ContentFact{
 const source=sources.find(s=>s.id===answer.sourceId&&(!summaryOnly||s.role==='summary'));
 const value=summaryOnly&&source&&/original\s+concept/i.test(source.text)&&answer.value&&!/original concept/i.test(answer.value)?"Original concept: "+answer.value:answer.value;
 return {sourceId:answer.sourceId,value,confidence:answer.confidence,page:source?.page??null,quote:source?.text??null};
}
export function contentSchema(keys:string[],sources:ContentSource[]){return {type:'object',additionalProperties:false,required:keys,properties:Object.fromEntries(keys.map(key=>[key,{type:'object',additionalProperties:false,required:['sourceId','value','confidence'],properties:{sourceId:{type:['string','null'],enum:[...sources.filter(s=>!['headline','explanation'].includes(key)||s.role==='summary').map(s=>s.id),null],description:'Select ONE supplied source. Its exact text and page are attached by the server.'},value:{type:['string','null'],description:'Only facts in the selected source. Preserve Original concept for its numeric details. Never include parcel, township, case IDs, or legal descriptions.'},confidence:{type:'number'}}}]))};}
