const assert=require('node:assert/strict'),Gate=require('./benchmark-vad.js');
const {unfinishedEnglish}=Gate;
for(const s of ["I'd like...","Um.","Could you bring us?","Let me think.","A burger without","I'd like to try","Can we get","My friend wants a"])assert(unfinishedEnglish(s),s);
for(const s of ["That's all.","No, thank you.","I'd like a hamburger.","Can I pay by card?","A table for four.","Yes.","Well done, please."])assert(!unfinishedEnglish(s),s);
const frame=Float32Array.from({length:320},(_,i)=>Math.sin(i*.1)*.15),silence=new Float32Array(320);
function check(text,expected){
 let t=0,finished=0;
 const g=new Gate(()=>{},()=>finished=t,false,-1);
 g.preview=()=>{};
 for(let i=0;i<65;i++)g.push(frame);
 for(t=1;t<160&&!finished;t++){
  if(t===40&&text)g.transcript(text);
  g.push(silence)
 }
 assert.equal(finished,expected,text);
}
check("I would like...",145);check("Two, please.",55);check("A table four.",110);check(null,95);
console.log("PASS incomplete requests, short replies, bounded waits and late ASR")
