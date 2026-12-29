// Real local WAV validation, synthetic DOM and silent player. No network or device access.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {compile}=require('./catalog.js'),{verifyMedia,parseLegacy,readWave}=require('./check-course.cjs');
const {createBook,parseBackup}=require('./study.js');
const {compare,startAt}=require('./hotel.js');
process.chdir(__dirname);
const source=f=>fs.readFileSync(f,'utf8');
const data={window:{}};
vm.runInNewContext(source('hotel-course.js'),data);
const hotel=compile(data.window.SpeakFlowHotelPack);
const restaurant=parseLegacy(source('course.js'));
assert.equal(hotel.id,'hotel');assert.equal(hotel.length,15);assert.equal(hotel.duration,480);
assert.equal(hotel.cues.length,45);assert.equal(hotel.scenes.map(s=>s.count).join(','),'4,6,5');
for(const cue of hotel.cues){
 assert.equal(hotel.start(cue.index,cue.round),cue.start);
 assert.equal(hotel.slot(cue.end-0.001).index,cue.index);
 assert.equal(hotel.line(cue.index).audio,'audio/hotel/'+cue.index+'.wav');
}
assert.equal(hotel.slot(128).index,4);assert.equal(hotel.slot(480).index,14);
assert.equal(hotel.search('双床房')[0].id,'floor');
assert.equal(hotel.search('elevator')[0].speaker,'guest');
const notes=createBook(hotel);
notes.mark(8,'again');
assert.throws(()=>parseBackup(notes.serialize(),restaurant));
assert.throws(()=>notes.restore(createBook(restaurant).serialize(),true));
for(const hash of ['','javascript:0','#at=-1','#at=481','#at=120x','#at=120&name=private','#at=1e2']){
 assert.equal(startAt(hash,480),0);
}
assert.equal(startAt('#at=135.5',480),135.5);assert.equal(startAt('#at=480',480),480);
for(let i=0;i<hotel.length;i++){
 const {en}=hotel.line(i);
 assert.equal(compare(en,en.toUpperCase()).ok,true);
 assert.equal(compare(en,en+' no').ok,false);
}
assert.equal(compare("That's right.","That is right!").ok,true);
assert.equal(compare("There's a twin room on the sixth floor.","There is a twin room on the 6th floor.").ok,true);
assert.equal(compare('July twelfth to July fourteenth','July 12th to July 14th').ok,true);
assert.equal(compare('two nights','2 nights').ok,true);
assert.equal(compare('two nights','-2 nights').ok,false);
assert.equal(compare('two nights','2.5 nights').ok,false);
assert.equal(compare('two nights','three nights').ok,false);
assert.equal(compare('two nights','nights two').ok,false);
assert.equal(compare('two nights','two two nights').extra[0],'two');
assert.equal(compare('not two nights','two nights').missing[0],'not');
assert.equal(compare('two nights','...'),null);
assert.equal(compare('two nights','a'.repeat(401)),null);

