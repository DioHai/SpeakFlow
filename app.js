'use strict';
if(window.location?.protocol==='file:'){
 const hint=document.createElement('p');
 hint.textContent='只练课程 · 双击 Start.cmd，选 5 可复核餐厅跟读，选 2 可使用已配置的本地对话。';
 document.querySelector('nav').before(hint);
}
const el=id=>document.getElementById(id), clips=new Map();
const rounds=['精听 · 听清每个词','跟读 · 原音结束后开口模仿','复习 · 尝试脱稿复述'];
const offsets=[0,80,200], lengths=[10,15,12.5];
let indexedCourse=null,catalogPanel=null,restaurantPanel=null;
try{indexedCourse=window.SpeakFlowCatalog?.createRestaurant(scenes,lines)||null}
catch{console.warn('课程索引校验未通过，请检查课程版本。')}
let hotelCourse=null;
if(window.SpeakFlowHotelPack&&window.SpeakFlowCatalog){
 try{hotelCourse=window.SpeakFlowCatalog.compile(window.SpeakFlowHotelPack)}
 catch{console.warn('酒店课程校验未通过，餐厅课仍可练习。')}
}
function slot(t){
 if(indexedCourse)return indexedCourse.slot(t);
 const scene=Math.min(4,Math.floor(t/300)), local=t-scene*300;
 const round=local<80?0:local<200?1:2;
 const k=Math.min(7,Math.floor((local-offsets[round])/lengths[round]));
 return {scene,round,index:scene*8+k,start:scene*300+offsets[round]+k*lengths[round]};
}
let time=0,run=false,last=0,loop=false,sound=null,rec=null,busy=false,limit;
const requestedPosition=/^#at=(\d{1,5}(?:\.\d{1,3})?)$/.exec(window.location?.hash||'');
if(requestedPosition&&Number(requestedPosition[1])<=1500)time=Number(requestedPosition[1]);
let range=null,pauseTimer,study=null,restoring=false,savedSecond=-1;
const older=new Map();
const note=s=>el('msg').textContent=s;
const format=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
let guidedMs=0;
function clock(){
 el('guidedTime').textContent='本页引导学习 '+Math.floor(guidedMs/1000)+' 秒';
 el('clock').textContent=format(time)+' / 25:00';
 el('bar').value=time;
 el('guide').textContent=run?'暂停课程':time===1500?'再学一次':time?'继续课程':'开始课程';
 if(study&&!restoring&&(!run||Math.floor(time)!==savedSecond)){
  savedSecond=Math.floor(time);study.sync();
 }
}
function button(label,active,action){
 const b=document.createElement('button');b.textContent=label;b.className=active?'on':'';
 b.setAttribute?.('aria-current',active?'true':'false');
 b.onclick=action;b.disabled=busy;return b;
}
function replaceButtons(group,items){
 // Rebuilding the caption list must not send keyboard users back to the page top.
 const index=document.activeElement?Array.from(group.children||[]).indexOf(document.activeElement):-1;
 group.replaceChildren(...items);
 if(index>=0&&!items[index]?.disabled)items[index]?.focus?.({preventScroll:true});
}
function draw(){
 const {index:i,scene,round}=slot(time), mode=el('mode').selectedIndex;
 catalogPanel?.sync(time);
 clock();
 el('phase').textContent=time===1500?'课程完成':(scene+1)+' · '+scenes[scene]+'　'+rounds[round];
 el('role').textContent=(i%2?'顾客  Guest':'服务员  Server')+'　·　'+(i+1)+' / 40';
 el('en').textContent=mode===2?'听一听，再说一遍':lines[i][0];
 el('en').lang=mode===2?'zh-CN':'en';
 el('cn').textContent=mode===0?lines[i][1]:'';
 replaceButtons(el('tabs'),scenes.map((s,j)=>button('0'+(j+1)+'  '+s,j===scene,()=>choose(j*8,0))));
 replaceButtons(el('list'),lines.slice(scene*8,scene*8+8).map(([en,cn],j)=>{
 const n=scene*8+j,b=button((clips.has(n)?'● ':'')+(n+1)+'. '+(mode===2?(n%2?'顾客':'服务员'):en),n===i,()=>choose(n));
 if(mode!==2)b.lang='en';
 if(!mode){const sub=document.createElement('small');sub.lang='zh-CN';sub.textContent=cn;b.append(sub)}return b;
 }));
 for(const id of ['prev','next','play','loop','guide','reset','mine','compare','rangePlay','normalSpeed','previousClip','bothClips','removeClips'])el(id).disabled=busy;
 if(!busy){
 el('prev').disabled=i===0;el('next').disabled=i===39;
 el('mine').disabled=el('compare').disabled=!clips.has(i);
 el('previousClip').disabled=el('bothClips').disabled=!older.has(i);
 el('removeClips').disabled=!clips.has(i);
 }
 el('loop').className=loop?'on':'';
 el('loop').setAttribute?.('aria-pressed',String(loop));
 el('record').textContent=rec?'■ 结束录音':busy?'准备中…':'● 跟读录音';
 el('record').disabled=busy&&!rec;
 window.SpeakFlowReadback?.sync(i,clips.get(i),busy);
}
function halt(){
 window.SpeakFlowReadback?.stopPlayback();
 clearTimeout(pauseTimer);range=null;
 if(sound){sound.onended=sound.onerror=null;sound.pause();sound=null}
 loop=false;run=false;el('loop').className='';el('loop').setAttribute?.('aria-pressed','false');clock();
}
function play(mine=false,compare=false,previous=false,normal=false){
 window.SpeakFlowReadback?.stopPlayback();
 const i=slot(time).index;
 if(sound){sound.onended=sound.onerror=null;sound.pause()}
 const url=mine?(previous?older:clips).get(i):'audio/'+i+'.wav';
 if(!url)return;
 const a=sound=new Audio(url);
 a.playbackRate=mine||normal?1:parseFloat(el('speed').value);
 a.original=!mine;
 note(mine?'正在播放你的录音':loop?'单句循环中，点停止退出。':'正在播放示范音');
 a.onended=()=>{
 if(sound!==a)return;
 sound=null;
 if(compare)play(true);
 else if(loop)repeatNext();
 else note(run?'现在请跟读，下一句会自动播放。':'播放结束，可以再次精听或录音。');
 };
 const failed=()=>{if(sound===a){halt();note(mine?'录音无法播放，请重录。':'第 '+(i+1)+' 句示范音不可用，请检查 audio/'+i+'.wav，或按说明重新生成。')}};
 a.onerror=failed;
 a.play().catch(e=>{if(sound!==a)return;if(e?.name==='NotAllowedError'){halt();note('播放受阻，请点击原音重试。')}else failed()});
}
function choose(i,r=slot(time).round){
 if(busy||i<0||i>=40)return;
 halt();time=positionOf(i,r);draw();play();
}
el('prev').onclick=()=>choose(slot(time).index-1);
el('next').onclick=()=>choose(slot(time).index+1);
el('mode').onchange=()=>{draw();study?.sync(true)};
el('speed').onchange=()=>{
 if(sound?.original)sound.playbackRate=parseFloat(el('speed').value);
 study?.sync(true);
};
for(const id of ['play','mine','compare'])el(id).onclick=()=>{halt();play(id==='mine',id==='compare')};
el('loop').onclick=()=>{
 const start=!loop;halt();
 if(start){loop=true;draw();play()}else note('已停止循环');
};
function positionOf(i,round){
 if(indexedCourse)return indexedCourse.start(i,round);
 return Math.floor(i/8)*300+offsets[round]+(i%8)*lengths[round];
}
function repeatNext(){
 if(!range){play();return}
 const current=slot(time),item=range;
 const end=current.index===item.last;
 if(end&&item.remaining>0){
  item.remaining--;
  if(item.remaining===0){halt();draw();note('已完成指定遍数。');return}
 }
 const next=end?item.first:current.index+1;
 const resume=()=>{
  if(range!==item||!loop||document.hidden||busy)return;
  time=positionOf(next,item.round);draw();play();
 };
 if(item.pause){note('句间停顿…');pauseTimer=setTimeout(resume,item.pause)}
 else resume();
}
el('rangePlay').onclick=()=>{
 if(busy)return;
 const current=slot(time),first=Number(el('fromLine').value||current.index+1)-1;
 const last=Number(el('toLine').value||first+1)-1;
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=lines.length||last<first){
  note('请填写 1 到 '+lines.length+' 之间的整数，末句不能早于起句。');return;
 }
 halt();range={first,last,round:current.round,remaining:+el('repeats').value,pause:+el('pauseMs').value};
 loop=true;time=positionOf(first,current.round);draw();play();
};
el('normalSpeed').onclick=()=>{if(!busy){halt();play(false,false,false,true)}};
el('previousClip').onclick=()=>{if(!busy){halt();play(true,false,true)}};
el('bothClips').onclick=()=>{if(!busy){halt();play(true,true,true)}};
function releaseClip(map,i){
 if(map.has(i)){
  const url=map.get(i);window.SpeakFlowReadback?.forget(url);
  URL.revokeObjectURL(url);map.delete(i);
 }
}
el('removeClips').onclick=()=>{
 if(busy)return;
 halt();const i=slot(time).index;releaseClip(clips,i);releaseClip(older,i);draw();note('已清除本句的两次录音。');
};
el('reset').onclick=()=>{halt();time=0;draw();note('已回到第一句，录音仍保留。')};
el('guide').onclick=()=>{
 const start=!run;halt();
 if(!start){note('已暂停');return}
 if(time>=1500)time=0;
 const current=slot(time);
 run=true;last=performance.now();draw();
 if(time===current.start)play();else note('已恢复计时，下一句会自动播放。');
};
setInterval(()=>{
 if(!run)return;
 const now=performance.now(),before=slot(time);
 if(document.hidden){leaveCourse();return}
 guidedMs+=Math.min(1000,Math.max(0,now-last),(1500-time)*1000);
 time=Math.min(1500,time+(now-last)/1000);last=now;
 if(time>=1500){halt();draw();note('完成 25 分钟课程！可选句回听。')}
 else if(before.start!==slot(time).start){draw();play()}
 else clock();
},100);
// An outstanding permission prompt can resolve after the page has been hidden.
let attempt=null;
function abandon(){
 const task=attempt;
 if(!task)return;
 attempt=null;busy=false;clearTimeout(limit);
 const r=rec;rec=null;
 try{if(r?.state==='recording')r.stop()}finally{task.release();draw()}
}
function leaveCourse(){
 const active=busy||run||sound;
 halt();abandon();
 if(active)note('页面已隐藏，已停止播放和收音。未完成的录音已丢弃。');
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)leaveCourse()});
function finish(){
 if(!rec){abandon();return}
 if(rec.state==='recording'){
  const r=rec;rec=null;clearTimeout(limit);
  try{r.stop()}finally{attempt?.release();draw()}
 }
}
el('stop').onclick=()=>{halt();finish();note('已停止')};
el('record').onclick=async()=>{
 if(rec)return finish();
 if(busy||document.hidden)return;
 halt();busy=true;draw();note('请允许使用麦克风。点停止可取消。');
 const i=slot(time).index,parts=[];
 let stream;
 const task=attempt={release(){
  const tracks=stream?.getTracks()||[];
  stream=null;tracks.forEach(track=>track.stop());
 }};
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true}});
  if(task!==attempt){task.release();return}
  if(document.hidden){leaveCourse();return}
  const r=rec=new MediaRecorder(stream);
  for(const track of stream.getTracks())track.addEventListener?.('ended',()=>{
   if(attempt===task){abandon();note('麦克风已断开，请连接设备后重录。')}
  });
  r.ondataavailable=e=>{if(task===attempt&&e.data.size)parts.push(e.data)};
  r.onerror=()=>{if(task===attempt){abandon();note('录音出错，请重试。')}};
  r.onstop=()=>{
   if(task!==attempt)return;
   try{
    if(parts.length&&!document.hidden){
     const blob=new Blob(parts,{type:r.mimeType}),url=URL.createObjectURL(blob);
     window.SpeakFlowReadback?.remember(url,blob);
     releaseClip(older,i);
     if(clips.has(i))older.set(i,clips.get(i));
     clips.set(i,url);note('已录好。点「原音 → 录音」依次对比。');
    }else note('没有取得录音，请重试。');
   }finally{abandon()}
  };
  r.start();limit=setTimeout(finish,30000);draw();note('正在录音，最长 30 秒。说完点结束录音。');
 }catch(e){
  if(task===attempt){abandon();note('无法录音，请检查浏览器的麦克风权限。'+e.name)}
 }
};
// Optional in-process adapter. No network or automatic submission.
window.SpeakFlowAI={
 adapter:null,
 async reply(utterance,signal){
 if(!this.adapter)throw new Error('未接入本地对话模型');
 const {scene,index}=slot(time);
 return this.adapter({scene:scenes[scene],reference:lines[index][0],utterance,signal});
 }
};
function canLeaveLesson(){
 if(busy||document.querySelector('.grid')?.inert||document.hidden){
  note('请先结束录音或对话，再切换课程。');return false;
 }
 if(clips.size||el('history')?.children?.length>1||el('typed')?.value?.trim()){
  return window.confirm('切换课程将清除本页录音、对话和未保存的临时进度。确认离开餐厅课吗？');
 }
 return true;
}
function attachPractice(){
 const link=el('hotelLink');
 if(link){
  link.hidden=!hotelCourse;
  link.onclick=event=>{
   if(!canLeaveLesson()){event.preventDefault();return}
   halt();study?.sync(true);
  };
 }
 if(indexedCourse){
  try{
   catalogPanel=window.SpeakFlowCatalog.createPanel({
    course:indexedCourse,
    courses:hotelCourse?[indexedCourse,hotelCourse]:[indexedCourse],
    activate(target){return target===hotelCourse&&canLeaveLesson()},
    seek(seconds,index,target){
     if(busy||document.querySelector('.grid')?.inert||document.hidden)return false;
     if(!Number.isFinite(seconds)||seconds<0||seconds>(target?.duration??1500))return false;
     if(hotelCourse&&target===hotelCourse){
      halt();study?.sync(true);
      window.location.assign('hotel.html#at='+seconds);return true;
     }
     halt();time=seconds;draw();note('已定位，可播放或跟读。');return true;
    }
   });
   document.querySelector('footer').before(catalogPanel.element);
   catalogPanel.sync(time);
  }catch{catalogPanel=null;note('课程检索不可用，仍可直接选句。')}
 }
 if(window.SpeakFlowRestaurant){
  try{
   restaurantPanel=window.SpeakFlowRestaurant.createPanel();
   document.querySelector('footer').before(restaurantPanel.element);
  }catch{restaurantPanel=null;note('餐厅任务未加载，课程仍可练习。')}
 }
}
function attachStudy(){
 if(!window.SpeakFlowStudy)return;
 const readPosition=()=>({seconds:time,speed:parseFloat(el('speed').value),captions:el('mode').selectedIndex});
 const seek=position=>{
  if(busy||document.querySelector('.grid')?.inert)return false;
  if(!position||!Number.isFinite(position.seconds)||position.seconds<0||position.seconds>1500)return false;
  restoring=true;
  try{
   halt();time=position.seconds;
   if([0.7,0.8,1,1.2,1.5].includes(position.speed))el('speed').value=position.speed+'×';
   if([0,1,2].includes(position.captions))el('mode').selectedIndex=position.captions;
   draw();note('已定位，可播放原音或继续课程。');
   return true;
  }finally{restoring=false}
 };
 try{
  study=window.SpeakFlowStudy.createStudy({
   course:indexedCourse||undefined,readPosition,seek,readGuided:()=>guidedMs,listen:()=>play()
  });
  document.querySelector('footer').before(study.element);
 }catch{study=null;note('学习记录不可用，本次仍可临时练习。')}
}
document.addEventListener('keydown',event=>{
 if(event.ctrlKey||event.altKey||event.metaKey||event.repeat||event.defaultPrevented)return;
 if(event.target?.closest?.('input,textarea,select,button,summary,a,[contenteditable]'))return;
 if(document.querySelector('.grid')?.inert)return;
 const action={ArrowLeft:'prev',ArrowRight:'next',Escape:'stop',' ':sound||loop||run?'stop':'play'}[event.key];
 if(action&&(!busy||action==='stop')&&!el(action).disabled){event.preventDefault();el(action).click()}
});
window.addEventListener?.('pagehide',event=>{
 leaveCourse();study?.sync(true);
 if(!event?.persisted){
  study?.dispose();study=null;
  catalogPanel?.dispose();catalogPanel=null;
  restaurantPanel?.dispose();restaurantPanel=null;
  for(const map of [clips,older])for(const i of map.keys())releaseClip(map,i);
 }
});
function attachReading(){
 const size=el('captionSize'),contrast=el('contrast'),links=el('shortcuts');
 if(!size||!contrast||!links||!document.querySelector)return;
 const main=document.querySelector('main');
 if(!main?.classList||!main.dataset)return;
 const setContrast=value=>{
  main.classList.toggle('contrast',value);
  contrast.setAttribute('aria-pressed',String(value));
 };
 setContrast(!!window.matchMedia?.('(prefers-contrast: more)').matches);
 contrast.onclick=()=>setContrast(!main.classList.contains('contrast'));
 size.onchange=()=>{main.dataset.caption=size.value};
 size.onchange();
 for(const [title,panel] of [['进度与复习',study],['课程检索',catalogPanel],['点单任务',restaurantPanel]]){
  const detail=panel?.element,summary=detail?.querySelector?.('summary');
  if(!summary)continue;
  const jump=document.createElement('button');
  jump.type='button';jump.textContent=title;
  jump.onclick=()=>{
   detail.open=true;
   summary.focus({preventScroll:true});summary.scrollIntoView({block:'start'});
  };
  links.append(jump);
 }
}
draw();
attachStudy();
attachPractice();
attachReading();
