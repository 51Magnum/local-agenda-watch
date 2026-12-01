import {visibleAreas} from "@/lib/areas/registry";
import {readMapSnapshot} from "@/lib/maps/store";
import {titleReviewReason} from "@/lib/resident-content-policy";
import Link from "next/link";
import RetryForm from "./retry-form";
import {headers} from "next/headers";
import {authorizedReviewer} from "@/lib/timeline/auth";
import AdminJobForm from "../job-form";
export const dynamic="force-dynamic";
export default async function ContentAdmin(){if(!authorizedReviewer((await headers()).get("authorization")))return <main>Admin access required.</main>;const flags=(await Promise.all((await visibleAreas()).map(async a=>{const snapshot=await readMapSnapshot(a.id,{includeFlum:false});return (snapshot?.cases??[]).flatMap(c=>{const reason=c.titleReview?.reason??titleReviewReason(c.title);return reason?[{area:a.id,id:c.id,title:c.title,reason,href:c.href}]:[];})}))).flat();return <main className="p-8 space-y-4"><Link href="/admin">Admin overview</Link><h1 className="text-2xl font-semibold">Resident project content</h1><p>Scan active cases across every live area. Unchanged source fingerprints reuse cached copy. Unsupported or unavailable summaries keep a clean official title.</p><p>AI requests use the server-only OpenAI configuration. Work resumes across bounded runs; unchanged document fingerprints reuse cached results.</p><section><h2 className="text-xl font-semibold">Project titles needing review ({flags.length})</h2><p>These titles may identify a person or business instead of explaining the proposal. Confirm the official source before editing.</p>{flags.map(f=><article key={f.area+f.id} className="my-3 rounded border p-3"><strong>{f.title}</strong><p>{f.area} · {f.id}: {f.reason}</p><a className="underline" href={f.href}>Review project and official sources</a></article>)}</section><AdminJobForm action="/admin/content/action" label="Run content backfill"/><RetryForm/></main>;}
