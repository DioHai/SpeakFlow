function unfinishedEnglish(text){
 const s=text.toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9' ]/g,' ').replace(/\s+/g,' ').trim();
 if(!s)return false;
 const tail=s.replace(/^(?:yes|no|okay|ok|please|well) /,'');
 if(/\b(want to|like to|need to|going to) (order|get|try|have|add|change|choose|ask for|request)$/.test(s))return true;
 if(/^(yes|no|okay|ok|sure|please|thank you|two|three|four|one|for two|no thanks|that's all|that is all|no more|nothing else|just water)$/.test(s))return false;
 if(/\b(uh+|um+|erm+|hmm+|eh+|let me (think|see)|give me a (moment|second)|how do i say|i mean|you know|well)$/.test(s))return true;
 if(/\b(a|an|the|some|another|this is|and|or|but|because|if|with|without|to|of|for|my|our|your|instead of|as well as|i|we|i'm|we're|i'll|we'll|i'd|we'd)$/.test(tail))return true;
 if(/\b((i|we|they|she|he) (would like|want|need|prefer|will have|will take)|(i'd|we'd|he'd|she'd) like|(i'll|we'll) (take|have|get)|(?:can|could|may|would) (i|we|you)( (please )?(get|have|order|bring|give|show|recommend|tell)( me| us)?)?|how much (is|are|does|do)|what (is|are|about)|i think|i guess|i am looking for)$/.test(s))return true;
 return /\b(have|get|order|like|want|take|need|bring|me|us) (one|two|three|four|five|six|[1-9])$/.test(s)
}
// 16 kHz mono, 20 ms frames. Preserve onset and gate sustained speech.
function silenceFrames(text){
 // Transcript hints can only extend the endpoint. Never rewrite the learner's words.
 const words=String(text||'').toLowerCase().replace(/[’]/g,"'").replace(/[^a-z0-9' ]/g,' ').trim().replace(/\s+/g,' ');
 if(!words)return 95;
 if(/\b(a table|a reservation|a booking|a party) (four|4)$/.test(words))return 110;
 if(unfinishedEnglish(words)&&! /^(um|uh|hm|well)$/.test(words))return 145;
 if(/(?:^| )(?:and|but|or|with|without|for|of|to|the|a|an|my|some|another|can i|could i|may i|i'd like|i would like|i'll have|i want|i need|let me|instead of|on the|do you have|could you|can you)$/.test(words))return 145;
 if(/^(?:um|uh|hm|i|i'd|can|could|let|well|so|just|one|two|three|no onions and)$/.test(words))return 110;
 return words.split(' ').length<4?55:63;
}
function frameLevel(frame){
 if(!frame.length)return 0;
 let energy=0,mean=0;
 for(const x of frame){energy+=x*x;mean+=x}
 return Math.sqrt(Math.max(0,energy/frame.length-(mean/frame.length)**2));
}
function weakHiss(frame,rms){
 // For uncorrelated noise, successive differences have about twice the AC variance.
 // Check weak onsets and noisy rooms. Keep quiet consonants in established clean speech.
 if(rms>=.019)return false;
 let changes=0;
 for(let i=1;i<frame.length;i++)changes+=(frame[i]-frame[i-1])**2;
 const ratio=changes/(frame.length*rms*rms);
 return ratio>1.6&&ratio<2.4;
}
class RoomSample{
 constructor(){this.levels=[]}
 add(frame){
  const x=frameLevel(frame);
  if(!Number.isFinite(x))return {ok:false};
  this.levels.push(x);
  if(this.levels.length<75)return null;
  const ordered=this.levels.sort((a,b)=>a-b);
  const level=ordered[52],transient=ordered[70];
  return {ok:level<.009&&transient<.018,level:Math.max(.0005,Math.min(.008,level))};
 }
}
class VoiceGate{
 constructor(start,end,manual=false,gap=55,preview=null){
  this.gap=gap;this.start=start;this.end=end;this.manual=manual;this.preview=preview;
  this.noise=.0015;this.generation=0;this.reset();
 }
 cancelProbe(){
  this.generation++;
  this.probing=false;this.hint=null;
  this.controller?.abort();this.controller=null;
 }
 reset(){
  this.cancelProbe();
  this.frames=[];this.active=false;this.hits=0;this.quiet=0;this.voiced=0;this.hold=false;
 }
 samples(){
  const samples=new Int16Array(this.frames.length*320);
  let i=0;
  for(const f of this.frames)for(const x of f)samples[i++]=Math.round(32767*Math.max(-1,Math.min(1,x)));
  return samples;
 }
 async probe(){
  const id=++this.generation;
  this.probing=true;
  try{
   this.controller=new AbortController();
   const text=await this.preview(this.samples(),this.controller.signal);
   if(id===this.generation)this.hint=silenceFrames(text);
  }catch{
   if(id===this.generation)this.hint=95;
  }
 }
 push(frame,playing=false){
  const rms=frameLevel(frame);
  const speaker=this.environment==='speaker'&&playing&&!this.active;
  const threshold=Math.max(speaker ? .034 : playing&&!this.active ? .019 : .008,this.noise*(this.active?2:3.5));
  const voice=rms>threshold&&(this.manual||(this.active&&this.noise<.004)||!weakHiss(frame,rms));
  this.frames.push(frame);
  if(!this.active&&!this.manual){
   // The playback threshold needs longer to confirm a soft or interrupted first syllable.
   // Keep up to 960 ms while playing / confirming, then discard excess on return to idle.
   const limit=playing||this.hits?48:16;
   if(this.frames.length>limit)this.frames.splice(0,this.frames.length-limit);
   if(!voice)this.noise=Math.min(.008,.98*this.noise+.02*rms);
   this.hits=voice?this.hits+1:Math.max(0,this.hits-2);
   if(this.hits<(speaker?10:playing?6:4))return;
   this.active=true;this.voiced=this.hits-1;this.start();
  }
  if(voice){
   if(this.probing)this.cancelProbe();
   this.quiet=0;this.voiced++;
  }else this.quiet++;
  if(this.frames.length>=1500){this.finish(true);return}
  if(this.manual||this.hold)return;
  const adaptive=this.gap<=0;
  if(adaptive&&this.preview&&!this.probing&&this.quiet>=25&&this.voiced>=7)this.probe();
  const gap=adaptive?Math.max(this.gap<0?105:55,this.hint??(this.probing?95:55)):this.gap;
  if(this.quiet>=gap)this.finish();
 }
 finish(capped=false){
  const valid=this.voiced>=7&&this.frames.length*320>=4000;
  const samples=valid?this.samples():null;
  const stats={captureMs:this.frames.length*20,quietMs:this.quiet*20,voicedMs:this.voiced*20};
  this.reset();this.end(samples,capped,stats);
 }
}
if(typeof module!=='undefined')module.exports=VoiceGate;
