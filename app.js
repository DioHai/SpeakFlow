'use strict';
if(window.location?.protocol==='file:'){
 const hint=document.createElement('p');
 hint.textContent='AI 连续对话请先双击同目录 Start.cmd，再打开启动窗口中的本机地址。';
 document.querySelector('nav').before(hint);
}
const el=id=>document.getElementById(id), clips=new Map();
const rounds=['精听 · 听清每个词','跟读 · 原音结束后开口模仿','复习 · 尝试脱稿复述'];
const offsets=[0,80,200], lengths=[10,15,12.5];
function slot(t){
 const scene=Math.min(4,Math.floor(t/300)), local=t-scene*300;
 const round=local<80?0:local<200?1:2;
 const k=Math.min(7,Math.floor((local-offsets[round])/lengths[round]));
 return {scene,round,index:scene*8+k,start:scene*300+offsets[round]+k*lengths[round]};
}
let time=0,run=false,last=0,loop=false,sound=null,rec=null,busy=false,limit;
const note=s=>el('msg').textContent=s;
const format=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
function clock(){
 el('clock').textContent=format(time)+' / 25:00';
 el('bar').value=time;
 el('guide').textContent=run?'暂停课程':time===1500?'再学一次':time?'继续课程':'开始课程';
}
function button(label,active,action){
 const b=document.createElement('button');b.textContent=label;b.className=active?'on':'';
 b.onclick=action;b.disabled=busy;return b;
}
function draw(){
 const {index:i,scene,round}=slot(time), mode=el('mode').selectedIndex;
 clock();
 el('phase').textContent=time===1500?'课程完成':(scene+1)+' · '+scenes[scene]+'　'+rounds[round];
 el('role').textContent=(i%2?'顾客  Guest':'服务员  Server')+'　·　'+(i+1)+' / 40';
 el('en').textContent=mode===2?'听一听，再说一遍':lines[i][0];
 el('cn').textContent=mode===0?lines[i][1]:'';
 el('tabs').replaceChildren(...scenes.map((s,j)=>button('0'+(j+1)+'  '+s,j===scene,()=>choose(j*8,0))));
 el('list').replaceChildren(...lines.slice(scene*8,scene*8+8).map(([en,cn],j)=>{
 const n=scene*8+j,b=button((clips.has(n)?'● ':'')+(n+1)+'. '+(mode===2?(n%2?'顾客':'服务员'):en),n===i,()=>choose(n));
 if(!mode){const sub=document.createElement('small');sub.textContent=cn;b.append(sub)}return b;
 }));
 for(const id of ['prev','next','play','loop','guide','reset','mine','compare'])el(id).disabled=busy;
 if(!busy){
 el('prev').disabled=i===0;el('next').disabled=i===39;
 el('mine').disabled=el('compare').disabled=!clips.has(i);
 }
 el('loop').className=loop?'on':'';
 el('record').textContent=rec?'■ 结束录音':busy?'准备中…':'● 跟读录音';
 el('record').disabled=busy&&!rec;
}
function halt(){
 if(sound){sound.onended=sound.onerror=null;sound.pause();sound=null}
 loop=false;run=false;el('loop').className='';clock();
}
function play(mine=false,compare=false){
 const i=slot(time).index;
 if(sound){sound.onended=sound.onerror=null;sound.pause()}
 const a=sound=new Audio(mine?clips.get(i):'audio/'+i+'.wav');
 a.playbackRate=mine?1:parseFloat(el('speed').value);
 a.original=!mine;
 note(mine?'正在播放你的录音':loop?'单句循环中，点停止退出。':'正在播放示范音');
 a.onended=()=>{
 if(sound!==a)return;
 sound=null;
 if(compare)play(true);
 else if(loop)play();
 else note(run?'现在请跟读，下一句会自动播放。':'播放结束，可以再次精听或录音。');
 };
 a.onerror=()=>{if(sound===a){halt();note('播放失败，请确认音频文件完整。')}};
 a.play().catch(()=>{if(sound===a){halt();note('播放受阻，请点击原音重试。')}});
}
function choose(i,r=slot(time).round){
 if(busy||i<0||i>=40)return;
 halt();time=Math.floor(i/8)*300+offsets[r]+i%8*lengths[r];draw();play();
}
el('prev').onclick=()=>choose(slot(time).index-1);
el('next').onclick=()=>choose(slot(time).index+1);
el('mode').onchange=draw;
el('speed').onchange=()=>{if(sound?.original)sound.playbackRate=parseFloat(el('speed').value)};
for(const id of ['play','mine','compare'])el(id).onclick=()=>{halt();play(id==='mine',id==='compare')};
el('loop').onclick=()=>{const start=!loop;halt();if(start){loop=true;draw();play()}else note('已停止循环')};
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
 time=Math.min(1500,time+(now-last)/1000);last=now;
 if(time>=1500){halt();draw();note('完成 25 分钟课程！可选句回听。')}
 else if(before.start!==slot(time).start){draw();play()}
 else clock();
},100);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&run){halt();note('页面已隐藏，课程暂停。')}});
function finish(){
 if(rec&&rec.state==='recording'){rec.stop();rec=null;clearTimeout(limit);draw()}
}
el('stop').onclick=()=>{halt();finish();note('已停止')};
el('record').onclick=async()=>{
 if(rec)return finish();
 if(busy)return;
 halt();busy=true;draw();note('请允许使用麦克风');
 const i=slot(time).index,parts=[];
 let stream;
 function release(){clearTimeout(limit);stream?.getTracks().forEach(t=>t.stop());rec=null;busy=false;draw()}
 try{
 stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true}});
 const r=rec=new MediaRecorder(stream);
 let failed=false;
 r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
 r.onerror=()=>{failed=true;note('录音出错，请重试。')};
 r.onstop=()=>{
 if(parts.length&&!failed){
 const url=URL.createObjectURL(new Blob(parts,{type:r.mimeType}));
 if(clips.has(i))URL.revokeObjectURL(clips.get(i));
 clips.set(i,url);note('已录好。点「原音 → 录音」依次对比。');
 }else note('没有取得录音，请重试。');
 release();
 };
 r.start();limit=setTimeout(finish,30000);draw();note('正在录音，最长 30 秒。说完点结束录音。');
 }catch(e){release();note('无法录音，请用桌面版 Edge 或 Chrome 打开，并检查麦克风权限。'+e.name)}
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
draw();