function events(){
 const listeners=new Map();
 return {
  addEventListener(k,fn){
   if(!listeners.has(k))listeners.set(k,new Set());
   listeners.get(k).add(fn);
  },
  removeEventListener(k,fn){listeners.get(k)?.delete(fn)},
  emit(k,arg){for(const fn of [...listeners.get(k)||[]])fn(arg)},
  count(){return [...listeners.values()].reduce((n,set)=>n+set.size,0)}
 };
}
const walk=n=>[n,...n.children.flatMap(walk)];
function node(tag){
 return {tag,children:[],style:{},value:'',content:'',attributes:{},selectedIndex:0,
  get firstElementChild(){return this.children[0]},
  get textContent(){return this.content+this.children.map(n=>n.textContent).join('')},
  set textContent(s){this.content=String(s);this.children=[]},
  set innerHTML(v){throw Error('Unexpected markup')},
  append(...nodes){this.children.push(...nodes)},
  replaceChildren(...nodes){this.children=nodes;this.content=''},
  setAttribute(k,v){this.attributes[k]=v},
  click(){if(!this.hidden&&!this.disabled)this.onclick?.()},
  querySelector(t){return walk(this).find(n=>n.tag===t)},
  focus(){this.focused=true},scrollIntoView(){},remove(){this.removed=true}
 };
}
const html=source('hotel.html');
const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(scripts,['course.js','catalog.js','hotel-course.js','study.js','hotel.js']);
function start(protocol='file:',hash=''){
 const ids={};
 for(const [,tag,id] of html.matchAll(/<([a-z0-9]+)\b[^>]*\sid="([^"]+)"/g)){
  assert.equal(ids[id],undefined);ids[id]=node(tag);
 }
 ids.speed.value='1';
 const document={...events(),createElement:node,getElementById:id=>ids[id],hidden:false};
 const heard=[],destinations=[],values=new Map([['speakflow.study.v1.restaurant.1','protected']]);
 let reads=0,now=0,tick=null;
 const page=vm.createContext({...events(),document,
  location:{protocol,hash,assign:url=>destinations.push(url)},
  localStorage:{getItem(k){reads++;return values.get(k)??null},setItem(k,v){values.set(k,v)}},
  performance:{now:()=>now},setInterval(fn){assert.equal(tick,null);tick=fn;return 1},clearInterval(){tick=null},
  Audio:class{
   constructor(url){this.src=url;heard.push(this)}
   play(){return Promise.resolve()}
   pause(){this.paused=true}
   removeAttribute(k){delete this[k]}
  }
 });
 page.window=page;
 for(const f of scripts)vm.runInContext(source(f),page,{filename:f,timeout:2500});
 assert.equal(ids.scenes.children.length,3,ids.status.textContent);
 assert.equal(reads,0);assert.equal(heard.length,0);
 const step=ms=>{now+=ms;tick?.()};
 return {page,document,ids,step,heard,destinations,values,active:()=>!!tick};
}
const a=start('file:','#at=128'),{ids:e}=a;
assert.equal(e.back.href,'index.html');assert.equal(e.counter.textContent,'5 / 15');
assert.equal(e.sceneList.children.length,6);
e.play.click();const old=a.heard.at(-1),late=old.onerror;
e.next.click();late();
assert.ok(old.paused);assert.equal(a.heard.at(-1).src,'audio/hotel/5.wav');
e.speed.value='0.8';e.speed.onchange();assert.equal(a.heard.at(-1).playbackRate,0.8);
e.captions.selectedIndex=1;e.captions.onchange();assert.equal(e.zh.textContent,'');
e.captions.selectedIndex=2;e.captions.onchange();assert.ok(!e.sceneList.textContent.includes('Actually'));
e.write.click();assert.equal(e.tools.hidden,true);assert.equal(e.guide.disabled,true);
e.draft.value='Actually we booked a room with 2 single beds';
e.dictation.onsubmit({preventDefault(){}});assert.match(e.feedback.textContent,/一致/);
e.retry.click();assert.equal(e.feedback.textContent,'');assert.equal(e.draft.value,'');
e.draft.value='Actually we booked a room with one single bed';
e.dictation.onsubmit({preventDefault(){}});assert.match(e.feedback.textContent,/two/);
e.reveal.click();assert.match(e.feedback.textContent,/两张单人床/);
e.next.click();assert.equal(e.draft.value,'');assert.equal(e.feedback.textContent,'');
e.draft.value='private input';e.write.click();
assert.equal(e.draft.value,'');assert.equal(e.tools.hidden,false);
e.scenes.children[2].click();assert.equal(e.counter.textContent,'11 / 15');
a.heard.at(-1).onerror();assert.match(e.status.textContent,/第 11 句示范音不可用/);
const [progress,library]=e.tools.children;
const click=(parent,label)=>walk(parent).find(n=>n.tag==='button'&&n.textContent===label).click();
click(progress,'再练');assert.equal(a.values.size,1);
click(progress,'启用本机进度');
const raw=a.values.get('speakflow.study.v1.hotel.1');
assert.equal(parseBackup(raw,hotel).cards[0].id,'keys');
assert.ok(!raw.includes('private input'));assert.equal(a.values.get('speakflow.study.v1.restaurant.1'),'protected');
const courses=walk(library).find(n=>n.attributes['aria-label']==='选择预览课程');
assert.equal(courses.children.length,2);
courses.value='restaurant';courses.onchange();
walk(library).find(n=>n.lineIndex===1).click();assert.equal(a.destinations[0],'index.html#at=10');
a.page.emit('pagehide',{persisted:false});assert.equal(a.page.count()+a.document.count(),0);
const b=start('http:'),{ids:h}=b;
assert.equal(h.back.href,'/');
h.guide.click();b.step(500);
b.document.hidden=true;b.document.emit('visibilitychange');assert.equal(b.active(),false);
b.step(5000);assert.equal(h.timeline.value,0.5);
b.document.hidden=false;h.reset.click();h.guide.click();
const initial=b.heard.length;
for(let step=0;step<960;step++){
 b.heard.at(-1).onended?.();b.step(500);
}
assert.equal(b.heard.length-initial+1,45);assert.equal(h.timeline.value,480);assert.equal(b.active(),false);
assert.equal(h.next.disabled,true);assert.equal(h.guide.textContent,'再学一次');
h.guide.click();assert.equal(h.timeline.value,0);
b.page.emit('pagehide',{persisted:true});assert.equal(b.active(),false);
b.page.emit('pagehide',{persisted:false});assert.equal(b.page.count()+b.document.count(),0);
console.log('PASS hotel, 3 scenes, 45 cues, dictation, independent progress, interruption and lesson switching');

if(process.argv.includes('--audio')){
 const lengths=[];
 const {warnings}=verifyMedia(hotel,file=>{
  const bytes=fs.readFileSync(file);
  lengths.push(readWave(bytes).seconds);
  const data=bytes.indexOf('data');
  assert.ok(data>=36);
  const end=data+8+bytes.readUInt32LE(data+4);
  let peak=0;
  for(let i=data+8;i+1<end;i+=2)peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)));
  assert.ok(peak>500,file+' expected audible speech');
  return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
 });
 assert.deepEqual(warnings,[]);
 assert.equal(lengths.length,15);
 console.log('PASS hotel WAV headers, peaks and cue length at 0.7x, duration range',Math.min(...lengths),Math.max(...lengths));
}
