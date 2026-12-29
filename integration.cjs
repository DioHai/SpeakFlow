const fs=require('fs'),vm=require('vm'),assert=require('assert');
process.chdir(__dirname);
const elems={},contexts=[];let port,audio,stops=0,turns=0,fault=0,late,cancels=0;
const offered=[],retries=[];let confirmed=true;
const actions=[],reviewRequests=[];let approved=false,reviewCase='ok',releaseReview;
function el(id){return elems[id]??={value:id==='gap'?'55':'',selectedIndex:0,style:{},after(){},before(){},append(x){if(x.textContent==='用修正稿重新回答')retries.push(x);if(x.textContent==='课后点评本句')actions.push({button:x});if(x.textContent==='停止点评')actions.at(-1).cancel=x;else if(x.style?.whiteSpace==='pre-wrap')actions.at(-1).output=x},remove(){},setAttribute(){},replaceChildren(){},addEventListener(){}}}
function reply(turn){
 const parts=[
  {type:'text',text:'Yes'},
  {type:'audio',text:'Welcome.',audio:'dGVzdA=='},
  {type:'done',reply:'Welcome.',firstReady:3,queueMs:0,ms:[1,2,3,6]}
 ].map(e=>JSON.stringify({...e,turn})).join('\n')+'\n';
 const chunks=[parts.slice(0,11),parts.slice(11,41),parts.slice(41)];
 return {ok:true,body:{getReader:()=>({cancel(){},releaseLock(){},async read(){
  if(!chunks.length)return {done:true};
  return {done:false,value:chunks.shift()};
 }})}};
}
const ctx={window:{addEventListener(){}},document:{getElementById:el,createElement:()=>el(Math.random()),querySelector:s=>el(s),addEventListener(){}},
 MutationObserver:class{observe(){}},setInterval(){},performance,console,
 setTimeout(){return 1},clearTimeout(){},
 TextEncoder:class{encode(s){return Uint8Array.from(s,c=>c.charCodeAt(0))}},
 TextDecoder:class{decode(s){return s||''}},
 AbortController:class{constructor(){this.signal={aborted:false}}abort(){this.signal.aborted=true}},
 Audio:class{constructor(){audio=this}play(){return Promise.resolve()}pause(){this.paused=true}},
 AudioContext:class{constructor(){this.audioWorklet={async addModule(){}}}async resume(){}createMediaStreamSource(){return {connect(){},disconnect(){}}}close(){}},
 AudioWorkletNode:class{constructor(){this.port=port={close(){}}}disconnect(){}},
 navigator:{mediaDevices:{async getUserMedia(){return {getTracks:()=>[{stop(){stops++}}]}}}},
 fetch:async(url,o)=>{
  if(url==='/review'){
   reviewRequests.push(JSON.parse(o.body));
   const response={ok:true,json:async()=>({turn:+o.headers['X-Turn'],review:{kind:'grammar',evidence:'cup',rewrite:'A cup of tea.',
    explanation:'点餐中可省略主语。',practice:reviewCase==='bad'?[]:['Two cups of tea.','A glass of milk.']}})};
   if(reviewCase==='wait')return new Promise(resolve=>releaseReview=()=>resolve(response));
   return response;
  }
  if(url==='/diagnostics')return {ok:true,json:async()=>({protocol:2,python:[3,10],audio:40,course:true,
   groups:{'本地对话':true,private:'secret'},name:'private device',text:'test phrase',token:'private token'})};
  if(url==='/cancel'){
   cancels++;
   if(cancels===1)throw Error('lost acknowledgement');
   return {ok:true,json:async()=>({turn:+o.headers['X-Turn'],cancelled:true})};
  }
  if(url!=='/stream')return {ok:true};
  const turn=Number(o.headers['X-Turn']);
  if(fault===-2)return new Promise(resolve=>late=()=>resolve(reply(turn)));
  if(fault===-1)throw new TypeError('offline');
  if(fault)return {ok:false,status:fault,json:async()=>({error:'音量低'})};
  const n=Number(o.headers['X-Context-Bytes']);
  const envelope=JSON.parse(String.fromCharCode(...o.body.slice(0,n)));
  assert(o.body.length-n>4000||envelope.text.length>0);
  contexts.push(envelope);turns++;return reply(turn);
 }};
