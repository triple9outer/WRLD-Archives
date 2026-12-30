import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const endpoint='https://juicewrld.io/api/v1/updates';
const day=86400000;
export const validId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,220}$/.test(value);

export async function visitRecentUpdates(previous,{kind='',request=fetch,now=Date.now()},visit){
  const high=previous?.through ? Date.parse(previous.through) : null;
  if(high!==null && !Number.isFinite(high)) throw Error('Invalid saved feed checkpoint');
  const floor=high===null ? now-day : high-2*day;
  const seen=new Set();
  let before='',newest=high,lastTime=Infinity;
  for(let page=0;page<100;page++){
    const url=new URL(endpoint);
    if(kind) url.searchParams.set('kind',kind);
    url.searchParams.set('limit','200');
    if(before) url.searchParams.set('before',before);
    const response=await request(url,{
      redirect:'error',
      signal:AbortSignal.timeout(30000),
      headers:{Accept:'application/json','User-Agent':'WRLDArchivesCatalog/1.0 (+https://github.com/triple9outer/WRLD-Archives)'}
    });
    if(!response.ok) throw Error('Update feed returned HTTP '+response.status);
    const body=await response.json();
    if(!Array.isArray(body?.data)||!body.meta||!Object.hasOwn(body.meta,'nextBefore')) throw Error('Invalid update feed page');
    let reached=false;
    for(const event of body.data){
      const at=Date.parse(event.at);
      if(!Number.isFinite(at)||at>now+300000||at>lastTime) throw Error('Invalid update feed chronology');
      lastTime=at;
      if(at<floor){reached=true;break;}
      if(kind && event.kind!==kind) continue;
      newest=Math.max(newest??0,at);
      visit(event,at);
    }
    const next=body.meta.nextBefore;
    if(reached||next===null||next==='') return new Date(newest??now).toISOString();
    if(typeof next!=='string'||!/^\d{1,20}\.\d{1,16}$/.test(next)||seen.has(next)||!body.data.length) throw Error('Invalid update feed cursor');
    seen.add(next);before=next;
  }
  throw Error('Feed checkpoint not reached; leaving current archive intact');
}

export async function updateSnapshot(target,refresh) {
  const old=await readFile(target,'utf8');
  const prefix='export default ';
  if(!old.startsWith(prefix)) throw Error('Invalid stored feed');
  const updated=await refresh(JSON.parse(old.slice(prefix.length).trim().replace(/;$/,'')));
  const output=prefix+JSON.stringify(updated,null,2)+';\n';
  if(output!==old){
    const temp=fileURLToPath(target)+'.tmp';
    await writeFile(temp,output);await rename(temp,target);
  }
  console.log(updated.entries.length+' entries. '+(output===old?'No changes.':'Snapshot updated.'));
}
