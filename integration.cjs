const fs=require('fs'),vm=require('vm'),assert=require('assert');
process.chdir(__dirname);
const elems={};let port,audio,stops=0,turns=0;
function el(id){return elems[id]??={value:id==='gap'?'55':'1',selectedIndex:0,style:{},after(){},append(){},replaceChildren(){},addEventListener(){}}}
const ctx={window:{addEventListener(){}},document:{getElementById:el,createElement:()=>el(Math.random()),querySelector:s=>el(s),addEventListener(){}},
 MutationObserver:class{observe(){}},setInterval(){},performance,console,
 Audio:class{constructor(){audio=this}play(){return Promise.resolve()}pause(){this.paused=true}},
 AudioContext:class{constructor(){this.audioWorklet={async addModule(){}}}async resume(){}createMediaStreamSource(){return {connect(){},disconnect(){}}}close(){}},
 AudioWorkletNode:class{constructor(){this.port=port={close(){}}}disconnect(){}},
 navigator:{mediaDevices:{async getUserMedia(){return {getTracks:()=>[{stop(){stops++}}]}}}},
 fetch:async(url,o)=>{if(url==='/turn'){assert(o.body.length>4000);turns++}return {ok:true,json:async()=>({text:'Yes',reply:'Welcome',audio:'test',ms:[1,2,3,6]})}}};
for(const f of ['course.js','app.js','vad.js','live.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),ctx);
const feed=(n,v)=>{for(let j=0;j<n;j++)port.onmessage({data:Float32Array.from({length:320},(_,i)=>Math.sin(i*.1)*v)})};
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
await el('auto').onclick();assert(audio&&!audio.paused);feed(5,.1);assert(!audio.paused);feed(1,.1);assert(audio.paused);
feed(30,.1);feed(55,0);await tick();assert.equal(turns,1);assert(!audio.paused);
feed(20,.1);assert(audio.paused);feed(55,0);await tick();assert.equal(turns,2);
el('stopAI').onclick();assert.equal(stops,1);
await el('single').onclick();feed(30,.1);feed(80,0);assert.equal(turns,2);
await el('single').onclick();await tick();assert.equal(turns,3);assert.equal(stops,2);
console.log('PASS simulated audio pause, two hands-free turns, manual turn and microphone release')
})();
