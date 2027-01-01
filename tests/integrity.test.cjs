const {test} = require('node:test');
const assert = require('node:assert/strict');
const {boot, KEY} = require('./helpers.cjs');
const fixture = () => ({schema:1,settings:{unit:'lb'},exercises:[{id:'e',name:'Press',measure:'reps',defaultSets:3,defaultReps:10,increment:2.5}],history:[{id:'w',date:'2026-11-01',title:'Ramp',items:[{id:'i',exerciseId:'e',sets:[{id:'s1',weight:'10.25',reps:'8',done:true},{id:'s2',weight:'20',reps:'6',done:true}]}]}],templates:[{id:'t',name:'Routine',items:[{exerciseId:'e',sets:[{weight:'30',reps:'5'}]}]}]});

test('reload preserves completed history and exact individual set recall', async () => {
  const h=boot(JSON.stringify(fixture()));await h.ready();
  assert.deepEqual(JSON.parse(h.run("JSON.stringify(createItem('e').sets.map(s=>[s.weight,s.reps,s.done]))")),[['10.25','8',false],['20','6',false]]);
  assert.equal(h.run("weightStep(exById('e'))"),2.5);
  h.run('persist()');const reopened=boot(h.data.get(KEY));await reopened.ready();
  assert.equal(reopened.run('state.history[0].items[0].sets[0].weight'),'10.25');
});

test('unreadable primary database stays untouched and can be downloaded', async () => {
  const raw='{unfinished JSON';const h=boot(raw);await h.ready();
  h.run('persist()');assert.equal(h.data.get(KEY),raw);assert.match(h.elements.view.innerHTML,/needs recovery/);
  h.run('exportRecovery()');assert.equal(h.downloads[0][1],raw);
  assert.equal(h.run('changedSinceBoot'),false);
});

test('malformed nested saved data also enters recovery instead of overwriting',async()=>{
  const d=fixture();d.history[0].items=[null];const raw=JSON.stringify(d);const h=boot(raw);await h.ready();
  h.run('persist()');assert.equal(h.data.get(KEY),raw);assert.equal(h.run('recoveryRequired'),true);
});

test('valid restore preserves previous bytes, clears stale sync intent and survives reload', async () => {
  const original=JSON.stringify(fixture());const h=boot(original);await h.ready();
  const replacement=fixture();replacement.history[0].title='Restored';replacement.sync={deletedWorkoutIds:['w'],baseline:{workouts:{w:'stale'}}};replacement.remotePlans={gym:[]};
  h.restore(replacement);
  assert.equal(h.data.get(KEY+'.beforeRestore'),original);
  const saved=JSON.parse(h.data.get(KEY));assert.equal(saved.history[0].title,'Restored');assert.equal(saved.sync,undefined);assert.equal(saved.remotePlans,undefined);
  const reopened=boot(h.data.get(KEY));await reopened.ready();assert.equal(reopened.run('state.history[0].title'),'Restored');
});

for (const failAt of [KEY+'.beforeRestore',KEY]) test('restore failure at '+failAt+' leaves current history intact', async () => {
  const original=JSON.stringify(fixture());const h=boot(original,key=>key===failAt);await h.ready();
  const replacement=fixture();replacement.history=[];h.restore(replacement);
  assert.equal(h.data.get(KEY),original);assert.equal(h.run('state.history.length'),1);assert.match(h.elements.toast.textContent,/Could not restore/);
});

test('invalid backup rejected before confirmation or storage changes',async()=>{
  const original=JSON.stringify(fixture());const h=boot(original);await h.ready();h.run("confirm=()=>{throw Error('must not confirm invalid input')}");
  const d=fixture();d.templates[0].items[0].sets=[null];h.restore(d);
  assert.equal(h.data.get(KEY),original);assert.equal(h.data.has(KEY+'.beforeRestore'),false);
});

test('cancelled restore changes neither storage nor state',async()=>{
  const original=JSON.stringify(fixture());const h=boot(original);await h.ready();h.run('confirm=()=>false');
  const d=fixture();d.history=[];h.restore(d);assert.equal(h.data.get(KEY),original);assert.equal(h.data.has(KEY+'.beforeRestore'),false);
});

test('quota failure warns and does not overwrite last durable primary copy',async()=>{
  const original=JSON.stringify(fixture());const h=boot(original,()=>true);await h.ready();h.run("state.history[0].title='Unsaved';persist()");
  assert.equal(h.data.get(KEY),original);assert.equal(h.run('storeAvailable'),false);assert.match(h.elements.toast.textContent,/Storage issue/);
});

test('unit conversion includes saved routine per-set weights',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();h.run("changeUnits('kg')");
  assert.equal(h.run('state.templates[0].items[0].sets[0].weight'),'13.61');assert.equal(h.run("weightStep(exById('e'))"),1);
});

