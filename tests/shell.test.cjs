const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
function worker(corrupt=false){
  const handlers={},stored=new Map();let removed=false,fetches=0,skipped=0,failNetwork=false;
  const cache={put:async(url,res)=>stored.set(url,res),match:async url=>stored.get(url)?.clone()};
  const context={URL,Response,crypto:webcrypto,self:{registration:{scope:'https://example.test/liftlog/'},skipWaiting(){skipped++;},addEventListener:(name,fn)=>handlers[name]=fn},
    caches:{open:async()=>cache,delete:async()=>{removed=true;stored.clear();},keys:async()=>[]},
    fetch:async url=>{fetches++;if(failNetwork)throw Error('offline');const name=new URL(url).pathname.replace('/liftlog/','')||'index.html';return new Response(corrupt&&name==='app.js'?'wrong release':fs.readFileSync(name));}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),context);
  return {handlers,stored,get removed(){return removed;},get fetches(){return fetches;},get skipped(){return skipped;},setFailNetwork(v){failNetwork=v;},setCorrupt(v){corrupt=v;}};
}
test('shell installs only when every asset matches its release hash',async()=>{
  const w=worker();let installed;w.handlers.install({waitUntil:p=>installed=p});await installed;assert.equal(w.stored.size,10);
  const count=w.fetches;let result;w.handlers.fetch({request:{url:'https://example.test/liftlog/app.js',method:'GET',mode:'cors'},respondWith:p=>result=p});
  assert.equal(await (await result).text(),fs.readFileSync('app.js','utf8'));assert.equal(w.fetches,count);
});
test('mixed or interrupted release cannot leave an installable partial cache',async()=>{
  const w=worker(true);let installed;w.handlers.install({waitUntil:p=>installed=p});await assert.rejects(installed,/Incomplete LiftLog release/);assert.equal(w.removed,true);assert.equal(w.stored.size,0);
});
test('cache eviction recovers online only when SHA-256 matches and fails closed on mismatch',async()=>{
  const w=worker();let installed;w.handlers.install({waitUntil:p=>installed=p});await installed;
  const appUrl='https://example.test/liftlog/app.js';
  w.stored.delete(appUrl);
  let recovered;w.handlers.fetch({request:{url:appUrl,method:'GET',mode:'cors'},respondWith:p=>recovered=p});
  assert.equal(await (await recovered).text(),fs.readFileSync('app.js','utf8'));
  assert.equal(w.stored.has(appUrl),true);
  w.stored.delete(appUrl);w.setCorrupt(true);
  let rejected;w.handlers.fetch({request:{url:appUrl,method:'GET',mode:'cors'},respondWith:p=>rejected=p});
  assert.equal((await rejected).type,'error');
  assert.equal(w.stored.has(appUrl),false);
  w.setCorrupt(false);w.setFailNetwork(true);
  let offlineErr;w.handlers.fetch({request:{url:appUrl,method:'GET',mode:'cors'},respondWith:p=>offlineErr=p});
  assert.equal((await offlineErr).type,'error');
});
test('worker only calls skipWaiting on explicit SKIP_WAITING message and ignores Drawdown navigations',()=>{
  const w=worker();
  w.handlers.message({data:'OTHER'});assert.equal(w.skipped,0);
  w.handlers.message({data:'SKIP_WAITING'});assert.equal(w.skipped,1);
  let responded=false;
  w.handlers.fetch({request:{url:'https://example.test/liftlog/drawdown/',method:'GET',mode:'navigate'},respondWith(){responded=true;}});
  assert.equal(responded,false);
});
