// No real browser storage, files, microphone, server, packages or wall clock.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
process.chdir(__dirname);
const {restaurant,createBook,parseBackup,localDay}=require('./study.js');
let now=new Date(2026,11,27,12);
const clock=()=>now,next=n=>{now=new Date(now.getTime());now.setDate(now.getDate()+n)};
const today=()=>localDay(now);
const create=()=>createBook(restaurant,clock);
const book=create();
for(let i=0;i<40;i++){
 for(const [round,offset,length] of [[0,0,10],[1,80,15],[2,200,12.5]]){
  const seconds=Math.floor(i/8)*300+offset+(i%8)*length;
  const found=restaurant.locate(seconds);
  assert.equal(found.index,i);assert.equal(found.round,round);
  if(!round)assert.equal(restaurant.start(i),seconds);
 }
}
assert.equal(restaurant.locate(1500).index,39);
assert.equal(restaurant.locate(1500).round,2);
book.updatePosition({seconds:1500,speed:0.7,captions:2,transcript:'secret'});
assert.equal(book.plan().done,0);
assert.equal(book.serialize().includes('secret'),false);
book.mark(0,'add');book.mark(0,'add');book.mark(1,'add');book.mark(2,'add');
book.mark(0,'star');book.setLimit(2);
assert.equal(book.plan().queue.join(','),'0,1');
book.mark(1,'pause');assert.equal(book.plan().queue.join(','),'0,2');
book.mark(0,'later');assert.equal(book.plan().queue.join(','),'2');
book.mark(2,'again');assert.equal(book.at(2).due,today()+1);
book.mark(1,'pause');assert.equal(book.plan().queue.join(','),'1');
book.mark(1,'ok');assert.equal(book.plan().done,2);
book.mark(3,'add');assert.equal(book.plan().queue.length,0);
next(1);assert.equal(book.plan().queue.join(','),'3,0');
assert.equal(book.plan().done,0);assert.equal(book.plan().week[5].count,2);
const saved=book.serialize();
const restored=create();restored.restore(saved);
assert.equal(restored.serialize(),saved);
assert.equal(restored.position().speed,0.7);
assert.equal(restored.position().captions,2);
restored.mark(0,'remove');
restored.restore(saved,true);
assert.equal(restored.at(0).star,true);assert.equal(restored.at(0).due,null);
const merged=restored.serialize();restored.restore(saved,true);assert.equal(restored.serialize(),merged);
for(const mutate of [
 x=>x.schema++,x=>x.course='other',x=>x.version++,x=>x.unknown='raw text',
 x=>x.position.seconds=1501,x=>x.position.speed=1.75,x=>x.position.round=0,
 x=>x.limit.count=0,x=>x.cards.push(x.cards[0]),x=>x.cards[0].id='unknown',
 x=>x.cards[0].text='private',x=>x.cards[0].step=6,x=>x.cards[0].due=-1,
 x=>x.savedAt='2026-12-27',x=>x.savedAt=null,x=>x.savedAt=1e16,
 x=>x.cards[0].kind='private note',x=>x.cards[0].kind=['chunk'],
 x=>x.limit.count=41,x=>x.cards[0].at=1e16,x=>x.days[0].day=1.5,
 x=>x.days[0].ids.push('fake'),x=>x.days[0].ids.push(x.days[0].ids[0])
]){
 const invalid=JSON.parse(saved);mutate(invalid);
 assert.throws(()=>restored.restore(JSON.stringify(invalid),true));
 assert.equal(restored.serialize(),merged);
}
assert.throws(()=>parseBackup('{"oops":'));
assert.throws(()=>parseBackup(' '.repeat(262145)));
const schedule=create();
for(const gap of [1,3,7,14,30,30]){
 schedule.mark(7,'ok');schedule.mark(7,'ok');
 assert.equal(schedule.at(7).due,today()+gap);assert.equal(schedule.plan().done,1);
 if(gap>1){
  next(1);schedule.mark(7,'ok');
  assert.equal(schedule.at(7).due,today()+gap-1);next(-1);
 }
 next(gap);assert.equal(schedule.plan().queue.join(','),'7');
}
schedule.mark(7,'again');assert.equal(schedule.at(7).step,-1);
const due=schedule.at(7).due;
next(-1);schedule.mark(7,'ok');assert.equal(schedule.at(7).due,due);
for(let i=0;i<45;i++){next(1);schedule.mark(i%40,'ok')}
assert.equal(JSON.parse(schedule.serialize()).days.length,31);
const civil=(y,m,d)=>localDay({getFullYear:()=>y,getMonth:()=>m-1,getDate:()=>d});
assert.equal(civil(2024,3,1)-civil(2024,2,28),2);
assert.equal(civil(2026,3,9)-civil(2026,3,8),1);
assert.equal(civil(2027,1,1)-civil(2026,12,31),1);
const otherCourse={id:'hotel',version:1,duration:10,ids:['arrival'],start:()=>0,locate:()=>({index:0,round:0})};
const second=createBook(otherCourse,clock);second.mark(0,'ok');
assert.equal(second.preview(second.serialize()).course,'hotel');
assert.throws(()=>second.restore(saved));
restored.reset();assert.equal(restored.plan().total,0);assert.equal(restored.position().seconds,0);

