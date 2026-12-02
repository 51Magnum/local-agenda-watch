import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({query:vi.fn(async()=>({rows:[]})),pool:vi.fn()}));
vi.mock('./database-pool',()=>({Pool:class {constructor(){h.pool();}query=h.query;}}));
import {saveContentDiagnostic,readContentDiagnostics} from './project-content-diagnostics-store';
beforeEach(()=>{vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('LAW_READ_ONLY','false');vi.stubEnv('DATABASE_URL','postgres://test');vi.clearAllMocks();});
afterEach(()=>vi.unstubAllEnvs());
it('redacts before database writes and applies retention separately from public project content',async()=>{
 await saveContentDiagnostic({areaId:'nampa',caseId:'CASE',model:'gpt-4.1-mini',document:{id:'doc',hash:'hash',url:'https://official.example/record'},pages:[{page:1,text:'Jane Doe 123 Main St jane@example.com 208-555-1234 proposes 151 lots.',method:'native'}],response:{explanation:{value:'Jane Doe proposes 151 lots.',quote:'151 lots.',page:1,confidence:.9}},checks:{explanation:['low-confidence']}});
 const queries=JSON.stringify(h.query.mock.calls);for(const value of ['Jane','Doe','123 Main','jane@example.com','555-1234'])expect(queries).not.toContain(value);
 expect(queries).toContain('law_content_diagnostics');expect(queries).not.toContain('law_project_content');expect(queries).toContain('OFFSET 5');
});
it('does not write or read production diagnostics in previews and blocks writes in read-only mode',async()=>{
 vi.stubEnv('VERCEL_ENV','preview');expect(await readContentDiagnostics('nampa','CASE')).toEqual([]);expect(h.query).not.toHaveBeenCalled();
 await expect(saveContentDiagnostic({} as never)).rejects.toThrow('disabled');expect(h.query).not.toHaveBeenCalled();
 vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('LAW_READ_ONLY','true');await expect(saveContentDiagnostic({} as never)).rejects.toThrow('disabled');
});
