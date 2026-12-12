import pages from './catalog-lyric-pages-data.mjs';
export function catalogLyricPage(track) {
  if (track?.source !== 'juicewrldapi' || !Object.hasOwn(pages,track.sourceId)) return '';
  return 'https://juicewrld.io/song/' + pages[track.sourceId];
}
