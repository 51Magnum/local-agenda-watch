"use client";
import {useState} from "react";
export default function RetryForm(){
 const [busy,setBusy]=useState(false),[result,setResult]=useState('');
 return <form className="space-y-3" onSubmit={async e=>{e.preventDefault();const data=new FormData(e.currentTarget),params=new URLSearchParams({area:String(data.get('area')),case:String(data.get('case')),retryDeferred:'1'});setBusy(true);try{const r=await fetch('/admin/content/action?'+params,{method:'POST'});setResult(JSON.stringify({httpStatus:r.status,...await r.json()},null,2));}catch{setResult('Connection ended. Check the saved result before retrying.');}finally{setBusy(false);}}}>
 <h2 className="text-xl font-semibold">Retry a deferred summary</h2><p>Retry this case now, including after an API key correction. Ready summaries still use their cache. Existing source verification and AI budgets apply.</p>
 <label className="block">Jurisdiction ID <input required name="area" placeholder="nampa" className="border p-2"/></label>
 <label className="block">Case number <input required name="case" placeholder="ANN-00370-2026" className="border p-2"/></label>
 <button className="rounded border p-3" disabled={busy}>{busy?'Retrying…':'Retry deferred summary'}</button><pre role="status" className="whitespace-pre-wrap text-sm">{result}</pre></form>;
}
