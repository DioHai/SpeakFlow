const fs=require('fs'),Gate=require('./benchmark-vad.js'),assert=require('assert');
process.chdir(__dirname);
function clip(i){
 const b=fs.readFileSync('audio/'+i+'.wav'),offset=b.indexOf('data')+8,rate=b.readUInt32LE(24);
 assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt16LE(34),16);
 const x=Float32Array.from({length:Math.floor((b.length-offset)/2*16000/rate)},(_,k)=>b.readInt16LE(offset+2*Math.floor(k*rate/16000))/32768);
 const loud=v=>Math.abs(v)>.015;
 return x.slice(x.findIndex(loud),x.findLastIndex(loud)+1)
}
function run(x,gap){
 let t=0,probe=null,events=[],cancelled=[];
 const gate=new Gate(()=>{},pcm=>{if(pcm)events.push({end:t,begin:probe??t});probe=null},false,gap);
 gate.preview=()=>{probe=t};gate.revoke=()=>{cancelled.push([probe,t]);probe=null};
 const buf=new Float32Array(8000+x.length+32000);buf.set(x,8000);
 for(let k=0;k+320<=buf.length;k+=320){t+=20;gate.push(buf.subarray(k,k+320))}
 const tail=500+x.length/16;
 return {events,cancelled,tail,wait:Math.round(events.at(-1)?.begin-tail),cut:events.some(e=>e.end<tail-120)}
}
const clips=Array.from({length:40},(_,i)=>clip(i));
const mean=xs=>Math.round(xs.reduce((a,b)=>a+b,0)/xs.length);
for(const gap of process.argv.includes('--base')?[55,35]:[55,35,0]){
 const rows=clips.map(x=>run(x,gap));
 const split=rows.flatMap((r,i)=>r.events.length>1?[i]:[]);
 console.log({gap,split,miss:rows.filter(r=>!r.events.length).length,cut:rows.filter(r=>r.cut).length,wait:mean(rows.map(r=>r.wait)),revoked:rows.reduce((n,r)=>n+r.cancelled.length,0)});
 const pairs=(ms)=>clips.slice(0,20).map((x,i)=>{
  const y=clips[i+20],buf=new Float32Array(x.length+y.length+16*ms);
  buf.set(x);buf.set(y,x.length+16*ms);return run(buf,gap)
 });
 const short=pairs(900),long=pairs(1400);
 console.log('split at 900ms',short.filter(r=>r.events.length>1).length,'merged at 1400ms',long.filter(r=>r.events.length<2).length);
 if(!gap){
  assert([...rows,...short].every(r=>r.events.length===1&&!r.cut));
  assert(long.every(r=>r.events.length===2));
 }
}
