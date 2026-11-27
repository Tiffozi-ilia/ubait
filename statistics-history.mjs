// Shared in-flight request only. No TTL or persistent cache; each page refresh
// obtains a new snapshot. Raw HR history never leaves the server unscoped.
export function createStatisticsHistoryReader({webhookUrl,webhookSecret,fetchImpl=fetch,timeoutMs=65000}){
 let pending=null;
 return function read(){
  if(pending)return pending;
  const request=(async()=>{
   const target=new URL(webhookUrl);
   if(target.protocol!=='https:'||target.username||target.password||!/\/reestr-story-map-v1\/?$/.test(target.pathname)||!/^[A-Za-z0-9_-]{32,256}$/.test(webhookSecret||''))throw new Error('Invalid statistics history configuration');
   target.pathname=target.pathname.replace(/\/reestr-story-map-v1\/?$/,'/reestr-statistics-history-v1');target.search='';target.hash='';
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs);
   try{
    const response=await fetchImpl(target,{headers:{Accept:'application/json','X-UBAIT-Key':webhookSecret},redirect:'error',signal:abort.signal,cache:'no-store'});
    if(!response.ok||!response.body||Number(response.headers.get('content-length'))>20*1024*1024)throw new Error('Unavailable statistics history');
    const reader=response.body.getReader(),chunks=[];let bytes=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>20*1024*1024)throw new Error('Statistics history size limit');chunks.push(Buffer.from(value));}}
    catch(e){await reader.cancel().catch(()=>{});throw e;}
    const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(result?.schema_version!==1||result.dataset!=='statistics_history'||result.source_form_id!==405691||!Array.isArray(result.salaries)||!Array.isArray(result.skills)||typeof result.salary_ready!=='boolean'||typeof result.skills_ready!=='boolean')throw new Error('Invalid statistics history');
    return result;
   }finally{clearTimeout(timer);}
  })();
  pending=request;request.finally(()=>{if(pending===request)pending=null;}).catch(()=>{});return request;
 };
}
