'use strict';
(()=>{
const box=document.createElement('section');
box.style.marginTop='18px';
box.innerHTML=`<header><b>AI 服务员 · 本地对话</b><small id="scope"></small><button id="quit">退出服务</button></header>
<div class="row" style="margin:12px 0"><button id="auto" class="primary">开始连续对话</button><button id="single">逐句说话</button><button id="stopAI">停止对话</button><button id="fresh">重置对话</button></div>
<label>停顿多久后发送 <select id="gap"><option value="35">0.7 秒</option><option selected value="55">1.1 秒</option><option value="80">1.6 秒</option></select></label>
<div id="history" style="max-height:220px;overflow:auto"></div>
<div id="state" role="status"></div><small id="stats"></small>`;
el('tabs').after(box);
const token=document.querySelector('meta[name=session]').content;
const ui=document.querySelector('.grid'),openings=['Good evening! Table for two?','Can I get you something to drink?','Welcome! What would you like to order?','Would you like any sauce with that?','How was everything?'];
let scene=-1,ctx,stream,input,work,gate,mode='',voice,version=0,life=0,waiting=false,first=true;
const state=s=>el('state').textContent=s;
async function post(path,body){
 const response=await fetch('/'+path,{method:'POST',headers:{'X-Session':token,'X-Scene':String(scene)},body});
 if(!response.ok)throw Error((await response.json()).error||'请重新启动服务');
 return response;
}
function line(role,text,url){
 const p=document.createElement('p');p.style.margin='6px 0';p.textContent=role+'　'+text+' ';
 if(url){const btn=document.createElement('button');btn.textContent='▶';btn.title='重听';btn.style.padding='2px 10px';btn.onclick=()=>{if(!busy&&!waiting&&!gate?.active){halt();playVoice(url)}};p.append(btn)}
 const list=el('history');list.append(p);list.scrollTop=list.scrollHeight;
}
function cut(){if(voice){voice.onended=null;voice.pause();voice=null}}
function controls(){
 ui.inert=!!mode;el('tabs').inert=!!mode;
 el('single').disabled=mode==='auto'||waiting&&mode==='single';
 el('single').textContent=mode==='single'&&!waiting?'结束并发送':'逐句说话';
 el('auto').disabled=!!mode;el('stopAI').disabled=!mode&&!voice;
 el('fresh').disabled=!!mode;
}
function playVoice(url){
 cut();const a=voice=new Audio(url);controls();
 state(mode==='auto'?'AI 朗读中 · 可以直接开口打断':'AI 朗读中');
 a.onended=()=>{if(voice===a){voice=null;controls();state(mode?'正在听…':'可继续对话')}};
 a.play().catch(()=>{if(voice===a){cut();controls();state('播放失败，请点 ▶ 重听。')}})
}
function closeMic(){
 work?.port.close();work?.disconnect();input?.disconnect();stream?.getTracks().forEach(t=>t.stop());ctx?.close();
 work=input=stream=ctx=gate=null;
}
function stop(){
 life++;version++;waiting=false;mode='';cut();closeMic();controls();state('已停止收音。可继续对话或切换课程。')
}
function reset(){
 stop();scene=slot(time).scene;first=true;el('history').replaceChildren();el('stats').textContent='';
 el('scope').textContent=scenes[scene];line('服务员',openings[scene],scene===2?'/welcome':'/audio/'+(scene*8)+'.wav');
 state('连续模式会自动收音和断句，建议戴耳机。逐句模式需手动结束。');
 post('reset').catch(()=>state('本地服务未连接，请重启 Start.cmd。'))
}
function onset(){version++;waiting=false;cut();state('听到你在说话…')}
async function submit(pcm){
 const id=++version,manual=mode==='single';
 if(manual)closeMic();
 if(!pcm){if(manual)stop();state(manual?'请再说一次。':'正在听…');return}
 waiting=true;controls();state('正在本机识别和回答…');
 try{
  const data=await(await post('turn',pcm)).json();
  if(id!==version)return;
  const url='data:audio/wav;base64,'+data.audio;
  line('你',data.text);line('服务员',data.reply,url);
  const [a,b,c,d]=data.ms;
  el('stats').textContent='识别 '+a+' ms　对话 '+b+' ms　合成 '+c+' ms　合计 '+d+' ms';
  playVoice(url)
 }catch(e){if(id===version)state(e.message)}
 finally{if(id===version){waiting=false;if(manual)mode='';controls()}}
}
async function start(kind){
 if(busy){state('请先结束课程跟读录音。');return}
 if(mode==='single'&&gate)return gate.finish();
 if(mode)return;
 halt();cut();if(scene!==slot(time).scene)reset();
 const ticket=++life;mode=kind;waiting=true;controls();state('正在开启麦克风…');
 try{
  const audio=ctx=new AudioContext({sampleRate:16000});
  await audio.resume();
  await audio.audioWorklet.addModule('/capture.js');
  if(ticket!==life)return;
  const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  if(ticket!==life){mic.getTracks().forEach(t=>t.stop());return}
  stream=mic;input=audio.createMediaStreamSource(mic);
  work=new AudioWorkletNode(audio,'capture',{numberOfOutputs:0});
  gate=new VoiceGate(onset,submit,kind==='single',Number(el('gap').value));
  work.port.onmessage=e=>{if(ticket===life&&gate)gate.push(e.data,!!voice)};
  input.connect(work);waiting=false;controls();
  state(kind==='single'?'正在听，讲完点结束并发送。':'正在听，停顿后自动提交。');
  if(first&&kind==='auto')playVoice(scene===2?'/welcome':'/audio/'+(scene*8)+'.wav');
  first=false;
 }catch(e){if(ticket===life){stop();state('无法打开麦克风，请检查浏览器授权。'+e.name)}}
}
el('single').onclick=()=>start('single');el('auto').onclick=()=>start('auto');
el('stopAI').onclick=stop;el('fresh').onclick=reset;
el('quit').onclick=async()=>{stop();halt();if(rec)finish();try{await post('quit');state('服务已退出，请关闭页面。')}catch{state('服务未连接。')}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',stop);
ui.addEventListener('click',()=>{if(voice){cut();controls()}},true);
new MutationObserver(()=>{if(!mode&&slot(time).scene!==scene)reset()}).observe(el('tabs'),{childList:true});
el('gap').onchange=()=>{if(gate)gate.gap=Number(el('gap').value)};
reset()
})();
