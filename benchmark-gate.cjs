'use strict';
// Non-realtime replay. Use the same worklet, frame gate and PCM conversion as the page.
const fs=require('node:fs'), vm=require('node:vm');
const Gate=require('./vad.js');
const {percentile}=require('./speech_quality.cjs');
const FRAME=320, LEAD=25, TAIL=160;
let Capture;
vm.runInNewContext(fs.readFileSync(require.resolve('./capture.js'),'utf8'),{
 Float32Array, AudioWorkletProcessor:class{constructor(){this.port={}}},
 registerProcessor(name,processor){if(name==='capture')Capture=processor}
});
function check(ok){if(!ok)throw Error('Invalid offline audio fixture or capture frame')}

function unpack(bytes){
 const clips=[];
 let offset=0;
 while(offset<bytes.length){
  check(offset+4<=bytes.length);
  const n=bytes.readUInt32LE(offset);offset+=4;
  check(n>=4000&&n<=12*16000&&offset+4*n<=bytes.length);
  const samples=new Float32Array(n);
  for(let j=0;j<n;j++){
   const v=bytes.readFloatLE(offset);offset+=4;
   check(Number.isFinite(v)&&Math.abs(v)<=1);
   samples[j]=v;
  }
  clips.push(bounds(samples));
 }
 check(clips.length>=2);
 return clips;
}

// Fixed AC-RMS landmarks on the clean input. Do not infer words or audible device latency.
function bounds(samples){
 let first=-1,last=-1;
 for(let i=0;i<samples.length;i+=FRAME){
  let sum=0,squares=0;
  for(let j=i;j<Math.min(samples.length,i+FRAME);j++){
   const v=samples[j];sum+=v;squares+=v*v;
  }
  if(squares/FRAME-(sum/FRAME)**2>.008**2){
   if(first<0)first=i;
   last=i+FRAME;
  }
 }
 check(first>=0&&last>first);
 return {samples,first,last};
}

function signal(clip,{speech=true,echo=null,noise=0,seed=1}={}){
 const data=new Float32Array((LEAD+Math.ceil(clip.samples.length/FRAME)+TAIL)*FRAME);
 if(speech)data.set(clip.samples,LEAD*FRAME);
 if(echo){
  for(let i=3*FRAME;i<Math.min(data.length-75*FRAME,echo.length+3*FRAME);i++){
   data[i]+=.025*echo[i-3*FRAME];
  }
 }
 if(noise){
  for(let i=0;i<data.length-75*FRAME;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   data[i]+=((seed>>>8)/0x800000-1)*Math.sqrt(3)*noise;
  }
 }
 return data;
}

function paired(a,b){
 const pause=80*FRAME;
 const data=new Float32Array((LEAD+TAIL)*FRAME+(a.last-a.first)+(b.last-b.first)+pause);
 data.set(a.samples.subarray(a.first,a.last),LEAD*FRAME);
 data.set(b.samples.subarray(b.first,b.last),LEAD*FRAME+a.last-a.first+pause);
 return data;
}

function validatePcm(input,end,pcm,stats){
 check(pcm.byteLength>=8000&&pcm.byteLength<=960000&&pcm.length===stats.captureMs*16);
 check(Number.isInteger(stats.voicedMs)&&stats.voicedMs>=140&&stats.voicedMs<=stats.captureMs);
 const raw=new DataView(pcm.buffer,pcm.byteOffset,pcm.byteLength);
 let peak=0;
 for(let j=0;j<pcm.length;j++){
  const value=raw.getInt16(j*2,true);
  const sample=input[end-pcm.length+j];
  check(value===Math.round(32767*Math.min(1,Math.max(-1,sample))));
  peak=Math.max(peak,Math.abs(value));
 }
 check(peak/32768>=.008);
}

