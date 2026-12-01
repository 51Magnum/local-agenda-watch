import {normalizeMapStage} from "./refresh";
import {projectTimelineRows} from "../project-timeline";
import { withRelatedHearings } from "../related-hearings";
import { residentialOnly } from "../project-overview";
import { reconcileDecisionHistory } from "./project-status";
import {residentMapCase} from "../resident-content-policy";
import {latestSuccessfulCheck} from "./record-freshness";
import {jurisdiction} from "../jurisdictions/registry";
import {residentProject} from "../jurisdictions/resident-project";
import {readProjectContent} from "@/lib/project-content-store";
import {projectLocation} from "./project-location";
import {residentialCase,redactResidence,protectMapCase,privateResidentialDocument} from "@/lib/residential-privacy";
import {privacyOverrides} from "@/lib/residential-privacy-store";
import { officialProjectRecords, residentPaneHref } from "./project-records";
import { readCache as unstable_cache } from "@/lib/read-cache";
import { getJurisdiction } from "./jurisdictions";
import { readMapSnapshot } from "./store";
import { enrichMapPopups } from "./popup-data";
import { caseCatalog } from "@/lib/case-catalog";
import { getProjectNextHearing, getProjectForCase } from "@/lib/projects";
import { getCaseNextHearing } from "@/lib/case-details";
import {
  readTimelineState,
  buildTimeline,
  TIMELINE_CACHE_TAG,
} from "@/lib/timeline/public";
import { publicFields } from "@/lib/timeline/types";
import {
  projectOverview,
  braeburnOverview,
  factHref,
} from "@/lib/project-overview";
import { landUseFact } from "@/lib/areas/land-use";
import { AREAS, canonicalAreaHref } from "@/lib/areas/registry";
import {
  questionEvidence,
  progressOutcome,
  type PaneData,
} from "./project-questions";
import { siteMembers } from "./case-index";
import { participationClosed, expiredCommentDeadline } from "@/lib/participation";
import {continuanceHistory} from "@/lib/continuances";
import { readSchedule } from "@/lib/timeline/schedule-store";
import { CASE_EVIDENCE } from "@/lib/case-evidence";
import { agendaCaseCopy } from "@/lib/agenda-case-copy";
import { resolveHearingMeeting } from "@/lib/hearings/resolver";

