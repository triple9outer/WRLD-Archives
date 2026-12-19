// Keep the original cue index so different occurrences of a chorus remain seekable.
function searchableText(value) {
  return String(value ?? '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function matchLyricLines(cues, phrase) {
  const query = searchableText(phrase);
  if (!query) return [];
  const matches = [];
  for (const [index, cue] of cues.entries()) {
    if (Number.isFinite(cue?.time) && searchableText(cue.text).includes(query)) matches.push(index);
  }
  return matches;
}

export function mountLyricLineSearch(details, { onSeek, formatTime }) {
  const input = details.querySelector('input');
  const status = details.querySelector('[role="status"]');
  const list = details.querySelector('ul');
  let cues = [];

  function render() {
    list.replaceChildren();
    const indices = matchLyricLines(cues, input.value);
    status.textContent = !input.value.trim() ? '' : indices.length
      ? indices.length + (indices.length === 1 ? ' matching line' : ' matching lines')
      : 'No matching lines in this recording.';
    const rows = document.createDocumentFragment();
    for (const index of indices) {
      const cue = cues[index];
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'secondary';
      button.type = 'button';
      button.dataset.cue = String(index);
      const time = document.createElement('span');
      time.textContent = formatTime(cue.time);
      const words = document.createElement('span');
      words.textContent = cue.text;
      button.append(time, words);
      row.append(button);
      rows.append(row);
    }
    list.append(rows);
  }

  function jump(button) {
    if (!button || !onSeek(Number(button.dataset.cue))) return;
    details.open = false;
    details.querySelector('summary').focus();
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && list.children.length === 1) {
      event.preventDefault();
      jump(list.querySelector('button'));
    }
  });
  list.addEventListener('click', event => jump(event.target.closest('button[data-cue]')));
  return {
    setCues(next) {
      cues = next;
      details.hidden = !cues.some(cue => cue.text?.trim());
      if (details.hidden) {
        details.open = false;
        input.value = '';
      }
      render();
    }
  };
}
