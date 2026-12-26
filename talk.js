'use strict';
const $=id=>document.getElementById(id),note=s=>$('status').textContent=s;
let media,stream,context,timer,sound,busy=false;
function pause(){sound?.pause();sound=null}
function lock(b){busy=b;for(const id of ['mic','quit','reset'])$(id).disabled=b}
async function send(path,body){
 const r=await fetch('/'+path,{method:'POST',headers:{'X-Session':document.querySelector('meta[name=session]').content},body});
 if(!r.ok)throw Error((await r.json()).error||'请重启本地服务');
 return r;
}
function play(url){
 if(media)return;
 pause();const a=sound=new Audio(url);
 a.play().catch(()=>{if(a===sound)note('点气泡上的播放按钮听回复。')});
}
function bubble(text,url){
 const box=document.createElement('section'),role=document.createElement('small');
 role.textContent=url?'服务员 · AI':'你 · 识别结果';
 if(url){const b=document.createElement('button');b.textContent='▶ 播放';b.onclick=()=>play(url);box.append(b)}
 else box.className='user';
 box.append(role,document.createTextNode(text));$('chat').append(box);$('chat').scrollTop=$('chat').scrollHeight;
}
function welcome(){$('chat').replaceChildren();bubble('Welcome! What would you like to order?','/welcome');$('time').textContent=''}
welcome();
function release(){clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());media=null;$('mic').className='';$('mic').textContent='● 开始说话'}
async function respond(parts){
 release();lock(true);note('本机正在识别和回答…');
 try{
 const buf=await context.decodeAudioData(await new Blob(parts).arrayBuffer());
 const offline=new OfflineAudioContext(1,Math.ceil(buf.duration*16000),16000);
 const src=offline.createBufferSource();src.buffer=buf;src.connect(offline.destination);src.start();
 const floats=(await offline.startRendering()).getChannelData(0);
 const pcm=Int16Array.from(floats,x=>Math.max(-1,Math.min(1,x))*32767);
 const data=await (await send('turn',pcm)).json();
 const url='data:audio/wav;base64,'+data.audio;
 bubble(data.text);bubble(data.reply,url);play(url);
 const [a,b,c,d]=data.ms;
 $('time').textContent='识别 '+a+' ms　对话 '+b+' ms　合成 '+c+' ms　共 '+d+' ms';
 note('轮到你了。');
 }catch(e){note('未完成，请重试。'+e.message)}
 finally{lock(false)}
}
function finish(){if(media?.state==='recording'){lock(true);media.stop()}}
$('mic').onclick=async()=>{
 if(media)return finish();
 if(busy)return;
 pause();lock(true);note('正在请求麦克风权限…');
 try{
 context??=new AudioContext();
 stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
 const parts=[];media=new MediaRecorder(stream);
 media.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
 media.onstop=()=>respond(parts);
 media.onerror=()=>{media.onstop=null;release();lock(false);note('录音中断，请重试')};
 media.start();timer=setTimeout(finish,30000);
 $('mic').disabled=false;$('mic').textContent='■ 结束并发送';$('mic').className='active';note('正在听，请用英语说话…');
 }catch{release();lock(false);note('无法录音，请检查 Edge 或 Chrome 的麦克风权限。')}
};
$('stop').onclick=pause;
for(const id of ['reset','quit'])$(id).onclick=async()=>{
 pause();lock(true);
 try{await send(id);welcome();if(id==='reset'){lock(false);note('已重新点餐。')}else note('服务已退出，可以关闭此页。')}
 catch{note('服务未连接，请重新启动。')}
};
window.addEventListener('pagehide',()=>{if(media)media.onstop=null;release();pause()});
