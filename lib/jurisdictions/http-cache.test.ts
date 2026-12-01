import {afterEach,expect,it,vi} from "vitest";
import {mkdtemp,writeFile,readdir,utimes,mkdir,rm,stat} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {HTTP_CACHE_LIMITS,pruneHttpCache,writeHttpCache} from "./http-cache";
import {SourceHttp} from "./http";
const dirs:string[]=[];
async function directory(){const dir=await mkdtemp(path.join(os.tmpdir(),'law-http-test-'));dirs.push(dir);return dir;}
const key=(n:number)=>n.toString(16).padStart(64,'0');
afterEach(async()=>{vi.restoreAllMocks();await Promise.all(dirs.splice(0).map(dir=>rm(dir,{recursive:true,force:true})));});
it('evicts oversized legacy, expired and oldest entries while preserving unrelated files',async()=>{
 const dir=await directory();
 for(let n=1;n<=4;n++)await writeFile(path.join(dir,key(n)+'.json'),'x'.repeat(n===4?101:40));
 await utimes(path.join(dir,key(1)+'.json'),new Date(0),new Date(0));
 await utimes(path.join(dir,key(2)+'.json'),new Date(Date.now()-10000),new Date(Date.now()-10000));
 await writeFile(path.join(dir,'do-not-touch.txt'),'keep');
 await pruneHttpCache(dir,{maxBytes:60,maxEntryBytes:100,maxEntries:1,maxAgeMs:86400000});
 expect((await readdir(dir)).sort()).toEqual([key(3)+'.json','do-not-touch.txt']);
});
it('serializes concurrent writes and bounds actual on-disk encoded bytes',async()=>{
 const dir=await directory(),value='x'.repeat(1024*1024);
 await Promise.all(Array.from({length:36},(_,n)=>writeHttpCache(dir,key(n),value)));
 const files=await readdir(dir),sizes=await Promise.all(files.map(f=>stat(path.join(dir,f))));
 expect(sizes.reduce((n,s)=>n+s.size,0)).toBeLessThanOrEqual(HTTP_CACHE_LIMITS.maxBytes);
 expect(files.every(f=>f.endsWith('.json'))).toBe(true);
});
it('keeps a successful fetch successful when cache storage is unavailable, without refetching',async()=>{
 const dir=await directory(),blocked=path.join(dir,'not-a-directory');await writeFile(blocked,'occupied');
 vi.spyOn(console,'warn').mockImplementation(()=>{});
 const fetcher=vi.fn().mockResolvedValue(new Response('official page',{headers:{etag:'v1'}}));
 const result=await new SourceHttp({cacheDir:blocked,fetch:fetcher,delayMs:0}).request('https://official.example/record');
 expect(new TextDecoder().decode(result.bytes)).toBe('official page');expect(result.health.state).toBe('ok');expect(fetcher).toHaveBeenCalledTimes(1);
});
it('retains conditional requests and refuses to cache oversized responses',async()=>{
 const dir=await directory();await mkdir(dir,{recursive:true});
 const fetcher=vi.fn().mockResolvedValueOnce(new Response('record',{headers:{etag:'v1'}})).mockResolvedValueOnce(new Response(null,{status:304})).mockResolvedValueOnce(new Response('x'.repeat(HTTP_CACHE_LIMITS.maxEntryBytes+1)));
 const http=new SourceHttp({cacheDir:dir,fetch:fetcher,delayMs:0});
 await http.request('https://official.example/record');expect((await http.request('https://official.example/record')).health.status).toBe(304);
 expect(new Headers(fetcher.mock.calls[1][1].headers).get('If-None-Match')).toBe('v1');
 await http.request('https://official.example/large');expect(await readdir(dir)).toHaveLength(1);
});
