// Read drag items during the drop event, while the browser still grants access.
export async function filesFromDrop(transfer) {
  const entries = Array.from(transfer.items || []).filter(item => item.kind === 'file').map(item => ({
    entry: item.webkitGetAsEntry?.(), file: item.getAsFile?.()
  }));
  if (!entries.length) return Array.from(transfer.files || []);
  const files = [];
  async function walk(entry) {
    if (entry.isFile) {
      const file = await new Promise((ok, fail) => entry.file(ok,fail));
      if (entry.fullPath) Object.defineProperty(file,'relativePath',{value:entry.fullPath.replace(/^\//,'')});
      files.push(file);
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const children = await new Promise((ok, fail) => reader.readEntries(ok,fail));
        if (!children.length) break;
        for (const child of children) await walk(child);
      }
    }
  }
  for (const {entry,file} of entries) {
    if (entry) await walk(entry);
    else if (file) files.push(file);
  }
  return files;
}
