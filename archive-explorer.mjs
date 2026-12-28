import { mountArchiveRadio } from './archive-radio.mjs';
import { mountSurfacedTimeline } from './surfaced-timeline.mjs';
import { mountCreditsBrowser } from './credits-browser.mjs';

const views = {
  timeline: mountSurfacedTimeline,
  radio: mountArchiveRadio,
  credits: mountCreditsBrowser
};

export function mountArchiveExplorer(root, options) {
  const links = root.querySelectorAll('[data-explorer-view]');
  const panel = root.querySelector('[data-explorer-content]');
  const sections = new Map();
  let active = '';
  let scheduled = false;

  function refresh() {
    if (!active || !sections.get(active)?.refresh || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (active) sections.get(active)?.refresh?.();
    });
  }
  function navigate() {
    const [route, requested] = location.hash.slice(1).split('/');
    root.hidden = route !== 'explorer';
    if (root.hidden) { active = ''; return; }
    const next = Object.hasOwn(views, requested) ? requested : 'timeline';
    for (const link of links) {
      if (link.dataset.explorerView === next) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (!sections.has(next)) {
      const body = document.createElement('div');
      body.dataset.explorerPanel = next;
      panel.append(body);
      const settings = next === 'radio' ? {...options, getTracks: options.getRadioTracks} : options;
      sections.set(next, views[next](body, settings));
    } else if (next !== active) {
      sections.get(next)?.refresh?.();
    }
    for (const body of panel.children) body.hidden = body.dataset.explorerPanel !== next;
    if (!active) root.querySelector('h1').focus({preventScroll:true});
    if (next !== active) window.scrollTo({top:0, behavior:'instant'});
    active = next;
  }
  window.addEventListener('hashchange', navigate);
  navigate();
  return {refresh};
}
