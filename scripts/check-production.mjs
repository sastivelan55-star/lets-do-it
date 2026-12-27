import {setTimeout as pause} from 'node:timers/promises';
const url='https://lets-do-it-cr4w.vercel.app';
const sha=process.env.GITHUB_SHA;
if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Missing expected commit');
const fetchLive=async path=>{
  const response=await fetch(url+path,{redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!response.ok)throw Error(path.split('?')[0]+' HTTP '+response.status);
  return response;
};
// Three Vercel projects share the queue. Keep local checks short.
const deadline=Date.now()+(process.env.GITHUB_ACTIONS === 'true' ? 12 : 5)*60000;
while(true){
  try{
    const {commit}=await (await fetchLive('/revision.json?check='+Date.now())).json();
    if(commit!==sha)throw Error('Waiting for Vercel to serve this revision');
    const home=await fetchLive('/');
    if(!home.headers.get('content-security-policy') || !home.headers.get('strict-transport-security'))throw Error('Missing security headers');
    const entry=(await home.text()).match(/<script[^>]*src="(\/assets\/[^"]+\.js)"/)?.[1];
    if(!entry)throw Error('Missing application script');
    const js=await fetchLive(entry);
    await js.body?.cancel();
    if(!js.headers.get('content-type')?.includes('javascript'))throw Error('Application script unavailable');
    const health=await (await fetchLive('/api/health')).json();
    if(health.status!=='ok'||!health.integrations?.supabase?.configured)throw Error('Health/configuration degraded');
    const news=await (await fetchLive('/api/news?stream=1&since=0')).json();
    const age=Date.now()-Date.parse(news.fetchedAt);
    if(!news.scheduled||!news.articles?.length||!Number.isFinite(age)||age>1200000)throw Error('Scheduled news missing or over 20 minutes old');
    console.log('Production revision, app entry, security headers, configuration and scheduled feed verified.');
    break;
  }catch(error){
    if(Date.now()>=deadline)throw error;
    console.log('Production not ready:',error.name==='SyntaxError'?'revision unavailable':error.message);
    await pause(15000);
  }
}
