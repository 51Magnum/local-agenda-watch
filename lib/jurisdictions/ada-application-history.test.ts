import {expect,it} from 'vitest';
import fixture from './fixtures/ada-application-stages.json';
import {resolveAdaApplication} from './ada-application-history';
import {applicationsFromFeatures} from './adapters/arcgis';
import {groupApplications} from './application-groups';
import {restrictedRecordData,verificationUrl} from './record-links';
import {jurisdiction} from './registry';
const d=jurisdiction('ada-county');
it('keeps each live-captured application stage and selects the latest edit, not longest copy or last returned row',()=>{
 const winners=[277568,278344,279786];
 fixture.forEach((group,n)=>{
  const result=resolveAdaApplication([...group.rows].reverse());expect(result.selected?.OBJECTID).toBe(winners[n]);expect(result.stages.length).toBe([3,2,3][n]);expect(result.conflict).toBeUndefined();
  const features=group.rows.map(properties=>({type:'Feature' as const,geometry:null,properties}));
  const apps=applicationsFromFeatures(d,features);expect(apps).toHaveLength(1);expect(apps[0].description).toBe(result.selected?.AppApplicDesc);expect(apps[0].applicationHistory).toHaveLength([3,2,3][n]);expect(apps[0].received).toBe(new Date(group.rows[0].APPRcvdDate).toISOString().slice(0,10));expect(apps[0].applicationHistory?.[0].receivedAt).toBeDefined();
  expect(groupApplications(d,apps)[0].applicationHistory).toEqual(apps[0].applicationHistory);
  expect(restrictedRecordData(d,verificationUrl(d,group.id)!,JSON.stringify({features:group.rows.map(r=>({attributes:Object.fromEntries(d.recordLinks!.dataFields.map(k=>[k,(r as Record<string,unknown>)[k]]))}))}),group.id)).toBe(true);
 });
});
it('leaves differing ties and undated conflicts pending and retains blank newer stages without choosing blank current copy',()=>{
 const row=fixture[0].rows[0],later={...row,OBJECTID:999,APPChgDate:Number(row.APPChgDate)+1000,AppApplicDesc:'New extension'};
 expect(resolveAdaApplication([row,later]).selected?.AppApplicDesc).toBe('New extension');
 expect(resolveAdaApplication([row,{...later,AppApplicDesc:' '}]).selected?.AppApplicDesc).toBe(row.AppApplicDesc);
 expect(resolveAdaApplication([row,{...row,OBJECTID:999,AppApplicDesc:'Different same-date request'}]).conflict).toContain('tie');
 expect(resolveAdaApplication([row,{...later,APPChgDate:null,APPCrtDate:null}]).selected).toBeUndefined();
 const tied=[row,{...row,OBJECTID:999,AppApplicDesc:'Different same-date request'}];
 expect(restrictedRecordData(d,verificationUrl(d,row.APPFILE)!,JSON.stringify({features:tied.map(r=>({attributes:Object.fromEntries(d.recordLinks!.dataFields.map(k=>[k,(r as Record<string,unknown>)[k]]))}))}),row.APPFILE)).toBe(false);
 const apps=applicationsFromFeatures(d,tied.map(properties=>({type:'Feature',geometry:null,properties})));expect(apps[0].descriptionConflict).toContain('tie');
});
it('falls back to creation date only when edit date is absent, preserving every source stage',()=>{
 const row=fixture[0].rows[0];expect(resolveAdaApplication([{...row,APPChgDate:null}]).selected).toBeDefined();
 const apps=applicationsFromFeatures({...d,id:'other'},fixture[0].rows.map(properties=>({type:'Feature',geometry:null,properties})));expect(apps).toHaveLength(fixture[0].rows.length);
});

it('keeps a tied current description unpublished even when other source identity is valid',async()=>{
 const {selfCheck}=await import('./self-check');
 const row=fixture[0].rows[0],apps=applicationsFromFeatures(d,[row,{...row,OBJECTID:999,AppApplicDesc:'Different same-date request'}].map(properties=>({type:'Feature',geometry:null,properties})));
 const grouped=groupApplications(d,apps),snapshot={areaId:d.id,launchStatus:'public' as const,checkedAt:new Date().toISOString(),range:{start:'2020-01-01',end:'2030-01-01'},applications:grouped,meetings:[],health:[],skipped:[],complete:true};
 const result=await selfCheck(d,snapshot,{links:async()=>({status:200,text:'unverified'})});
 expect(result.records[0].checks.find(c=>c.check==='case-identity')).toMatchObject({status:'uncertain',reason:expect.stringContaining('tie')});expect(result.records[0].publish).toBe(false);
});
