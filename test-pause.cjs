const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
process.chdir(__dirname);
const ctx={module:{},AbortController:class{
 constructor(){this.signal={aborted:false}}
 abort(){this.signal.aborted=true}
}};
vm.runInNewContext(fs.readFileSync('vad.js','utf8'),ctx);
const VoiceGate=ctx.module.exports;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const talk=Float32Array.from({length:320},(_,i)=>Math.sin(i*.1)*.2);
const quiet=new Float32Array(320);
(async()=>{
 for(const [text,gap] of [["I'd like a",145],['With',145],['I want',145],['um',110],['Yes, please.',55],['A table for two.',63],['',95]]){
  let sent=0;
  const g=new VoiceGate(()=>{},()=>sent++,false,0,async()=>text);
  for(let i=0;i<20;i++)g.push(talk);
  for(let i=0;i<25;i++)g.push(quiet);
  await flush();
  for(let i=25;i<gap-1;i++)g.push(quiet);
  assert.equal(sent,0);
  g.push(quiet);assert.equal(sent,1);
 }
 let sent=[],starts=0,probes=[];
 const g=new VoiceGate(()=>starts++,(pcm,cap)=>sent.push({pcm,cap}),false,0,
   (pcm,signal)=>new Promise(resolve=>probes.push({resolve,signal})));
 const feed=(n,frame)=>{while(n-->0)g.push(frame)};
 feed(24,talk);feed(40,quiet);feed(15,talk);
 assert(probes[0].signal.aborted);assert.equal(starts,1);
 probes[0].resolve('Yes');await flush();
 feed(60,quiet);assert.equal(sent.length,0);
 probes[1].resolve('no onions and');await flush();
 feed(80,quiet);assert.equal(sent.length,0);
 feed(20,talk);g.finish();assert.equal(sent.length,1);
 assert.equal(sent[0].pcm.length,(24+40+15+140+20)*320);
 assert.equal(sent[0].cap,false);
 feed(25,talk);g.hold=true;feed(200,quiet);assert.equal(sent.length,1);
 feed(1275,quiet);assert.equal(sent.length,2);assert(sent[1].cap);
 g.gap=0;feed(25,talk);feed(95,quiet);assert.equal(sent.length,3);
 g.gap=35;feed(20,talk);feed(35,quiet);assert.equal(sent.length,4);
 g.gap=-1;feed(25,talk);feed(50,quiet);probes.at(-1).resolve('yes');await flush();
 feed(54,quiet);assert.equal(sent.length,4);feed(1,quiet);assert.equal(sent.length,5);
 g.manual=true;feed(20,talk);feed(160,quiet);assert.equal(sent.length,5);
 g.finish();assert.equal(sent.length,6);
 let startsOnSpeaker=0,report;
 const external=new VoiceGate(()=>startsOnSpeaker++,(pcm,cap,stats)=>{report=stats},false,35);
 external.environment='speaker';
 for(let i=0;i<9;i++)external.push(talk,true);
 assert.equal(startsOnSpeaker,0);
 external.push(talk,true);assert.equal(startsOnSpeaker,1);
 for(let i=0;i<35;i++)external.push(quiet);
 assert.equal(report.captureMs,900);assert.equal(report.quietMs,700);assert.equal(report.voicedMs,200);
 // A soft first syllable can precede 200 ms of confirmed speech during playback.
 const soft=Float32Array.from(talk,x=>x*.1);
 let retained,startsOnNoise=0;
 const delayed=new VoiceGate(()=>{},pcm=>{retained=pcm},false,55);
 delayed.environment='speaker';
 for(let i=0;i<100;i++)delayed.push(quiet,true);
 for(let i=0;i<30;i++)delayed.push(soft,true);
 for(let i=0;i<10;i++)delayed.push(talk,true);
 assert.equal(delayed.frames.length,48);
 for(let i=0;i<55;i++)delayed.push(quiet);
 assert.equal(retained.length,(48+55)*320);
 assert.equal(retained[8*320+10],Math.round(32767*soft[10]));
 // Low stationary white noise can cross the simple energy threshold for many frames.
 let seed=31;
 const background=new VoiceGate(()=>startsOnNoise++,()=>{});
 for(let i=0;i<100;i++)background.push(Float32Array.from(quiet,()=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return ((seed>>>8)/0x800000-1)*Math.sqrt(3)*.012;
 }));
 assert.equal(startsOnNoise,0);
 assert.equal(background.frames.length,16);
 for(let i=0;i<10;i++)background.push(talk);
 assert.equal(startsOnNoise,1);
 const quietVoice=new VoiceGate(()=>startsOnNoise++,()=>{});
 for(let i=0;i<10;i++)quietVoice.push(soft);
 assert.equal(startsOnNoise,2);
 console.log('PASS provisional endpoint, late results, rejoin, hold, cap, slow and fixed gaps');
})().catch(e=>{console.error(e);process.exitCode=1});
