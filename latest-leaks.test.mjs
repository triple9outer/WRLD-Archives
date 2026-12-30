import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshLatest } from './scripts/refresh-latest-leaks.mjs';
import { discoveryLeaks, leakDate, mergeReportedEditions, identifiedLeakEdition, reportedLeaks } from './latest-leaks.mjs';
import { listeningSourceById } from './listening-sources.mjs';
import { mountDiscoveryHome } from './discovery-home.mjs';

const now=Date.parse('2026-12-30T02:00:00Z');
function event(id,when,surfaced='2026-12-29') {
  return {kind:'song.surfaced',subject:{type:'song',id},at:when,song:{id,title:id,status:'leaked',versionLabel:'v2',dates:{surfaced:surfaced?{date:surfaced}:null}}};
}
const page=(data,nextBefore=null)=>({ok:true,json:async()=>({data,meta:{nextBefore}})});
test('checks only the confirmed metadata feed, pages through timestamps and keeps separate edition IDs',async()=>{
  const at='2026-12-29T21:00:00Z';
  const expected=['new-v2','new-v1'];
  const pages=[
    page([event('new-v2',at),{...event('never',at),kind:'file.added'}],'1798587600000.42'),
    page([event('new-v2',at),event('new-v1',at,null),event('backfill',at,'2026-03-01'),
      event('prior-year','2025-12-20T20:59:00Z','2025-12-20')])
  ];
  let i=0;
  const request=async(url,options)=>{
    assert.equal(url.pathname,'/api/v1/updates');assert.equal(url.searchParams.get('kind'),'song.surfaced');
    assert.equal(options.redirect,'error');assert.equal(url.searchParams.has('before'),i===1);
    return pages[i++];
  };
  const first=await refreshLatest(null,{request,now});
  assert.deepEqual(first.entries.map(r=>r.editionId).sort(),expected.sort());
  assert.equal(first.entries.find(r=>r.editionId==='new-v1').surfaced,'');
  const second=await refreshLatest(first,{request:async()=>page([event('new-v2',at)]),now});
  assert.deepEqual(second,first);
  const historical=await refreshLatest(null,{request:async()=>page([event('old','2021-01-01T00:00:00Z','2021-01-01')]),now});
  assert.equal(historical.entries.length,0);
});
test('a failed, partial or malformed refresh leaves saved state unchanged',async()=>{
  const previous={through:'2026-12-29T21:00:00.000Z',entries:[]},saved=JSON.stringify(previous);
  for(const response of [{ok:false,status:503},page([event('bad','invalid')]),page([], 'repeated')]){
    await assert.rejects(refreshLatest(previous,{request:async()=>response,now}));
    assert.equal(JSON.stringify(previous),saved);
  }
});
test('unreleased versions update independently and a new edition does not acquire audio from the feed',t=>{
  const old=[['edition-v1','Old version','','unsurfaced',100,'family','GBGR','',false,'']];
  const report={editionId:'edition-v2',title:'New version',era:'GBGR',family:'family',version:'v2',surfaced:'2026-12-29',duration:135};
  const rows=mergeReportedEditions(old,[report]);
  assert.equal(rows[0][3],'unsurfaced');assert.deepEqual(rows[1].slice(7),[undefined,false,'2026-12-29']);
  const id='test-only-reported-edition';
  assert.equal(reportedLeaks.has(id),false);
  reportedLeaks.set(id,{...report,editionId:id});
  t.after(()=>reportedLeaks.delete(id));
  assert.equal(identifiedLeakEdition({title:report.title,version:report.version}),'');
  assert.equal(identifiedLeakEdition({sourceUrl:'https://juicewrld.io/song/'+id}),id);
});
test('dates distinguish confirmed surfacing, an update timestamp and a missing date',t=>{
  const id='test-only-undated-edition';
  assert.equal(reportedLeaks.has(id),false);
  assert.deepEqual(leakDate({id}),{label:'Leak date unknown',day:''});
  reportedLeaks.set(id,{reportedAt:'2026-12-29T23:59:00Z'});
  t.after(()=>reportedLeaks.delete(id));
  assert.deepEqual(leakDate({id}),{label:'Reported',day:'2026-12-29'});
  assert.deepEqual(leakDate({id,surfaced:'2026-12-26'}),{label:'Surfaced',day:'2026-12-26'});
});
test('the home feature shows the documented date and calls only the playable edition',()=>{
  class Element {
    constructor(){this.children=[];this.attributes={};this.handlers={};}
    append(...values){this.children.push(...values);}
    prepend(el){this.children.unshift(el);}
    replaceChildren(...values){this.children=values;}
    setAttribute(k,v){this.attributes[k]=v;}
    addEventListener(k,v){this.handlers[k]=v;}
    querySelector(){return null;}
    find(predicate){if(predicate(this))return this;for(const el of this.children){const value=el?.find?.(predicate);if(value)return value;}}
  }
  const prevDoc=globalThis.document,prevWindow=globalThis.window;
  try{
    const home=new Element(),opens=[],plays=[];
    globalThis.document={getElementById:id=>id==='homeHub'?home:null,createElement:()=>new Element(),createElementNS:()=>new Element()};
    globalThis.window={addEventListener(){}};
    const first=discoveryLeaks[0].editionId;
    let audio=false;
    const ui=mountDiscoveryHome({openRecording:id=>opens.push(id),openCatalog(){},playable:id=>audio&&id===first,play:id=>plays.push(id)});
    const stamp=leakDate(listeningSourceById(first));
    const date=home.find(el=>el.className==='discovery-date').children[0];
    if(stamp.day) {
      assert.equal(date.dateTime,stamp.day);
      assert.ok(date.textContent.startsWith(stamp.label+' '));
    } else {
      assert.equal(date.textContent,'Leak date unknown');
      assert.equal(date.dateTime,undefined);
    }
    const primary=home.find(el=>el.className==='discovery-primary');
    primary.handlers.click();assert.deepEqual(opens,[]);assert.deepEqual(plays,[]);assert.equal(primary.disabled,true);
    assert.ok(home.find(el=>el.textContent==='No matching Cloud Audio'));
    audio=true;ui.refreshPlayback();primary.handlers.click();assert.deepEqual(plays,[first]);
    assert.match(primary.attributes['aria-label'],/^Play /);assert.equal(primary.disabled,false);
    audio=false;ui.refreshPlayback();primary.handlers.click();assert.deepEqual(plays,[first]);assert.equal(primary.disabled,true);
    home.find(el=>el.className==='discovery-title-action').handlers.click();assert.deepEqual(opens,[first]);
  } finally{globalThis.document=prevDoc;globalThis.window=prevWindow;}
});
