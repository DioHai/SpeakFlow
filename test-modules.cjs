// Run after the coach, study, restaurant and catalog patches. No active device or server.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
process.chdir(__dirname);
function events(){
 const byName=new Map();
 return {
  addEventListener(name,fn){
   if(!byName.has(name))byName.set(name,new Set());
   byName.get(name).add(fn);
  },
  removeEventListener(name,fn){byName.get(name)?.delete(fn)},
  emit(name){for(const fn of [...(byName.get(name)||[])])fn()},
  size(){return [...byName.values()].reduce((sum,set)=>sum+set.size,0)}
 };
}
function node(tag){
 return {tag,children:[],attributes:{},style:{},content:'',value:'',disabled:false,hidden:false,
  get firstElementChild(){return this.children[0]},
  get textContent(){return this.content+this.children.map(child=>child.textContent).join('')},
  set textContent(value){this.replaceChildren();this.content=String(value)},
  set innerHTML(v){throw Error('Unexpected markup')},
  setAttribute(k,v){this.attributes[k]=v},
  append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n)}},
  replaceChildren(...nodes){
   for(const n of this.children)n.parent=null;
   this.children=[];this.content='';this.append(...nodes);
  },
  remove(){
   if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);
   this.parent=null;
  },
  click(){if(!this.disabled&&!this.hidden)return this.onclick?.()},
  focus(){document.activeElement=this}
 };
}
const walk=n=>[n,...n.children.flatMap(walk)];
const find=(view,tag,label)=>{
 const hit=walk(view.element).find(n=>n.tag===tag&&(label===undefined||n.textContent===label));
 assert.ok(hit,'missing '+tag+' '+(label||''));return hit;
};
const button=(view,label)=>find(view,'button',label);
const click=(view,label)=>button(view,label).click();
const setText=(view,text)=>{
 const field=find(view,'textarea');field.value=text;field.oninput?.();
};
const document={...events(),createElement:node,hidden:false,body:node('body')};
const devices=[],media=new Map(),values=new Map([['unrelated','unchanged']]);
let writes=0,reads=0,external=0,nextUrl=0,exported='';
function forbidden(){external++;throw Error('Unexpected external action')}
const storage={
 getItem(k){reads++;return values.get(k)??null},
 setItem(k,v){writes++;values.set(k,v)},
 removeItem(k){writes++;values.delete(k)}
};
const page=vm.createContext({...events(),document,localStorage:storage,
 location:{protocol:'file:'},confirm:()=>true,fetch:forbidden,XMLHttpRequest:forbidden,
 WebSocket:forbidden,open:forbidden,navigator:{mediaDevices:{getUserMedia:forbidden}},
 speechSynthesis:{speak:forbidden},setTimeout:fn=>fn(),
 Blob:class{constructor([data],options){this.data=data;this.type=options.type}},
 URL:{
  createObjectURL(blob){
   const key='blob:local-'+(++nextUrl);media.set(key,blob);
   if(blob.type==='application/json')exported=blob.data;
   return key;
  },
  revokeObjectURL(key){assert.equal(media.delete(key),true)}
 },
 Audio:class{
  constructor(url){this.src=url;devices.push(this)}
  async play(){this.played=true}
  pause(){this.paused=true}
  removeAttribute(k){delete this[k]}
 }
});
page.window=page;
// The scripts execute in the same global scope, in the same order as the browser.
const sources=['catalog.js','restaurant.js','study.js','coach.js','course.js'];
vm.runInContext(sources.map(name=>fs.readFileSync(name,'utf8')).join('\n;\n')+
 '\n;window.lesson=window.SpeakFlowCatalog.createRestaurant(scenes,lines);',page,{timeout:5000});
