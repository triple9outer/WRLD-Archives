// Choose distinct recordings without changing the library's ordering.
export function randomRound(items, count, random = Math.random) {
  const distinct = [...new Map(items.map(item => [item.id, item])).values()];
  for (let i = 0; i < Math.min(count, distinct.length); i++) {
    const j = i + Math.floor(random() * (distinct.length - i));
    [distinct[i], distinct[j]] = [distinct[j], distinct[i]];
  }
  return distinct.slice(0, count);
}

export function placeRank(round, position) {
  if (!Number.isInteger(position) || position < 0 || position >= round.slots.length ||
      round.slots[position] || round.cursor >= round.picks.length) return false;
  round.slots[position] = round.picks[round.cursor++];
  return true;
}

export function mountFanRoom({ dialog, getTracks, getStats, artwork, play, canPlay, title, closeSidebar }) {
  const byId = id => dialog.querySelector('#' + id);
  const rank = byId('fanRank'), cards = byId('fanCards'), status = byId('fanRoundStatus');
  const key = 'wrld-blind-ranking-v1';
  let round;
  function persist() { try { localStorage.setItem(key, JSON.stringify(round)); } catch {} }
  function empty(element) { element.replaceChildren(); }
  function element(type, text) { const el = document.createElement(type); el.textContent = text; return el; }
  function renderRank() {
    const tracks = new Map(getTracks().map(t => [t.id,t]));
    empty(rank);
    if (!round) { status.textContent = 'Start a round to rank five songs as they are revealed.'; return; }
    const next = tracks.get(round.picks[round.cursor]);
    status.textContent = next ? 'Choose a spot for ' + title(next) + ' (' + (round.cursor + 1) + ' of ' + round.picks.length + ')' : 'Final ranking';
    round.slots.forEach((id, i) => {
      const track = tracks.get(id);
      const button = element('button', (i + 1) + '. ' + (track ? title(track) : 'Place here'));
      button.type = 'button'; button.className = 'secondary';
      button.disabled = !!id || !next;
      button.onclick = () => { if (placeRank(round,i)) { persist(); renderRank(); } };
      rank.append(button);
    });
  }
  function renderCards() {
    empty(cards); const stats = getStats();
    const earned = getTracks().filter(t => (stats[t.id]?.plays || 0) > 0);
    byId('fanCardCount').textContent = earned.length + ' collected';
    let limit = 36;
    function draw(){
      empty(cards);
      for (const track of earned.slice(0,limit)) {
        const card=document.createElement('article');
        const art=artwork(track);
        if(art){const img=document.createElement('img');img.alt='';img.loading='lazy';img.src=art;card.append(img);}
        card.append(element('strong',title(track)),element('small',track.era || track.album || 'Juice WRLD'));
        if(canPlay(track)){const b=element('button','Play');b.type='button';b.onclick=()=>{dialog.close();play(track)};card.append(b);}
        cards.append(card);
      }
      if(earned.length>limit){const more=element('button','Show more cards');more.onclick=()=>{limit+=36;draw()};cards.append(more);}
    }
    draw();
  }
  function open(){
    closeSidebar();
    let stored; try{stored=JSON.parse(localStorage.getItem(key))}catch{}
    if (stored && Array.isArray(stored.picks) && stored.picks.length<=5 && stored.picks.length>0 &&
        Array.isArray(stored.slots) && stored.slots.length===stored.picks.length && Number.isInteger(stored.cursor) &&
        stored.cursor===stored.slots.filter(Boolean).length && stored.picks.every(id=>getTracks().some(t=>t.id===id))) round=stored;
    renderRank();renderCards();dialog.showModal();
  }
  byId('fanStart').onclick=()=>{
    const picks=randomRound(getTracks(),5).map(t=>t.id);
    if (!picks.length){status.textContent='Load the catalog before starting a round.';return;}
    round={picks,cursor:0,slots:picks.map(()=>null)};persist();renderRank();
  };
  byId('fanClose').onclick=()=>dialog.close(); return open;
}
