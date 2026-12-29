// Headless Node harness. Uses no browser and no microphone.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const origin=process.argv[2],nodes=[],requests=[];
function node(){const n={style:{},children:[],append(...v){this.children.push(...v)},after(){},setAttribute(){},replaceChildren(){this.children=[]},addEventListener(){},remove(){}};nodes.push(n);return n}
const find=id=>nodes.find(n=>n.id===id);
(async()=>{
 let token='test',samples=new Float32Array(16000).fill(.1);
 if(origin){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  token=(await(await fetch(origin)).text()).match(/content="([a-f0-9]{40})"/)[1];
  samples=Float32Array.from(new Int16Array(Uint8Array.from(fs.readFileSync(0)).buffer),x=>x/32768);
 }
 const ctx={window:{addEventListener(){}},busy:false,el:node,halt(){},time:0,slot:()=>({index:0}),clips:new Map(),
  document:{createElement:node,addEventListener(){},querySelector:()=>({content:token})},
  setTimeout,clearTimeout,AbortController,Blob,URL,
  OfflineAudioContext:class{async decodeAudioData(){return {length:samples.length,numberOfChannels:1,getChannelData:()=>samples}}},
  fetch:async(path,options)=>{
   requests.push(path);assert.equal(path,'/preview');assert.equal(options.body.length,samples.length);
   if(origin)return fetch(origin+path,{...options,headers:{...options.headers,Origin:origin}});
   return {ok:true,json:async()=>({turn:1,text:"I'd like the grilled chicken, please."})}
  }};
 for(const file of ['coach.js','readback.js'])vm.runInNewContext(fs.readFileSync(file,'utf8'),ctx);
 const api=ctx.window.SpeakFlowReadback;
 assert(find('checkClip').disabled);
 api.remember('clip',new Blob([samples]));api.sync(0,'clip',false);
 assert.equal(requests.length,0);assert(!find('checkClip').disabled);
 await find('checkClip').onclick();
 assert.match(find('transcript').textContent,/grilled chicken/i);
 assert.equal(find('readbackReview').children.length,1,find('readbackStatus').textContent);
 api.sync(1,undefined,false);
 assert.equal(find('transcript').textContent,'');assert(find('checkClip').disabled);
 console.log('PASS opt-in review, transcription, feedback and reset',origin?'local Whisper':'mock');
})().catch(e=>{console.error(e);process.exitCode=1});
