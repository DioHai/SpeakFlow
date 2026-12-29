// Versioned, data-only course packs. IDs stay stable across display-text edits.
(function(root){
 'use strict';
 const formatProblem=(path,why)=>new Error(path+' · '+why);
 function check(test,path,why){if(!test)throw formatProblem(path,why)}
 const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
 const integer=(n,max)=>Number.isSafeInteger(n)&&n>0&&n<=max;
 function record(value,path,required,optional=''){
  check(value&&typeof value==='object'&&!Array.isArray(value),path,'应为对象');
  const keys=required.split(' '),allowed=new Set([...keys,...optional.split(' ').filter(Boolean)]);
  check(keys.every(k=>own(value,k)),path,'缺少字段 '+keys.filter(k=>!own(value,k)).join('、'));
  check(Object.keys(value).every(k=>allowed.has(k)),path,'存在未声明的字段');
 }
 function group(value,path,max){
  check(Array.isArray(value)&&integer(value.length,max),path,'应为非空数组，最多 '+max+' 项');
 }
 function string(value,path,max=180){
  check(typeof value==='string'&&value.trim()&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value),path,'文字为空、太长或含控制字符');
  return value;
 }
 function validateId(value,path,seen){
  check(typeof value==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(value),path,'标识需以小写字母开头，仅含小写字母、数字、下划线或连字符');
  if(seen){check(!seen.has(value),path,'标识重复 '+value);seen.add(value)}
 }
 function validateAudio(value,path){
  string(value,path,200);
  check(/^audio\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.wav$/.test(value),path,'使用 audio/ 内的相对 WAV 路径');
  check(!value.split('/').some(s=>/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.wav)?$/i.test(s)),path,'文件名保留给系统设备');
 }
 function normalize(text){
  return String(text??'').normalize('NFKC').toLowerCase().replace(/['’‘]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 }
 function terms(text){return normalize(text).split(' ').filter(Boolean)}
 function compile(pack){
  record(pack,'课程','schemaVersion id version title level languages author license tags speakers rounds scenes');
  check(pack.schemaVersion===1,'schemaVersion','仅支持版本 1');
  validateId(pack.id,'课程 ID');
  check(integer(pack.version,100000),'version','内容版本须为正整数');
  for(const k of ['title','level','author','license'])string(pack[k],k);
  group(pack.languages,'languages',2);
  check(pack.languages.length===2,'languages','需要原文和译文两种语言');
  for(const lang of pack.languages)string(lang,'语言',32);
  group(pack.tags,'tags',24);
  for(const tag of pack.tags)string(tag,'标签',48);
  group(pack.speakers,'speakers',16);group(pack.rounds,'rounds',12);group(pack.scenes,'scenes',100);
  const people=new Map(),speakerIds=new Set(),roundIds=new Set(),sceneIds=new Set(),lineIds=new Set(),audioRefs=new Map();
  for(const speaker of pack.speakers){
   record(speaker,'角色','id label');
   validateId(speaker.id,'角色 ID',speakerIds);
   people.set(speaker.id,string(speaker.label,'角色名',48));
  }
  const rounds=pack.rounds.map((item,n)=>{
   const path='轮次 '+(n+1);
   record(item,path,'id label ms');validateId(item.id,path,roundIds);string(item.label,path,80);
   check(integer(item.ms,600000),path,'单句时长须为 1 至 600000 毫秒');
   return Object.freeze({...item});
  });
  const lines=[],scenes=[],cues=[],starts=[],keys=[];
  let ms=0;
  for(const [sceneIndex,scene] of pack.scenes.entries()){
   const path='场景 '+(sceneIndex+1);
   record(scene,path,'id title lines');validateId(scene.id,path,sceneIds);string(scene.title,path);
   group(scene.lines,path+' 句子',100);
   const first=lines.length,begin=ms;
   for(const [sequence,line] of scene.lines.entries()){
    const ref=path+' · 第 '+(sequence+1)+' 句';
    record(line,ref,'id speaker en zh audio','ms sha256');
    validateId(line.id,ref,lineIds);
    check(people.has(line.speaker),ref,'未知角色');
    string(line.en,ref+' 原文',1000);string(line.zh,ref+' 译文',1000);
    validateAudio(line.audio,ref);
    if(own(line,'sha256'))check(typeof line.sha256==='string'&&/^[0-9a-f]{64}$/.test(line.sha256),ref,'音频校验值应为小写 SHA-256');
    if(own(line,'ms'))check(Array.isArray(line.ms)&&line.ms.length===rounds.length&&line.ms.every(t=>integer(t,600000)),ref,'逐轮时长与轮次数量不符或时长无效');
    const key=line.audio.toLowerCase(),prev=audioRefs.get(key);
    check(!prev||(prev.audio===line.audio&&prev.en===line.en&&prev.sha256===line.sha256),ref,'同一音频对应不同原文、路径大小写或校验值');
    audioRefs.set(key,line);
    const index=lines.length;
    const item={...line,index,scene:sceneIndex,sequence,sceneId:scene.id,speakerLabel:people.get(line.speaker)};
    if(line.ms)item.ms=Object.freeze([...line.ms]);
    lines.push(Object.freeze(item));starts.push([]);
    keys.push(normalize([index+1,line.id,line.en,line.zh,scene.title,line.speaker,item.speakerLabel,...pack.tags].join(' ')));
   }
   for(const [round,settings] of rounds.entries()){
    for(let index=first;index<lines.length;index++){
     const start=ms/1000;
     starts[index].push(start);
     ms+=lines[index].ms?.[round]??settings.ms;
     cues.push(Object.freeze({scene:sceneIndex,round,index,start,end:ms/1000}));
    }
   }
   scenes.push(Object.freeze({id:scene.id,title:scene.title,first,count:scene.lines.length,start:begin/1000,end:ms/1000}));
  }
  const duration=ms/1000;
  const source=JSON.stringify(pack);
  function line(index){
   check(Number.isInteger(index)&&index>=0&&index<lines.length,'句子索引','越界');
   return lines[index];
  }
  function start(index,round=0){
   line(index);
   check(Number.isInteger(round)&&round>=0&&round<rounds.length,'轮次索引','越界');
   return starts[index][round];
  }
  function slot(seconds){
   check(Number.isFinite(seconds),'播放时间','应为有限秒数');
   let lo=0,hi=cues.length-1;
   while(lo<hi){
    const mid=Math.floor((lo+hi+1)/2);
    if(cues[mid].start<=seconds)lo=mid;
    else hi=mid-1;
   }
   const {scene,round,index,start}=cues[lo];
   return {scene,round,index,start};
  }
  function search(query='',filters={}){
   const words=terms(query),number=String(query).trim().match(/^#(\d+)$/);
   return lines.filter((row,i)=>(!filters.scene||row.sceneId===filters.scene)&&
    (!filters.speaker||row.speaker===filters.speaker)&&(number?i+1===Number(number[1]):
     words.every(t=>/^[a-z0-9]+$/.test(t)?(' '+keys[i]+' ').includes(' '+t+(/^\d+$/.test(t)?' ':'')):keys[i].includes(t))));
  }
  const frozen=list=>Object.freeze(list);
  return Object.freeze({
   id:pack.id,version:pack.version,title:pack.title,level:pack.level,duration,
   author:pack.author,license:pack.license,languages:frozen([...pack.languages]),tags:frozen([...pack.tags]),
   ids:frozen(lines.map(item=>item.id)),speakers:frozen(pack.speakers.map(item=>Object.freeze({...item}))),
   rounds:frozen(rounds),scenes:frozen(scenes),cues:frozen(cues),length:lines.length,
   slot,locate:slot,line,start,search,toJSON:()=>JSON.parse(source)
  });
 }

 // This adapter is the only place coupled to restaurant lesson 1's original layout.
 const bindings=[
  ['seating','s:party-size g:window-table s:this-way g:request-menu s:specials g:recommend s:popular g:take-look'],
  ['drinks','s:offer-drink g:water-first s:water-type g:still-water s:another-drink g:tea-lemonade s:offer-sugar g:little-ice'],
  ['mains','s:ready g:order-chicken s:sides g:salad s:friend-choice g:cheeseburger s:doneness g:well-done'],
  ['changes','s:offer-sauce g:dressing-side s:changes g:no-onions s:offer-soup g:soup-price s:soup-extra g:skip-soup'],
  ['checkout','s:experience g:box-fries s:dessert g:request-check s:bill-split g:pay-card s:tap-card g:farewell']
 ];
 function createRestaurant(titles,rows){
  check(Array.isArray(titles)&&titles.length===bindings.length,'餐厅课','原课程应有 5 个场景');
  check(Array.isArray(rows)&&rows.length===40,'餐厅课','原课程应有 40 句');
  let cursor=0;
  return compile({
   schemaVersion:1,id:'restaurant',version:1,title:'餐厅点餐',level:'基础会话',
   languages:['en-US','zh-CN'],author:'SpeakFlow',license:'课程文本 MIT，音频需在本机另行生成',
   tags:['餐厅','日常英语','点餐'],
   speakers:[{id:'server',label:'服务员  Server'},{id:'guest',label:'顾客  Guest'}],
   rounds:[{id:'listen',label:'精听',ms:10000},{id:'repeat',label:'跟读',ms:15000},{id:'review',label:'复习',ms:12500}],
   scenes:bindings.map(([id,map],i)=>({id,title:titles[i],lines:map.split(' ').map(binding=>{
    const index=cursor++,row=rows[index],[actor,key]=binding.split(':');
    check(Array.isArray(row)&&row.length===2,'第 '+(index+1)+' 句','须为英中双语对');
    return {id:key,speaker:actor==='s'?'server':'guest',en:row[0],zh:row[1],audio:'audio/'+index+'.wav'};
   })}))
  });
 }
 function findCourses(courses,query='',filters={}){
  const parts=terms(query);
  return courses.filter(c=>{
   const key=normalize([c.id,c.title,c.level,...c.tags,...c.scenes.map(s=>s.title)].join(' '));
   return (!filters.level||filters.level===c.level)&&(!filters.tag||c.tags.includes(filters.tag))&&
    (filters.maxSeconds==null||c.duration<=filters.maxSeconds)&&parts.every(t=>key.includes(t));
  });
 }

 function timeLabel(seconds){
  const total=Math.floor(seconds);
  return Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
 }
 function createPanel(options={}){
  const courses=options.courses||[options.course];
  check(Array.isArray(courses)&&courses.length&&courses.every(c=>c&&typeof c.search==='function'),'课程库','请传入已校验课程');
  check(new Set(courses.map(c=>c.id)).size===courses.length,'课程库','课程 ID 重复');
  let active=options.course||courses[0],selected=active;
  check(courses.includes(active),'课程库','当前课程不在列表中');
  const flags=new Map(courses.map(c=>[c.id,{favorite:false,done:false,seconds:0,recent:0}]));
  let visit=1;flags.get(active.id).recent=visit;
  let matches=[],page=0,current=-1,disposed=false;
  const pageSize=8;
  function el(tag,text){
   const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;
  }
  function row(...nodes){
   const box=el('div');box.className='row';box.style.margin='9px 0';box.append(...nodes);return box;
  }
  function button(text,fn){
   const b=el('button',text);b.type='button';b.onclick=()=>{if(!disposed)return fn()};
   b.style.cssText='padding:7px 10px;min-height:38px';return b;
  }
  function selector(label){
   const node=el('select');node.setAttribute('aria-label',label);node.style.maxWidth='100%';return node;
  }
  function fill(select,rows,value){
   select.replaceChildren(...rows.map(([id,title])=>{
    const item=el('option',title);item.value=id;return item;
   }));
   select.value=value;
  }
  const element=el('details'),summary=el('summary'),description=el('div'),where=el('small');
  element.style.cssText='margin-top:16px;background:#fff;color:#173d36;border:1px solid #dfe5dc;border-radius:14px;padding:14px;overflow-wrap:anywhere';
  summary.style.cssText='cursor:pointer;font-weight:600';
  const library=selector('选择预览课程'),scene=selector('按场景筛选'),speaker=selector('按角色筛选');
  const round=selector('选句后进入的轮次'),zoom=selector('检索结果字号');
  fill(zoom,[['1','标准字号'],['1.25','大字号'],['1.5','特大字号']],'1');
  const courseFilter=el('input');courseFilter.type='search';courseFilter.hidden=courses.length===1;
  courseFilter.placeholder='课程名、标签或难度';courseFilter.setAttribute('aria-label','检索课程库');
  courseFilter.style.cssText='min-width:0;max-width:100%;font:inherit;color:inherit;padding:7px;border:1px solid #87a499;border-radius:10px';
  const query=el('input');query.type='search';query.placeholder='搜索英中字幕、场景、角色或句子编号';
  query.setAttribute('aria-label','检索当前课程的字幕');query.setAttribute('autocomplete','off');
  query.style.cssText='min-width:0;flex:1 1 220px;font:inherit;color:inherit;border:1px solid #87a499;border-radius:10px;padding:8px';
  const live=el('div');live.setAttribute('role','status');
  const results=el('div');results.setAttribute('role','group');results.setAttribute('aria-label','课程检索结果');
  const previous=button('上一页',()=>{if(page>0){page--;draw()}});
  const next=button('下一页',()=>{if((page+1)*pageSize<matches.length){page++;draw()}});
  const marker=el('span');
  const favorite=button('收藏本课',()=>toggle('favorite'));
  const done=button('标记本课完成',()=>toggle('done'));
  const clear=button('清空筛选',()=>{
   query.value=scene.value=speaker.value='';search();query.focus();
  });
  function toggle(key){
   const value=flags.get(selected.id);value[key]=!value[key];describe();
  }
  function describe(){
   const c=selected,f=flags.get(c.id);
   const choices=findCourses(courses,courseFilter.value);
   choices.sort((a,b)=>{
    const left=flags.get(a.id),right=flags.get(b.id);
    return Number(right.favorite)-Number(left.favorite)||right.recent-left.recent;
   });
   fill(library,choices.map(entry=>{
    const flagsForCourse=flags.get(entry.id);
    return [entry.id,(flagsForCourse.favorite?'★ ':'')+entry.title+(flagsForCourse.done?' · 已完成':'')+
     (flagsForCourse.recent?' · 最近 '+timeLabel(flagsForCourse.seconds):'')];
   }),c.id);
   library.hidden=courses.length===1||!choices.length;
   summary.textContent='课程索引 · '+active.title+' · '+active.length+' 句';
   description.textContent=c.title+' · '+c.level+' · '+timeLabel(c.duration)+' · '+c.tags.join(' / ');
   favorite.textContent=f.favorite?'取消本课收藏':'收藏本课';favorite.setAttribute('aria-pressed',String(f.favorite));
   done.textContent=f.done?'取消完成标记':'标记本课完成';done.setAttribute('aria-pressed',String(f.done));
   mark();
  }
  function bind(){
   fill(scene,[['','所有场景'],...selected.scenes.map(s=>[s.id,s.title])],'');
   fill(speaker,[['','所有角色'],...selected.speakers.map(p=>[p.id,p.label])],'');
   fill(round,selected.rounds.map((r,i)=>[String(i),r.label]),'0');
   query.value='';describe();search();
  }
  function mark(){
   const pos=flags.get(selected.id).seconds,now=selected.slot(pos);
   const playing=active===selected;
   where.textContent=(playing?'当前课程位置':'本页预览位置')+' · '+timeLabel(pos)+' · 第 '+(now.index+1)+' 句 · '+selected.rounds[now.round].label;
   for(const b of results.children){
    const hit=playing&&b.lineIndex===current;
    if(b.current===hit)continue;
    b.current=hit;b.setAttribute('aria-current',hit?'true':'false');
    b.className=hit?'on':'';
    b.firstElementChild.textContent=(hit?'当前 · ':'')+b.caption;
   }
  }
  function sync(seconds){
   if(disposed||!Number.isFinite(seconds))return;
   const value=Math.max(0,Math.min(active.duration,seconds)),f=flags.get(active.id);
   const before=active.slot(f.seconds),now=active.slot(value);
   const changed=current!==now.index||before.round!==now.round||Math.floor(f.seconds)!==Math.floor(value);
   f.seconds=value;current=now.index;
   if(changed)mark();
  }
  function choose(item){
   const target=selected,seconds=target.start(item.index,+round.value);
   if(typeof options.seek!=='function'){live.textContent='只读预览，尚未接入播放器。';return}
   if(active!==target){
    if(!options.activate||options.activate(target)===false){live.textContent='此课程仅供预览，当前播放位置保留。';return}
    active=target;flags.get(active.id).recent=++visit;current=-1;describe();
   }
   if(options.seek(seconds,item.index,target)===false){
    live.textContent='当前不能切换，请结束录音或对话后重试。';return;
   }
   sync(seconds);
   live.textContent='已定位到第 '+(item.index+1)+' 句 · '+target.rounds[+round.value].label;
  }
  function draw(){
   const count=Math.max(1,Math.ceil(matches.length/pageSize));
   page=Math.max(0,Math.min(count-1,page));
   previous.disabled=page===0;next.disabled=page>=count-1;
   marker.textContent=(page+1)+' / '+count+' 页';
   live.textContent=matches.length?'匹配 '+matches.length+' 句。':'未找到匹配的字幕。试试缩短关键词或清空筛选。';
   results.replaceChildren(...matches.slice(page*pageSize,(page+1)*pageSize).map(item=>{
    const b=button('',()=>choose(item));
    b.style.cssText='display:block;width:100%;margin:6px 0;padding:10px 12px;line-height:1.6;text-align:left;overflow-wrap:anywhere;font:inherit';
    b.lineIndex=item.index;
    b.caption='第 '+(item.index+1)+' 句 · '+selected.scenes[item.scene].title+' · '+item.speakerLabel+' · '+timeLabel(selected.start(item.index,+round.value));
    const label=el('div',b.caption);label.style.fontWeight='600';
    const english=el('div',item.en),chinese=el('div',item.zh);
    english.lang=selected.languages[0];chinese.lang=selected.languages[1];
    b.append(label,english,chinese);
    return b;
   }));
   mark();
  }
  function search(){
   page=0;matches=selected.search(query.value,{scene:scene.value,speaker:speaker.value});draw();
  }
  function keys(event){
   if([courseFilter,query,library,speaker,round,scene,zoom].includes(event.target))event.stopPropagation();
   if(event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return;
   const key=event.key,items=Array.from(results.children),index=items.indexOf(event.target);
   if(event.target===query){
    if(key==='Escape'){query.value='';search()}
    else if(key==='ArrowDown')items[0]?.focus();
    else if(key==='Enter')items[0]?.click();
    else return;
   }else if(index>=0){
    if(key==='ArrowDown')items[Math.min(items.length-1,index+1)].focus();
    else if(key==='ArrowUp')(index?items[index-1]:query).focus();
    else if(key==='Home')items[0].focus();
    else if(key==='End')items[items.length-1].focus();
    else if(key==='Escape')query.focus();
    else return;
   }else return;
   event.preventDefault();event.stopPropagation();
  }
  courseFilter.oninput=()=>{
   const found=findCourses(courses,courseFilter.value);
   if(!found.length){describe();live.textContent='没有匹配的课程，下面保留原预览。';return}
   if(!found.includes(selected)){selected=found[0];bind()}else describe();
   live.textContent='匹配 '+found.length+' 门课程。';
  };
  query.oninput=scene.onchange=speaker.onchange=search;
  round.onchange=draw;zoom.onchange=()=>{results.style.fontSize=zoom.value+'em'};
  library.onchange=()=>{selected=courses.find(c=>c.id===library.value)||active;bind()};
  element.onkeydown=keys;
  element.append(summary,row(courseFilter,library,description),row(favorite,done,where),
   el('small','本课收藏和完成标记仅保留在当前页面，由你自行确认。索引始终显示双语字幕。'),
   row(query,clear),row(scene,speaker,round,zoom),
   el('small','在搜索框按回车定位首个结果，按 ↓ 浏览。用 ↑ ↓、Home 或 End 移动，按 Esc 返回。'),
   live,results,row(previous,marker,next));
  bind();sync(0);
  function dispose(){
   if(disposed)return;
   disposed=true;element.onkeydown=courseFilter.oninput=query.oninput=library.onchange=null;
   scene.onchange=speaker.onchange=round.onchange=zoom.onchange=null;
   matches=[];flags.clear();results.replaceChildren();element.replaceChildren();element.remove?.();
  }
  return {element,sync,dispose};
 }
 const api=Object.freeze({compile,createRestaurant,findCourses,createPanel});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SpeakFlowCatalog=api;
})(typeof window==='object'?window:globalThis);
