import {open,rm} from 'node:fs/promises';
import {trustedAssetURL} from './releases.mjs';

const CDN_HOSTS=new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com','github.com']);
export async function downloadAsset({asset,repo,destination,appVersion='1.4.0',onProgress=()=>{},fetchImpl=fetch,maxBytes=512*1024*1024,signal=null}) {
  if(!trustedAssetURL(asset.url,repo))throw new Error('Download is not a release from this plugin repository.');
  if(asset.size>maxBytes)throw new Error('Download exceeds the size limit.');
  if(signal?.aborted)throw Object.assign(new Error('Operation cancelled.'),{name:'AbortError',code:'ABORT_ERR'});
  let response,url=asset.url;
  const timeoutSignal=AbortSignal.timeout(5*60*1000);
  const activeSignal=AbortSignal.any(signal?[timeoutSignal,signal]:[timeoutSignal]);
  for(let redirects=0;redirects<6;redirects++){
    response=await fetchImpl(url,{redirect:'manual',signal:activeSignal,headers:{'User-Agent':`OpenVSTManager/${appVersion}`}});
    if(![301,302,303,307,308].includes(response.status))break;
    const location=response.headers.get('location');
    if(!location)throw new Error('Download redirect is missing a target location.');
    const target=new URL(location,url);
    if(target.protocol!=='https:' || target.port || target.username || target.password || !CDN_HOSTS.has(target.hostname))throw new Error('Refused an unsafe download redirect.');
    await response.body?.cancel?.().catch(()=>{});
    url=target.href;
  }
  if(!response?.ok || !response.body)throw new Error(`Download failed (${response?.status ?? 'no response'}). Try again.`);
  const length=Number(response.headers.get('content-length'));
  if(Number.isFinite(length) && length>maxBytes) {await response.body.cancel().catch(()=>{});throw new Error('Download exceeds the size limit.');}
  if(asset.size>0 && Number.isFinite(length) && length>0 && length!==asset.size){
    await response.body.cancel().catch(()=>{});
    throw new Error('Download size does not match release metadata. Try again.');
  }
  const file=await open(destination,'wx',0o600);
  let bytes=0;
  try{
    for await(const chunk of response.body){
      if(signal?.aborted)throw Object.assign(new Error('Operation cancelled.'),{name:'AbortError',code:'ABORT_ERR'});
      bytes+=chunk.length;
      if(bytes>maxBytes)throw new Error('Download exceeds the size limit.');
      await file.writeFile(chunk);
      if(asset.size>0)onProgress(Math.min(100,Math.round(bytes/asset.size*100)));
    }
    if(!bytes || (asset.size>0 && bytes!==asset.size))throw new Error('Download is incomplete. Try again.');
    onProgress(100);
  }catch(error){
    await file.close().catch(()=>{});
    await rm(destination,{force:true}).catch(()=>{});
    if(signal?.aborted)throw Object.assign(new Error('Operation cancelled.'),{name:'AbortError',code:'ABORT_ERR'});
    throw error;
  }
  await file.close();
}
