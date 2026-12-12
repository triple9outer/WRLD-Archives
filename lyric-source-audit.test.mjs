import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {buildAudit,columns,serializeAudit} from './scripts/build-lyric-source-audit.mjs';
import {nativeLyricsKind} from './native-lyrics.mjs';
import {catalogLyricPage} from './catalog-lyric-pages.mjs';
import {seedLyricPage} from './lyric-search-links.mjs';

test('CSV quotes newlines, separators and quotes; formula-like values are literal text',()=>{
  const csv=serializeAudit([{title:'\t =HYPERLINK("x","y")',album:'line one,\nline "two"',version:'@bad'}]);
  assert.ok(csv.startsWith('\uFEFF"row_type"'));
  assert.ok(csv.includes('"\'\t =HYPERLINK(""x"",""y"")"'));
  assert.ok(csv.includes('"line one,\nline ""two"""'));
  assert.ok(csv.includes('"\'@bad"'));
});
test('unknown exact versions and search pages do not count as a match',()=>{
  const rows=buildAudit({catalog:[{id:80000000,name:'Fixture R',category:'unreleased',version_title:'V2'}],
    seeds:[{title:'Fixture R',version:'Remaster · LQ',status:'unreleased',remaster:true}],io:[{title:'Fixture R',id:'wrong',hasLyrics:true}],
    hubHtml:'<a class="archive-song" href="/songs/32/fixture-r"><span class="archive-song-main"><strong>Fixture R</strong><span>Info</span></span><span class="archive-badges"><span class="status-badge unreleased">Unreleased</span><span class="lyrics-badge">Lyrics</span>',
    seedSearch:{'Fixture R|Remaster · LQ':{rows:[]}},cache:new Map()});
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(r=>r.overall),['No verified source','No verified source']);
  assert.equal(rows[1].native_source,'');
  assert.match(rows[0].juicewrld_io_result,/could not be verified/);
  assert.match(rows[1].juicewrld_io_result,/No results/);
  assert.match(rows[1].juicehub_result,/Version-specific/);
});
test('published audit is complete by stable identity, includes every provider, and source links agree with verification',async()=>{
  const raw=await readFile(new URL('./assets/lyrics/source-audit.csv',import.meta.url),'utf8');
  // Output is RFC 4180 with every field quoted (including embedded quotes/newlines).
  const records=[...raw.trimStart().matchAll(/(?:^|\r\n)((?:"(?:[^"]|"")*"(?:,|(?=\r\n|$)))+)/g)].map(match=>
    [...match[1].matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map(field=>field[1].replaceAll('""','"')));
  assert.deepEqual(records.shift(),columns);
  const rows=records.map(fields=>{assert.equal(fields.length,columns.length);return Object.fromEntries(columns.map((k,i)=>[k,fields[i]]))});
  const catalog=rows.filter(r=>r.row_type==='Source catalog'),seed=rows.filter(r=>r.row_type==='Built-in seed');
  assert.equal(rows.length,2339);assert.equal(new Set(rows.map(r=>r.row_id)).size,rows.length);
  assert.equal(catalog.length,2270);assert.equal(seed.length,69);assert.equal(seed.filter(r=>r.status==='remaster').length,20);
  for(const r of rows){
    assert.ok(r.title);assert.ok(r.catalog_rows_with_same_title_and_version>=1);
    const native=r.native_result.startsWith('Verified');
    assert.equal(r.verified_providers.includes('JuiceWRLDAPI'),native);
    if(r.row_type==='Source catalog'){
      assert.match(r.row_id,/^\d+$/);assert.equal(r.native_source,'https://juicewrldapi.com/juicewrld/songs/'+r.row_id+'/');
      const t={source:'juicewrldapi',sourceId:r.row_id};
      assert.equal(native,!!nativeLyricsKind(t));assert.equal(r.juicewrld_io_source,catalogLyricPage(t));
    }else{
      assert.ok(r.row_id.startsWith('seed:'));assert.equal(r.native_source,'');
      const [status,title,version,album,features]=JSON.parse(decodeURIComponent(r.row_id.slice(5)));
      const take=title==='High Tide' && version==='V1.1' ? {duration:'2:03',era:'OUT',producers:'Rex Kudo'} : {};
      const page=seedLyricPage({status,title,version,album,features,remaster:r.status==='remaster',...take});
      assert.equal(r.juicewrld_io_source,page);
      if(r.overall==='Verified source')assert.ok(page,'Expose any new seed-only provider match in the reader');
    }
    for(const [field,name,host] of [['juicewrld_io','JuiceWRLD.io','juicewrld.io'],['lrclib','LRCLIB','lrclib.net'],['juicehub','JuiceHub','juicehub.info']]){
      assert.ok(r[field+'_result']);const link=r[field+'_source'];assert.equal(!!link,r.verified_providers.includes(name));
      if(link){const url=new URL(link);assert.equal(url.hostname,host);assert.ok(!url.search)}
    }
    assert.equal(r.overall==='Verified source',Boolean(r.verified_providers));
  }
});
