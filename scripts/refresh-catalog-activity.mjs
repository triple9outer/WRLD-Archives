import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { updateSnapshot, validId, visitRecentUpdates } from './catalog-update-feed.mjs';

const labels=new Map(Object.entries({
  'song.added':'Song added','song.updated':'Song metadata updated','song.surfaced':'Recording surfaced',
  'song.released':'Song released','suggestion.approved':'Catalog correction',
  'music.added':'Key and tempo added','audio.added':'Audio listed by source','file.added':'File listed by source',
  'lyrics.added':'Lyrics listed by source','cover.added':'Cover added','snippet.added':'Snippet listed',
  'session.announced':'Studio session announced','project.added':'Project added','project.updated':'Project updated'
}));
const cleanTitle=value=>typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,250) : '';
const catalogSubjects=new Set(['song','project','snippet','cover','file']);
export async function refreshActivity(previous,options={}) {
  const entries=new Map((previous?.entries||[]).map(row=>[row.id,row]));
  const through=await visitRecentUpdates(previous,options,(event,at)=>{
    const label=labels.get(event.kind),subject=event.subject;
    if(!label || !Number.isSafeInteger(event.id) || event.id<=0 ||
      !catalogSubjects.has(subject?.type) || !validId(subject.id)) return;
    const title=cleanTitle(event.title);
    if(!title) return;
    const editionId=subject.type==='song' && event.song?.id===subject.id ? subject.id : '';
    entries.set(event.id,{id:event.id,kind:event.kind,label,title,editionId,at:new Date(at).toISOString()});
  });
  const sorted=[...entries.values()].sort((a,b)=>b.at.localeCompare(a.at)||b.id-a.id);
  return {through,entries:sorted.slice(0,40)};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await updateSnapshot(new URL('../catalog-activity.mjs',import.meta.url),refreshActivity);
}