async function detail(
  areaId: string,
  caseId: string,
  followLead = true,
): Promise<PaneData | null> {
  if(jurisdiction(areaId)&&!jurisdiction(areaId).legacyPublic)return residentProject(areaId,caseId);
  const config = getJurisdiction(areaId),
    area = config?.area;
  if (!config || !area || area.status !== "live") return null;
  const snapshot = await readMapSnapshot(areaId, {
      caseIds: [caseId],
      includeFlum: false,
    }),
    raw = snapshot?.cases[0];
  if (!raw) return null;
  const feed = await config.loadCases?.();
  const agenda = agendaCaseCopy(feed,caseId,area.timezone);
  const members = await siteMembers(raw, areaId);
  const lead = members?.[0];
  const leadAgenda = lead?.areaId === areaId ? agendaCaseCopy(feed,lead.caseId,area.timezone) : undefined;
  const sameAgendaRequest = agenda && leadAgenda && agenda.sourceUrl === leadAgenda.sourceUrl && agenda.name === leadAgenda.name;
  if (followLead && (!agenda || sameAgendaRequest) && lead && (lead.areaId !== areaId || lead.caseId !== caseId)) return detail(lead.areaId, lead.caseId, false);
  const project = getProjectForCase(caseId, areaId),
    ids = project?.caseIds ?? [caseId];
  const [items, state] = await Promise.all([
      enrichMapPopups(config, [raw]),
      readTimelineState(ids, areaId),
    ]),
    item = items[0],
    hearing = (() => { const h = caseCatalog(feed).find((h) => h.appId === caseId); return h ? withRelatedHearings(h, feed) : undefined; })(),
    record =
      hearing && !item.citywide && !project?.location
        ? await config.recordForCase?.(hearing)
        : undefined,
    fields = publicFields(state, ids, areaId);
  if (item.popup)
    item.popup = {
      ...item.popup,
      progress: item.popup.progress.map((p) => ({
        ...p,
        label: progressOutcome(p.label),
      })),
    };
  item.members = members;
  item.areaId = areaId;
  if(hearing&&(config.stageForCase||config.stages))item.stage=normalizeMapStage(config,hearing);
  item.href = canonicalAreaHref(areaId, item.href);
  const scheduledNext =
    (project ? getProjectNextHearing(project, feed) : undefined) ??
    (hearing
      ? getCaseNextHearing(hearing, feed, new Date(), areaId)
      : undefined);
  const next=scheduledNext?await resolveHearingMeeting(areaId,caseId,scheduledNext):undefined;
  const timeline = buildTimeline(state, {
    areaId,
    caseIds: ids,
    stage:
      item.stage === "Decided"
        ? "Decided"
        : item.stage === "Council/Board"
          ? "Council hearing"
          : item.stage === "P&Z"
            ? "P&Z hearing"
            : "Under review",
    next,
    hearings: hearing ? [hearing] : [],
  });
  // Retain known hearing steps even when a rolling source drops the older listing.
  const known=[...(project?.pastHearings??[]),...(project?.nextHearing?[{date:project.nextHearing.startsAt.slice(0,10),body:project.nextHearing.body,sourceUrl:project.nextHearing.sourceUrl,isHearing:true}]:[]),
   ...(feed?.agendaMeetings??[]).filter(m=>m.items.some(i=>i.caseIds.some(id=>ids.includes(id)))).map(m=>({date:m.date,body:m.body,sourceUrl:m.agendaUrl??m.sourceUrl,isHearing:true}))];
  for(const appearance of known)if(!timeline.appearances.some(a=>a.date===appearance.date&&a.body===appearance.body))timeline.appearances.push(appearance);
  const overview = projectOverview(
      timeline,
      project?.slug === "braeburn-creek" ? braeburnOverview : {},
    ),
    evidence = questionEvidence(fields, area),
    landUse = landUseFact(
      area,
      item.flumCategories,
      overview.zoning?.value,
      caseId,
    ),
    impacts: PaneData["impacts"] = [...evidence.impacts];
  const content=(await readProjectContent(areaId,[caseId]))[caseId];
  for(const impact of content?.reportVerified?content.impacts:[])if(!impacts.some(i=>i.label===impact.label))impacts.push(impact);
  if (landUse)
    impacts.unshift({
      label: "Land-use plan",
      value: landUse.value,
      url: landUse.url,
    });
  if (overview.traffic && !impacts.some((i) => i.label === "Traffic"))
    impacts.push({
      label: "Traffic",
      value: overview.traffic.value,
      url: factHref(overview.traffic),
    });
  if (overview.schools && !impacts.some((i) => i.label === "Schools"))
    impacts.push({
      label: "Schools",
      value: overview.schools.value,
      url: factHref(overview.schools),
    });
  if(project?.slug==="braeburn-creek"){
    impacts.push({label:"Happy Valley Road",value:"The traffic study calls for a center left-turn lane and a southbound turn lane. A five-lane section at School Access B / future Site Access C is identified for 2038 total traffic conditions; final study review may change requirements.",url:braeburnOverview.traffic!.url+"#page=1"},{label:"Nearby school",value:"Columbia High School is immediately west of the site. This identifies the neighboring school, not a verified capacity commitment.",url:braeburnOverview.traffic!.url+"#page=1"},{label:"Proposed open space",value:"The applicant proposes nearly 21.4 acres of qualified open space (15.5% of the site).",url:braeburnOverview.traffic!.url+"#page=25"},{label:"Proposed construction timing",value:"The applicant describes construction over approximately seven years; no opening date is confirmed.",url:braeburnOverview.traffic!.url+"#page=21"});
  }
  const homes = Number(
      overview.homes?.value.match(/^[\d,.]+/)?.[0].replace(/,/g, ""),
    ),
    acres = Number(
      overview.acres?.value.match(/^[\d,.]+/)?.[0].replace(/,/g, ""),
    );
  if (
    homes > 0 &&
    acres > 0 &&
    !item.citywide &&
    residentialOnly([item.summary,item.popup?.headline,item.popup?.explanation,overview.zoning?.value].filter(Boolean).join(" "),item.uses) &&
    overview.homes?.url === overview.acres?.url
  )
    impacts.push({
      label: "Proposed density",
      value: "~" + (homes / acres).toFixed(1) + " homes/acre",
      url: overview.acres?.url,
    });
  const progress = item.popup?.progress ?? [];
  const filedDate=fields.find(f=>f.key==="appliedDate")?.value??record?.appliedDate??(project?.slug==="braeburn-creek"?"2026-07-31":undefined);
  if(filedDate){const filed=progress.find(p=>/^Filed\b/.test(p.label));if(filed)filed.label="Filed · "+new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(filedDate.slice(0,10)+"T12:00:00Z"));}
  const closed = participationClosed({ ...item, appStatus: hearing?.appStatus });
  const expiredDeadlineMessage = expiredCommentDeadline(next?.commentDeadline, next?.startsAt, next?.body ?? area.bodies.decision.label, area.timezone);
  const officialRecords = officialProjectRecords(
    area,
    caseCatalog(feed).filter((h) => ids.includes(h.appId)),
    record,
    [
      ...(project?.sourceDocuments ?? []).map((d) => ({
        caseIds: d.caseIds,
        url: d.sourceUrl,
      })),
      ...(feed?.agendaMeetings ?? []).flatMap((m) =>
        m.items.map((i) => ({ caseIds: i.caseIds, url: m.sourceUrl })),
      ),
    ],
  );
  const sensitive=residentialCase(areaId,caseId,{hearing,record,item},await privacyOverrides());
  const continuances=continuanceHistory(record?.events ?? (hearing?.meetings??[]).map(m=>({...m,note:m.continuedNote??undefined})),next?.startsAt.slice(0,10));
  const result:PaneData = {
    lastHearing: (hearing?.meetings ?? []).filter(m=>!m.continuedNote && m.date <= new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver"}).format(new Date())).map(m=>m.date).sort().at(-1),
    item,
    officialRecords,
    summarySource:agenda?residentPaneHref(area,agenda.sourceUrl):content?.source?residentPaneHref(area,content.source.url+"#page="+content.source.page):undefined,
    documents:[...new Map([...(record?.documents??[]),...(record?.events??[]).flatMap(e=>e.documents),...(hearing?.meetings??[]).flatMap(m=>m.staffReports??[]),...(project?.sourceDocuments??[]),...(areaId==="nampa"&&CASE_EVIDENCE[caseId]?.reportUrl?[{label:CASE_EVIDENCE[caseId].documentNames[0],url:CASE_EVIDENCE[caseId].reportUrl!}]:[])].filter(d=>(!sensitive||!privateResidentialDocument(d.label))&&residentPaneHref(area,d.url)).map(d=>[d.url,{label:d.label,url:residentPaneHref(area,d.url)!}])).values()],

    relatedCases: await Promise.all((item.members??[]).map(async m=>{
      const h=m.areaId===areaId?caseCatalog(feed).find(h=>h.appId===m.caseId):undefined;
      const relatedRecord=h?await config.recordForCase?.(h):undefined;
      return {...m,status:h?.appStatus??m.status,date:m.date??relatedRecord?.decisionDate,label:AREAS[m.areaId]?.name??m.areaId};
    })),
    area: {
      id: area.id,
      name: (area.type === "city" ? "City of " : "") + area.name,
      timezone: area.timezone,
      planningBody: area.bodies.planning.label,
      decisionBody: area.bodies.decision.label,
    },
    caseIds: [...new Set([...ids,...(hearing?.relatedCaseIds??[])])],
    where: item.citywide
      ? "Citywide change — " + area.name
      : agenda?.where ?? await projectLocation(item,area.name,project?.location ?? (areaId==="nampa"?CASE_EVIDENCE[caseId]?.address:undefined) ?? record?.address),
    history: reconcileDecisionHistory(item, [
      ...continuances.map(row=>({...row,source:residentPaneHref(area,row.source)})),
      ...progress
        .filter((p) => (p.state === "done" || p.state === "past" || p.state === "current" && ["Decided","Recorded"].includes(item.stage)) && (!continuances.length || !/continued|continuance/i.test(p.label)))
        .map((p) => ({ label: p.label })),
      ...projectTimelineRows(timeline).filter(row=>row.date).map(row=>({label:row.stage+" · "+row.text,source:row.source})),
      ...evidence.history.filter(row=>!continuances.length || !/continued|continuance/i.test(row.label)).map((row) => ({
        ...row,
        source: residentPaneHref(area, row.source),
      })),
    ]),
    next:
      next && !["Decided", "Recorded"].includes(item.stage)
        ? {
            ...next,
            role:
              next.body === area.bodies.decision.label
                ? "Decision-making body"
                : "Recommendation or hearing; check the official notice for authority",
          }
        : undefined,
    impacts: impacts.map((f) => ({ ...f, url: residentPaneHref(area, f.url) })),
    conditions: evidence.conditions,
    conditionsSource:evidence.conditionsSource?residentPaneHref(area,evidence.conditionsSource):undefined,
    participationClosed: closed,
    expiredDeadlineMessage,
    commentUrl: closed ? undefined : expiredDeadlineMessage ? residentPaneHref(area, next?.sourceUrl) ?? area.residentAccess?.commentUrl ?? area.commentInstructionsUrl : area.residentAccess?.commentUrl ?? area.commentInstructionsUrl,
    commentLinkLabel: area.residentAccess?.commentUrl
      ? "Open meeting portal"
      : "How to comment",
    commentInstructions: closed || expiredDeadlineMessage ? undefined : area.meetingRules.commentInstructions,
    calendarHref:
      !closed && next && next.startsAt.length > 10
        ? item.href + "/hearing.ics"
        : undefined,
    updatedAt: [snapshot!.updatedAt,feed?.refreshedAt,...Object.values(state.documents).filter(d=>d.state==="complete"&&!d.error).map(d=>d.checkedAt)].filter((v):v is string=>!!v).sort().at(-1)!,
    lastCheckedAt: latestSuccessfulCheck({areaId,caseIds:ids,state,schedule:await readSchedule(),feed:hearing?feed:undefined,hearing:next}),
  };
  result.item=residentMapCase(result.item);
  result.documents=result.documents?.map(d=>({...d,hash:Object.values(state.documents).find(doc=>doc.url?.split("#")[0]===d.url.split("#")[0])?.hash}));
  if(areaId==="nampa"&&caseId==="DAMO-00068-2026")result.history=result.history.map(h=>/Result not yet posted by P&Z for Jul 14/.test(h.label)?{label:"P&Z recommended approval — July 2026",source:CASE_EVIDENCE[caseId].reportUrl+"#page=1"}:h);
  if(sensitive){result.item=protectMapCase(areaId,{...result.item,residentialPrivacy:true},await privacyOverrides());result.relatedCases=result.relatedCases?.map(c=>({...c,title:result.item.title}));result.where=result.where?redactResidence(result.where)+" · Approximate area shown to protect a residential location.":"Approximate residential area; exact address withheld.";return redactResidence(result);}
  return result;
}
export async function projectDetail(areaId:string,caseId:string){
 if(jurisdiction(areaId)&&!jurisdiction(areaId).legacyPublic)return detail(areaId,caseId);
 const feed=await getJurisdiction(areaId)?.loadCases?.();
 const record=caseCatalog(feed).find(h=>h.appId===caseId);
 const revision=JSON.stringify([record?.appStatus,record?.appPhaseRaw,record?.decisionRecorded,record?.meetings]);
 const data=await unstable_cache(detail,["map-project-questions-v19-hearing-status",revision],{revalidate:86400,tags:["map-area:"+areaId,TIMELINE_CACHE_TAG,"residential-privacy-v1"]})(areaId,caseId);if(!data)return null;
 // Fresh check metadata and agenda publication are independent of the long-lived project copy cache.
 const next=data.next?{...await resolveHearingMeeting(areaId,caseId,data.next),role:data.next.role}:undefined;
 const latest=latestSuccessfulCheck({areaId,caseIds:data.caseIds,state:await readTimelineState(data.caseIds,areaId),schedule:await readSchedule(),hearing:next});
 return {...data,next,lastCheckedAt:[data.lastCheckedAt,latest].filter((v):v is string=>!!v).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)};
}
