const clean = value => String(value || '').normalize('NFKD').toLowerCase()
  .replace(/\p{M}+/gu,'').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const numericVersion = /^(?:v(?:er(?:sion)?)?\.?\s*)(\d+(?:\.\d+)*)$/i;
const qualifier = /^(?:(?:v(?:er(?:sion)?)?\.?\s*)\d+(?:\.\d+)*|(?:feat(?:uring)?\.?|ft\.?|with)\s+.+|og|demo|solo|remaster(?:ed)?|remix|acoustic|instrumental|(?:studio|recording) session|session(?: edit)?|extended(?: edit)?|(?:official|fan) edit|open verse|hook only|unexported|tv mix|mix\s*\d+|pre[- ]?master|act\s+(?:[ivx]+|\d+)|take\s+\d+)$/i;
const versionTail = /(?:^|[\s_-])((?:v(?:er(?:sion)?)?\.?\s*)\d+(?:\.\d+)*|og|demo|remaster(?:ed)?|remix|session edit|studio session|open verse|tv mix|instrumental|acoustic|extended|solo|act\s+(?:[ivx]+|\d+))\s*$/i;

export function editionIdentity(row) {
  const tags=new Set();
  const addCredit = text => {
    for (const artist of String(text || '').split(/\s*(?:,|;|\||&|\s+x\s+|\s+and\s+)\s*/i)) {
      const credit=clean(artist.replace(/^(?:feat(?:uring)?\.?|ft\.?|with)\s+/i,''));
      if (credit && !/^(?:juice ?wrld|juice ?the ?kidd)$/.test(credit)) tags.add('feat '+credit);
    }
  };
  const add = label => {
    label=label.trim();
    if (!label) return;
    const number=numericVersion.exec(label);
    if (number) { tags.add('v'+number[1]);return; }
    if (/^(?:feat(?:uring)?\.?|ft\.?|with)\s+/i.test(label)) { addCredit(label);return; }
    tags.add(clean(label).replace(/^remastered$/,'remaster'));
  };
  let title=String(row.title || '').normalize('NFKC').replace(/\.(?:mp3|m4a|aac|wav|flac|ogg|opus|aiff?|alac|mp4|lrc|txt)$/i,'')
    .replace(/_/g,' ').replace(/^\s*\d{1,3}\s*[.)-]\s+(?=\S)/,'').trim();
  const artistPrefix=/^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (artistPrefix && /^(?:juice\s*wrld\s+(?:&|x|feat(?:uring)?\.?|ft\.?|with)\s+.+|.+\s+(?:&|x|feat(?:uring)?\.?|ft\.?)\s+juice\s*wrld)$/i.test(artistPrefix[1])) {
    addCredit(artistPrefix[1].replace(/\s+(?:feat(?:uring)?\.?|ft\.?|with)\s+/gi,' & '));
    title=artistPrefix[2];
  }
  title=title.replace(/^juice\s*wrld(?:\s+(?:feat(?:uring)?\.?|ft\.?|with)\s+(.+?))?\s*[-–—:]\s*/i,(_,credit)=>{if(credit)addCredit(credit);return ''})
    .replace(/\s*[-–—]\s*juice\s*wrld$/i,'');
  title=title.replace(/[([{]([^()[\]{}]+)[)\]}]/g,(group,inside)=>{
    if (!qualifier.test(inside.trim())) return group;
    add(inside);return ' ';
  });
  // Bare "feat." and a trailing take label are common in drive filenames.
  title=title.replace(/\s+(?:feat(?:uring)?\.?|ft\.?)\s+(.+)$/i,(_,credit)=>{addCredit(credit);return ''});
  while (true) {
    const match=versionTail.exec(title.trimEnd());
    if (!match || !title.slice(0,match.index).trim()) break;
    add(match[1]);title=title.slice(0,match.index);
  }
  let album=clean(row.album);
  const version=String(row.version || '').trim();
  const placement=/^(.+?)\s*·\s*track\s+\d+$/i.exec(version);
  if (placement) album=clean(placement[1]);
  else if (!/^(?:(?:soundcloud|promotional|lead|non-album)\s+)?single(?:$|\s*·)/i.test(version)) {
    for (const label of version.split(/\s*·\s*/)) add(label);
  }
  if (row.remaster) add('Remaster');
  if (row.features) addCredit(row.features);
  return {base:clean(title),edition:[...tags].sort().join('|'),album};
}
