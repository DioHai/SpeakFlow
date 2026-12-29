// Node's standard library only. Uses the public lesson text and synthetic PCM.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
process.chdir(__dirname);
const {compile,findCourses}=require('./catalog.js');
const {parseLegacy,readWave,verifyMedia}=require('./check-course.cjs');
const source=fs.readFileSync('course.js','utf8');
const course=parseLegacy(source);
const pack=course.toJSON();
assert.equal(course.duration,1500);
assert.equal(course.length,40);
assert.equal(course.cues.length,120);
assert.equal(new Set(course.ids).size,40);
assert.equal(course.scenes.length,5);
assert.equal(course.ids[39],'farewell');
assert.equal(course.slot(1500).index,39);
assert.equal(course.slot(1500).start,1487.5);
assert.equal(course.slot(-1).start,0);
assert.equal(course.slot(3000).index,39);
assert.throws(()=>course.slot(Infinity));
assert.throws(()=>course.start(-1));
assert.throws(()=>course.start(40));
assert.throws(()=>course.start(1,3));
assert.throws(()=>parseLegacy(source+'\nsideEffect();'));
assert.equal(parseLegacy('\uFEFF'+source.replace(/\r?\n/g,'\r\n')).length,40);
const original=source.trim().split(/\r?\n/).slice(1).map(s=>s.replace(/^const lines = \x60/,'').split('\x60')[0].split('|'));
for(let i=0;i<40;i++){
 const line=course.line(i);
 assert.equal(line.speaker,i%2?'guest':'server');
 assert.equal(line.audio,'audio/'+i+'.wav');
 assert.equal(line.en,original[i][0]);assert.equal(line.zh,original[i][1]);
 for(let round=0;round<3;round++){
  const duration=[10,15,12.5][round],start=Math.floor(i/8)*300+[0,80,200][round]+i%8*duration;
  assert.equal(course.start(i,round),start);
  const at=course.slot(start);
  assert.equal(at.index,i);assert.equal(at.scene,Math.floor(i/8));
  assert.equal(at.start,start);assert.equal(at.round,round);
  assert.equal(course.slot(start+duration-0.001).index,i);
 }
}
for(let i=1;i<course.cues.length;i++)assert.equal(course.cues[i].start,course.cues[i-1].end);
assert.equal(course.search('I’LL').length,2);
assert.equal(course.search('ｉｃｅｄ TEA').length,1);
assert.equal(course.search('薯条 box')[0].id,'box-fries');
assert.equal(course.search('#40')[0].id,'farewell');
assert.equal(course.search('窗口xyz').length,0);
assert.equal(course.search('',{scene:'drinks',speaker:'guest'}).length,4);
assert.equal(course.search('No onions, please.',{speaker:'server'}).length,0);
const other=course.toJSON();
other.id='other';other.title='测试课';other.tags=['测试'];
other.scenes=other.scenes.slice(0,2);
other.scenes[0].lines=other.scenes[0].lines.slice(0,3);
other.scenes[1].lines=other.scenes[1].lines.slice(0,1);
other.scenes[0].lines[1].speaker='server';
other.rounds=other.rounds.slice(0,2);
other.scenes[0].lines[0].ms=[1200,2222];
const second=compile(other);
assert.equal(second.cues.length,8);assert.equal(second.length,4);
assert.equal(second.line(1).speaker,'server');
assert.equal(second.start(1),1.2);assert.equal(second.start(1,1),23.422);
assert.equal(second.start(3),53.422);assert.equal(second.duration,78.422);
assert.equal(second.slot(53.422).index,3);
assert.equal(findCourses([course,second],'测试',{maxSeconds:100})[0].id,'other');
assert.equal(findCourses([course,second],'',{tag:'点餐'}).length,1);
other.scenes[0].lines[1].en='edited';
assert.equal(second.line(1).en,course.line(1).en);
assert.equal(JSON.stringify(compile(JSON.parse(JSON.stringify(course))).toJSON()),JSON.stringify(pack));
for(const mutate of [
 p=>p.schemaVersion=2,p=>p.version=-1,p=>p.scenes[0].id='../../tmp',
 p=>p.speakers[1].id='server',p=>p.scenes[1].id=p.scenes[0].id,p=>p.rounds[0].ms=0,
 p=>p.scenes[0].lines=[],p=>p.scenes[0].lines[0].speaker='ghost',p=>p.scenes[0].lines[0].en='',
 p=>p.scenes[0].lines[0].id='window-table',p=>p.scenes[0].lines[0].audio='audio/1.wav',
 p=>p.scenes[0].lines[0].ms=[1],p=>p.scenes[0].lines[0].sha256='oops',p=>p.script='not allowed'
]){
 const broken=course.toJSON();mutate(broken);assert.throws(()=>compile(broken));
}
for(const path of ['../evil.wav','audio/../bad.wav','audio/%2e%2e/x.wav','http://example.invalid/a.wav',
 'audio\\x.wav','audio/CON.wav','audio/x.wav?query','audio/x.wav#x','audio//x.wav']){
 const broken=course.toJSON();broken.scenes[0].lines[0].audio=path;assert.throws(()=>compile(broken));
}
function wave(samples){
 const bytes=new Uint8Array(44+samples*2),v=new DataView(bytes.buffer);
 const tag=(at,value)=>[...value].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,bytes.length-8,true);tag(8,'WAVE');tag(12,'fmt ');
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);
 v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
 tag(36,'data');v.setUint32(40,samples*2,true);return bytes;
}
const bytes=wave(1600),sha256='a'.repeat(64);
assert.equal(readWave(bytes).seconds,0.1);
assert.throws(()=>readWave(bytes.subarray(0,bytes.length-1)));
assert.throws(()=>readWave(wave(0)));
const checked=verifyMedia(course,()=>({bytes,sha256}));
assert.equal(checked.course.line(0).sha256,sha256);
assert.equal(checked.warnings.length,0);
assert.equal(course.line(0).sha256,undefined);
assert.throws(()=>verifyMedia(checked.course,()=>({bytes,sha256:'b'.repeat(64)})),/SHA-256/);
assert.throws(()=>verifyMedia(course,path=>{if(path==='audio/8.wav')throw Error('missing');return {bytes,sha256}}),/第 9 句/);
assert.equal(verifyMedia(second,()=>({bytes:wave(16000),sha256})).warnings.length,1);
assert.throws(()=>verifyMedia(second,()=>({bytes:wave(22000),sha256})),/最短引导时长/);

