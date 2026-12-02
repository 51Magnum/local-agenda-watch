import {afterEach,expect,it,vi} from 'vitest';
const read=vi.hoisted(()=>vi.fn(async()=>[{id:'redacted-record'}]));
vi.mock('@/lib/project-content-diagnostics-store',()=>({readContentDiagnostics:read}));
import {GET} from './route';
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
it('requires existing admin auth, validates case scope and disables caching',async()=>{
 vi.stubEnv('REVIEW_ADMIN_PASSWORD','password');const url='https://example.com/admin/content/diagnostics?area=nampa&case=ANN-00370-2026';
 expect((await GET(new Request(url))).status).toBe(401);expect(read).not.toHaveBeenCalled();
 const headers={Authorization:'Basic '+Buffer.from('admin:password').toString('base64')};
 expect((await GET(new Request('https://example.com/admin/content/diagnostics',{headers}))).status).toBe(400);expect(read).not.toHaveBeenCalled();
 const r=await GET(new Request(url,{headers}));expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(r.headers.get('Vary')).toBe('Authorization');expect(await r.json()).toEqual({records:[{id:'redacted-record'}]});expect(read).toHaveBeenCalledWith('nampa','ANN-00370-2026');
});
