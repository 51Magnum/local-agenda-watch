import {afterEach,expect,it,vi} from 'vitest';
import {sourceRequest,BlockedSourceError} from './source-access';
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
const url='https://nampa.primegov.com/public/portal';
it('closes a transient failed response and retries Nampa within the original request budget',async()=>{
 const cancel=vi.fn(),fetcher=vi.fn().mockResolvedValueOnce({status:503,ok:false,body:{cancel}}).mockResolvedValueOnce(new Response('official PDF'));
 vi.stubGlobal('fetch',fetcher);expect(await (await sourceRequest(url,'nampa')).text()).toBe('official PDF');expect(cancel).toHaveBeenCalledOnce();expect(fetcher).toHaveBeenCalledTimes(2);
});
it('releases redirect bodies before following an allowlisted Nampa redirect',async()=>{
 const cancel=vi.fn(),fetcher=vi.fn().mockResolvedValueOnce({status:302,headers:new Headers({location:'/public/agenda'}),body:{cancel}}).mockResolvedValueOnce(new Response('agenda'));
 vi.stubGlobal('fetch',fetcher);await sourceRequest(url,'nampa');expect(cancel).toHaveBeenCalledOnce();expect(fetcher.mock.calls[1][0]).toBe('https://nampa.primegov.com/public/agenda');
});
it('does not retry a challenge or change retry behavior for Meridian',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(new Response('',{status:403}));vi.stubGlobal('fetch',fetcher);
 await expect(sourceRequest(url,'nampa')).rejects.toBeInstanceOf(BlockedSourceError);expect(fetcher).toHaveBeenCalledOnce();
 fetcher.mockReset().mockResolvedValue(new Response('',{status:503}));await expect(sourceRequest('https://apps.meridiancity.org/','meridian')).rejects.toThrow('HTTP 503');expect(fetcher).toHaveBeenCalledOnce();
});
