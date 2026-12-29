const Gate=require('./benchmark-vad.js'),fs=require('fs');
const input=fs.readFileSync(0),samples=new Float32Array(input.buffer,input.byteOffset,input.length/4);
let t=0,playing=true,events=[],audio=[];
const g=new Gate(()=>{events.push(['interrupt',t]);playing=false},s=>{events.push(['end',t]);if(s)audio.push(Buffer.from(s.buffer).toString('base64'))});
const probes=[];
if(process.argv.includes('--adaptive')||process.argv.includes('--semantic')){
 g.gap=process.argv.includes('--semantic')?-1:0;
 // For paired ASR tests use the same preview audio and acoustic floor for both decoders.
 g.preview=pcm=>{probes.push({start:t,pcm:Buffer.from(pcm.buffer).toString('base64')});if(g.gap===-1)g.hold=0};
 g.revoke=()=>{probes.at(-1).cancel=t};
}
for(let k=0;k+320<=samples.length;k+=320){t+=20;g.push(samples.subarray(k,k+320),playing)}
console.log(JSON.stringify({events,audio,probes}));
