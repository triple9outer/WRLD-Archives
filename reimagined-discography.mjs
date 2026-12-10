// Custom fan-made album sequences live here, separately from the official catalog.
// Each project has an id, title, optional authorized artwork { src, credit }, and
// either `tracks: [{ title, version?, status? }]` or `acts: [{ title, tracks: [] }]`.
// Status is only `released` or `unreleased` when present; unknown status stays blank.
// Do not add audio URLs or infer missing titles, versions, credits, or dates here.
export const reimaginedProjects = Object.freeze([]);

export const REIMAGINED_EXPECTED_PROJECTS = 8;
export const REIMAGINED_EXPECTED_TRACKS = 150;

export function getReimaginedEntries(project) {
  if (Array.isArray(project?.acts)) {
    return project.acts.flatMap((act, actIndex) =>
      (Array.isArray(act?.tracks) ? act.tracks : []).map((track, trackIndex) => ({
        ...(typeof track === 'string' ? { title: track } : track),
        actId: String(act?.id || act?.title || `act-${actIndex + 1}`),
        actTitle: String(act?.title || `Act ${actIndex + 1}`),
        actIndex,
        trackIndex,
      })),
    );
  }
  return (Array.isArray(project?.tracks) ? project.tracks : []).map((track, trackIndex) => ({
    ...(typeof track === 'string' ? { title: track } : track),
    actId: '',
    actTitle: '',
    actIndex: 0,
    trackIndex,
  }));
}

export function validateReimaginedProjects(projects = reimaginedProjects) {
  const ids = new Set();
  const problems = [];
  let trackCount = 0;
  if (!Array.isArray(projects)) return ['Projects must be an array.'];
  for (const project of projects) {
    if (!project || typeof project !== 'object') { problems.push('A project entry is invalid.'); continue; }
    if (!String(project.id || '').trim() || ids.has(String(project.id))) problems.push('Every project needs a unique id.');
    ids.add(String(project.id || ''));
    if (!String(project.title || '').trim()) problems.push('Every project needs a title.');
    if (Array.isArray(project.acts) && Array.isArray(project.tracks)) problems.push(`${project.title || 'A project'} cannot define both acts and a flat tracklist.`);
    if (project.fanMade !== true) problems.push(`${project.title || 'A project'} must be marked fan-made.`);
    const entries = getReimaginedEntries(project);
    trackCount += entries.length;
    for (const entry of entries) {
      if (!String(entry.title || '').trim()) problems.push(`${project.title || 'A project'} has a blank track title.`);
      if (entry.status && !['released', 'unreleased'].includes(entry.status)) problems.push(`${project.title || 'A project'} has an unsupported status label.`);
    }
    if (/outsiders/i.test(`${project.id || ''} ${project.title || ''}`)) {
      if (!Array.isArray(project.acts) || project.acts.length !== 3) problems.push('The Outsiders must contain exactly three acts.');
      else if (project.acts.some(act => !String(act?.title || '').trim() || !Array.isArray(act?.tracks) || !act.tracks.length)) problems.push('Each Outsiders act needs a title and at least one track.');
    }
  }
  if (projects.length && projects.length !== REIMAGINED_EXPECTED_PROJECTS) problems.push(`Expected ${REIMAGINED_EXPECTED_PROJECTS} projects; found ${projects.length}.`);
  if (projects.length && trackCount !== REIMAGINED_EXPECTED_TRACKS) problems.push(`Expected ${REIMAGINED_EXPECTED_TRACKS} tracks; found ${trackCount}.`);
  return problems;
}
