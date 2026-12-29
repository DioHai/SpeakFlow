const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
const played=[],created=[];
const ctx={Audio:class{
 constructor(url){this.url=url;created.push(this)}
 play(){played.push(this.url);return Promise.resolve()}
 pause(){this.paused=true}
}};
vm.runInNewContext(fs.readFileSync('conversation.js','utf8')+'\nthis.R=ReplyStream;this.P=SpeechPlayback;',ctx);
const all=[
 {turn:2,type:'text',text:'Hello'},
 {turn:2,type:'audio',text:'Hi.',audio:'QQ=='},
 {turn:2,type:'audio',text:'Table for two?',audio:'Qg=='},
 {turn:2,type:'done',reply:'Hi. Table for two?'}
].map(e=>JSON.stringify(e));
const data=all.join('\r\n');
for(let i=0;i<data.length;i++){
 let events=[];
 const parser=new ctx.R(2,t=>events.push(t),(url,t)=>events.push(t));
 parser.feed(data.slice(0,i));parser.feed(data.slice(i));
 const complete=parser.finish();
 assert.equal(complete.segments.length,2);
 assert.equal(events.join(' '),'Hello Hi. Table for two?');
}
for(const input of [all.slice(0,3),[all[0],all[3]],all.slice(1),[...all,all[3]],
 [all[0],'{'],[all[0],all[1].replace('"turn":2','"turn":1'),all[3]]]){
 let failed=false;
 try{const parser=new ctx.R(2,()=>{},()=>{});parser.feed(input.join('\n'));parser.finish()}catch{failed=true}
 assert(failed);
}
const queue=new ctx.P(()=>{},()=>{throw Error('audio failure')});
queue.add('a');queue.add('b');queue.add('c');
assert.equal(created.length,2);assert.equal(played.join(''),'a');
created[0].onended();assert.equal(played.join(''),'ab');
const delayed=created[1].onended;
queue.stop();assert(created[1].paused);assert(created[2].paused);
queue.add('new');delayed();assert.equal(played.join(''),'abnew');
queue.add('tail');queue.current.onended();assert.equal(played.join(''),'abnewtail');
queue.current.onended();assert.equal(queue.current,null);
for(let i=0;i<100;i++){
 let voices=0;
 queue.add('old'+i,()=>voices++);queue.add('unused'+i);
 const old=queue.current,lateEnd=old.onended,latePlay=old.onplaying,lateFailure=old.onerror;
 queue.stop();queue.add('current'+i);
 const current=queue.current;
 lateEnd();latePlay();lateFailure();
 assert.equal(voices,0);assert.equal(queue.current,current);
 assert.equal(current.url,'current'+i);assert.equal(queue.items.length,0);
 current.onended();
}
for(const diff of [{reply:'Another sentence.'},{ms:[-1,0,0,0]},{ms:['text']}]) {
 const invalid=[...all.slice(0,-1),JSON.stringify({...JSON.parse(all.at(-1)),...diff})];
 let failed=false;
 try{const parser=new ctx.R(2,()=>{},()=>{});parser.feed(invalid.join('\n'));parser.finish()}catch{failed=true}
 assert(failed);
}
console.log('PASS NDJSON chunk boundaries, stale lines, incomplete streams and interrupted playback');