let focused=null,blocked=true,chosen=null;
function make(tag){
 return {tag,children:[],style:{},attributes:{},value:'',textContent:'',
  get firstElementChild(){return this.children[0]},
  append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
  setAttribute(k,v){this.attributes[k]=v},focus(){focused=this},remove(){this.removed=true},
  click(){if(!this.disabled)this.onclick?.()},
  set innerHTML(v){throw Error('Text may not be interpreted as markup')}
 };
}
const ctx={window:{},document:{createElement:make}};
vm.runInNewContext(fs.readFileSync('catalog.js','utf8'),ctx);
const {createPanel}=ctx.window.SpeakFlowCatalog;
const panel=createPanel({course,courses:[course,second],seek:(time,index)=>{
 if(blocked)return false;chosen={time,index};
}});
const all=node=>[node,...node.children.flatMap(all)];
const byLabel=label=>all(panel.element).find(node=>node.attributes['aria-label']===label);
const input=byLabel('检索当前课程的字幕');
const result=()=>all(panel.element).filter(node=>node.lineIndex!=null);
const press=(key,target=input,extra={})=>panel.element.onkeydown({key,target,preventDefault(){},stopPropagation(){},...extra});
assert.equal(result().length,8);
input.value='window';input.oninput();assert.equal(result().length,1);
press('Enter');assert.equal(chosen,null);blocked=false;
press('Enter',input,{isComposing:true});assert.equal(chosen,null);
const round=byLabel('选句后进入的轮次');round.value='2';round.onchange();
press('Enter');assert.equal(chosen.time,212.5);assert.equal(chosen.index,1);
assert.equal(result()[0].attributes['aria-current'],'true');
press('Escape');press('ArrowDown');assert.equal(focused,result()[0]);
press('ArrowDown',focused);assert.equal(focused,result()[1]);
press('End',focused);assert.equal(focused,result()[7]);
press('Home',focused);press('ArrowUp',focused);assert.equal(focused,input);
panel.sync(1500);assert.ok(all(panel.element).some(n=>n.textContent.includes('25:00')));
const picker=byLabel('选择预览课程');picker.value='other';picker.onchange();
press('Enter');assert.equal(chosen.time,212.5);
assert.equal(result().length,4);
const filter=byLabel('检索课程库');
filter.value='餐厅';filter.oninput();assert.equal(result().length,8);
filter.value='不存在';filter.oninput();assert.ok(picker.hidden);
filter.value='';filter.oninput();assert.equal(picker.hidden,false);
const favorite=all(panel.element).find(node=>node.textContent==='收藏本课');
favorite.click();assert.equal(favorite.attributes['aria-pressed'],'true');
const done=all(panel.element).find(node=>node.textContent==='标记本课完成');
done.click();assert.equal(done.attributes['aria-pressed'],'true');
panel.dispose();panel.dispose();assert.ok(panel.element.removed);
console.log('PASS catalog, bilingual lesson, 120 cues, variable scenes, WAV validation, keyboard and course isolation');
