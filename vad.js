// 16 kHz mono, 20 ms frames. Preserve onset and gate sustained speech.
class VoiceGate{
 constructor(start,end,manual=false,gap=55){
  this.gap=gap;
  this.start=start;this.end=end;this.manual=manual;this.noise=.0015;this.reset()
 }
 reset(){this.frames=[];this.active=false;this.hits=0;this.quiet=0;this.voiced=0}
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
  if(voice){this.quiet=0;this.voiced++}else this.quiet++;
  const gap=this.gap;
  if(this.frames.length>=1500||(!this.manual&&this.quiet>=gap))this.finish()
 }
 finish(){
  const samples=new Int16Array(this.frames.length*320);
  let i=0;
  for(const f of this.frames)for(const x of f)samples[i++]=Math.round(32767*Math.max(-1,Math.min(1,x)));
  const valid=this.voiced>=7&&samples.length>=4000;
  this.reset();this.end(valid?samples:null)
 }
}
if(typeof module!=='undefined')module.exports=VoiceGate;
