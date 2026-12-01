import {mkdir,readdir,lstat,unlink,readFile,writeFile,rename,statfs} from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
export const HTTP_CACHE_LIMITS={maxBytes:32*1024*1024,maxEntryBytes:2*1024*1024,maxEntries:256,maxAgeMs:86400000};
type Limits=typeof HTTP_CACHE_LIMITS;
const queues=new Map<string,Promise<unknown>>();
async function locked<T>(dir:string,work:()=>Promise<T>):Promise<T>{
 const previous=queues.get(dir)??Promise.resolve(),task=previous.catch(()=>{}).then(work);queues.set(dir,task);
 try{return await task;}finally{if(queues.get(dir)===task)queues.delete(dir);}
}
const owned=/^[a-f0-9]{64}\.json(?:\.[a-f0-9-]+\.tmp)?$/;
/** Only remove owned files, never follow symlinks or recursively delete a directory. */
async function trim(dir:string,limits:Limits,reserve=0){
 await mkdir(dir,{recursive:true});
 const files=[];
 for(const name of await readdir(dir))if(owned.test(name)){
  const file=path.join(dir,name),s=await lstat(file).catch(()=>undefined);if(!s?.isFile())continue;
  if(s.size>limits.maxEntryBytes||Date.now()-s.mtimeMs>limits.maxAgeMs||name.endsWith('.tmp')){await unlink(file).catch(()=>{});continue;}
  files.push({file,size:s.size,time:s.mtimeMs});
 }
 files.sort((a,b)=>a.time-b.time);
 let bytes=files.reduce((n,f)=>n+f.size,0),count=files.length;
 const disk=await statfs(dir),budget=Math.min(limits.maxBytes,Math.max(0,disk.bavail*disk.bsize+bytes-32*1024*1024));
 for(const f of files){if(bytes+reserve<=budget&&count+(reserve?1:0)<=limits.maxEntries)break;await unlink(f.file);bytes-=f.size;count--;}
 return bytes+reserve<=budget;
}
export async function pruneHttpCache(dir:string,limits=HTTP_CACHE_LIMITS){return locked(dir,()=>trim(dir,limits));}
export async function readHttpCache(dir:string,key:string){
 try{return await locked(dir,async()=>{await trim(dir,HTTP_CACHE_LIMITS);return await readFile(path.join(dir,key+'.json'),'utf8');});}catch{return undefined;}
}
export async function writeHttpCache(dir:string,key:string,value:string){
 const size=Buffer.byteLength(value);if(size>HTTP_CACHE_LIMITS.maxEntryBytes)return;
 try{await locked(dir,async()=>{
  if(!await trim(dir,HTTP_CACHE_LIMITS,size))return;
  const file=path.join(dir,key+'.json'),temp=file+'.'+randomUUID()+'.tmp';
  try{await writeFile(temp,value,{flag:'wx'});await rename(temp,file);}finally{await unlink(temp).catch(()=>{});}
 });}catch(error){
  // Cache storage is optional: a successful official fetch must remain successful.
  console.warn('[jurisdiction:http-cache] write skipped', (error as NodeJS.ErrnoException).code??'cache unavailable');
  await pruneHttpCache(dir,{...HTTP_CACHE_LIMITS,maxBytes:0,maxEntries:0}).catch(()=>{});
 }
}
