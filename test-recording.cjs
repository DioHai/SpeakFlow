// Run without devices, a model, or generated WAVs.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
const events={},elements={},queue=[],pending=[];
const element=()=>({selectedIndex:0,value:'1×',append(){},replaceChildren(){}});
const released=[],heard=[];
const get=id=>elements[id]??=element();
let starts=0,stops=0,created=0,elapsed=0,tick,plays=0;
const ctx={
 document:{hidden:false,getElementById:get,createElement:element,addEventListener:(k,f)=>events[k]=f},
 window:{addEventListener:(k,f)=>events[k]=f},
 performance:{now:()=>elapsed},setInterval:f=>tick=f,setTimeout:()=>1,clearTimeout(){},
 Audio:class{constructor(url){this.url=url;heard.push(this)}play(){plays++;return Promise.resolve()}pause(){}},
 navigator:{mediaDevices:{getUserMedia:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))}},
 MediaRecorder:class{
  start(){this.state='recording';starts++}
  stop(){
   this.state='inactive';
   queue.push(()=>{this.ondataavailable({data:{size:123}});this.onstop()});
  }
 },
 Blob:class{},URL:{createObjectURL(){created++;return 'blob:'+created},revokeObjectURL(url){released.push(url)}}
};
function grant(){
 const track={stop(){stops++},addEventListener(k,f){this[k]=f}};
 pending.shift().resolve({getTracks:()=>[track]});
 return track;
}
function hide(){
 ctx.document.hidden=true;events.visibilitychange();ctx.document.hidden=false;
}
for(const file of ['course.js','app.js'])vm.runInNewContext(fs.readFileSync(file,'utf8'),ctx);
(async()=>{
 get('guide').onclick();
 for(elapsed=500;elapsed<=1500000;elapsed+=500)tick();
 assert.equal(plays,120);
 assert.equal(get('guidedTime').textContent,'本页引导学习 1500 秒');
 get('reset').onclick();
 assert.equal(get('guidedTime').textContent,'本页引导学习 1500 秒');
 const late=get('record').onclick();
 hide();
 const active=get('record').onclick();
 grant();await late;
 assert.equal(stops,1);assert.equal(starts,0);assert.equal(get('record').disabled,true);
 grant();await active;assert.equal(starts,1);
 events.pagehide();assert.equal(stops,2);queue.shift()();
 assert.equal(created,0);
 const cancelled=get('record').onclick();
 get('stop').onclick();grant();await cancelled;
 assert.equal(stops,3);assert.equal(starts,1);
 const unplug=get('record').onclick();
 const track=grant();await unplug;track.ended();queue.shift()();
 assert.equal(stops,4);assert.equal(created,0);
 const denied=get('record').onclick();
 pending.shift().reject(new Error('denied'));await denied;
 assert.equal(get('play').disabled,false);
 const good=get('record').onclick();grant();await good;
 get('record').onclick();assert.equal(stops,5);queue.shift()();
 assert.equal(created,1);assert.equal(get('mine').disabled,false);
 async function record(){
  const started=get('record').onclick();grant();await started;
  get('record').onclick();queue.shift()();
 }
 await record();
 assert.equal(get('bothClips').disabled,false);
 get('bothClips').onclick();assert.equal(heard.at(-1).url,'blob:1');
 heard.at(-1).onended();assert.equal(heard.at(-1).url,'blob:2');
 await record();assert.deepEqual(released,['blob:1']);
 get('removeClips').onclick();assert.equal(get('mine').disabled,true);
 assert.deepEqual(released,['blob:1','blob:3','blob:2']);
 await record();events.pagehide({persisted:true});assert.equal(released.length,3);
 events.pagehide({persisted:false});assert.equal(released.at(-1),'blob:4');
 get('next').onclick();assert.equal(get('mine').disabled,true);
 console.log('PASS 120 cues, permission races, hide, unplug, retry and per-line recording');
})().catch(error=>{console.error(error);process.exitCode=1});
