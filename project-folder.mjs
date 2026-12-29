const archiveGroups = new Set(['released','leaked','other copies','studio sessions','other files','misc','unsurfaced','info only']);
const withoutNumber = name => name.replace(/^\s*\d{1,3}\s*[-.)_]\s+/, '').trim();
const withoutExtension = name => name.replace(/\.[^.]+$/, '');
const fold = value => value.normalize('NFC').toLocaleLowerCase();

// Only the project, category and files below it form the identity. Moving
// an extracted collection into another parent folder should still match it.
export function archiveFileLocation(path) {
  const parts = String(path || '').split('/').filter(Boolean);
  const group = parts.findIndex((part, i) => i > 0 && i < parts.length-1 && archiveGroups.has(part.toLowerCase()));
  if (group < 0) return null;
  const project = parts[group-1], category = parts[group], name = parts.at(-1);
  const localPath = parts.slice(group-1).join('/');
  let title = withoutNumber(withoutExtension(name));
  if (category.toLowerCase() === 'studio sessions') {
    const session = parts.slice(group+1,-1).map(withoutNumber).filter(part => !/^(?:audio files|trackouts|stems)$/i.test(part));
    title = [...new Set([...session,title])].join(' · ');
  }
  return {project, category, path:localPath, stemKey:fold(withoutExtension(localPath)), title,
    projectDirectory:parts.slice(0,group).join('/')};
}

export function archiveSidecars(files, getPath) {
  const locations = new Map(), projectDirectories = new Set(), matched = new Map();
  for (const file of files) {
    const location = archiveFileLocation(getPath(file));
    if (location) { locations.set(file,location);projectDirectories.add(location.projectDirectory); }
  }
  return {
    location:file=>locations.get(file),
    albumCover(file) {
      if (!/^cover\.(?:jpe?g|png|webp|avif)$/i.test(file.name)) return '';
      const projectDirectory = getPath(file).split('/').slice(0,-1).join('/');
      return projectDirectories.has(projectDirectory) ? projectDirectory.split('/').at(-1) : '';
    },
    record(file,track) {
      const key=locations.get(file)?.stemKey;
      if (key) matched.set(key,matched.has(key) && matched.get(key)!==track ? null : track);
    },
    lyricTrack:file=>matched.get(locations.get(file)?.stemKey) || null
  };
}

export function isArchiveMetadata(file, location, paired) {
  if (/^readme(?:\.|$)/i.test(file.name)) return true;
  if (!location || !/\.txt$/i.test(file.name)) return false;
  return !paired || /^(?:info only|unsurfaced)$/i.test(location.category);
}

export function addArchiveLocation(track, location) {
  if (!location) return;
  const paths = track.driveArchivePaths || [];
  if (!paths.includes(location.path)) track.driveArchivePaths = [...paths,location.path];
}