async function replay(data,{mode=null,gap=55,hint=null}={}){
 check(data.length%FRAME===0);
 let playing=!!mode,offset=0,probes=0;
 const starts=[],turns=[];
 const gate=new Gate(()=>{
  starts.push(offset);playing=false;
 },(pcm,capped,stats)=>{
  check(!capped);
  if(pcm){
   validatePcm(data,offset,pcm,stats);
   turns.push({from:offset-pcm.length,to:offset,quiet:stats.quietMs});
  }
 },false,gap,hint===null?null:async()=>{probes++;return hint});
 gate.environment=mode||'headphones';
 const worklet=new Capture();
 worklet.port.postMessage=frame=>{
  check(frame.length===FRAME);
  offset+=FRAME;
  gate.push(frame.slice(),playing); // structured clone, as in the browser
 };
 for(let i=0;i<data.length;i+=128){
  check(worklet.process([[data.subarray(i,i+128)]]));
  if(gate.probing&&gate.hint===null)await Promise.resolve();
 }
 check(offset===data.length);
 return {starts,turns,probes,unfinished:gate.active};
}

function timing(list){
 return {n:list.length,min:percentile(list,0),p50:percentile(list,.5),p95:percentile(list,.95),max:percentile(list,1)};
}
async function measure(clips){
 const lanes={};
 for(const name of ['clean','headphones','speaker','slowNoise']){
  lanes[name]={singleTurns:0,missed:0,unfinished:0,extraStarts:0,clippedInitial:0,onsetMs:[],endMs:[]};
 }
 const controls={noise:0,headphoneEcho:0,speakerEcho:0};
 const pairs={continued:0,separated:0};
 for(let i=0;i<clips.length;i++){
  const a=clips[i],b=clips[(i+1)%clips.length];
  const first=LEAD*FRAME+a.first,last=LEAD*FRAME+a.last;
  const mixed={echo:b.samples,noise:.002,seed:i+17};
  const overlap=signal(a,mixed);
  const hiss={noise:.012,seed:i+17};
  for(const [name,data,options] of [
   ['clean',signal(a),{}],
   ['headphones',overlap,{mode:'headphones'}],
   ['speaker',overlap,{mode:'speaker'}],
   ['slowNoise',signal(a,hiss),{gap:-1,hint:'Yes'}]
  ]){
   const lane=lanes[name];
   const {turns,starts,unfinished}=await replay(data,options);
   lane.extraStarts+=Math.max(0,starts.length-1);
   if(unfinished)lane.unfinished++;
   if(!turns.length){if(!unfinished)lane.missed++;continue}
   if(turns[0].from>first)lane.clippedInitial++;
   if(turns.length===1&&starts.length===1&&!unfinished&&turns[0].to>=last&&
      turns[0].quiet===(options.gap===-1?2100:1100)){
    lane.singleTurns++;
    lane.onsetMs.push((starts[0]-first)/16);
    lane.endMs.push((turns[0].to-last)/16);
   }
  }
  const echo=signal(a,{...mixed,speech:false});
  for(const [name,data,mode] of [
   ['noise',signal(a,{...hiss,speech:false}),null],
   ['headphoneEcho',echo,'headphones'],['speakerEcho',echo,'speaker']
  ]){
   controls[name]+=(await replay(data,{mode})).starts.length;
  }
  const sample=paired(a,b);
  for(const [name,hint,n] of [['continued',"I'd like",1],['separated','Yes',2]]){
   const run=await replay(sample,{gap:0,hint});
   if(run.probes>=2&&run.starts.length===n&&run.turns.length===n&&!run.unfinished&&
      run.turns.at(-1).to>=sample.length-TAIL*FRAME&&
      run.turns.every(turn=>turn.quiet===(n===1?2900:1100)))pairs[name]++;
  }
 }
 for(const lane of Object.values(lanes)){
  lane.onsetMs=timing(lane.onsetMs);lane.endMs=timing(lane.endMs);
 }
 const passed=Object.values(lanes).every(x=>x.singleTurns===clips.length&&!x.clippedInitial)
  &&Object.values(controls).every(x=>x===0)&&Object.values(pairs).every(x=>x===clips.length);
 return {files:clips.length,lanes,falseStarts:controls,pairs,passed};
}

module.exports={unpack,bounds,replay,measure};
if(require.main===module){
 (async()=>console.log(JSON.stringify(await measure(unpack(fs.readFileSync(0))))))()
 .catch(()=>{console.error('Offline replay failed');process.exitCode=1});
}