test('cannot delete an exercise referenced by a saved routine',async()=>{
  const d=fixture();d.history=[];d.exercises[0].custom=true;const h=boot(JSON.stringify(d));await h.ready();
  const button={dataset:{action:'delete-custom',id:'e'}};h.events.click({target:{closest:s=>s==='[data-action]'?button:null}});
  assert.equal(h.run("state.exercises.filter(e=>e.id==='e').length"),1);assert.match(h.elements.toast.textContent,/routine/);
});

test('CSV formula prefixes are neutralized, including whitespace and minus',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();
  for(const v of ['=CMD()','+CMD()','-CMD()','@SUM(1)','  =CMD()','\tCMD()','\rCMD()']){h.context.value=v;assert.ok(h.run('csvCell(value)').startsWith('"\''));}
  assert.equal(h.run("csvCell('12.5')"),'"12.5"');
});

test('explicit reset works from recovery and removes the recovery slot',async()=>{
  const h=boot('broken');await h.ready();h.data.set(KEY+'.beforeRestore','old');h.run('safeReset()');
  assert.equal(h.run('recoveryRequired'),false);assert.equal(JSON.parse(h.data.get(KEY)).history.length,0);assert.equal(h.data.has(KEY+'.beforeRestore'),false);
});

test('startup recovery blocks writes until the secondary lookup completes',async()=>{
  const h=boot();assert.equal(h.run('recoveryPending'),true);
  assert.equal(h.run('persist()'),false);assert.equal(h.data.has(KEY),false);
  await h.ready();assert.equal(h.run('recoveryPending'),false);
});

test('IndexedDB abort rejects the mirror write and closes the database',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();let closed=false;
  const tx={objectStore:()=>({put(){queueMicrotask(()=>tx.onabort());}}),error:Error('Aborted')};
  h.context.fakeDB={transaction:()=>tx,close(){closed=true;}};
  h.run('openSecondaryDB=()=>Promise.resolve(fakeDB)');
  await assert.rejects(h.run('writeSecondary({schema:1})'),/Aborted/);assert.equal(closed,true);
});

for(const [field,value] of [['sync','invalid'],['remotePlans',{gym:[{name:'Broken'}]}]])test('malformed cached '+field+' enters recovery',async()=>{
  const d=fixture();d[field]=value;const raw=JSON.stringify(d);const h=boot(raw);await h.ready();
  assert.equal(h.run('recoveryRequired'),true);assert.equal(h.data.get(KEY),raw);
});

test('a second window cannot persist, restore or reset the database',async()=>{
  const original=JSON.stringify(fixture());const h=boot(original,()=>false,false);await h.ready();
  assert.equal(h.run('writerReady'),false);assert.match(h.elements.view.innerHTML,/another window/);
  assert.equal(h.run('persist()'),false);h.restore({...fixture(),history:[]});h.run('safeReset()');
  assert.equal(h.data.get(KEY),original);assert.equal(h.run('state.history.length'),1);
});

test('finishing a workout never claims durable success after quota failure',async()=>{
  const d=fixture();d.active=structuredClone(d.history[0]);d.active.id='new-workout';d.history=[];
  const h=boot(JSON.stringify(d),()=>true);await h.ready();h.run('finishWorkout()');
  assert.equal(h.run('state.history.length'),1);assert.match(h.elements.toast.textContent,/memory only/);
});

test('sharing sends a full immutable snapshot without changing stored data',async()=>{
  const original=JSON.stringify(fixture());const h=boot(original);await h.ready();let sent;
  h.context.navigator.canShare=()=>true;h.context.navigator.share=async payload=>{sent=payload;};
  await h.run('shareBackup()');const d=JSON.parse(await sent.files[0].text());
  assert.equal(d.history[0].items[0].sets[0].weight,'10.25');assert.equal(d.templates[0].name,'Routine');
  assert.equal(h.data.get(KEY),original);assert.equal(h.downloads.length,0);
});
test('unsupported file sharing downloads an attachable backup',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();await h.run('shareBackup()');
  assert.equal(h.downloads.length,1);assert.equal(JSON.parse(h.downloads[0][1]).history.length,1);assert.match(h.elements.toast.textContent,/attach it in ChatGPT/);
});
test('cancelled sharing does not trigger a surprise download',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();h.context.navigator.canShare=()=>true;h.context.navigator.share=async()=>{throw Object.assign(Error('cancel'),{name:'AbortError'});};
  await h.run('shareBackup()');assert.equal(h.downloads.length,0);
});
test('failed file sharing falls back to download',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();h.context.navigator.canShare=()=>true;h.context.navigator.share=async()=>{throw Error('unavailable');};
  await h.run('shareBackup()');assert.equal(h.downloads.length,1);
});

