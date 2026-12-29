import { editionIdentity } from './original-lrc-match.mjs';

const numericEdition = /\bv(?:er(?:sion)?)?\.?\s*(\d+(?:\.\d+)*)\b/gi;
const editionHint = /\b(?:v(?:er(?:sion)?)?\.?\s*\d+(?:\.\d+)*|versions?|sessions?|edits?|remaster(?:ed|s)?|remix(?:es)?|mix(?:es)?|demo|instrumental|acoustic|take\s+\d+|extended|open verse|hook only|unexported|pre[- ]master|solo|og)\b/i;
const audioExtension = /\.(?:mp3|m4a|mp4|aac|wav|flac|ogg|opus|aiff?|alac)$/i;
const aliasesOf = track => [track.title, ...(Array.isArray(track.altTitles) ? track.altTitles : String(track.altTitles || '').split(','))].filter(Boolean);

function localIdentity(title, track) {
  const labels = new Set();
  // Keep named editions such as "(DJ Edit)" intact even when the catalog
  // puts the same label in its separate version field.
  const withoutGroups = title.replace(/[([{]([^()[\]{}]+)[)\]}]/g, (group, label) => {
    if (!editionHint.test(label) || /^(?:feat(?:uring)?\.?|ft\.?|with)\s/i.test(label.trim())) return group;
    const edition = editionIdentity({title: '', version: label}).edition;
    for (const part of edition.split('|').filter(Boolean)) labels.add(part);
    return ' ';
  });
  // Bare version markers can follow an unparenthesized feature credit.
  const identity = editionIdentity({...track, title: withoutGroups.replace(numericEdition, ' [v$1] ')});
  for (const label of identity.edition.split('|').filter(Boolean)) labels.add(label);
  return {base: identity.base, labels: [...labels]};
}

function matchingEdition(filename, tracks, exactCredits) {
  const requested = localIdentity(filename, {});
  if (!requested.base) return null;
  const specifiesFeatures = requested.labels.some(label => label.startsWith('feat '));
  let match = null;
  for (const track of tracks) {
    if (track.status === 'local' || track.status === 'session' || !track.title) continue;
    const canonical = localIdentity(track.title, track);
    const aliases = aliasesOf(track);
    const matches = aliases.some(alias => {
      const candidate = alias === track.title ? canonical : localIdentity(alias, track);
      if (requested.base !== candidate.base) return false;
      const labels = new Set([...canonical.labels, ...candidate.labels]);
      return requested.labels.every(label => labels.has(label))
        && [...labels].every(label => requested.labels.includes(label) || !exactCredits && !specifiesFeatures && label.startsWith('feat '));
    });
    if (!matches) continue;
    if (match) return null;
    match = track;
  }
  return match;
}

export function hasLocalAudioEdition(filename) {
  return editionHint.test(String(filename || '').replace(/_/g, ' '));
}

export function matchLocalAudioFile(filename, tracks, normalizeName, exact = false) {
  const title = String(filename || '').replace(audioExtension, '').replace(/_/g, ' ');
  if (exact || hasLocalAudioEdition(title)) return matchingEdition(title, tracks, exact);

  const name = normalizeName(filename);
  let match = null, bestScore = 0;
  for (const track of tracks) {
    if (track.status === 'local' || track.status === 'session') continue;
    const version = normalizeName(track.version);
    let score = 0;
    for (const alias of aliasesOf(track).map(normalizeName).filter(Boolean)) {
      if (version && (name === alias+' '+version || name.startsWith(alias+' '+version+' '))) score = 12;
      else if (name === alias) score = Math.max(score, 8);
      else if (name.startsWith(alias+' ')) score = Math.max(score, 4);
    }
    if (score > bestScore) { bestScore = score; match = track; }
    else if (score && score === bestScore) match = null;
  }
  return match;
}
