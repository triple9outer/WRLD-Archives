const songPage = /^https:\/\/juicewrld\.io\/song\/([a-z0-9_-]+)$/i;

export async function readCommunityLyrics(page, signal) {
  const id = songPage.exec(page || '')?.[1];
  if (!id) return null;
  try {
    const url = 'https://juicewrld.io/api/v1/songs/' + encodeURIComponent(id) + '/lyrics';
    const response = await fetch(url, {signal,credentials:'omit',referrerPolicy:'no-referrer',headers:{accept:'application/json'}});
    if (!response.ok) return null;
    const {data} = await response.json();
    if (data?.song?.id !== id || data.song.url !== page) return null;
    const lines = Array.isArray(data.lines) ? data.lines.filter(line => typeof line?.text === 'string') : [];
    const plain = typeof data.plain === 'string' && data.plain.trim() ? data.plain : lines.map(line => line.text).join('\n');
    if (!plain.trim()) return null;
    const creditedPage = songPage.test(data.from?.url || '') ? data.from.url : page;
    // A tracker page can refer to another recording's lyrics. Its timestamps
    // belong to that recording, so present those words as plain text.
    const timed = data.synced && !data.from && lines.length && lines.every(line => Number.isSafeInteger(line.startMs) && line.startMs >= 0);
    const text = timed ? lines.map(line => {
      const ms = line.startMs;
      return '[' + String(Math.floor(ms / 60000)).padStart(2,'0') + ':' +
        String(Math.floor(ms / 1000) % 60).padStart(2,'0') + '.' + String(ms % 1000).padStart(3,'0') + ']' + line.text;
    }).join('\n') : plain;
    return {text, plain, page:creditedPage, readOnly:true,
      source:data.from ? 'JuiceWRLD.io lyrics · words from another release' : 'JuiceWRLD.io lyrics'};
  } catch { return null; }
}