const {lesson,SpeakFlowCatalog:catalog,SpeakFlowRestaurant:restaurant,SpeakFlowStudy:study,SpeakFlowCoach:coach}=page;
assert.equal(lesson.duration,1500);assert.equal(lesson.cues.length,120);
assert.equal(lesson.ids.join(','),study.restaurant.ids.join(','));
for(const cue of lesson.cues){
 const ref=study.restaurant.locate(cue.start);
 assert.equal(cue.index,ref.index);assert.equal(cue.round,ref.round);
}
const clock=()=>new Date(2026,11,27,12);
function mount(){
 let position={seconds:0,speed:1,captions:0},blocked=false,seeks=0;
 const readPosition=()=>({...position});
 const cards=new Set();
 let library,progress;
 function seekPosition(p){
  if(blocked)return false;
  seeks++;
  const before=lesson.slot(position.seconds).scene;
  position={seconds:p.seconds,speed:p.speed,captions:p.captions};
  if(lesson.slot(position.seconds).scene!==before){
   for(const card of cards)card.dispose();
   cards.clear();
  }
  library.sync(position.seconds);progress.sync();
  return true;
 }
 library=catalog.createPanel({course:lesson,seek:seconds=>seekPosition({...position,seconds})});
 progress=study.createStudy({course:lesson,clock,readPosition,seek:seekPosition});
 const task=restaurant.createPanel();
 for(const view of [library,progress,task]){
  document.body.append(view.element);view.element.open=true;view.element.ontoggle?.();
 }
 function add(text){
  const card=coach.createReview(text,new Int16Array([1,-2,3]),{beforePlay:()=>!blocked});
  document.body.append(card.element);cards.add(card);
  task.offer(text);return card;
 }
 function choose(number,round){
  const input=walk(library.element).find(n=>n.attributes['aria-label']==='检索当前课程的字幕');
  input.value='#'+number;input.oninput();
  const phase=walk(library.element).find(n=>n.attributes['aria-label']==='选句后进入的轮次');
  phase.value=String(round);phase.onchange();
  const item=walk(library.element).find(n=>n.lineIndex===number-1);
  assert.ok(item);item.click();return item;
 }
 function unmount(){
  for(const card of cards)card.dispose();
  cards.clear();
  for(const view of [library,progress,task])view.dispose();
 }
 return {library,progress,task,choose,add,readPosition,unmount,getSeeks:()=>seeks,
  block:value=>{blocked=value},jump:seekPosition};
}
(async()=>{
 const one=mount();
 const {progress,task}=one,consent=find(task,'input'),draft=find(task,'textarea');
 const key='speakflow.study.v1.'+lesson.id+'.'+lesson.version;
 const total=()=>task.recap().bill.cents;
 assert.equal(document.body.children.length,3);
 one.choose(2,2);assert.equal(one.readPosition().seconds,212.5);
 click(progress,'收藏');click(progress,'再练');click(progress,'会了');
 click(progress,'暂停复习');click(progress,'恢复复习');
 assert.ok(progress.element.textContent.includes('今日已自评 1 句'));
 const first=one.add('Two burger.');
 assert.equal(draft.value,'');
 first.setMode('after');assert.equal(first.getReview().issues.length,0);
 first.setFinished();assert.equal(first.getReview().issues[0].suggestion,'Two burgers.');
 click(first,'忽略本句建议');assert.equal(first.getReview().issues.length,0);
 click(first,'恢复本句建议');assert.equal(first.getReview().issues.length,1);
 one.block(true);one.choose(17,1);await click(first,'回听原音');
 assert.equal(one.readPosition().seconds,212.5);
 assert.equal(devices.length,0);assert.equal(media.size,0);
 one.block(false);
 consent.checked=true;
 const second=one.add('Could I get a iced tea?');
 assert.equal(consent.checked,false);assert.equal(task.offer(second.getReview().original),false);
 assert.equal(draft.value,second.getReview().original);
 setText(second,'A lemonade for my friend.');click(second,'按修正稿复查');
 assert.equal(second.getReview().edited,true);
 assert.equal(draft.value,'Could I get a iced tea?');
 assert.equal(total(),0);click(task,'重说');assert.equal(draft.value,'');
 consent.checked=true;assert.equal(task.offer(second.getReview().current),true);
 click(task,'核对英文');assert.equal(total(),0);
 const confirm=button(task,'确认这一步');
 confirm.click();confirm.onclick();assert.equal(total(),350);
 assert.equal(task.snapshot().items[0].owner,'friend');
 assert.equal(task.offer(second.getReview().current),false);
 await click(first,'回听原音');assert.equal(media.size,1);
 await click(second,'回听原音');
 assert.ok(devices[0].paused);assert.equal(media.size,1);
 assert.equal([...media.values()][0].data.byteLength,50);
 document.hidden=true;document.emit('visibilitychange');
 assert.equal(media.size,0);assert.ok(devices[1].paused);
 document.hidden=false;document.emit('visibilitychange');
 await click(second,'回听原音');
 const deadHit=one.choose(17,1);
 assert.equal(one.readPosition().seconds,680);
 assert.equal(first.getReview(),null);assert.equal(second.getReview(),null);
 assert.equal(media.size,0);assert.ok(devices[2].paused);
 assert.equal(total(),350);assert.equal(document.body.children.length,3);
 consent.checked=true;one.add("I'll take the grilled chicken.");
 click(task,'核对英文');assert.equal(total(),350);
 setText(task,'Could you repeat that?');click(task,'核对回答');assert.equal(total(),350);
 setText(task,'Both please.');click(task,'核对回答');assert.equal(total(),350);
 setText(task,'Salad, please.');click(task,'核对回答');assert.equal(total(),350);
 click(task,'确认这一步');assert.equal(total(),1600);
 assert.equal(task.snapshot().items[1].side,'salad');
 click(task,'撤回上一步');assert.equal(total(),350);
 consent.checked=true;task.element.open=false;task.element.ontoggle();
 task.element.open=true;task.element.ontoggle();
 assert.equal(task.offer('A soup.'),false);
 assert.equal(reads+writes,0);
 click(progress,'启用本机进度');assert.ok(values.has(key));
 one.jump({seconds:1500,speed:0.8,captions:2});
 assert.equal(lesson.slot(1500).index,39);
 assert.equal(lesson.slot(1500).round,2);
 assert.ok(progress.element.textContent.includes('当前第 40 句'));
 one.jump({seconds:1488,speed:0.8,captions:2});
 consent.checked=true;
 const last=one.add('test-private@example.invalid');
 assert.equal(draft.value,'');assert.equal(consent.checked,false);
 setText(last,'private correction');click(last,'按修正稿复查');
 await click(last,'回听原音');assert.equal(media.size,1);
 page.emit('pagehide');assert.equal(media.size,0);
 assert.ok(devices[3].paused);
 click(progress,'导出备份');assert.equal(media.size,0);
 assert.equal(exported,values.get(key));
 for(const word of ['private','blob:','lemonade','burger.','transcript','audio','salad','iced tea','chicken.']){
  assert.equal(exported.toLowerCase().includes(word),false,word);
 }
 const record=study.parseBackup(exported,lesson);
 assert.equal(record.position.seconds,1488);assert.equal(record.position.line,'farewell');
 assert.equal(record.cards.length,1);assert.equal(record.cards[0].id,'window-table');
 assert.equal(record.cards[0].star,true);assert.equal(record.cards[0].grade,'ok');
 assert.equal(record.days[0].ids.length,1);
 const deadStar=button(progress,'收藏'),deadSave=button(progress,'停止自动保存');
 one.unmount();one.unmount();
 assert.equal(document.body.children.length,0);assert.equal(total(),0);
 assert.equal(last.getReview(),null);assert.equal(task.offer('A soup.'),false);
 assert.equal(document.size()+page.size(),0);
 const before=reads+writes;
 const two=mount();assert.equal(reads+writes,before);
 assert.equal(two.readPosition().seconds,0);assert.equal(two.task.recap().bill.cents,0);
 click(two.progress,'启用本机进度');assert.equal(two.readPosition().seconds,0);
 two.block(true);click(two.progress,'恢复上次进度');
 assert.equal(two.readPosition().seconds,0);assert.equal(values.get(key),exported);
 two.block(false);click(two.progress,'恢复上次进度');
 const restored=two.readPosition();
 assert.equal(restored.seconds,1488);assert.equal(restored.captions,2);assert.equal(restored.speed,0.8);
 two.choose(2,0);assert.equal(button(two.progress,'取消收藏').attributes['aria-pressed'],'true');
 click(two.progress,'删除本机副本');assert.equal(values.has(key),false);
 const n=one.getSeeks(),w=writes,r=reads;
 deadStar.click();deadSave.click();deadHit.click();
 assert.equal([reads-r,writes-w,one.getSeeks()-n,values.has(key)].join(','),'0,0,0,false','disposed controls');
 let resolve;
 const file=find(two.progress,'input');
 file.files=[{size:exported.length,text:()=>new Promise(yes=>{resolve=yes})}];
 const loading=file.onchange();
 two.unmount();resolve(exported);await loading;
 assert.equal(document.body.children.length,0);assert.equal(document.size()+page.size(),0);
 assert.equal(values.size,1);assert.equal(values.get('unrelated'),'unchanged');
 assert.equal(media.size,0);assert.equal(external,0);
 console.log('PASS joint lesson, seek, retry, privacy, restore, cleanup and stale events');
})().catch(error=>{console.error(error);process.exitCode=1});