const quota=create();quota.setLimit(1);
for(const value of [0,41,1.5,'2',NaN])assert.throws(()=>quota.setLimit(value));
for(const kind of ['private note','constructor',null,['grammar']])assert.throws(()=>quota.mark(1,'tag',kind));
assert.throws(()=>quota.updatePosition({seconds:'0',speed:1,captions:0}));
assert.equal(quota.plan().total,0);
quota.mark(0,'tag','grammar');quota.mark(1,'tag','chunk');
assert.equal(quota.plan().target,1);assert.equal(quota.plan().overflow,1);
quota.mark(0,'again');quota.mark(0,'again');quota.mark(0,'remove');quota.mark(0,'add');
assert.equal(quota.plan().done,1);assert.equal(quota.plan().queue.length,0);
assert.equal(quota.at(0).due,today()+1);
quota.setLimit(2);assert.equal(quota.plan().queue.join(','),'1');
quota.plan().week[6].ids.length=0;assert.equal(quota.plan().done,1);
const prior=quota.serialize();quota.mark(1,'forget');quota.restore(prior,true);
assert.equal(quota.at(1).kind,undefined);assert.equal(quota.at(1).due,null);
quota.mark(2,'ok');quota.setLimit(1);
assert.equal(quota.plan().done,2);assert.equal(quota.plan().completed,1);
assert.equal(quota.plan().target,1);assert.equal(quota.plan().overflow,0);
const instant=Date.UTC(2026,11,31,23,30);
let offset=2;
const zoneClock=()=>{
 const d=new Date(instant+offset*3600000);
 return {getFullYear:()=>d.getUTCFullYear(),getMonth:()=>d.getUTCMonth(),getDate:()=>d.getUTCDate(),getTime:()=>instant};
};
const travel=createBook(restaurant,zoneClock);
travel.setLimit(1);travel.mark(0,'ok');const originalDue=travel.at(0).due;
offset=-5;assert.equal(travel.plan().done,0);
travel.mark(0,'ok');travel.mark(1,'add');
assert.equal(travel.at(0).due,originalDue);assert.equal(travel.plan().done,1);
assert.equal(travel.plan().queue.length,0);
offset=2;assert.equal(travel.plan().done,1);assert.equal(travel.plan().week[5].count,1);
assert.equal(travel.plan().queue.length,0);

