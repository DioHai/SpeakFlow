const Gate=require('./benchmark-vad.js'),fs=require('fs'),origin=process.argv[2];
const dir='samples/semantic/',cases=JSON.parse(fs.readFileSync(dir+'cases.json')),rows=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const now=()=>performance.now();
let token;
let seq=0;
function send(path,body,signal){return fetch(origin+path,{method:'POST',signal,headers:{Origin:origin,'X-Session':token,'X-Scene':'2','X-Turn':String(++seq),'X-Context-Bytes':'12'},body})}
async function run(c,mode){
 const b=fs.readFileSync(dir+c.i+'.wav'),n=(b.length-44)/2;
 const data=new Float32Array(n+8000+56000);
 for(let i=0;i<n;i++)data[i+8000]=b.readInt16LE(44+i*2)/32768;
 let t=0,active,events=[],traces=[],tasks=[];
 const gate=new Gate(()=>{},pcm=>{
  if(!pcm)return;
  if(!active)gate.preview(pcm);
  active.row.confirm=t;events.push(active.row);active=null
 },false,mode);
 gate.revoke=()=>{active.row.cancel=t;active.controller.abort();active=null};
 gate.preview=pcm=>{
  const row={start:t},controller=new AbortController(),start=now();
  traces.push(row);active={row,controller,start};
  tasks.push((async()=>{
   try{
    const res=await send('/stream',Buffer.concat([Buffer.from('{"pairs":[]}'),Buffer.from(pcm.buffer)]),controller.signal);
    let buf='';
    for await(const part of res.body){
     buf+=Buffer.from(part).toString();
     const lines=buf.split('\n');buf=lines.pop();
     for(const str of lines){
      const e=JSON.parse(str);e.kind=e.type;if(e.error)throw Error(e.error);
      if(e.kind==='text'){row.text=e.text;if(active?.row===row)row.hold=gate.transcript(e.text)}
      if(e.kind==='audio'&&!row.first)row.first=row.start+Math.round(now()-start);
      if(e.kind==='done')row.reply=e.reply;
     }
    }
   }catch(e){if(!controller.signal.aborted)row.error=e.message}
  })())
 };
 // Pace frames in real time during speculative requests. Skip idle audio only.
 for(let j=0;j+320<=data.length;j+=320){
  t+=20;
  if(active){const wait=active.start+t-active.row.start-now();if(wait>0)await sleep(wait)}
  gate.push(data.subarray(j,j+320));
 }
 await Promise.all(tasks);
 const tail=500+n/16,last=events.at(-1);
 const ready=last?.first?Math.round(Math.max(last.confirm,last.first)-tail):null;
 const row={i:c.i,kind:c.kind,mode,ready,count:events.length,traces};
 rows.push(row);fs.writeFileSync(dir+'results.json',JSON.stringify(rows,null,2));
 console.log(c.i,mode,events.length,ready,traces.map(r=>r.text||r.error||'-').join(' | '));
}
(async()=>{
 if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('localhost only');
 token=(await(await fetch(origin)).text()).match(/content="([a-f0-9]{40})"/)[1];
 try{for(const c of cases)for(const mode of c.i%2?[-1,0]:[0,-1])await run(c,mode)}
 finally{await send('/quit',null)}
})().catch(e=>{console.error(e);process.exitCode=1})
