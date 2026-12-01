import {afterEach,expect,it,vi} from 'vitest';
vi.mock('@/app/api/cron/project-content/route',()=>({GET:vi.fn(async()=>Response.json({ok:true}))}));
import {GET} from '@/app/api/cron/project-content/route';
import {POST} from './route';
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
it('requires admin credentials, same origin and production before delegating a targeted retry',async()=>{
 vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('REVIEW_ADMIN_PASSWORD','password');vi.stubEnv('CRON_SECRET','cron');
 const url='https://example.com/admin/content/action?area=nampa&case=CASE&retryDeferred=1',auth='Basic '+Buffer.from('admin:password').toString('base64');
 expect((await POST(new Request(url,{method:'POST',headers:{Origin:'https://example.com'}}))).status).toBe(401);
 expect((await POST(new Request(url,{method:'POST',headers:{Authorization:auth,Origin:'https://evil.example'}}))).status).toBe(403);expect(GET).not.toHaveBeenCalled();
 expect((await POST(new Request(url,{method:'POST',headers:{Authorization:auth,Origin:'https://example.com'}}))).status).toBe(200);
 const delegated=vi.mocked(GET).mock.calls[0][0];expect(new URL(delegated.url).searchParams.get('retryDeferred')).toBe('1');expect(delegated.headers.get('Authorization')).toBe('Bearer cron');
 vi.stubEnv('VERCEL_ENV','preview');expect((await POST(new Request(url,{method:'POST',headers:{Authorization:auth,Origin:'https://example.com'}}))).status).toBe(403);expect(GET).toHaveBeenCalledOnce();
});