// The public lesson supplies phrase boundaries. Only word indexes enter the backup.
const {parseLegacy}=require('./check-course.cjs');
const course=parseLegacy(fs.readFileSync('course.js','utf8'));
const journal=createBook(course,clock);
journal.updatePosition({seconds:1500,speed:1,captions:0});
assert.equal(journal.history()[6].guided,0);assert.equal(journal.plan().rated,0);
journal.mark(1,'tag','grammar');
const phrase=[3,5];
journal.mark(1,'tag','chunk',phrase);phrase[0]=0;
journal.at(1).phrase[1]=0;
assert.deepEqual(journal.at(1).phrase,[3,5]);assert.equal(journal.at(1).kind,'grammar');
for(const bad of [[5,2],[0,81],['two',3],[0,0,'private'],null]){
 assert.throws(()=>journal.mark(1,'tag','chunk',bad));
}
journal.addActivity(1250,800,220);journal.addActivity(300,700,260);
journal.mark(1,'again');journal.mark(1,'again');
assert.deepEqual(journal.history()[6],{day:today(),count:1,ids:['window-table'],guided:1550,capture:1500,voiced:480});
assert.throws(()=>journal.addActivity(-1,0,0));
const firstDay=journal.serialize();
assert.equal(firstDay.includes('Do you'),false);assert.equal(firstDay.includes('private'),false);
for(const mutate of [
 d=>d.days[0].capture=3,d=>d.days[0].guided=86400001,d=>d.days[0].voiced=-5,
 d=>d.days[0].guided='12',d=>delete d.days[0].voiced,d=>d.days[0].notes='private',
 d=>d.cards[0].phrase=[2,300],d=>d.cards[0].phrase=[1,2,'private'],d=>delete d.cards[0].kind
]){
 const invalid=JSON.parse(firstDay);mutate(invalid);
 assert.throws(()=>journal.restore(JSON.stringify(invalid),true));
 assert.equal(journal.serialize(),firstDay);
}
next(1);journal.addActivity(2000,0,0);
assert.deepEqual(journal.plan().queue,[1]);journal.mark(1,'later');
assert.deepEqual(journal.plan().queue,[]);assert.equal(journal.at(1).due,today()+1);
journal.restore(firstDay,true);journal.restore(firstDay,true);
assert.equal(journal.history()[5].guided,1550);assert.equal(journal.history()[6].guided,2000);
assert.equal(journal.at(1).due,today()+1);
next(1);assert.deepEqual(journal.plan().queue,[1]);journal.mark(1,'forget');
assert.equal(journal.at(1).phrase,undefined);assert.equal(journal.at(1).kind,undefined);
assert.deepEqual(journal.plan().queue,[]);assert.equal(journal.history()[4].count,1);
for(let i=0;i<34;i++){next(1);journal.addActivity(1000,100,20)}
assert.equal(JSON.parse(journal.serialize()).days.length,31);
assert.equal(journal.history(21).length,7);

const listeners=new Map();
const events={
 addEventListener(name,fn){listeners.set(name,fn)},
 removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name)}
};
let allow=true,blocked=false,reads=0,writes=0,download='',revoked=false;
const values=new Map([['unrelated','keep']]);
const storage={
 getItem(k){reads++;return values.get(k)??null},
 setItem(k,v){if(blocked)throw Error('quota');writes++;values.set(k,v)},
 removeItem(k){values.delete(k)}
};
const element=tag=>({tag,style:{},children:[],textContent:'',
 setAttribute(k,v){this[k]=v},append(...kids){this.children.push(...kids)},
 replaceChildren(...kids){this.children=kids},remove(){this.removed=true},click(){},
 set innerHTML(v){throw Error('No markup parsing')}
});
const ctx={window:{...events,confirm:()=>allow,location:{protocol:'file:'}},
 document:{...events,hidden:false,createElement:element},
 Blob:class{constructor([data]){this.data=data}},
 URL:{createObjectURL(blob){download=blob.data;return 'blob:study'},revokeObjectURL(){revoked=true}},
 setTimeout:fn=>fn()
};
vm.runInNewContext(fs.readFileSync('study.js','utf8'),ctx);
let pos={seconds:0,speed:1,captions:0};
const view=()=>ctx.window.SpeakFlowStudy.createStudy({storage,clock,readPosition:()=>pos,
 seek(p){if(!allow)return false;pos=p;return true}});
