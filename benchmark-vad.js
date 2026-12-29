// 16 kHz mono, 20 ms frames. Preserve onset and gate sustained speech.
// A transcript can extend the pause, never shorten the acoustic safety window.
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
class VoiceGate{
 constructor(start,end,manual=false,gap=55){
  this.gap=gap;
  this.start=start;this.end=end;this.manual=manual;this.noise=.0015;this.reset()
 }
 reset(){this.frames=[];this.active=false;this.hits=0;this.quiet=0;this.voiced=0;this.longest=0;this.pending=false}
 transcript(text){
  if(this.gap!==-1||!this.pending)return false;
  const words=text.toLowerCase().replace(/[^a-z0-9' ]/g,' ').trim().replace(/\s+/g,' ');
  // Very short noises can be transcribed as a single unrelated word.
  const brief=this.voiced<=23&&!words.includes(' ')&&
    !/^(yes|no|nope|yeah|yep|ok|okay|sure|thanks|please|fine|great|one|two|three|four|five|six|\d+|here|there|together|separately|cash|card|still|sparkling|water|tea|coffee|salad|fries|chicken|beef|fish|rice|medium|rare|small|large|both|neither|right|correct)$/.test(words);
  const homophone=/\b(a table|a reservation|a booking|a party) (four|4)$/.test(words);
  this.hold=unfinishedEnglish(text)?145:(brief||homophone?110:0);
  return this.hold>0
 }
 cancelPreview(){if(this.pending){this.pending=false;this.revoke?.()}}
 push(frame,playing=false){
  let energy=0,mean=0;
  for(const x of frame){energy+=x*x;mean+=x}
  const rms=Math.sqrt(Math.max(0,energy/frame.length-(mean/frame.length)**2));
  const threshold=Math.max(playing&&!this.active?.019:.008,this.noise*(this.active?2:3.5));
  const voice=rms>threshold;
  this.frames.push(frame);
  if(!this.active&&!this.manual){
   if(this.frames.length>16)this.frames.shift();
   if(!voice)this.noise=Math.min(.008,.98*this.noise+.02*rms);
   this.hits=voice?this.hits+1:Math.max(0,this.hits-2);
   if(this.hits<(playing?6:4))return;
   this.active=true;this.voiced=this.hits;this.start()
  }
  if(voice){
   this.cancelPreview();
   this.longest=Math.max(this.longest,this.quiet);
   this.quiet=0;this.voiced++
  }else this.quiet++;
  const semantic=this.gap===-1;
  const floor=this.longest>=35?63:55;
  const gap=this.gap>0?this.gap:Math.max(floor,semantic&&this.pending?this.hold:0);
  if(!this.manual&&this.gap<=0&&this.preview&&!this.pending&&this.voiced>=7){
   const early=this.voiced<32?48:this.voiced<60?30:19;
   const delay=semantic?Math.min(23,early):Math.max(early,Math.min(42,this.longest+5));
   if(this.quiet>=delay){this.pending=true;this.hold=95;this.preview(this.pcm())}
  }
  if(this.frames.length>=1500||(!this.manual&&this.quiet>=gap))this.finish()
 }
 pcm(){
  const samples=new Int16Array(this.frames.length*320);
  let i=0;
  for(const f of this.frames)for(const x of f)samples[i++]=Math.round(32767*Math.max(-1,Math.min(1,x)));
  return samples
 }
 finish(){
  const samples=this.pcm();
  const valid=this.voiced>=7&&samples.length>=4000;
  this.reset();this.end(valid?samples:null)
 }
}
if(typeof module!=='undefined'){module.exports=VoiceGate;module.exports.unfinishedEnglish=unfinishedEnglish}
