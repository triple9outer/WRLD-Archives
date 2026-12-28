import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const firstPage='https://juicewrld.io/api/v1/songs?limit=200';
const output=fileURLToPath(new URL('../listening-sources-data.mjs',import.meta.url));
const cacheFile=join(tmpdir(),'wrld-archives-listening-pages.json');

async function replaceFile(path,body) {
  const draft=path+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(draft,body);
    await rename(draft,path);
  } finally {await rm(draft,{force:true});}
}

async function cachedPages() {
  let cache={};
  try {cache=JSON.parse(await readFile(cacheFile,'utf8'));} catch (error) {if (error.code!=='ENOENT') throw error;}
  let nextRequest=0;
  return async address=>{
    const saved=cache[address];
    if (saved?.expires>Date.now()) return saved.body;
    const headers={accept:'application/json'};
    if (saved?.etag) headers['if-none-match']=saved.etag;
    for (let attempt=0;attempt<4;attempt++) {
      await wait(Math.max(0,nextRequest-Date.now()));
      nextRequest=Date.now()+650;
      const response=await fetch(address,{headers,signal:AbortSignal.timeout(30000),redirect:'error'});
      if (response.status===429 || response.status>=500) {
        const after=Number(response.headers.get('retry-after')) || 2**(attempt+1);
        nextRequest=Date.now()+Math.max(1,after)*1000;
        await response.body?.cancel();
        continue;
      }
      if (!response.ok && !(response.status===304 && saved?.body)) throw Error('Song metadata returned HTTP '+response.status);
      const body=response.status===304 ? saved.body : await response.json();
      const lifetime=/\bmax-age=(\d+)/i.exec(response.headers.get('cache-control') || '');
      cache[address]={etag:response.headers.get('etag') || saved?.etag || '',expires:Date.now()+Number(lifetime?.[1] || 300)*1000,body};
      await replaceFile(cacheFile,JSON.stringify(cache));
      return body;
    }
    throw Error('Song metadata did not respond after retries.');
  };
}

export async function collectListeningRows(getPage) {
  const seen=new Set(), rows=[];
  let address=firstPage,total;
  while (address) {
    const url=new URL(address);
    if (url.origin!=='https://juicewrld.io' || url.pathname!=='/api/v1/songs' ||
        Array.from(url.searchParams.keys()).some(key=>!['limit','offset'].includes(key)) || url.searchParams.get('limit')!=='200' ||
        Number(url.searchParams.get('offset') || 0)!==seen.size) throw Error('Unexpected catalog page URL.');
    const {data,meta}=await getPage(address);
    if (total===undefined) total=meta?.total;
    if (!Number.isSafeInteger(total) || total<1 || meta?.total!==total || meta.offset!==seen.size ||
        !Array.isArray(data) || !data.length) throw Error('Incomplete or changing catalog page.');
    for (const song of data) {
      if (!/^[a-z0-9_-]+$/.test(song.id || '') || seen.has(song.id) || !song.title?.trim() ||
          typeof song.hasAudio!=='boolean' || !['released','leaked','unsurfaced','session','misc'].includes(song.status) || song.url!=='https://juicewrld.io/song/'+song.id)
        throw Error('Invalid catalog entry, edition ID or page URL.');
      seen.add(song.id);
      const date = song.dates?.surfaced?.date;
      const surfaced = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : '';
      // Store only an artwork asset ID. The website's media endpoints are not part of the catalog.
      const art = /^https:\/\/juicewrld\.io\/art\/([a-f0-9]{40}\.(?:jpe?g|png|webp))$/i.exec(song.cover || '')?.[1] || '';
      rows.push([song.id,song.title,song.versionLabel || '',song.status,song.duration?.seconds ?? null,
        song.family || '',song.era || '',song.project || '',song.hasAudio,surfaced,art]);
    }
    address=meta.next;
  }
  if (seen.size!==total || !rows.some(row=>row[3]==='released') || !rows.some(row=>row[3]==='leaked'))
    throw Error('Incomplete catalog; previous listening snapshot kept.');
  return rows.sort((a,b)=>a[0]<b[0] ? -1 : 1);
}

async function refresh() {
  const rows=await collectListeningRows(await cachedPages());
  const body='// JuiceWRLD.io public catalog metadata. Source: '+firstPage+'\n'+
    '// ID, title, version, status, duration (seconds), family, era, project source audio availability, surfaced date and cover asset.\n'+
    'export default [\n'+rows.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n];\n';
  await replaceFile(output,body);
  console.log('Refreshed '+rows.length+' public catalog entries.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  await refresh();
}
