import { displayEdition } from './catalog.mjs';
import { originalLrcRecordings } from './original-lrc-match.mjs';
import { readSourceLrcAttachment, setSourceLrcLink } from './source-lrc.mjs';
import { lyricLinesForTiming, parseTimedLyrics } from './lyrics-timing.mjs';

const searchText=value=>String(value).normalize('NFKD').toLowerCase().replace(/\p{M}+/gu,'').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const labels=new Map(originalLrcRecordings.map(row=>[row.id,[row.title,displayEdition(row.version),row.status].filter(Boolean).join(' · ')]));
const labelCounts=new Map();
for (const label of labels.values()) labelCounts.set(label,(labelCounts.get(label) || 0)+1);
for (const row of originalLrcRecordings) {
  const label=labels.get(row.id);
  if (labelCounts.get(label)>1) {
    const time=row.duration ? Math.floor(row.duration/60)+':'+String(row.duration%60).padStart(2,'0') : row.id;
    labels.set(row.id,label+' · '+time);
  }
}
const rows=originalLrcRecordings.map(row=>({row,search:searchText(labels.get(row.id))}));
const matchingIds=new Set(rows.map(item=>item.row.id));
export function mountOriginalLrcBrowser(readFile) {
  const dialog=document.querySelector('#originalLyricsDialog');
  const search=dialog.querySelector('input'),results=dialog.querySelector('select');
  const count=dialog.querySelector('[data-count]'),status=dialog.querySelector('[data-status]');
  const text=dialog.querySelector('pre'),fileLink=dialog.querySelector('[data-file]'),sourceLink=dialog.querySelector('[data-page]');
  let abort=null;
  function reset() {
    abort?.abort();text.textContent='';status.textContent='';
    setSourceLrcLink(fileLink,null);sourceLink.hidden=true;sourceLink.removeAttribute('href');
  }
  function filter() {
    reset();
    const words=searchText(search.value).split(' ').filter(Boolean);
    const options=document.createDocumentFragment();
    let matched=0;
    for (const {row,search:key} of rows) {
      if (!words.every(word=>key.includes(word))) continue;
      options.append(new Option(labels.get(row.id),row.id));
      matched++;
    }
    results.replaceChildren(options);results.selectedIndex=-1;
    count.textContent=matched.toLocaleString()+' of '+rows.length.toLocaleString()+' recordings';
  }
  async function read() {
    reset();
    const id=results.value;
    if (!matchingIds.has(id)) return;
    const row=originalLrcRecordings.find(entry=>entry.id===id);
    const source={page:'https://juicewrld.io/song/'+id};
    const controller=new AbortController();abort=controller;
    setSourceLrcLink(fileLink,source,row.title);
    sourceLink.href=source.page;sourceLink.hidden=false;
    status.textContent='Opening '+row.title+'…';
    try {
      const file=await readFile(id).catch(()=>null);
      const raw=file ? await file.text() : '';
      const local=raw && parseTimedLyrics(raw).length;
      const result=local ? {plain:lyricLinesForTiming(raw).join('\n'),source:'Original lyric file · saved on this device'} :
        await readSourceLrcAttachment(source,controller.signal);
      if (controller.signal.aborted) return;
      text.textContent=result?.plain || '';
      status.textContent=result?.source || 'Could not load this file. Open the source or try again when online.';
    } catch {
      if (!controller.signal.aborted) status.textContent='Could not open this recording’s lyric file.';
    }
  }
  search.addEventListener('input',filter);results.addEventListener('change',read);
  dialog.addEventListener('close',reset);
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  document.querySelector('#lyricsBrowseOriginals').onclick=()=>{
    search.value='';filter();dialog.showModal();search.focus();
  };
}
