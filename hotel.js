// Standalone lesson. No microphone, AI endpoints or automatic progress recovery.
(function(){
 'use strict';
 const equivalents=new Map([
  ["that's",'that is'],["there's",'there is'],["it's",'it is'],
  ['1','one'],['2','two'],['3','three'],['11','eleven'],['6th','sixth'],
  ['12th','twelfth'],['14th','fourteenth']
 ]);
 function tokens(text){
  const words=text.normalize('NFKC').toLowerCase().replace(/[‘’]/g,"'")
   .match(/[+-]?\d+(?:\.\d+)?(?:st|nd|rd|th)?|[\p{L}]+(?:'[\p{L}]+)*/gu)||[];
  return words.flatMap(word=>(equivalents.get(word)||word).split(' '));
 }
 function compare(original,draft){
  if(typeof original!=='string'||typeof draft!=='string'||original.length>1000||draft.length>400)return null;
  const a=tokens(original),b=tokens(draft);
  if(!a.length||!b.length||a.length>100||b.length>100)return null;
  // Longest common subsequence keeps duplicate words and preserves word order.
  const dp=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--){
   dp[i][j]=a[i]===b[j]?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
  }
  const missing=[],extra=[];
  let i=0,j=0;
  while(i<a.length||j<b.length){
   if(a[i]===b[j]){i++;j++}
   else if(i<a.length&&(j===b.length||dp[i+1][j]>=dp[i][j+1]))missing.push(a[i++]);
   else extra.push(b[j++]);
  }
  return {ok:!missing.length&&!extra.length,missing,extra};
 }
 function startAt(hash,duration){
  const match=/^#at=(\d{1,5}(?:\.\d{1,3})?)$/.exec(hash);
  return match&&Number(match[1])<=duration?Number(match[1]):0;
 }
 const format=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
 function mount(root,titles,rows){
  const doc=root.document,get=id=>doc.getElementById(id);
  const catalog=root.SpeakFlowCatalog,course=catalog.compile(root.SpeakFlowHotelPack);
  const restaurant=catalog.createRestaurant(titles,rows);
  const back=root.location.protocol==='file:'?'index.html':'/';
  get('back').href=back;
  let time=startAt(root.location.hash,course.duration),audio=null,guiding=false,writing=false,disposed=false;
  let timer=null,mark=0,guidedMs=0,synced=-1,library,study;
  const here=()=>course.slot(time);
  const current=()=>course.line(here().index);
  const note=text=>{get('status').textContent=text};
  const speed=()=>Number(get('speed').value);
  const captions=()=>get('captions').selectedIndex;
  const mask=()=>writing||captions()===2;
  const button=(text,active,fn)=>{
   const b=doc.createElement('button');b.type='button';b.textContent=text;
   if(active)b.className='on';
   b.setAttribute('aria-current',active?'true':'false');b.onclick=fn;
   return b;
  };
  function clock(){
   get('timer').textContent=format(time)+' / '+format(course.duration);
   get('timeline').value=time;
   get('guide').textContent=guiding?'暂停引导':time===course.duration?'再学一次':time?'继续引导':'开始引导';
   if(synced!==Math.floor(time)){
    synced=Math.floor(time);
    library?.sync(time);study?.sync();
   }
  }
  function draw(){
   const {scene,index,round}=here(),line=current(),part=course.scenes[scene];
   get('speaker').textContent=line.speakerLabel;
   get('counter').textContent=(index+1)+' / '+course.length;
   get('phase').textContent=time>=course.duration?'课程结束':part.title+' · '+course.rounds[round].label;
   get('en').lang=mask()?'zh-CN':'en';
   get('en').textContent=writing?'听一听，写下来':mask()?'先听原音，再试着复述':line.en;
   get('zh').textContent=!writing&&captions()===0?line.zh:'';
   get('sceneTitle').textContent=part.title;
   get('sceneProgress').textContent='第 '+(line.sequence+1)+' / '+part.count+' 句';
   get('previous').disabled=index===0;get('next').disabled=index===course.length-1;
   get('write').textContent=writing?'退出听写':'听写本句';
   get('write').setAttribute('aria-expanded',String(writing));
   get('dictation').hidden=!writing;
   get('captions').disabled=get('guide').disabled=writing;
   get('tools').hidden=get('links').hidden=writing;
   for(const [i,b] of Array.from(get('scenes').children).entries()){
    b.className=scene===i?'on':'';b.setAttribute('aria-current',scene===i?'true':'false');
   }
   get('sceneList').replaceChildren(...Array.from({length:part.count},(_,n)=>{
    const item=course.line(part.first+n);
    const b=button((item.index+1)+'. '+(mask()?item.speakerLabel:item.en),index===item.index,()=>choose(item.index));
    if(!mask()){
     b.lang='en';
     if(!captions()){
      const zh=doc.createElement('small');zh.lang='zh-CN';zh.textContent=item.zh;b.append(zh);
     }
    }
    return b;
   }));
   clock();
  }
  function silence(){
   const old=audio;audio=null;
   if(old){old.onended=old.onerror=null;old.pause();old.removeAttribute?.('src')}
   get('play').textContent='▶ 原音';
  }
  function halt(){
   if(timer!==null){root.clearInterval(timer);timer=null}
   guiding=false;silence();clock();
  }
  function play(){
   if(disposed||doc.hidden)return;
   silence();
   const item=current(),sound=audio=new root.Audio(item.audio);
   sound.playbackRate=speed();
   const failed=()=>{
    if(audio!==sound)return;
    halt();note('第 '+(item.index+1)+' 句示范音不可用。可继续读字幕，或运行 render-hotel.ps1 准备音频。');
   };
   sound.onerror=failed;
   sound.onended=()=>{
    if(audio!==sound)return;
    silence();note(writing?'请写下听到的内容。':guiding?'试着跟读，稍后自动播放下一句。':'播放结束，可重听或切到下一句。');
   };
   get('play').textContent='■ 停止';note('正在播放第 '+(item.index+1)+' 句。');
   try{sound.play().catch(failed)}catch{failed()}
  }
  function clearDraft(){
   get('draft').value='';get('feedback').textContent='';
  }
  function seek(seconds,position=null){
   if(disposed||doc.hidden||!Number.isFinite(seconds)||seconds<0||seconds>course.duration)return false;
   halt();clearDraft();time=seconds;synced=-1;
   if(position){
    get('speed').value=String(position.speed);
    get('captions').selectedIndex=position.captions;
   }
   draw();note('已定位到第 '+(here().index+1)+' 句。');return true;
  }
  function choose(index,round=here().round){
   if(index<0||index>=course.length)return;
   if(seek(course.start(index,round)))play();
  }
  function tick(){
   if(!guiding||disposed)return;
   if(doc.hidden){halt();return}
   const now=root.performance.now(),before=here();
   const delta=Math.min(1000,Math.max(0,now-mark),(course.duration-time)*1000);
   mark=now;guidedMs+=delta;
   time=Math.min(course.duration,Math.round(time*1000+delta)/1000);
   if(time>=course.duration){halt();draw();note('已完成酒店入住引导，可到学习进度查看复盘。')}
   else if(here().start!==before.start){draw();play()}
   else clock();
  }
  const sceneButtons=course.scenes.map((scene,i)=>{
   const b=button('',false,()=>choose(scene.first,0));
   const num=doc.createElement('b'),label=doc.createElement('span'),size=doc.createElement('small');
   num.textContent=String(i+1).padStart(2,'0');label.textContent=scene.title;
   size.textContent=scene.count+' 句';b.append(num,label,size);return b;
  });
  get('scenes').replaceChildren(...sceneButtons);
  get('previous').onclick=()=>choose(here().index-1);
  get('next').onclick=()=>choose(here().index+1);
  get('play').onclick=()=>{
   if(audio){halt();note('已停止。');return}
   halt();play();
  };
  get('reset').onclick=()=>seek(0);
  get('captions').onchange=()=>{draw();study.sync(true)};
  get('speed').onchange=()=>{if(audio)audio.playbackRate=speed();study.sync(true)};
  get('guide').onclick=()=>{
   if(disposed||doc.hidden||writing)return;
   const begin=!guiding;halt();
   if(!begin){note('已暂停引导。');study.sync(true);return}
   if(time>=course.duration)time=0;
   guiding=true;mark=root.performance.now();timer=root.setInterval(tick,100);draw();
   if(time===here().start)play();else note('已恢复引导，下一句会自动播放。');
  };
  get('write').onclick=()=>{
   halt();writing=!writing;clearDraft();draw();
   if(writing){get('draft').focus();play()}
   else note('已退出听写，草稿已清除。');
  };
  get('draft').oninput=()=>{get('feedback').textContent=''};
  get('dictation').onsubmit=event=>{
   event.preventDefault();
   if(!writing||disposed)return;
   const item=current(),result=compare(item.en,get('draft').value);
   if(!result){get('feedback').textContent='请填写简短的英文听写内容。';return}
   const message=result.ok?['文字核对一致。']:['再听一遍，留意下面的差异。'];
   if(result.missing.length)message.push('原句有　'+result.missing.join(' '));
   if(result.extra.length)message.push('听写中多出或顺序不同　'+result.extra.join(' '));
   message.push('原句　'+item.en,item.zh);
   get('feedback').textContent=message.join('\n');
  };
  get('retry').onclick=()=>{
   if(!writing)return;
   clearDraft();get('draft').focus();play();
  };
  get('reveal').onclick=()=>{
   if(writing)get('feedback').textContent='原句　'+current().en+'\n'+current().zh;
  };
  library=catalog.createPanel({
   course,courses:[course,restaurant],
   activate:target=>!disposed&&!doc.hidden&&!writing&&target===restaurant,
   seek(seconds,index,target){
    if(target===course)return seek(seconds);
    if(target!==restaurant||doc.hidden||disposed||writing)return false;
    halt();study.sync(true);root.location.assign(back+'#at='+seconds);return true;
   }
  });
  study=root.SpeakFlowStudy.createStudy({course,readGuided:()=>guidedMs,
   readPosition:()=>({seconds:time,speed:speed(),captions:captions()}),
   seek:position=>!writing&&seek(position.seconds,position),
   listen:play
  });
  const notice=doc.createElement('small');
  notice.textContent='在课程索引中选择餐厅句子将离开本页。请先保存需要的进度。';
  get('tools').append(study.element,library.element,notice);
  for(const [id,panel] of [['progressLink',study],['libraryLink',library]]){
   get(id).onclick=()=>{
    panel.element.open=true;
    const heading=panel.element.querySelector('summary');
    heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'});
   };
  }
  function shortcut(event){
   if(event.ctrlKey||event.altKey||event.metaKey||event.repeat||event.defaultPrevented||event.isComposing)return;
   if(event.target?.closest?.('input,textarea,select,button,summary,a,[contenteditable]'))return;
   const key={ArrowLeft:'previous',ArrowRight:'next',' ':'play'}[event.key];
   if(event.key==='Escape'){event.preventDefault();halt();note('已停止。')}
   else if(key&&!get(key).disabled){event.preventDefault();get(key).click()}
  }
  function hide(){
   if(doc.hidden){halt();study.sync(true);note('已停止播放和引导。')}
  }
  function close(event){
   halt();clearDraft();study.sync(true);
   if(event?.persisted)return;
   disposed=true;
   library.dispose();study.dispose();
   doc.removeEventListener('keydown',shortcut);doc.removeEventListener('visibilitychange',hide);
   root.removeEventListener('pagehide',close);
  }
  doc.addEventListener('keydown',shortcut);
  doc.addEventListener('visibilitychange',hide);
  root.addEventListener('pagehide',close);
  draw();note('可逐句听原音，也可以开始八分钟引导。');
 }
 if(typeof module==='object'&&module.exports)module.exports={compare,startAt,mount};
 else{
  try{mount(window,scenes,lines)}
  catch{document.getElementById('status').textContent='本地课程未能加载。请确认课程包、索引和进度脚本均在同一目录中。'}
 }
})();
