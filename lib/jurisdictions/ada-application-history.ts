/** Ada's joined meeting rows can repeat an application or retain earlier extensions. */
export type AdaRow=Record<string,unknown>;
export type ApplicationStage={sourceId:string;recordId:string;description:string;changedAt?:string;createdAt?:string;receivedAt?:string;sourceUrl:string};
export const adaDate=(value:unknown)=>{if(value==null||value==='')return;const parsed=new Date(typeof value==='number'||/^\d+$/.test(String(value))?Number(value):String(value));return Number.isNaN(parsed.getTime())?undefined:parsed.toISOString();};
const currentFields=['APPFILE','AppApplicDesc','APTDescription','STATUS','APPFileNum','PRJProjectNum','PARCEL'];
export function resolveAdaApplication(rows:AdaRow[]){
 const stages=[...new Map(rows.map(row=>[JSON.stringify([row.OBJECTID,...currentFields.map(key=>row[key]),row.APPChgDate,row.APPCrtDate]),row])).values()];
 const nonempty=stages.filter(row=>typeof row.AppApplicDesc==='string'&&row.AppApplicDesc.trim());
 const ranked=nonempty.map(row=>({row,date:adaDate(row.APPChgDate)??adaDate(row.APPCrtDate)})).sort((a,b)=>(b.date??'').localeCompare(a.date??''));
 const latest=ranked[0],tied=ranked.filter(r=>r.date===latest?.date);
 const conflict=!latest?'No non-empty application description.':ranked.length>1&&ranked.some(r=>!r.date)?'Application descriptions have missing edit/creation dates.':new Set(tied.map(({row})=>JSON.stringify(currentFields.map(key=>row[key])))).size>1?'Latest application descriptions tie; review required.':undefined;
 return {selected:conflict?undefined:latest?.row,conflict,stages:stages.sort((a,b)=>(adaDate(a.APPChgDate)??adaDate(a.APPCrtDate)??'').localeCompare(adaDate(b.APPChgDate)??adaDate(b.APPCrtDate)??'')||String(a.OBJECTID).localeCompare(String(b.OBJECTID)))};
}
export const adaHistoryEnabled=(d:{id:string;applications:{params:Record<string,unknown>}})=>d.id==='ada-county'&&d.applications.params.currentDescription==='latest-nonempty-APPChgDate';
