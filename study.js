// Structured learning state only. Never store a transcript, raw prompt, clip or URL.
(function(root){
 'use strict';
 const DAY=86400000,DELAYS=[1,3,7,14,30],MAX_BYTES=262144;
 const labels=new Map([['grammar','错句 · 语法'],['usage','错句 · 搭配'],['intent','错句 · 任务遗漏'],['chunk','词块']]);
 const durations=['guided','capture','voiced'];
 function words(course,index){
  return course.line?.(index).en.trim().split(/\s+/)||[];
 }
 function validPhrase(value,course,index){
  const length=words(course,index).length||1024;
  return Array.isArray(value)&&value.length===2&&numeric(value[0],0,length-1)&&numeric(value[1],value[0],length-1);
 }
 // IDs are independent of display text and stay with the sentence if edited.
 const restaurant={
  id:'restaurant',version:1,duration:1500,
  ids:('party-size window-table this-way request-menu specials recommend popular take-look '+
   'offer-drink water-first water-type still-water another-drink tea-lemonade offer-sugar little-ice '+
   'ready order-chicken sides salad friend-choice cheeseburger doneness well-done '+
   'offer-sauce dressing-side changes no-onions offer-soup soup-price soup-extra skip-soup '+
   'experience box-fries dessert request-check bill-split pay-card tap-card farewell').split(' '),
  locate(seconds){
   const scene=Math.min(4,Math.floor(seconds/300)),local=seconds-scene*300;
   const round=local<80?0:local<200?1:2;
   const index=scene*8+Math.min(7,Math.floor((local-[0,80,200][round])/[10,15,12.5][round]));
   return {index,round};
  },
  start(index){return Math.floor(index/8)*300+(index%8)*10}
 };
 // Count local calendar dates, not elapsed blocks of 24 hours across DST changes.
 function localDay(date=new Date()){
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/DAY;
 }
 function dayLabel(n){return new Date(n*DAY).toISOString().slice(0,10)}
 function requireValid(ok){
  if(!ok)throw Error('进度格式无效，或课程及版本不匹配。');
 }
 const numeric=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
 const stamp=n=>numeric(n,0,100000*DAY);
 const tick=(now,before)=>Math.min(100000*DAY,Math.max(now,before+1));
 const day=n=>numeric(n,0,100000);
 const clone=value=>JSON.parse(JSON.stringify(value));
 function exact(obj,fields){
  const keys=fields.split(' ');
  requireValid(obj&&typeof obj==='object'&&!Array.isArray(obj)&&
   Object.keys(obj).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(obj,k)));
 }
 function position(course,raw,at){
  requireValid(Number.isFinite(raw.seconds));
  const seconds=Math.round(raw.seconds*1000)/1000;
  const {speed,captions}=raw;
  requireValid(Number.isFinite(seconds)&&seconds>=0&&seconds<=course.duration&&
   [0.7,0.8,1,1.2,1.5].includes(speed)&&numeric(captions,0,2)&&stamp(at));
  const {index,round}=course.locate(seconds);
  requireValid(numeric(index,0,course.ids.length-1)&&numeric(round,0,100));
  return {line:course.ids[index],round,seconds,speed,captions,at};
 }
 function empty(course){
  return {schema:1,course:course.id,version:course.version,
   position:position(course,{seconds:0,speed:1,captions:0},0),
   limit:{count:Math.min(10,course.ids.length),at:0},cards:[],days:[]};
 }
 function blank(id){
  return {id,star:false,due:null,paused:false,step:-1,grade:null,last:null,at:0};
 }
 function parseBackup(source,course=restaurant){
  requireValid(typeof source==='string'&&source.length<=MAX_BYTES);
  const data=JSON.parse(source);
  exact(data,'schema course version position limit cards days'+(data?.savedAt===undefined?'':' savedAt'));
  requireValid(data.savedAt===undefined||stamp(data.savedAt));
  requireValid(data.schema===1&&data.course===course.id&&data.version===course.version);
  const p=data.position;
  exact(p,'line round seconds speed captions at');
  const expected=position(course,p,p.at);
  requireValid(expected.line===p.line&&expected.round===p.round&&expected.seconds===p.seconds);
  exact(data.limit,'count at');
  requireValid(numeric(data.limit.count,1,Math.min(100,course.ids.length))&&stamp(data.limit.at));
  const ids=new Set(course.ids),used=new Set();
  requireValid(Array.isArray(data.cards)&&data.cards.length<=ids.size);
  for(const card of data.cards){
   exact(card,'id star due paused step grade last at'+(card?.kind===undefined?'':' kind')+
    (card?.phrase===undefined?'':' phrase'));
   requireValid(card.kind===undefined||labels.has(card.kind));
   requireValid(card.phrase===undefined||card.kind&&ids.has(card.id)&&validPhrase(card.phrase,course,course.ids.indexOf(card.id)));
   requireValid(ids.has(card.id)&&!used.has(card.id)&&stamp(card.at)&&
    typeof card.star==='boolean'&&typeof card.paused==='boolean'&&
    (card.due===null||day(card.due))&&numeric(card.step,-1,DELAYS.length-1));
   requireValid(card.due!==null||(!card.paused&&card.grade===null));
   requireValid(card.grade===null?card.step===-1&&card.last===null:
    day(card.last)&&card.last<=100000-30&&card.due>card.last&&
    ((card.grade==='ok'&&card.step>=0)||(card.grade==='again'&&card.step===-1)));
   used.add(card.id);
  }
  requireValid(Array.isArray(data.days)&&data.days.length<=31);
  const dates=new Set();
  for(const item of data.days){
   exact(item,'day ids'+(item?.guided===undefined?'':' guided capture voiced'));
   if(item.guided!==undefined){
    requireValid(durations.every(k=>numeric(item[k],0,DAY))&&item.voiced<=item.capture);
   }
   requireValid(day(item.day)&&!dates.has(item.day)&&Array.isArray(item.ids)&&item.ids.length<=ids.size&&
    item.ids.every(id=>ids.has(id))&&new Set(item.ids).size===item.ids.length);
   dates.add(item.day);
  }
  return data;
 }
 function calendar(entries){
  const groups=new Map();
  for(const item of entries){
   if(!groups.has(item.day))groups.set(item.day,{day:item.day,ids:new Set()});
   const group=groups.get(item.day);
   for(const id of item.ids)group.ids.add(id);
   // Backup copies can overlap. Importing the same day's totals must not add them twice.
   if(item.guided!==undefined)for(const k of durations)group[k]=Math.max(group[k]||0,item[k]);
  }
  return [...groups.values()].sort((a,b)=>b.day-a.day).slice(0,31)
   .map(group=>({...group,ids:[...group.ids].sort()}));
 }
 function merge(base,other){
  // Keep an explicit empty card after removal so older imports cannot re-enrol it.
  const merged=clone(base);
  const cards=new Map(merged.cards.map(c=>[c.id,c]));
  for(const c of other.cards){
   if(!cards.has(c.id)||cards.get(c.id).at<c.at)cards.set(c.id,clone(c));
  }
  merged.cards=[...cards.values()];
  for(const field of ['limit','position']){
   if(merged[field].at<other[field].at)merged[field]=clone(other[field]);
  }
  merged.days=calendar([...merged.days,...other.days]);
  return merged;
 }

 function createBook(course=restaurant,clock=()=>new Date()){
  const ids=course.ids;
  requireValid(typeof course.id==='string'&&/^[a-z0-9_-]{1,64}$/.test(course.id)&&numeric(course.version,1,100000)&&
   Array.isArray(ids)&&ids.length&&ids.length<=100&&new Set(ids).size===ids.length&&
   ids.every(id=>typeof id==='string'&&/^[a-z0-9_-]{1,48}$/.test(id)));
  let data=empty(course);
  function cardAt(index){
   requireValid(numeric(index,0,ids.length-1));
   return data.cards.find(c=>c.id===ids[index])||blank(ids[index]);
  }
  function updatePosition(raw){
   const old=data.position;
   const next=position(course,raw,tick(clock().getTime(),old.at));
   if(next.seconds===old.seconds&&next.speed===old.speed&&next.captions===old.captions)return false;
   data.position=next;return true;
  }
  function setLimit(count){
   requireValid(numeric(count,1,Math.min(100,ids.length)));
   data.limit={count,at:tick(clock().getTime(),data.limit.at)};
  }
  function mark(index,action,kind,phrase){
   const now=clock(),today=localDay(now),card={...cardAt(index)};
   const rated=action==='ok'||action==='again';
   const firstDue=()=>today+Number(data.days.some(d=>d.day===today&&d.ids.includes(card.id)));
   if(action==='star')card.star=!card.star;
   else if(action==='tag'){
    requireValid(labels.has(kind));
    if(kind==='chunk'&&phrase!==undefined){
     requireValid(validPhrase(phrase,course,index));
     card.phrase=[...phrase];card.kind=card.kind||kind;
    }else{
     if(card.kind==='chunk'&&!card.phrase&&words(course,index).length){
      card.phrase=[0,words(course,index).length-1];
     }
     card.kind=kind;
    }
    if(card.due===null)card.due=firstDue();
   }else if(action==='add'&&card.due===null)card.due=firstDue();
   else if(action==='remove'||(action==='forget'&&card.kind)){
    Object.assign(card,{due:null,last:null,paused:false,step:-1,grade:null});
    if(action==='forget'){delete card.kind;delete card.phrase}
   }
   else if(action==='pause'&&card.due!==null)card.paused=!card.paused;
   else if(action==='later'&&card.due!==null&&!card.paused&&card.due<=today)card.due=today+1;
   else if(rated){
    const anchor=Math.max(today,card.last??today);
    const keepDue=action==='ok'&&card.grade==='ok'&&today<card.due;
    if(action==='again')card.step=-1;
    else if(!keepDue&&(card.last===null||today>card.last))card.step=Math.min(DELAYS.length-1,card.step+1);
    else if(card.step===-1)card.step=0;
    card.grade=action;card.last=anchor;card.paused=false;
    if(!keepDue)card.due=anchor+DELAYS[Math.max(card.step,0)];
    // Protect the due date on clock rollback, but use the actual local day for the quota.
    requireValid(day(card.due));
    data.days=calendar([{day:today,ids:[card.id]},...data.days]);
   }else return false;
   card.at=tick(now.getTime(),card.at);
   data.cards=data.cards.filter(c=>c.id!==card.id);
   data.cards.push(card);return true;
  }
  function addActivity(guided,capture,voiced){
   const today=localDay(clock());
   requireValid(day(today)&&[guided,capture,voiced].every(n=>numeric(n,0,DAY)));
   if(!guided&&!capture&&!voiced)return false;
   let row=data.days.find(d=>d.day===today);
   if(!row){
    row={day:today,ids:[]};
    data.days.push(row);data.days.sort((a,b)=>b.day-a.day);
    if(data.days.length>31)data.days.pop();
   }
   row.guided=Math.min(DAY,(row.guided||0)+guided);
   row.capture=Math.min(DAY,(row.capture||0)+capture);
   row.voiced=Math.min(row.capture,(row.voiced||0)+voiced);
   return true;
  }
  function history(offset=0){
   requireValid(numeric(offset,0,24));
   const end=localDay(clock())-offset;
   return Array.from({length:7},(_,i)=>{
    const day=end-6+i,row=data.days.find(d=>d.day===day),ids=[...(row?.ids||[])];
    return {day,ids,count:ids.length,guided:row?.guided||0,capture:row?.capture||0,voiced:row?.voiced||0};
   });
  }
  function plan(){
   const today=localDay(clock());
   const samples=new Map(data.days.map(entry=>[entry.day,entry.ids]));
   const reviewed=new Set(samples.get(today)),done=reviewed.size;
   const active=data.cards.filter(c=>c.due!==null);
   const ordered=active.filter(c=>!c.paused&&c.due<=today&&!reviewed.has(c.id))
    .sort((a,b)=>a.due-b.due||ids.indexOf(a.id)-ids.indexOf(b.id));
   const completed=Math.min(data.limit.count,done);
   const queue=ordered.slice(0,data.limit.count-completed).map(c=>ids.indexOf(c.id));
   const week=history();
   return {today,done,queue,week,due:ordered.length,total:active.length,
    completed,target:completed+queue.length,overflow:ordered.length-queue.length,
    rated:active.filter(c=>c.grade).length,again:active.filter(c=>c.grade==='again').length,
    stars:data.cards.filter(c=>c.star).length,paused:active.filter(c=>c.paused).length};
  }
  function preview(source,combine=false){
   const other=parseBackup(source,course);
   return combine?merge(data,other):other;
  }
  function restore(source,combine=false){data=preview(source,combine)}
  return {updatePosition,setLimit,mark,plan,history,addActivity,preview,restore,reset(){data=empty(course)},
   at:index=>clone(cardAt(index)),position:()=>({...data.position}),limit:()=>data.limit.count,
   serialize(savedAt){
    if(savedAt===undefined)return JSON.stringify(data);
    requireValid(stamp(savedAt));return JSON.stringify({...data,savedAt});
   }};
 }

 function createStudy(options={}){
  const course=options.course||restaurant;
  const clock=options.clock||(()=>new Date());
  const book=createBook(course,clock);
  const key='speakflow.study.v1.'+course.id+'.'+course.version;
  const storage=()=>options.storage||root.localStorage;
  let saving=false,lastSaved=null,dirty=false,lastWrite=0;
  let pending=null,generation=0,applying=false,disposed=false;
  let drawnIndex=-1,drawnDay=-1;
  let lastGuided=Math.floor(options.readGuided?.()||0),lastCapture=0,lastVoiced=0;
  let period=0,pickedDate=null,memoIndex=-1;
  // Local notes have no path into the serializable book.
  const notes=new Map();
  const el=(tag,text)=>{
   const node=document.createElement(tag);
   if(text!=null)node.textContent=text;
   return node;
  };
  function row(...nodes){
   const block=el('div');block.className='row';block.style.margin='8px 0';
   block.append(...nodes);return block;
  }
  function button(label,fn){
   const b=el('button',label);b.type='button';b.onclick=()=>{if(!disposed)return fn()};
   b.style.cssText='padding:6px 10px;font-size:14px';return b;
  }
  const element=el('details'),summary=el('summary'),line=el('b'),stats=el('p');
  element.style.cssText='margin-top:16px;padding:12px;background:white;color:#173d36;border:1px solid #dfe5dc;border-radius:14px;overflow-wrap:anywhere';
  summary.style.cssText='cursor:pointer;font-weight:600';
  const status=el('div');
  status.setAttribute('role','status');
  const note=message=>{status.textContent=message};
  const source=el('small',root.location?.protocol==='file:'?
   '静态课仅在当前浏览器及文件地址尝试保存。部分浏览器禁止或隔离本地文件存储。移动文件前请导出备份。':
   '本机进度保存在当前浏览器的站点存储中，换地址、端口或浏览器需手动导入备份。同一站点的其他页面也可能访问它。');
  const scope=el('small','默认临时。选择保存或导出后，保留位置、设置、句子编号、词序、标记、自评和练习时长。原文、转写、录音和本页备注不写入进度。');
  const saved=el('small');
  saved.style.display='block';
  source.style.display=scope.style.display='block';
  const transfer=el('div'),preview=el('div'),list=el('div'),week=el('small');
  const limit=el('select'),filter=el('select'),kind=el('select');
  const phraseFrom=el('select'),phraseTo=el('select'),phraseLine=el('div');
  const phraseBox=el('div'),memoBox=el('details'),memo=el('textarea');
  const report=el('details'),days=el('div'),todayTime=el('div'),periodTotal=el('p'),sample=el('div');
  const reportSummary=el('summary','学习日历与周报'),dates=el('b'),progressLine=el('div');
  const memoTitle=el('summary','本页备注');
  memo.setAttribute('aria-label','当前句本页备注');memo.setAttribute('autocomplete','off');
  memo.placeholder='例如，先说份数，再说明是谁点的';memo.maxLength=240;memo.rows=2;memo.spellcheck=false;
  memo.style.cssText='display:block;width:100%;box-sizing:border-box;resize:vertical;font:inherit;margin:8px 0';
  phraseFrom.setAttribute('aria-label','词块起始词');phraseTo.setAttribute('aria-label','词块结束词');
  phraseFrom.style.maxWidth=phraseTo.style.maxWidth='100%';
  phraseBox.append(row(el('span','从'),phraseFrom,el('span','到'),phraseTo),phraseLine);
  days.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:6px';
  memoBox.style.margin=report.style.margin='12px 0';
  kind.setAttribute('aria-label','本句收录类型');
  limit.setAttribute('aria-label','每日复习上限');
  filter.setAttribute('aria-label','选择复习列表');
  function option(select,value,label){
   const entry=el('option',label);entry.value=String(value);select.append(entry);
  }
  for(let n=1;n<=Math.min(100,course.ids.length);n++)option(limit,n,'每日 '+n+' 句');
  for(const [value,label] of [['due','今日待复习'],['again','需再练'],['stars','我的收藏'],['paused','已暂停'],['all','全部复习项']])option(filter,value,label);
  option(filter,'week','近 7 天自评来源');
  option(filter,'notes','本页有备注');
  option(filter,'mistakes','所有错句');
  option(filter,'future','未到期');
  option(kind,'','请选择收录类型');
  for(const [key,title] of labels){option(kind,key,title);option(filter,key,title)}
  filter.value='due';

  function persist(force=false){
   if(!saving||!dirty)return;
   const now=clock().getTime();
   if(!force&&now>=lastWrite&&now-lastWrite<5000)return;
   try{
    const db=storage();
    if(db.getItem(key)!==lastSaved){
     saving=false;lastSaved=null;cancelPreview();
     note('另一页已改变进度。已暂停保存，可先导出本次记录，再重新启用并合并。');
     return;
    }
    const raw=book.serialize(now);
    db.setItem(key,raw);lastSaved=raw;lastWrite=now;dirty=false;
    saved.textContent='本页上次写入本机　'+dayLabel(localDay(new Date(now)));
   }catch{
    saving=false;lastSaved=null;cancelPreview();
    note('浏览器无法保存。已切换为临时模式，当前练习仍可导出。');
   }
  }
  function capture(){
   if(applying)return;
   if(options.readGuided){
    const now=Math.floor(options.readGuided());
    if(Number.isSafeInteger(now)&&now>=lastGuided){
     const delta=now-lastGuided;lastGuided=now;
     if(!document.hidden&&delta>0&&delta<=DAY&&book.addActivity(delta,0,0))dirty=true;
    }
   }
   if(!options.readPosition)return;
   const raw=options.readPosition();
   if(raw&&book.updatePosition(raw))dirty=true;
  }
  // Host counters are cumulative. Repeated reports and restored backups add no extra time.
  function sampleVoice(captureMs,voicedMs){
   if(disposed||![captureMs,voicedMs].every(n=>Number.isSafeInteger(n)&&n>=0)||voicedMs>captureMs)return;
   const captured=captureMs-lastCapture,spoken=voicedMs-lastVoiced;
   if(captured<0||spoken<0||captured>DAY||spoken>DAY)return;
   lastCapture=captureMs;lastVoiced=voicedMs;
   if(document.hidden||applying)return;
   if(book.addActivity(0,captured,spoken)){dirty=true;sync()}
  }
  function sync(force=false){
   if(disposed||applying)return;
   const wasSaving=saving;
   capture();persist(force===true);
   const pos=book.position();
   if(drawnIndex!==course.locate(pos.seconds).index||drawnDay!==localDay(clock())||saving!==wasSaving)render();
   else if(element.open)renderTimes();
  }
  function commit(){
   if(pending){cancelPreview();note('本次进度已变化。需要恢复时，请重新打开预览。')}
   dirty=true;persist(true);render();
  }
  function current(){return course.locate(book.position().seconds).index}
  function change(action){
   capture();
   if(current()!==drawnIndex){
    render();note('播放位置已改变，请先确认当前句。');return;
   }
   if(action==='toggle')action=book.at(current()).due===null?'add':'remove';
   if(action==='tag'&&!labels.has(kind.value)){note('请先选择要收录的类型。');return}
   let phrase;
   if(action==='tag'&&kind.value==='chunk'&&words(course,current()).length){
    phrase=[Number(phraseFrom.value),Number(phraseTo.value)];
    if(!validPhrase(phrase,course,current())){note('请选择从前到后的连续词块。');return}
   }
   if(book.mark(current(),action,kind.value,phrase)){note('');commit()}
  }
  function seek(target){
   applying=true;
   try{
    if(options.seek&&options.seek({...target})===false){
     note('请先结束录音或对话，再切换位置。');return false;
    }
    return true;
   }finally{applying=false}
  }
  function visit(index,listen=false){
   capture();
   if(document.hidden)return;
   const pos=book.position();
   const target=position(course,{...pos,seconds:listen&&index===current()?pos.seconds:course.start(index)},clock().getTime());
   if(!seek(target))return;
   book.updatePosition(target);
   note('已定位到第 '+(index+1)+' 句。');commit();
   if(listen)options.listen?.();
  }

  function sceneName(index){
   const entry=course.line?.(index);
   return entry?course.scenes?.[entry.scene]?.title||'':'';
  }
  function excerpt(index,phrase){
   const tokens=words(course,index);
   return phrase?tokens.slice(phrase[0],phrase[1]+1).join(' '):tokens.join(' ');
  }
  function practiceButton(i){
   const c=book.at(i);
   const state=c.paused?'暂停':c.due===null?'':c.due<=drawnDay?'到期':dayLabel(c.due);
   const phrase=c.phrase||c.kind==='chunk'?excerpt(i,c.phrase):'';
   const parts=['第 '+(i+1)+' 句',sceneName(i),labels.get(c.kind),state];
   if(phrase)parts.push('“'+phrase+'”');
   else if(c.kind&&book.position().captions!==2&&course.line)parts.push(course.line(i).en);
   const entry=button(parts.filter(Boolean).join(' · '),()=>visit(i));
   entry.setAttribute('aria-current',i===drawnIndex?'true':'false');
   if(i===drawnIndex)entry.className='on';
   return entry;
  }
  function updatePhrase(){
   const tokens=words(course,drawnIndex);
   phraseBox.hidden=kind.value!=='chunk'||!tokens.length;
   if(phraseBox.hidden){phraseLine.textContent='';return}
   const value=[Number(phraseFrom.value),Number(phraseTo.value)];
   phraseLine.textContent=validPhrase(value,course,drawnIndex)?'准备收录　'+excerpt(drawnIndex,value):'结束词应在起始词之后或与其相同。';
  }
  function preparePhrase(index,card){
   const tokens=words(course,index);
   phraseFrom.replaceChildren();phraseTo.replaceChildren();
   tokens.forEach((word,i)=>{
    for(const select of [phraseFrom,phraseTo])option(select,i,(i+1)+' · '+word);
   });
   phraseFrom.value=String(card.phrase?.[0]??0);
   phraseTo.value=String(card.phrase?.[1]??tokens.length-1);
  }
  kind.onchange=phraseFrom.onchange=phraseTo.onchange=updatePhrase;
  function showMemo(index){
   memoIndex=index;memo.value=notes.get(index)||'';
   memoTitle.textContent='本页备注 · 第 '+(index+1)+' 句'+(memo.value?' · 已填写':'');
  }
  memo.oninput=()=>{
   if(disposed)return;
   const text=memo.value.slice(0,240);
   if(text.trim())notes.set(memoIndex,text);else notes.delete(memoIndex);
   memoTitle.textContent='本页备注 · 第 '+(memoIndex+1)+' 句'+(text.trim()?' · 已填写':'');
  };
  memo.onblur=()=>{if(!disposed)render()};
  memoBox.append(memoTitle,el('small','仅本页可见。切句时保留，刷新、关闭或清空本次后丢弃。不进入备份。'),memo,
   button('删除本句备注',()=>{notes.delete(memoIndex);showMemo(memoIndex);render()}));
  const listen=button('重听本句',()=>visit(drawnIndex,true));
  listen.hidden=!options.listen;
  function duration(ms){
   const seconds=Math.floor(ms/1000);
   return seconds>=60?Math.floor(seconds/60)+' 分 '+seconds%60+' 秒':ms<1000&&ms>0?'不足 1 秒':seconds+' 秒';
  }
  function totals(rows){
   const sum=k=>duration(rows.reduce((n,d)=>n+d[k],0));
   return '引导 '+sum('guided')+' · 对话采集 '+sum('capture')+' · 估算开口 '+sum('voiced');
  }
  function renderTimes(){
   const today=book.history()[6];
   todayTime.textContent='今天　'+totals([today]);
   if(!report.open)return;
   const rows=book.history(period*7);
   const active=rows.filter(r=>r.count||r.guided||r.capture);
   const count=new Set(rows.flatMap(r=>r.ids)).size;
   periodTotal.textContent=active.length?'这七天练习 '+active.length+' 天，自评 '+count+' 个不同句子。'+totals(rows):'这七天还没有练习记录。';
   const current=rows.find(r=>r.day===pickedDate);
   if(current)progressLine.textContent=dayLabel(current.day)+' · 自评 '+current.count+' 句 · '+totals([current]);
  }
  function renderCalendar(){
   const rows=book.history(period*7);
   if(!rows.some(r=>r.day===pickedDate))pickedDate=rows[6].day;
   dates.textContent=dayLabel(rows[0].day)+' 至 '+dayLabel(rows[6].day);
   earlier.disabled=period===3;laterWeek.disabled=period===0;
   days.replaceChildren(...rows.map(r=>{
    const dayName='周'+'日一二三四五六'[new Date(r.day*DAY).getUTCDay()];
    const label=dayLabel(r.day).slice(5)+' '+dayName+' · '+r.count+' 句';
    const b=button(label,()=>{pickedDate=r.day;renderCalendar();renderTimes()});
    b.setAttribute('aria-pressed',String(pickedDate===r.day));
    if(r.day===pickedDate)b.className='on';
    return b;
   }));
   const selected=rows.find(r=>r.day===pickedDate);
   sample.replaceChildren(...selected.ids.map(id=>practiceButton(course.ids.indexOf(id))));
  }
  const earlier=button('前七天',()=>{period=Math.min(3,period+1);renderCalendar();renderTimes()});
  const laterWeek=button('后七天',()=>{period=Math.max(0,period-1);renderCalendar();renderTimes()});
  report.append(reportSummary,week,row(earlier,dates,laterWeek),days,periodTotal,progressLine,sample,
   el('small','显示近四周。点日期查看当日自评来源。引导不含跳转，对话采集包括静音，估算开口是已提交语音中的一部分。时长不用于评定掌握程度。'));
  sample.className='row';
  report.ontoggle=()=>{if(report.open&&!disposed){renderCalendar();renderTimes()}};
  const star=button('收藏',()=>change('star'));
  const tag=button('确认收录并加入复习',()=>change('tag'));
  const forget=button('撤销收录并移出复习',()=>change('forget'));
  const enrol=button('加入复习',()=>change('toggle'));
  const pause=button('暂停复习',()=>change('pause'));
  const later=button('延至明天',()=>change('later'));
  const start=button('复习下一句',()=>{
   const [index]=book.plan().queue;
   if(index===undefined){render();return}
   visit(index);
  });
  const save=button('启用本机进度',()=>{
   if(saving){
    sync(true);saving=false;lastSaved=null;cancelPreview();render();
    note('已切换到临时模式。已有本机副本保留。');return;
   }
   capture();cancelPreview();
   let stored;
   try{stored=storage().getItem(key)}
   catch{note('站点存储不可用。可在本页练习并导出备份。');return}
   if(stored!==null){stage(stored,true);return}
   saving=true;lastSaved=null;note('已启用本课自动保存。');commit();
  });
  const file=el('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  file.onchange=async()=>{
   const chosen=file.files?.[0];file.value='';
   if(!chosen||disposed)return;
   cancelPreview();const ticket=generation;
   if(chosen.size>MAX_BYTES){note('备份超过 256 KiB，未导入。');return}
   try{
    const text=await chosen.text();
    if(ticket===generation&&!disposed)stage(text,false);
   }catch{if(ticket===generation&&!disposed)note('无法读取备份，原进度未变。')}
  };
  function exportBackup(){
   sync(true);
   let url;
   try{
    const blob=new Blob([book.serialize(clock().getTime())],{type:'application/json'});
    url=URL.createObjectURL(blob);
    const link=el('a');link.href=url;
    link.download='speakflow-'+course.id+'-'+dayLabel(localDay(clock()))+'.json';
    link.click();note('已请求下载结构化备份。请妥善保管文件。');
   }catch{note('当前浏览器无法下载备份。')}
   finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }

  function cancelPreview(){generation++;pending=null;preview.replaceChildren()}
  function stage(text,local){
   let other;
   try{other=book.preview(text)}
   catch{note('文件损坏、字段不受支持或课程版本不匹配。原进度未变。');return}
   capture();
   const ticket=generation;
   pending={text,local};
   const p=other.position;
   const current=new Map(JSON.parse(book.serialize()).cards.map(c=>[c.id,c]));
   let added=0,same=0,replaceCount=0,keep=0;
   for(const incoming of other.cards){
    const old=current.get(incoming.id);
    if(!old)added++;
    else if(['star','due','paused','step','grade','last','kind'].every(k=>incoming[k]===old[k])&&
     JSON.stringify(incoming.phrase)===JSON.stringify(old.phrase))same++;
    else if(incoming.at>old.at)replaceCount++;
    else keep++;
    current.delete(incoming.id);
   }
   const count=other.cards.filter(c=>c.due!==null).length;
   const stars=other.cards.filter(c=>c.star).length;
   const date=other.savedAt===undefined?'未记录日期':dayLabel(localDay(new Date(other.savedAt)));
   const desc=date+' · 第 '+(course.ids.indexOf(p.line)+1)+' 句，第 '+(p.round+1)+' 轮，复习 '+count+' 句，收藏 '+stars+' 句，每日上限 '+other.limit.count+' 句。';
   const changes='合并时新增 '+added+' 句，相同 '+same+' 句，冲突 '+(replaceCount+keep)+' 句（采用副本 '+replaceCount+' 句，保留本次 '+keep+' 句）。整份替换会移除仅本次有的 '+current.size+' 条记录。';
   const replace=button(local?'恢复上次进度':'用备份替换本次',()=>accept(false,ticket));
   const combine=button('合并，保留较新修改',()=>accept(true,ticket));
   const cancel=button('取消',()=>{if(ticket===generation){cancelPreview();note('已取消，当前进度保留。')}});
   const message=local?'确认后启用本机保存。':saving?'导入会更新当前本机副本。':'仅导入本次临时练习。';
   preview.replaceChildren(el('p',(local?'本机记录　':'备份预览　')+desc),
    el('div',changes),el('small',message+' 合并时逐句、位置及每日上限按修改时间择新，同时间保留本次。同日同句只计一次。各项时长按当天较大值保留。'),
    row(replace,combine,cancel));
   note('请确认如何处理进度。');
  }
  function accept(combine,ticket){
   if(!pending||ticket!==generation)return;
   const {text,local}=pending;
   if(local||saving){
    let fresh=false;
    try{fresh=storage().getItem(key)===(local?text:lastSaved)}catch{}
    if(!fresh){
     cancelPreview();saving=false;lastSaved=null;render();
     note('本机副本已变动或不可用，已暂停保存。当前练习保留，请重新预览。');return;
    }
   }
   capture();
   const next=book.preview(text,combine);
   if(!seek(next.position))return;
   book.restore(JSON.stringify(next));
   if(local){saving=true;lastSaved=text}
   cancelPreview();note(combine?'已合并本课进度。':'已恢复本课进度。');commit();
  }
  function clearSession(){
   if(!root.confirm('清空本次学习标记、位置、时长、自评和本页备注，并切回临时练习？已保存的本机副本将保留。'))return;
   if(!seek(empty(course).position))return;
   cancelPreview();saving=false;dirty=false;lastSaved=null;book.reset();
   notes.clear();showMemo(0);period=0;pickedDate=null;filter.value='due';drawnIndex=-1;
   lastGuided=Math.floor(options.readGuided?.()||0);
   note('已清空本次进度。本机副本和备份文件保留。');render();
  }
  function clearStored(){
   if(!root.confirm('删除本浏览器、当前地址中的本课进度并停止自动保存？本次练习和已导出的文件保留。'))return;
   try{storage().removeItem(key)}
   catch{note('无法访问本机存储，删除未完成。');return}
   saved.textContent='';
   saving=false;lastSaved=null;cancelPreview();note('本机副本已删除，本次练习仅临时保留。');render();
  }

  function render(){
   if(disposed)return;
   const index=current(),card=book.at(index),plan=book.plan();
   const phraseKey=card.phrase?.join(',')||'';
   if(drawnIndex!==index||card.kind!==kind.confirmed||phraseKey!==kind.phraseKey){
    kind.value=card.kind||'';kind.phraseKey=phraseKey;preparePhrase(index,card);
   }
   kind.confirmed=card.kind;forget.hidden=!card.kind;
   if(drawnDay!==plan.today)pickedDate=null;
   drawnIndex=index;drawnDay=plan.today;
   updatePhrase();
   if(document.activeElement!==memo)showMemo(index);
   summary.textContent='学习进度 · '+(saving?'本机自动保存':'临时模式')+' · 今日待复习 '+plan.queue.length+' 句';
   const state=card.due===null?'未加入复习':card.paused?'已暂停':card.due<=plan.today?'已到期':'下次 '+dayLabel(card.due);
   const details=[state,sceneName(index),labels.get(card.kind)];
   if(card.phrase)details.push('“'+excerpt(index,card.phrase)+'”');
   line.textContent='当前第 '+(index+1)+' 句 · '+details.filter(Boolean).join(' · ');
   star.textContent=card.star?'取消收藏':'收藏';
   star.setAttribute('aria-pressed',String(card.star));
   enrol.textContent=card.due===null?'加入复习':'移出复习';
   pause.hidden=card.due===null;pause.textContent=card.paused?'恢复复习':'暂停复习';
   later.hidden=card.due===null||card.paused||card.due>plan.today;
   save.textContent=saving?'停止自动保存':'启用本机进度';
   start.disabled=!plan.queue.length;
   limit.value=String(book.limit());
   const progress=plan.target?'今日计划 '+plan.completed+' / '+plan.target+' 句':'今日尚无计划';
   stats.textContent=progress+' · 计划外到期 '+plan.overflow+' 句 · 今日已自评 '+plan.done+' 句 · 暂停 '+plan.paused+' 句 · 收藏 '+plan.stars+' 句';
   const recent=new Set(plan.week.flatMap(d=>d.ids));
   const finished=book.position().seconds===course.duration;
   reportSummary.textContent=finished?'结课回顾 · 学习日历与周报':'学习日历与周报';
   week.textContent='本课复习项已自评 '+plan.rated+' 句，其中需再练 '+plan.again+' 句。'+
    (plan.rated?'筛选「需再练」回到相应句子。':'暂时没有自评样本。');
   if(report.open)renderCalendar();
   renderTimes();
   const indexes=filter.value==='due'?plan.queue:course.ids.map((_,i)=>i).filter(i=>{
    const c=book.at(i);
    if(filter.value==='stars')return c.star;
    if(filter.value==='again')return c.grade==='again';
    if(filter.value==='week')return recent.has(c.id);
    if(filter.value==='notes')return notes.has(i);
    if(filter.value==='future')return !c.paused&&c.due>plan.today;
    if(filter.value==='mistakes')return !!c.kind&&c.kind!=='chunk';
    if(filter.value==='chunk')return !!c.phrase||c.kind==='chunk';
    if(labels.has(filter.value))return c.kind===filter.value;
    return filter.value==='paused'?c.paused:c.due!==null;
   });
   const choices=indexes.map(practiceButton);
   list.replaceChildren(...(choices.length?[row(...choices)]:[el('small',
    filter.value==='due'&&plan.due?'今日计划已满，可在全部复习项中自行选句。':'当前列表为空。')]));
  }
  filter.onchange=render;
  limit.onchange=()=>{
   if(!numeric(+limit.value,1,course.ids.length)){render();note('请选择有效的每日上限。');return}
   book.setLimit(+limit.value);commit();
  };
  transfer.append(row(save,button('导出备份',exportBackup),button('导入备份',()=>file.click()),file,
   button('清空本次',clearSession),button('删除本机副本',clearStored)),preview);
  element.append(summary,line,row(listen,star,enrol,button('会了',()=>change('ok')),button('再练',()=>change('again')),pause,later),
   row(kind,tag,forget),phraseBox,el('small','手动确认后收录。每句可保留一个错句类型和一个词块。重听会播放完整原句。'),memoBox,
   el('small','「会了」按 1、3、7、14、30 天安排，「再练」从明天重练。按本地日期，每天同句只计一次。自评占用计划名额，超出上限仍可手动练习。'),
   stats,todayTime,row(limit,filter,start),list,report,el('hr'),scope,source,saved,transfer,status);
  element.ontoggle=()=>{if(element.open){sync();render()}};
  function flush(){sync(true)}
  function visibility(){if(document.hidden)flush();else sync()}
  function dispose(){
   if(disposed)return;
   flush();disposed=true;saving=false;cancelPreview();book.reset();lastSaved=null;
   root.removeEventListener?.('pagehide',flush);
   document.removeEventListener?.('visibilitychange',visibility);
   element.ontoggle=file.onchange=limit.onchange=filter.onchange=null;
   report.ontoggle=kind.onchange=phraseFrom.onchange=phraseTo.onchange=memo.oninput=memo.onblur=null;
   notes.clear();memo.value='';
   element.replaceChildren();element.remove?.();
  }
  root.addEventListener?.('pagehide',flush);
  document.addEventListener('visibilitychange',visibility);
  sync();render();
  return {element,sync,sampleVoice,dispose};
 }

 const api=Object.freeze({restaurant,createStudy,createBook,parseBackup,localDay});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SpeakFlowStudy=api;
})(typeof window==='object'?window:globalThis);