test('previous restore data can be recovered without modifying current workouts',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();const raw='{old raw bytes';h.data.set(KEY+'.beforeRestore',raw);
  h.run('exportPreviousBackup()');assert.equal(h.downloads[0][1],raw);assert.equal(h.run('state.history.length'),1);
});
test('unreadable secondary recovery never enables an empty overwrite',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();h.data.delete(KEY);let closed=false;
  const tx={objectStore:()=>({get(){const req={};queueMicrotask(()=>{req.result={schema:1,history:[null]};req.onsuccess();tx.oncomplete();});return req;}})};
  h.context.fakeDB={transaction:()=>tx,close(){closed=true;}};h.run('recoveryPending=true;openSecondaryDB=()=>Promise.resolve(fakeDB)');await h.ready();
  assert.equal(h.run('recoveryRequired'),true);assert.equal(h.run('persist()'),false);assert.equal(h.data.has(KEY),false);assert.equal(closed,true);
  h.run('exportRecovery()');assert.equal(JSON.parse(h.downloads[0][1]).history[0],null);
});
test('editing an older workout preserves endedAt and never hijacks recall, progress or metrics',async()=>{
  const oldW={id:'w-old',date:'2026-08-01',startedAt:'2026-08-01T12:00:00Z',endedAt:'2026-08-01T13:00:00Z',title:'Old',items:[{id:'i-old',exerciseId:'e',sets:[{id:'s-old',weight:'100',reps:'8',done:true}]}]};
  const newW={id:'w-new',date:'2026-10-15',startedAt:'2026-10-15T12:00:00Z',endedAt:'2026-10-15T13:00:00Z',title:'New',items:[{id:'i-new',exerciseId:'e',sets:[{id:'s-new',weight:'150',reps:'10',done:true}]}]};
  const d={...fixture(),history:[oldW,newW]};
  const h=boot(JSON.stringify(d));await h.ready();
  h.run("editHistory('w-old');state.active.notes='Fixed typo';finishWorkout()");
  assert.equal(h.run("state.history.find(w=>w.id==='w-old').endedAt"),'2026-08-01T13:00:00Z');
  assert.ok(h.run("state.history.find(w=>w.id==='w-old').updatedAt"));
  assert.equal(h.run('sessionsSorted()[0].id'),'w-new');
  assert.equal(h.run("createItem('e').sets[0].weight"),'150');
  assert.deepEqual(JSON.parse(h.run("JSON.stringify(pointsForExercise('e').map(p=>[p.date,p.value]))")),[['2026-08-01',100],['2026-10-15',150]]);
  assert.equal(h.run('metrics().week'),0);
  assert.equal(h.run('metrics().month'),0);
  h.run('validateBackup(state)');
});
test('quick-adjust uses per-exercise lb/kg increments and undoLastSet restores focus',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();
  h.run("startWorkout('blank');state.active.items=[createItem('e')];persist()");
  const click=dataset=>h.events.click({target:{closest:s=>s==='[data-action]'?{dataset}:null}});
  click({action:'set-weight-step',id:'e',step:'10'});
  click({action:'quick-adjust',field:'weight',delta:'1'});
  assert.equal(h.run('state.active.items[0].sets[0].weight'),'20.25');
  h.run("changeUnits('kg')");
  click({action:'set-weight-step',id:'e',step:'2.5'});
  click({action:'quick-adjust',field:'weight',delta:'1'});
  assert.equal(h.run("exById('e').increment"),10);
  assert.equal(h.run("exById('e').incrementKg"),2.5);
  assert.equal(h.run('state.active.items[0].sets[0].weight'),'11.69');
  click({action:'quick-complete'});
  assert.equal(h.run('state.active.items[0].sets[0].done'),true);
  click({action:'undo-last'});
  assert.equal(h.run('state.active.items[0].sets[0].done'),false);
  assert.equal(h.run('getFocusedSet().index'),0);
});
test('service-worker update prompt only activates when idle',async()=>{
  const h=boot(JSON.stringify(fixture()));await h.ready();
  let posted=null;
  h.context.fakeReg={waiting:{postMessage:msg=>{posted=msg;}}};
  h.run('swRegistration=fakeReg;updateWaiting=true;render()');
  assert.match(h.elements.view.innerHTML,/apply-update/);
  h.run("startWorkout('blank');render()");
  assert.doesNotMatch(h.elements.view.innerHTML,/apply-update/);
  const click=dataset=>h.events.click({target:{closest:s=>s==='[data-action]'?{dataset}:null}});
  click({action:'apply-update'});
  assert.equal(posted,null);
  h.run('state.active=null;tab="today";render()');
  click({action:'apply-update'});
  assert.equal(posted,'SKIP_WAITING');
  assert.equal(h.run('reloadingForUpdate'),true);
});
