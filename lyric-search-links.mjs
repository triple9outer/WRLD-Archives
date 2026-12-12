const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';
const simplify = value => text(value).normalize('NFKC').toLowerCase().replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const seedSignature = t => JSON.stringify([t.status,t.title,t.album,t.version].map(simplify));
// Each entry is an individual, reviewed title/take in the built-in seed library.
// The search action works on any track; only reviewed seed identities receive a direct page.
const reviewedSeeds = new Map([
  ["released", "Come & Go", "Legends Never Die", "", "come-and-go-post"],
  ["released", "Girl of My Dreams", "Fighting Demons", "", "girl-of-my-dreams-post"],
  ["released", "Life's a Mess", "Legends Never Die", "", "life-s-a-mess-post"],
  ["released", "Smile", "Legends Never Die", "", "smile-post"],
  ["released", "The Bees Knees", "Death Race for Love", "", "the-bee-s-knees-drfl"],
  ["released", "Wont Let Go", "Death Race for Love", "", "won-t-let-go-drfl"],
  ["unreleased", "Another Thing to Do It", "", "", "another-thing-to-do-it-out"],
  ["unreleased", "Bel-Air", "", "", "fresh-air-out"],
  ["unreleased", "Call Me Whenever", "", "", "whatever-gbgr"],
  ["unreleased", "Lost Too Many", "", "", "problem-drfl"],
  ["unreleased", "Toxic Humans", "", "", "listen-to-this-if-you-re-lost-gbgr"],
  ["unreleased", "Underwrld", "", "", "underworld-gbgr"],
  ["unreleased", "Signs", "", "V2", "signs-out"],
  ["unreleased", "Blastoff", "", "V2", "blastoff-out"],
  ["unreleased", "Repo", "", "V1", "repo-gbgr"],
  ["released", "Bad Boy", "Non-album single", "", "bad-boy-post"],
  ["released", "Fine China", "WRLD ON DRUGS", "", "fine-china-wod"],
  ["released", "Godzilla", "Music to Be Murdered By", "", "godzilla-post"],
  ["released", "Hate Me", "Single", "", "hate-me-out"],
  ["released", "Life's a Mess II", "Single", "", "life-s-a-mess-ii-post"],
  ["released", "Suicidal (Remix)", "Single", "", "suicidal-post"],
  ["released", "Tell Me U Luv Me", "Legends Never Die", "", "tell-me-u-luv-me-post"],
  ["released", "Wandered to LA", "Fighting Demons", "", "wandered-to-l-a-post"],
  ["released", "Wasted", "Goodbye & Good Riddance", "", "wasted-gbgr"],
  ["unreleased", "High Tide", "", "V1.1", "high-tide-out"],
  ["unreleased", "High Tide", "", "", "high-tide-aff"]
].map(([status,title,album,version,id]) => [seedSignature({status,title,album,version}),id]));
export function seedLyricPage(track) {
  if (!track || track.features || track.artist || track.source || track.sourceId || track.publishedCloudId || track.remaster || track.audioStorage==='drive' || track.status==='local') return '';
  const id=reviewedSeeds.get(seedSignature(track));
  if (!id) return '';
  // The app's hand-entered High Tide pair has two distinct recordings by different producers.
  if (id==='high-tide-out' && (track.era!=='OUT' || track.duration!=='2:03' || simplify(track.producers)!=='rex kudo')) return '';
  if (id==='high-tide-aff' && (track.era!=='AFF' || track.duration!=='2:54' || simplify(track.producers)!=='cylad')) return '';
  return 'https://juicewrld.io/song/'+id;
}
export function lyricSearchLinks(track) {
  if (!text(track?.title)) return null;
  const title=text(track.title);
  const parts=[title],known=()=>(' '+simplify(parts.join(' '))+' ');
  const append=value=>{const v=text(value),k=simplify(v);if(k && !known().includes(' '+k+' '))parts.push(v);};
  append(track.version);
  if(track.remaster && !/\bremaster(?:ed)?\b/i.test(parts.join(' ')))append('Remaster');
  const artistNames=[text(track.artist),text(track.features)].filter(Boolean)
    .flatMap(names=>names.split(/\s*(?:,|;|\||\s+&\s+|\s+(?:feat(?:uring)?\.?|ft\.?)\s+)\s*/i))
    .filter(Boolean);
  if (!artistNames.length || track.status!=='local' || artistNames.some(n=>/juice\s*wrld/i.test(n))) append('Juice WRLD');
  for(const artist of artistNames) append(artist);
  const query=parts.join(' ');
  const genius=new URL('https://genius.com/search');genius.searchParams.set('q',query);
  const web=new URL('https://www.google.com/search');web.searchParams.set('q',query+' lyrics');
  return {genius:genius.href,web:web.href};
}
export function setLyricSearchLinks(track, genius, web) {
  const links=lyricSearchLinks(track);
  for(const [node,href] of [[genius,links?.genius],[web,links?.web]]) {
    if(href)node.href=href;else node.removeAttribute('href');
    node.hidden=!href;
  }
}
