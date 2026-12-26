const fs=require('fs'),vm=require('vm'),assert=require('assert');
process.chdir(__dirname);
let tick,now=0,a,stopped=false;
const elements={},html=fs.readFileSync('index.html','utf8');
function element(){return {selectedIndex:0,value:'1×',append(){},replaceChildren(...children){this.children=children}}}
for(const [,id] of html.matchAll(/id="(.*?)"/g))elements[id]=element();
const ctx={window:{},document:{getElementById:id=>elements[id],createElement:element,addEventListener(){}},
 performance:{now:()=>now},setInterval:f=>tick=f,setTimeout,clearTimeout,Blob,URL,
 Audio:class{constructor(src){this.src=src;a=this}play(){return Promise.resolve()}pause(){}},
 navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped=true}}]})}},
 MediaRecorder:class{start(){this.state='recording'}stop(){this.ondataavailable({data:new Blob(['test'])});queueMicrotask(()=>this.onstop())}}};
vm.createContext(ctx);
const run=s=>vm.runInContext(s,ctx);
for(const f of ['course.js','app.js'])run(fs.readFileSync(f,'utf8'));
assert.equal(run('lines.length'),40);
let durations=[];
for(let i=0;i<40;i++){
 const b=fs.readFileSync('audio/'+i+'.wav'),pos=b.indexOf('data')+8;
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt32LE(pos-4),b.length-pos);
 let peak=0;for(let j=pos;j<b.length-1;j+=2)peak=Math.max(peak,Math.abs(b.readInt16LE(j)));
 assert(peak>500);durations.push((b.length-pos)/b.readUInt32LE(28));
}
console.log('duration range',Math.min(...durations),Math.max(...durations));
assert(Math.max(...durations)/0.7<10);
const e=elements;
e.guide.onclick();let count=1;
for(now=500;now<=1500000;now+=500){let old=a;tick();if(old!==a)count++}
assert.equal(count,120);assert.equal(run('time'),1500);assert(!run('run'));
e.reset.onclick();e.next.onclick();e.loop.onclick();let first=a;a.onended();assert(first!==a);assert.equal(a.src,'audio/1.wav');
e.speed.value='0.8×';e.speed.onchange();assert.equal(a.playbackRate,.8);
(async()=>{
await e.record.onclick();await e.record.onclick();assert(stopped);assert(!e.compare.disabled);
e.compare.onclick();assert.equal(a.src,'audio/1.wav');a.onended();assert(a.src.startsWith('blob:'));
e.next.onclick();assert(e.mine.disabled);e.prev.onclick();assert(!e.mine.disabled);
console.log('PASS 40 WAV, 120 cues, loop/speed, mock recording/comparison');
})();
