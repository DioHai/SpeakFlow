const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
const events={},elements={},heard=[],timers=[],grid={inert:false};
const element=()=>({selectedIndex:0,value:'1×',append(){},replaceChildren(){},click(){this.onclick()}});
const get=id=>elements[id]??=element();
let link,disposed=false,mounted=false,syncs=0,now=0,tick;
const ctx={
 document:{hidden:false,getElementById:get,createElement:element,addEventListener:(k,f)=>events[k]=f,
  querySelector:s=>s==='.grid'?grid:{before(){mounted=true}}},
 window:{addEventListener:(k,f)=>events[k]=f,SpeakFlowStudy:{createStudy(opts){
  link=opts;return {element:{},sync(){syncs++},dispose(){disposed=true}};
 }}},
 performance:{now:()=>now},setInterval(fn){tick=fn},setTimeout:(fn,n)=>timers.push([fn,n]),clearTimeout(){},
 Audio:class{constructor(url){this.url=url;heard.push(this)}play(){return Promise.resolve()}pause(){}}
};
let picker,focus,disposedCatalog=false;
ctx.window.SpeakFlowCatalog={
 createRestaurant:()=>({
  slot(seconds){
   const index=Math.floor(seconds/300)*8+Math.floor((seconds%300)/10);
   return {index,round:0,scene:Math.floor(index/8),start:this.start(index)};
  },
  start:index=>Math.floor(index/8)*300+(index%8)*10
 }),
 createPanel({seek}){
  picker=seek;
  return {element:{},sync(t){focus=t},dispose(){disposedCatalog=true}};
 }
};
for(const file of ['course.js','app.js'])vm.runInNewContext(fs.readFileSync(file,'utf8'),ctx);
assert(mounted);
assert.equal(link.seek({seconds:-2}),false);
assert.equal(link.seek({seconds:311,speed:0.8,captions:1}),true);
assert.equal(link.readPosition().seconds,311);assert.equal(link.readPosition().speed,0.8);
assert.equal(link.readPosition().captions,1);assert.equal(syncs,0);assert.equal(heard.length,0);
get('fromLine').value='8';get('toLine').value='9';get('repeats').value='2';get('pauseMs').value='0';
get('rangePlay').click();
for(let i=0;i<4;i++)heard.at(-1).onended();
assert.equal(heard.map(a=>a.url).join(','),'audio/7.wav,audio/8.wav,audio/7.wav,audio/8.wav');
assert.equal(link.readPosition().seconds,300);
assert.equal(heard[0].playbackRate,0.8);
assert.equal(get('loop').className,'');assert(syncs>0);
get('normalSpeed').click();assert.equal(heard.at(-1).playbackRate,1);
get('fromLine').value='10';get('rangePlay').click();assert.equal(heard.length,5);
get('fromLine').value='9';get('pauseMs').value='800';get('rangePlay').click();
heard.at(-1).onended();assert.equal(timers[0][1],800);
get('stop').click();timers[0][0]();assert.equal(heard.length,6);
let keys=0;
function key(edit=false){events.keydown({key:'ArrowRight',target:{closest:()=>edit},preventDefault(){keys++}})}
key(true);assert.equal(keys,0);
grid.inert=true;key();assert.equal(keys,0);assert.equal(link.seek({seconds:42}),false);
grid.inert=false;key();assert.equal(keys,1);assert.equal(heard.at(-1).url,'audio/9.wav');
grid.inert=true;assert.equal(picker(610),false);
grid.inert=false;assert.equal(picker(610),true);
assert.equal(link.readPosition().seconds,610);assert.equal(focus,610);
assert.equal(heard.length,7);assert.equal(picker(-10),false);
assert.equal(link.readGuided(),0);
assert.equal(link.course.slot(610).index,17);
link.listen();assert.equal(heard.at(-1).url,'audio/17.wav');
get('guide').click();now=500;tick();assert.equal(link.readGuided(),500);
ctx.document.hidden=true;now=6000;tick();assert.equal(link.readGuided(),500);
ctx.document.hidden=false;now=7500;tick();assert.equal(link.readGuided(),500);
assert.equal(picker(900),true);assert.equal(link.readGuided(),500);
events.pagehide({persisted:true});assert.equal(disposed,false);
events.pagehide({persisted:false});assert.equal(disposed,true);
assert.equal(disposedCatalog,true);
console.log('PASS paused restore, range boundaries, cancellation, practice controls and focus');
