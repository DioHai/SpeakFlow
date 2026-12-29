// Loaded only by the local ASR server. Recording never triggers a request.
(()=>{
 'use strict';
 const token=document.querySelector('meta[name="session"]')?.content;
 if(!token||!window.SpeakFlowCoach)return;
 const node=(tag,id,text='')=>{
  const element=document.createElement(tag);
  element.id=id;element.textContent=text;
  if(tag==='button')element.type='button';
  return element;
 };
 const quit=node('button','quitReadback','退出复核');
 el('shortcuts').append(quit);
 const panel=node('div','readback'),actions=node('div','readbackActions');
 const check=node('button','checkClip','识别本句录音'),clear=node('button','clearReadback','清除转写');
 const status=node('small','readbackStatus'),result=node('div','transcript'),feedback=node('div','readbackReview');
 panel.style.cssText='border-top:1px solid #dfe5dc;margin-top:16px;padding-top:14px';
 actions.className='row';actions.append(node('b','readbackTitle','本机跟读复核'),check,clear);
 check.className='primary';
 status.setAttribute('role','status');status.style.cssText='display:block;margin:8px 0';
 result.lang='en';result.style.cssText='font-size:20px;font-weight:600;overflow-wrap:anywhere';
 panel.append(actions,status,result,feedback);
 el('msg').after(panel);

 const blobs=new Map();
 let current,active=null,review=null,id=0,closing=false;
 const headers=number=>({'X-Session':token,'X-Turn':String(number)});
 function ready(){
  check.disabled=closing||busy||!!active||!blobs.has(current);
  clear.disabled=closing||(!active&&!review&&!result.textContent);
  clear.textContent=active?'取消识别':'清除转写';
  quit.disabled=closing||busy;
 }
 function drop(){
  const task=active;active=null;
  if(task){
   clearTimeout(task.timeout);
   task.controller.abort();
   if(task.sent)fetch('/cancel',{method:'POST',headers:headers(task.id),keepalive:true}).catch(()=>{});
  }
  review?.dispose();review=null;
  result.textContent='';feedback.replaceChildren();status.textContent='';
 }
 function instruction(){
  status.textContent=busy?'结束录音后可手动复核。':
   blobs.has(current)?'建议先回听。点击识别后，仅将本句最新录音交给本机处理。':
   '录好一句后手动识别。录音和转写仅供本页复核，不计发音分数。';
 }
 function sync(index,url,recording){
  if(url!==current||recording){drop();current=url}
  if(!closing&&!status.textContent)instruction();
  ready();
 }
 async function mono(blob){
  // Chromium resamples the original MediaRecorder output when decoding.
  const context=new OfflineAudioContext(1,1,16000);
  const decoded=await context.decodeAudioData(await blob.arrayBuffer());
  if(decoded.length<4000||decoded.length>31*16000||!decoded.numberOfChannels)return null;
  // MediaRecorder may pad the last packet beyond the 30 second timer.
  const samples=new Int16Array(Math.min(30*16000,decoded.length));
  const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
  for(let i=0;i<samples.length;i++){
   let sum=0;
   for(const channel of channels)sum+=channel[i];
   samples[i]=Math.max(-32768,Math.min(32767,Math.round(sum*32768/channels.length)));
  }
  return samples;
 }
 check.onclick=async()=>{
  if(check.disabled||document.hidden)return;
  halt();drop();
  const task=active={id:++id,controller:new AbortController(),sent:false};
  task.timeout=setTimeout(()=>{
   if(active!==task)return;
   drop();status.textContent='本机识别超时，请稍后重试或录制短一点的句子。';ready();
  },45000);
  status.textContent='正在本机识别…';ready();
  try{
   const pcm=await mono(blobs.get(current));
   if(active!==task)return;
   if(!pcm){status.textContent='请录制 1 到 30 秒的英语后再试。';return}
   task.sent=true;
   const res=await fetch('/preview',{method:'POST',headers:headers(task.id),body:pcm,signal:task.controller.signal});
   const data=await res.json();
   if(active!==task)return;
   if(!res.ok||data.turn!==task.id||typeof data.text!=='string'||!data.text.trim()){
    status.textContent=res.status===403?'复核页面已过期，请刷新后重录。':
     res.status===400?'录音太轻或没有听清，请再说一次。':'本次未完成，请重新识别。';
    return;
   }
   result.textContent=data.text;
   review=window.SpeakFlowCoach.createReview(data.text,pcm,{
    mode:'live',finished:true,practice:true,
    beforePlay(){if(busy||document.hidden||closing)return false;halt();return true}
   });
   feedback.append(review.element);
   status.textContent='以下是机器转写，请回听核对数字和否定词。文字建议不评判发音。';
  }catch{
   if(active===task)status.textContent=task.sent?'服务未响应，请检查本机复核窗口。':'未能读取本句录音，请用 Edge 或 Chrome 重录。';
  }finally{
   clearTimeout(task.timeout);
   if(active===task){active=null;ready()}
  }
 };
 clear.onclick=()=>{drop();instruction();ready()};
 function leave(){drop();instruction();ready()}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()});
 window.addEventListener('pagehide',event=>{leave();if(!event.persisted)blobs.clear()});
 quit.onclick=async()=>{
  if(busy||closing||!confirm('退出将停止本机识别服务，并清除本页录音和转写。确定退出吗？'))return;
  halt();drop();closing=true;ready();
  for(const map of [clips,older])for(const index of map.keys())releaseClip(map,index);
  draw();
  status.textContent='正在停止本机服务…';
  try{
   const reply=await fetch('/quit',{method:'POST',headers:{'X-Session':token},signal:AbortSignal.timeout(5000)});
   if(!reply.ok)throw Error();
   status.textContent='复核服务已停止。可关闭页面，或双击 index.html 继续静态练习。';
   quit.textContent='复核已退出';
   note('本机服务已停止。请关闭当前页面。');
   for(const item of document.querySelectorAll('main button,main select,main input,main textarea'))item.disabled=true;
   el('hotelLink').hidden=true;
  }catch{
   closing=false;ready();status.textContent='无法确认服务已退出。请在启动窗口按 Ctrl+C 停止。';
  }
 };
 window.SpeakFlowReadback=Object.freeze({
  remember(url,blob){blobs.set(url,blob)},
  forget(url){blobs.delete(url);if(url===current){drop();current=undefined;ready()}},
  sync,stopPlayback(){review?.stopPlayback()}
 });
 sync(slot(time).index,clips.get(slot(time).index),busy);
})();
