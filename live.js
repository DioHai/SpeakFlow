'use strict';
(()=>{
const box=document.createElement('section');
box.style.marginTop='18px';
box.innerHTML=`<header><b>AI 服务员 · 本地对话</b><small id="scope"></small><button id="quit">退出服务</button></header>
<div class="row" style="margin:12px 0"><button id="auto" class="primary">开始连续对话</button><button id="single">逐句说话</button><button id="stopAI">停止对话</button><button id="fresh">清空对话</button></div>
<div class="row">
<label>断句 <select id="gap"><option value="0">语义辅助</option><option value="-1">慢速练习</option><option value="35">0.7 秒</option><option value="55">1.1 秒</option><option value="80">1.6 秒</option></select></label>
<button id="hold" aria-pressed="false">我还没说完</button><button id="sendNow">立即发送</button>
<label id="coachOptions">反馈 <select id="feedback"><option value="live">即时提示</option><option value="after">结束后看</option><option value="off">关闭</option></select></label>
</div>
<details style="margin-top:8px"><summary>设备与隐私</summary>
<div class="row"><label>麦克风 <select id="mic"><option value="">系统默认</option></select></label>
<label>收听方式 <select id="outputMode"><option value="headphones">耳机</option><option value="speaker">外放防回声</option></select></label>
<button id="sampleRoom">测底噪 · 1.5 秒</button><small id="roomStatus" role="status">可选，采样时请保持安静。仅计算音量。</small>
<button id="devices">刷新列表</button><button id="mute" aria-pressed="false">静音</button>
<label>输入 <meter id="level" min="0" max="1" value="0"></meter></label>
<button id="speaker">试听扬声器</button></div>
<details><summary>本机诊断</summary>
<p>仅列程序版本、资源是否就绪、语音能力和本页计时。不含设备名称、录音或转写。</p>
<button id="showReport">生成预览</button><button id="copyReport" disabled>复制已审阅的报告</button>
<button id="clearReport">清除报告</button><small id="reportStatus" role="status"></small>
<textarea id="report" aria-label="诊断报告预览" rows="8" readonly style="display:block;width:100%"></textarea></details>
<small>点击对话或测底噪按钮才访问麦克风。切到后台或设备断开会停止收音。若拒绝过权限，请在浏览器地址栏的站点设置中重新允许。默认只在本页保留最近 10 轮，清空或刷新后释放。临时识别不计入对话。</small></details>
<form id="typedForm" class="row"><input id="typed" aria-label="用英语输入" maxlength="512" placeholder="也可以输入一句英语" style="min-width:0;flex:1;padding:9px">
<button type="submit" id="typeSend">发送文字</button></form>
<div id="history" aria-live="polite" style="max-height:320px;overflow:auto"></div>
<small id="sessionTime">本页语音练习尚未开始</small>
<div id="state" role="status"></div><small id="stats"></small>`;
el('tabs').after(box);
const token=document.querySelector('meta[name=session]').content;
const ui=document.querySelector('.grid'),openings=['Good evening! Table for two?','Can I get you something to drink?','Welcome! What would you like to order?','Would you like any sauce with that?','How was everything?'];
let calibrated=null,sampleTimer,conversationMs=0,voicedMs=0,cancelCount=0;
function activity(){
 if(typeof study!=='undefined')study?.sampleVoice?.(conversationMs,voicedMs);
 el('sessionTime').textContent='本页语音采集 '+(conversationMs/1000).toFixed(1)+' 秒 · 有效片段估算开口 '+
  (voicedMs/1000).toFixed(1)+' 秒 · 中断 '+cancelCount+' 轮';
}
function forgetCalibration(){
 calibrated=null;el('roomStatus').textContent='设备或模式已变更，可以重新测底噪。';
}
let scene=-1,ctx,stream,input,work,gate,mode='',life=0,waiting=false,first=true,muted=false;
let number=0,current=null,frames=0;
const history=[],rounds=[],state=s=>el('state').textContent=s;
const reviews=fn=>rounds.forEach(row=>{if(row.review)fn(row.review)});
const welcome=()=>scene===2?'/welcome':'/audio/'+(scene*8)+'.wav';
el('coachOptions').hidden=!window.SpeakFlowCoach;
el('feedback').onchange=()=>{
 endReview('');
 const setting=el('feedback').value;
 reviews(review=>review.setMode(setting));
 for(const {detail} of rounds)if(detail){
  detail.action.hidden=setting==='off';detail.output.textContent='';
 }
};
function controls(){
 ui.inert=!!mode;el('tabs').inert=!!mode;
 el('single').disabled=!!mode&&(mode!=='single'||waiting);
 el('single').textContent=mode==='single'&&!waiting?'结束并发送':'逐句说话';
 el('auto').disabled=!!mode;el('stopAI').disabled=!mode&&!player.current;
 el('fresh').disabled=!!mode;
 el('mic').disabled=el('outputMode').disabled=el('sampleRoom').disabled=el('devices').disabled=!!mode;
 el('mute').disabled=!stream||mode==='sample';
 el('mute').textContent=muted?'取消静音':'静音';
 el('mute').setAttribute('aria-pressed',String(muted));
 el('speaker').disabled=!!mode;
 el('sendNow').disabled=!gate||waiting||muted;
 el('hold').disabled=mode!=='auto'||!gate||muted;
 el('hold').textContent=gate?.hold?'恢复自动断句':'我还没说完';
 el('hold').setAttribute('aria-pressed',String(!!gate?.hold));
 el('typed').disabled=el('typeSend').disabled=!!mode;
}
const player=new SpeechPlayback(playing=>{
 controls();
 if(playing)state(mode==='auto'?'AI 朗读中 · 可以开口打断':'AI 朗读中');
 else if(!waiting)state(muted?'已静音':mode==='auto'?'正在听…':'可继续对话');
},()=>state('播放失败，请点重听。'));
function cut(){endReview();player.stop();reviews(r=>r.stopPlayback())}
function replay(urls){
 if(busy||mode||document.hidden)return;
 halt();cut();
 for(const url of urls)player.add(url);
}
function line(parent,role,text,urls){
 const p=document.createElement('p');p.style.margin='6px 0';p.textContent=role+'　'+text+' ';
 if(urls){
  const btn=document.createElement('button');btn.textContent='重听';btn.onclick=()=>replay(urls);
  p.append(btn);
 }
 parent.append(p);
 const list=el('history');list.scrollTop=list.scrollHeight;
 return p;
}
let reportVersion=0,lastMetrics=null,cancelReplies=0;
function clearReport(){
 reportVersion++;el('report').value='';el('copyReport').disabled=true;el('reportStatus').textContent='';
}
async function requestCancellation(id,track){
 for(let attempt=0;attempt<2;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1800);
  try{
   const ack=await(await post('cancel',null,id,controller.signal)).json();
   if(ack.turn===id&&typeof ack.cancelled==='boolean'){
    if(track)cancelReplies++;
    return;
   }
  }catch(error){if(error.status===403)return}
  finally{clearTimeout(timer)}
 }
}
const numeric=x=>Number.isFinite(x)&&x>=0?Math.round(x):null;
el('showReport').onclick=async()=>{
 clearReport();
 const version=reportVersion,controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),5000);
 try{
  const data=await(await post('diagnostics',null,number,controller.signal)).json();
  if(reportVersion!==version||document.hidden)return;
  const keys=['对话程序','模型服务','本地对话','英语识别','语音合成'];
  const report={
   protocol:numeric(data.protocol),python:[numeric(data.python?.[0]),numeric(data.python?.[1])],
   course:data.course===true,audio:numeric(data.audio),
   resources:Object.fromEntries(keys.map(k=>[k,data.groups?.[k]===true])),
   microphoneSupported:!!navigator.mediaDevices?.getUserMedia,activeInput:!!stream,
   speakerMode:el('outputMode').value==='speaker',calibrated:!!calibrated,
   captureMs:conversationMs,voicedMs,cancelCount,cancelReplies,lastMetrics
  };
  el('report').value=JSON.stringify(report,null,2);el('copyReport').disabled=false;
  el('reportStatus').textContent='报告仅在本页生成。请先审阅，确认后可复制。';
 }catch{if(reportVersion===version)el('reportStatus').textContent='本地诊断不可用，请确认服务仍在运行。'}
 finally{clearTimeout(timer)}
};
el('clearReport').onclick=clearReport;
el('copyReport').onclick=async()=>{
 const value=el('report').value;
 if(!value||document.hidden)return;
 try{await navigator.clipboard.writeText(value);el('reportStatus').textContent='已复制审阅的内容。'}
 catch{el('report').select();el('reportStatus').textContent='无法访问剪贴板，可以手动复制。'}
};
async function post(path,body,id,signal,length=0){
 const headers={'X-Session':token,'X-Scene':String(scene),'X-Turn':String(id)};
 if(length)headers['X-Context-Bytes']=String(length);
 const response=await fetch('/'+path,{method:'POST',headers,body,signal});
 if(!response.ok){
  const error=Error((await response.json()).error||'请重新启动服务');
  error.status=response.status;throw error;
 }
 return response;
}
function abortTurn(){
 if(!current)return;
 cancelCount++;activity();
 const job=current;current=null;
 clearTimeout(job.timer);job.controller.abort();waiting=false;
 if(job.reply)job.reply.textContent='本轮已中断，未加入上下文。';
 requestCancellation(job.id,true);
}
async function preview(pcm,signal){
 const id=++number;
 const cancel=()=>requestCancellation(id,false);
 signal.addEventListener('abort',cancel,{once:true});
 try{
  const result=await(await post('preview',pcm,id,signal)).json();
  return result.turn===id?result.text:'';
 }finally{signal.removeEventListener('abort',cancel)}
}
function closeMic(){
 clearTimeout(sampleTimer);activity();
 gate?.reset();work?.port.close();work?.disconnect();input?.disconnect();
 stream?.getTracks().forEach(t=>t.stop());ctx?.close();
 work=input=stream=ctx=gate=null;muted=false;el('level').value=0;
}
function stop(){
 life++;abortTurn();waiting=false;mode='';cut();closeMic();controls();
 reviews(r=>r.setFinished(true));
 state('已停止收音。可继续对话或切换课程。');
}
function reset(){
 clearReport();lastMetrics=null;
 stop();scene=slot(time).scene;first=true;
 reviews(r=>r.dispose());rounds.length=history.length=0;
 el('history').replaceChildren();el('stats').textContent='';el('typed').value='';
 el('scope').textContent=scenes[scene];line(el('history'),'服务员',openings[scene],[welcome()]);
 state('建议戴耳机。语义辅助会参考临时识别结果延长等待，单次最长 30 秒。');
 const resetId=++number;
 post('reset',null,resetId).catch(()=>{if(number===resetId)state('服务未连接或会话已过期，请刷新页面。')});
}
function onset(){
 abortTurn();cut();controls();state('听到你在说话…');
}
let reviewJob=null;
function endReview(message='本次点评已停止。'){
 const job=reviewJob;
 if(!job)return;
 reviewJob=null;clearTimeout(job.timer);job.controller.abort();
 job.output.textContent=message;job.cancel.hidden=true;
 requestCancellation(job.id,false);
}
function addFeedback(record){
 const action=document.createElement('button'),cancel=document.createElement('button'),output=document.createElement('p');
 action.textContent='课后点评本句';cancel.textContent='停止点评';cancel.hidden=true;
 output.setAttribute('role','status');output.style.whiteSpace='pre-wrap';
 record.detail={action,cancel,output};action.hidden=el('feedback').value==='off';
 const clear=()=>{
  if(reviewJob?.record===record)endReview('');
  output.textContent='';
 };
 record.review.element.addEventListener?.('input',clear);
 record.review.element.addEventListener?.('click',clear);
 cancel.onclick=()=>{if(reviewJob?.record===record)endReview()};
 action.onclick=async()=>{
  if(mode||current||busy||document.hidden||reviewJob||el('feedback').value==='off')return;
  const input=record.review.getReview();
  if(!history.includes(record.turn)||slot(time).scene!==scene){
   output.textContent='这轮已移出当前对话。';return;
  }
  if(!input?.confirmed||!input.finished||input.ignored||input.mode==='off'){
   output.textContent='请先结束对话、核对文字并点击“按修正稿复查”。';return;
  }
  const text=input.current.trim();
  if(!text||text.length>512){output.textContent='请确认一条不超过 512 字符的句子。';return}
  if(!window.confirm('仅把这句确认稿交给本机模型点评？不带对话历史，不会改变模拟订单。'))return;
  halt();cut();
  const job=reviewJob={record,output,cancel,id:++number,controller:new AbortController()};
  output.textContent='本机点评中，可以直接开始下一轮对话。';cancel.hidden=false;
  job.timer=setTimeout(()=>{if(reviewJob===job)endReview('点评超时，保留已有规则提示。')},15000);
  try{
   const response=await post('review',JSON.stringify({text}),job.id,job.controller.signal);
   const data=await response.json();
   if(job!==reviewJob)return;
   const latest=record.review.getReview();
   if(!latest?.confirmed||latest.current.trim()!==text||latest.ignored||latest.mode==='off'||document.hidden){
    output.textContent='';return;
   }
   const labels={grammar:'语法',wording:'表达',tone:'语气',acceptable:'表达可用'};
   const r=data.review;
   if(data.turn!==job.id||!r||!Object.hasOwn(labels,r.kind)||!Array.isArray(r.practice)||r.practice.length!==2||
     ![r.evidence,r.explanation,r.rewrite,...r.practice].every(t=>typeof t==='string'&&t.trim()&&t.length<=512)||
     !text.includes(r.evidence))throw Error('无效点评');
   output.textContent=['本机模型建议 · '+labels[r.kind],'依据　'+r.evidence,'说明　'+r.explanation,
    '参考　'+r.rewrite,'换个说法练习 1　'+r.practice[0],'换个说法练习 2　'+r.practice[1]].join('\n');
  }catch(error){
   if(reviewJob===job)output.textContent=error.status===409?'对话优先，点评已暂停。':'未取得可靠点评，保留已有规则提示。';
  }finally{
   clearTimeout(job.timer);
   if(reviewJob===job){reviewJob=null;cancel.hidden=true}
  }
 };
 record.element.append(action);record.element.append(cancel);record.element.append(output);
}
function allowRevision(record){
 if(!record.review)return;
 const retry=document.createElement('button');
 retry.textContent='用修正稿重新回答';
 retry.onclick=()=>{
  if(busy||mode||current||document.hidden)return;
  if(record.turn!==history.at(-1)||slot(time).scene!==scene){
   state('只能重答最近一轮。更早的句子可单独复查。');return;
  }
  const review=record.review.getReview(),text=review?.current.trim();
  if(!review?.confirmed||!review.edited||!text||text===record.turn[0]){state('请先修改并确认本句转写。');return}
  if(text.length>512){state('修正稿超过 512 个字符，请缩短。');return}
  if(!window.confirm('用本句修正稿替换最近一轮并重新回答？不会改动餐厅练习中的订单。'))return;
  halt();mode='text';submit(null,false,text,record);
 };
 record.element.append(retry);
 addFeedback(record);
}
async function submit(pcm,capped=false,typed='',replace=null,stats=null){
 const manual=mode==='single';
 if(manual)closeMic();
 if(!pcm&&!typed){if(manual)stop();controls();state(manual?'请再说一次。':'正在听…');return}
 abortTurn();cut();
 const job=current={id:++number,controller:new AbortController(),partial:[]};
 const started=performance.now();
 let firstPlay=null,record=null;
 waiting=true;controls();state((capped?'已达 30 秒，自动发送。':'')+'正在本机处理…');
 job.timer=setTimeout(()=>{
  if(current===job){stop();state('本轮超时，已停止收音。请确认服务后重试。')}
 },90000);
 try{
  const prefix=new TextEncoder().encode(JSON.stringify({pairs:replace?history.slice(0,-1):history,text:typed}));
  const audio=pcm?new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength):new Uint8Array();
  const body=new Uint8Array(prefix.length+audio.length);
  body.set(prefix);body.set(audio,prefix.length);
  const response=await post('stream',body,job.id,job.controller.signal,prefix.length);
  if(current!==job)return;
  const parser=new ReplyStream(job.id,text=>{
   if(current!==job)return;
   const element=document.createElement('div');el('history').append(element);
   record={element};rounds.push(record);
   if(rounds.length>10){
    const old=rounds.shift();old.review?.dispose();old.element.remove();
   }
   line(element,replace?'你（修正稿）':'你',text);
   if(window.SpeakFlowCoach){
    record.review=window.SpeakFlowCoach.createReview(text,pcm,{
     mode:el('feedback').value,finished:false,
     beforePlay(){if(mode||busy||document.hidden)return false;halt();cut();return true}
    });
    element.append(record.review.element);
   }
   job.reply=line(element,'服务员','正在回答…');
  },(url,phrase)=>{
   if(current!==job)return;
   job.partial.push(phrase);
   job.reply.textContent='服务员　'+job.partial.join(' ');
   player.add(url,()=>{
    if(firstPlay===null){
     firstPlay=Math.round(performance.now()-started);
     if(lastMetrics?.id===job.id)lastMetrics.playMs=firstPlay;
     if(number===job.id)el('stats').textContent+=' · 首次播放事件 '+firstPlay+' ms';
    }
   });
  });
  const data=await parser.read(response,job.controller.signal);
  if(current!==job)return;
  if(!Array.isArray(data.ms)||!Number.isFinite(data.firstReady)||!Number.isFinite(data.queueMs))throw Error('计时数据缺失');
  job.reply.remove();line(record.element,'服务员',data.reply,data.segments);
  if(replace){
   history.pop();
   line(replace.element,'已替换','此轮仅供对照，不再发送给模型。');
  }
  record.turn=[data.text.slice(0,1024),data.reply.slice(0,1024)];
  history.push(record.turn);
  if(history.length>10)history.shift();
  allowRevision(record);
  if(!replace){
   try{restaurantPanel?.offer(data.text)}
   catch{console.warn('无法带入餐厅练习草稿。')}
  }
  const [asr,model,synthesis,total]=data.ms;
  lastMetrics={id:job.id,queueMs:numeric(data.queueMs),asrMs:numeric(asr),firstTokenMs:numeric(data.firstTokenMs),
   generationMs:numeric(model),synthesisMs:numeric(synthesis),readyMs:numeric(data.firstReady),
   playMs:numeric(firstPlay),serverMs:numeric(total)};
  const capture=stats?'采集 '+stats.captureMs+' ms · 末尾静音 '+stats.quietMs+' ms · ':'文字输入 · ';
  const tokenTime=Number.isFinite(data.firstTokenMs)?' · 模型首段文本 '+data.firstTokenMs+' ms':'';
  el('stats').textContent='第 '+job.id+' 号请求 · '+capture+'排队 '+data.queueMs+' ms · 识别 '+asr+' ms'+tokenTime+' · 回复 '+model+
   ' ms · 合成 '+synthesis+' ms · 首段就绪 '+data.firstReady+' ms · 服务总计 '+total+' ms'+
   (firstPlay==null?'':' · 首次播放事件 '+firstPlay+' ms');
  if(!player.current)state(mode==='auto'?'正在听…':'可继续对话');
 }catch(error){
  if(current!==job)return;
  if(job.reply)job.reply.textContent='回复未完成，未加入上下文。';
  if(error.status===400){state(error.message)}
  else{
   stop();
   state(error.status===403?'页面已过期，已停止收音。请刷新页面。':'本地服务连接或处理失败，已停止收音。请确认服务后重新开始。');
  }
 }finally{
  clearTimeout(job.timer);
  if(current===job){
   current=null;waiting=false;
   if(mode!=='auto'){mode='';record?.review?.setFinished(true)}
   controls();
  }
 }
}
async function devices(){
 const select=el('mic'),old=select.value;
 try{
  const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');
  select.replaceChildren(new Option('系统默认',''));
  inputs.forEach((d,i)=>{if(d.deviceId&&d.deviceId!=='default')select.append(new Option(d.label||'麦克风 '+(i+1),d.deviceId))});
  if(inputs.some(d=>d.deviceId===old))select.value=old;
 }catch{state('无法读取设备列表，请检查浏览器权限或使用文字输入。')}
}
async function start(kind){
 if(busy){state('请先结束课程跟读录音。');return}
 if(mode==='single'&&gate)return gate.finish();
 if(mode||document.hidden)return;
 halt();cut();if(scene!==slot(time).scene)reset();
 const ticket=++life;mode=kind;waiting=true;controls();state('正在开启麦克风…');
 try{
  const audio=ctx=new AudioContext({sampleRate:16000});
  await audio.resume();
  await audio.audioWorklet.addModule('/capture.js');
  if(ticket!==life)return;
  const device=el('mic').value;
  const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,
   noiseSuppression:true,autoGainControl:true,...(device?{deviceId:{exact:device}}:{})}});
  if(ticket!==life){mic.getTracks().forEach(t=>t.stop());return}
  for(const track of mic.getTracks())track.addEventListener?.('ended',()=>{
   if(ticket===life&&stream===mic){stop();state('麦克风已断开，请重新连接后开始对话。')}
  });
  stream=mic;input=audio.createMediaStreamSource(mic);
  work=new AudioWorkletNode(audio,'capture',{numberOfOutputs:0});
  const sample=kind==='sample'?new RoomSample():null;
  const ready=(pcm,capped,stats)=>{
   if(pcm){voicedMs+=stats.voicedMs;activity()}
   submit(pcm,capped,'',null,stats);
  };
  gate=new VoiceGate(onset,ready,kind==='single',Number(el('gap').value),preview);
  gate.environment=el('outputMode').value;
  if(calibrated?.device===device)gate.noise=calibrated.level;
  work.port.onmessage=e=>{
   if(ticket!==life||!gate||muted)return;
   if(++frames%5===0){
    let peak=0;for(const x of e.data)peak=Math.max(peak,Math.abs(x));
    el('level').value=Math.min(1,peak*3);
   }
   if(sample){
    const result=sample.add(e.data);
    if(result){
     calibrated=result.ok?{device,level:result.level}:null;
     stop();
     el('roomStatus').textContent=result.ok?'已按当前设备底噪调整。':'环境较吵或有讲话，请重测或使用逐句说话。';
    }
    return;
   }
   conversationMs+=20;
   if(frames%25===0)activity();
   gate.push(e.data,!!player.current);
  };
  input.connect(work);waiting=false;controls();
  if(sample){
   state('请保持安静，正在测量底噪。');
   sampleTimer=setTimeout(()=>{if(ticket===life){stop();state('未收到完整输入，请检查设备后重试。')}},6000);
   return;
  }
  state(kind==='single'?'正在听，讲完点结束并发送。':'正在听，停顿后自动提交。');
  if(first&&kind==='auto')player.add(welcome());
  first=false;
 }catch(e){if(ticket===life){stop();state('无法打开麦克风，请检查授权或改用文字。'+e.name)}}
}
el('single').onclick=()=>start('single');el('auto').onclick=()=>start('auto');
el('stopAI').onclick=stop;el('fresh').onclick=reset;
el('hold').onclick=()=>{
 if(!gate||mode!=='auto')return;
 gate.hold=!gate.hold;controls();
 state(gate.hold?'请继续说，最多 30 秒。点立即发送结束。':'已恢复自动断句。');
};
el('sendNow').onclick=()=>{if(gate&&!waiting)gate.finish()};
el('typedForm').onsubmit=event=>{
 event.preventDefault();
 const text=el('typed').value.trim();
 if(!text||busy||mode||document.hidden)return;
 halt();if(scene!==slot(time).scene)reset();
 mode='text';el('typed').value='';submit(null,false,text);
};
el('sampleRoom').onclick=()=>start('sample');
el('mic').onchange=el('outputMode').onchange=forgetCalibration;
navigator.mediaDevices?.addEventListener?.('devicechange',forgetCalibration);
el('devices').onclick=devices;
navigator.mediaDevices?.addEventListener?.('devicechange',devices);
el('speaker').onclick=()=>replay([welcome()]);
el('mute').onclick=()=>{
 if(!stream)return;
 muted=!muted;stream.getTracks().forEach(t=>t.enabled=!muted);
 gate?.reset();el('level').value=0;controls();
 state(muted?'已静音，未发送的录音已清除。':'正在听…');
};
el('quit').onclick=async()=>{
 if(!window.confirm('退出将关闭所有标签页的本地 AI 服务。确定退出吗？'))return;
 stop();halt();abandon();reviews(r=>r.dispose());rounds.length=history.length=0;el('history').replaceChildren();
 try{await post('quit',null,++number);state('服务已退出，请关闭页面。')}catch{state('服务未连接。')}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',()=>{
 clearReport();lastMetrics=null;
 stop();reviews(r=>r.dispose());rounds.length=history.length=0;
 el('typed').value='';el('history').replaceChildren();
});
window.addEventListener('pageshow',event=>{if(event.persisted)reset()});
ui.addEventListener('click',cut,true);
new MutationObserver(()=>{if(!mode&&slot(time).scene!==scene)reset()}).observe(el('tabs'),{childList:true});
el('gap').onchange=()=>{if(gate)gate.gap=Number(el('gap').value)};
reset();
})();