ctx.window.confirm=()=>confirmed;
ctx.window.SpeakFlowCoach={createReview:()=>({
 element:{},releaseAudio(){},dispose(){},stopPlayback(){},setMode(){},setFinished(){},
 getReview:()=>({current:'A cup of tea.',edited:true,confirmed:approved,finished:true,mode:'after'})
})};
ctx.window.SpeakFlowRestaurant={createPanel:()=>({element:{},offer:t=>offered.push(t)})};
for(const f of ['course.js','app.js','vad.js','conversation.js','live.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),ctx);
const feed=(n,v)=>{for(let j=0;j<n;j++)port.onmessage({data:Float32Array.from({length:320},(_,i)=>Math.sin(i*.1)*v)})};
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
await el('auto').onclick();assert(audio&&!audio.paused);feed(5,.1);assert(!audio.paused);feed(1,.1);assert(audio.paused);
feed(30,.1);feed(55,0);await tick();assert.equal(turns,1);assert(!audio.paused);
feed(20,.1);assert(audio.paused);feed(55,0);await tick();assert.equal(turns,2);
el('stopAI').onclick();assert.equal(stops,1);
await el('single').onclick();feed(30,.1);feed(80,0);assert.equal(turns,2);
await el('single').onclick();await tick();assert.equal(turns,3);assert.equal(stops,2);
await el('auto').onclick();fault=400;
feed(30,.1);feed(55,0);await tick();
assert.equal(stops,2);assert.equal(el('state').textContent,'音量低');
for(const code of [-1,500]){
 if(code===500)await el('auto').onclick();
 fault=code;feed(30,.1);feed(55,0);await tick();
 assert.equal(stops,code===-1?3:4);assert.equal(el('auto').disabled,false);
 assert(el('state').textContent.includes('已停止收音'));
}
assert.equal(contexts[0].pairs.length,0);assert.equal(contexts[1].pairs.length,1);
el('fresh').onclick();
fault=-2;await el('auto').onclick();feed(30,.1);feed(55,0);await tick();
el('stopAI').onclick();assert.equal(cancels>0,true);
fault=0;late();await tick();
assert.equal(el('auto').disabled,false);
assert.equal(offered.length,3);
for(let n=0;n<12;n++){
 el('typed').value='Tea, please.';
 el('typedForm').onsubmit({preventDefault(){}});await tick();
}
assert.equal(contexts[3].pairs.length,0);
assert.equal(contexts.at(-1).pairs.length,10);
assert.equal(contexts.at(-1).text,'Tea, please.');
assert.equal(turns,15);
assert.equal(offered.length,15);
approved=true;
retries.at(-2).onclick();assert.equal(turns,15);
const retry=retries.at(-1);
confirmed=false;retry.onclick();await tick();assert.equal(turns,15);
confirmed=true;fault=500;retry.onclick();await tick();assert.equal(turns,15);
fault=0;retry.onclick();await tick();assert.equal(turns,16);
assert.equal(contexts.at(-1).pairs.length,9);
assert.equal(contexts.at(-1).text,'A cup of tea.');
assert.equal(offered.length,15);
retry.onclick();await tick();assert.equal(turns,16);
el('typed').value='Thank you.';el('typedForm').onsubmit({preventDefault(){}});await tick();
assert.equal(contexts.at(-1).pairs.length,10);assert.equal(offered.length,16);
const beforeStops=stops;
await el('sampleRoom').onclick();feed(74,.001);
assert.equal(stops,beforeStops);feed(1,.001);
assert.equal(stops,beforeStops+1);
assert(el('roomStatus').textContent.includes('已按'));
await el('sampleRoom').onclick();feed(75,.16);
assert(el('roomStatus').textContent.includes('较吵'));
assert.equal(turns,17);
el('mic').onchange();assert(el('roomStatus').textContent.includes('变更'));
assert(el('sessionTime').textContent.includes('估算开口'));
await el('showReport').onclick();
const summary=JSON.parse(el('report').value);
assert.equal(summary.audio,40);assert.equal(summary.resources['本地对话'],true);
assert.equal(summary.lastMetrics.asrMs,1);assert(summary.cancelReplies>=1);
assert(!/private|secret|test phrase|Tea, please/i.test(el('report').value));
el('clearReport').onclick();assert.equal(el('report').value,'');assert(el('copyReport').disabled);
const lateReport=el('showReport').onclick();el('clearReport').onclick();await lateReport;
assert.equal(el('report').value,'');
const item=actions.at(-1);
approved=false;await item.button.onclick();assert.equal(reviewRequests.length,0);
approved=true;confirmed=false;await item.button.onclick();assert.equal(reviewRequests.length,0);
confirmed=true;await item.button.onclick();assert.equal(reviewRequests.length,1);
assert.deepEqual(reviewRequests[0],{text:'A cup of tea.'});
assert(item.output.textContent.includes('Two cups of tea.'));
assert.equal(offered.length,16);assert.equal(turns,17);
reviewCase='bad';await item.button.onclick();assert(item.output.textContent.includes('保留已有规则提示'));
reviewCase='wait';const old=item.button.onclick();await tick();item.cancel.onclick();releaseReview();await old;
assert(item.output.textContent.includes('已停止'));assert(item.cancel.hidden);
const other=item.button.onclick();await tick();el('typed').value='The bill, please.';el('typedForm').onsubmit({preventDefault(){}});
await tick();releaseReview();await other;
assert(!item.output.textContent.includes('Two cups'));assert.equal(turns,18);
assert.equal(contexts.at(-1).pairs.length,10);assert.equal(offered.length,17);
el('feedback').value='off';el('feedback').onchange();assert(item.button.hidden);assert.equal(item.output.textContent,'');
console.log('PASS voice, disconnect, cancellation, typing and page-local context limit');
})().catch(e=>{console.error(e);process.exitCode=1});