const walk=n=>[n,...n.children.flatMap(walk)];
const click=(card,label)=>walk(card.element).find(e=>e.tag==='button'&&e.textContent===label).onclick();
const load=async(card,text)=>{
 const input=walk(card.element).find(e=>e.tag==='input');
 input.files=[{size:text.length,text:async()=>text}];await input.onchange();
};
(async()=>{
 const first=view();
 click(first,'收藏');click(first,'加入复习');
 pos={seconds:212.5,speed:1.2,captions:2,raw:'secret'};first.sync(true);
 assert.equal(reads,0);assert.equal(writes,0);
 click(first,'启用本机进度');
 const key=[...values.keys()].find(k=>k!=='unrelated');
 const snapshot=values.get(key);
 assert.equal(parseBackup(snapshot).savedAt,now.getTime());
 assert.equal(parseBackup(snapshot).position.seconds,212.5);
 assert.equal(snapshot.includes('secret'),false);
 first.dispose();pos={seconds:0,speed:1,captions:0};
 const nextView=view();
 click(nextView,'启用本机进度');
 assert.equal(pos.seconds,0);allow=false;
 click(nextView,'恢复上次进度');assert.equal(pos.seconds,0);
 allow=true;click(nextView,'恢复上次进度');assert.equal(pos.seconds,212.5);
 click(nextView,'导出备份');assert.equal(download,snapshot);assert.ok(revoked);
 await load(nextView,'{');assert.equal(values.get(key),snapshot);
 await load(nextView,saved);click(nextView,'取消');assert.equal(values.get(key),snapshot);
 await load(nextView,saved);click(nextView,'用备份替换本次');assert.equal(pos.seconds,1500);
 values.set(key,snapshot);click(nextView,'收藏');assert.equal(values.get(key),snapshot);
 click(nextView,'删除本机副本');assert.equal(values.has(key),false);
 blocked=true;click(nextView,'启用本机进度');assert.equal(values.has(key),false);
 click(nextView,'导出备份');assert.equal(parseBackup(download).position.seconds,1500);
 click(nextView,'清空本次');assert.equal(pos.seconds,0);
 blocked=false;
 click(nextView,'启用本机进度');
 pos={seconds:15.5,speed:1.5,captions:1};
 listeners.get('pagehide')();
 assert.equal(parseBackup(values.get(key)).position.seconds,15.5);
 click(nextView,'停止自动保存');
 pos={seconds:29,speed:1,captions:0};nextView.sync(true);
 assert.equal(parseBackup(values.get(key)).position.seconds,15.5);
 allow=false;click(nextView,'删除本机副本');assert.ok(values.has(key));allow=true;
 nextView.dispose();nextView.dispose();assert.equal(listeners.size,0);assert.equal(values.get('unrelated'),'keep');
 const unavailable=ctx.window.SpeakFlowStudy.createStudy({clock,storage:{getItem(){throw Error('private')}}});
 click(unavailable,'启用本机进度');click(unavailable,'收藏');click(unavailable,'导出备份');
 assert.equal(parseBackup(download).cards[0].star,true);unavailable.dispose();
 const partial=view();await load(partial,download);
 click(partial,'合并，保留较新修改');click(partial,'导出备份');
 assert.equal(parseBackup(download).cards.length,1);partial.dispose();
 pos={seconds:0,speed:1,captions:0};
 const app=view(),nodes=()=>walk(app.element);
 const select=label=>nodes().find(e=>e['aria-label']===label);
 const shown=str=>nodes().some(e=>e.textContent.includes(str));
 click(app,'启用本机进度');values.set(key,snapshot);click(app,'恢复上次进度');
 assert.equal(pos.seconds,0);assert.ok(shown('重新预览'));
 click(app,'再练');assert.equal(values.get(key),snapshot);
 const status=select('本句收录类型'),filter=select('选择复习列表'),limit=select('每日复习上限');
 status.value='private note';click(app,'确认收录并加入复习');
 assert.ok(shown('请先选择'));status.value='grammar';click(app,'确认收录并加入复习');
 assert.ok(shown('本课复习项已自评 1 句'));
 limit.value='0';limit.onchange();assert.equal(limit.value,'10');
 limit.value='1';limit.onchange();assert.ok(shown('今日计划 1 / 1'));
 pos={seconds:12,speed:1,captions:0};app.sync();
 filter.value='grammar';filter.onchange();
 nodes().find(e=>e.tag==='button'&&e.textContent.startsWith('第 1 句')).onclick();
 assert.equal(pos.seconds,0);
 click(app,'导出备份');const original=download;
 assert.equal(original.includes('private'),false);assert.equal(parseBackup(original).cards[0].kind,'grammar');
 const incoming=JSON.parse(original);
 incoming.cards[0].kind='chunk';incoming.position.seconds=1;
 await load(app,JSON.stringify(incoming));assert.ok(shown('冲突 1 句（采用副本 0 句，保留本次 1 句）'));
 const outdated=nodes().find(e=>e.textContent==='用备份替换本次');
 incoming.cards[0].at++;
 await load(app,JSON.stringify(incoming));assert.ok(shown('冲突 1 句（采用副本 1 句，保留本次 0 句）'));
 outdated.onclick();assert.equal(pos.seconds,0);
 click(app,'合并，保留较新修改');assert.ok(shown('当前第 1 句 · 下次')&&status.value==='chunk');
 await load(app,JSON.stringify(incoming));assert.ok(shown('相同 1 句，冲突 0 句'));
 click(app,'撤销收录并移出复习');assert.ok(shown('请重新打开预览'));
 click(app,'导出备份');assert.equal(parseBackup(download).cards[0].due,null);
 assert.equal(parseBackup(download).cards[0].kind,undefined);
 await load(app,saved);assert.ok(shown('未记录日期'));click(app,'取消');
 assert.equal(values.get(key),snapshot);app.dispose();
 values.delete(key);
 let guided=500,plays=0;
 pos={seconds:10,speed:1,captions:0};
 const mount=()=>ctx.window.SpeakFlowStudy.createStudy({storage,clock,course,
  readGuided:()=>guided,readPosition:()=>pos,listen:()=>plays++,
  seek(p){if(!allow)return false;pos=p;return true}});
 const initialReads=reads,initialWrites=writes;
 const study=mount(),all=()=>walk(study.element);
 const pick=name=>all().find(n=>n['aria-label']===name);
 const press=label=>click(study,label);
 const visible=label=>all().some(n=>n.textContent.includes(label));
 study.element.open=true;study.element.ontoggle();
 const memo=pick('当前句本页备注');
 memo.value='PRIVATE_TOKEN <img onerror=1>';memo.oninput();
 const type=pick('本句收录类型');
 type.value='usage';type.onchange();press('确认收录并加入复习');
 type.value='chunk';type.onchange();
 const from=pick('词块起始词'),to=pick('词块结束词');
 from.value='7';to.value='2';to.onchange();press('确认收录并加入复习');
 assert.ok(visible('请选择从前到后'));
 from.value='2';to.value='4';to.onchange();press('确认收录并加入复习');
 assert.ok(visible('Do you have'));assert.ok(visible('错句 · 搭配'));
 guided+=1200;study.sync();study.sync();
 study.sampleVoice(1500,300);study.sampleVoice(1500,300);
 study.sampleVoice(500,100);study.sampleVoice(1500,300);
 study.sampleVoice(1700,1900);study.sampleVoice(-1,0);study.sampleVoice(NaN,0);
 ctx.document.hidden=true;guided+=6000;study.sync();
 study.sampleVoice(4500,500);ctx.document.hidden=false;study.sync();
 pos={seconds:1450,speed:1,captions:0};study.sync();
 assert.equal(memo.value,'');assert.equal(reads,initialReads);assert.equal(writes,initialWrites);
 const list=pick('选择复习列表');list.value='chunk';list.onchange();
 const item=all().find(n=>n.tag==='button'&&n.textContent.includes('Do you have'));
 assert.ok(item.textContent.includes('入座与看菜单'));
 item.onclick();assert.equal(pos.seconds,10);assert.ok(memo.value.includes('PRIVATE_TOKEN'));
 allow=false;press('重听本句');assert.equal(plays,0);
 allow=true;press('重听本句');assert.equal(plays,1);
 press('再练');press('启用本机进度');press('导出备份');
 assert.equal(download,values.get(key));assert.equal(download.includes('PRIVATE_TOKEN'),false);
 const savedDay=parseBackup(download,course).days[0];
 assert.equal(savedDay.guided,1200);assert.equal(savedDay.capture,1500);assert.equal(savedDay.voiced,300);
 assert.equal(savedDay.ids.length,1);
 next(1);guided+=1800;study.sampleVoice(5500,800);
 const calendar=all().find(n=>n.tag==='details'&&n.children[0]?.textContent.includes('学习日历'));
 calendar.open=true;calendar.ontoggle();
 assert.ok(visible('这七天练习 2 天'));assert.ok(visible('引导 3 秒'));
 const yesterday=all().find(n=>n.tag==='button'&&n.textContent.includes('周')&&n.textContent.endsWith('1 句'));
 yesterday.onclick();assert.ok(visible('自评 1 句 · 引导 1 秒'));
 press('前七天');assert.ok(visible('还没有练习记录'));press('后七天');
 press('删除本句备注');assert.equal(memo.value,'');
 memo.value='PRIVATE_TOKEN';memo.oninput();study.dispose();assert.equal(memo.value,'');
 const reopened=mount();click(reopened,'启用本机进度');click(reopened,'恢复上次进度');
 reopened.sync(true);click(reopened,'导出备份');
 assert.equal(parseBackup(download,course).days[0].guided,1800);
 assert.equal(parseBackup(download,course).days[0].capture,1000);
 assert.equal(parseBackup(download,course).days[0].voiced,300);
 assert.equal(walk(reopened.element).find(n=>n.tag==='textarea').value,'');
 click(reopened,'清空本次');reopened.sync();click(reopened,'导出备份');
 assert.equal(parseBackup(download,course).days.length,0);
 reopened.dispose();assert.equal(listeners.size,0);
 console.log('PASS study, clock changes, activity, review dates, phrase sources, notes, privacy, preview and recovery');
})().catch(e=>{console.error(e);process.exitCode=1});
