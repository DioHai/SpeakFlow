// In-memory fixture only. No model, archive, network, user directory or device needed.
'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path');
const {run,pins,manifest}=require('./assets.cjs');
const files=new Map(),dirs=new Set(),blocked=new Set();
let opens=0,closes=0,reads=0,maxRead=0,changed=false,truncate=false,links=1;
const full=file=>path.join(__dirname,file);
function put(file,data){
 const parts=file.split('/');
 while(parts.length>1){parts.pop();dirs.add(full(parts.join('/')))}
 files.set(full(file),Buffer.isBuffer(data)?data:Buffer.from(data));
}
function stat(p){
 const dir=dirs.has(p);
 if(!dir&&!files.has(p))throw Object.assign(Error('private path'),{code:'ENOENT'});
 return {dev:3,ino:77,nlink:links,size:files.get(p)?.length||0,mtimeMs:9,ctimeMs:7,
  isFile:()=>!dir,isDirectory:()=>dir,isSymbolicLink:()=>blocked.has(p)};
}
const io={
 lstatSync:stat,
 openSync(p){opens++;return p},
 closeSync(){closes++},
 fstatSync(p){const copy=stat(p);if(changed)copy.ctimeMs++;return copy},
 readSync(fd,buf,off,count,at){
  reads++;maxRead=Math.max(maxRead,count);
  if(truncate)return 0;
  return files.get(fd).copy(buf,off,at,at+Math.min(count,4093));
 }
};
const check=(args,code,hash)=>{
 const lines=[];
 assert.equal(run(args,line=>lines.push(line),io,hash),code,args.join(' '));
 assert.equal(opens,closes,'descriptor leak');
 const report=lines.join('\n');
 assert.ok(!report.includes(__dirname)&&!report.includes('private path')&&!report.includes('PRIVATE_TOKEN'));
 return report;
};
assert.equal(Object.keys(pins).length,28);
assert.equal(manifest.filter(m=>m.sha256).length,4);
for(const row of manifest){
 assert.ok(!row.file.includes('..')&&!path.isAbsolute(row.file));
 if(row.sha256)assert.match(row.sha256,/^[0-9a-f]{64}$/);
}
assert.match(check([],0),/Vulkan/);
assert.match(check(['--plan','archive'],0),/f8e62844/);
for(const args of [['--check','..'],['--check','__proto__'],['--plan','asr','private path'],
 ['--snapshot','chat'],['--fetch','chat'],['--check','PRIVATE_TOKEN']])check(args,2);
assert.equal(opens,0);
assert.match(check(['--check','all'],1),/audio\/39\.wav · 缺失/);
assert.equal(opens,0);
for(const file of ['index.html','app.js','course.js'])put(file,'abc');
assert.match(check(['--check','course'],0),/3 \/ 3/);
assert.match(check(['--snapshot','course'],0),new RegExp(crypto.createHash('sha256').update('abc').digest('hex')));
blocked.add(full('app.js'));assert.match(check(['--check','course'],1),/普通文件/);blocked.clear();
links=2;check(['--check','course'],1);links=1;
changed=true;assert.match(check(['--check','course'],1),/文件已改变/);changed=false;
truncate=true;assert.match(check(['--check','course'],1),/读取不完整/);truncate=false;
const wav=Buffer.alloc(48);
wav.write('RIFF');wav.writeUInt32LE(40,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4,40);
for(let i=0;i<40;i++)put('audio/'+i+'.wav',wav);
assert.match(check(['--check','audio'],0),/40 \/ 40/);
for(const file of ['hotel.html','hotel.js','hotel-course.js','render-hotel.ps1'])put(file,'abc');
for(let i=0;i<14;i++)put('audio/hotel/'+i+'.wav',wav);
assert.match(check(['--check','hotel'],1),/audio\/hotel\/14\.wav · 缺失/);
put('audio/hotel/14.wav',wav);
assert.match(check(['--check','hotel'],0),/19 \/ 19/);
blocked.add(full('audio'));const prior=opens;
check(['--check','audio'],1);assert.equal(opens,prior);blocked.clear();
put('audio/21.wav',wav.subarray(0,46));
assert.match(check(['--check','audio'],1),/audio\/21\.wav · 格式/);
const pe=Buffer.alloc(128);
pe.write('MZ');pe.writeUInt32LE(64,60);pe.write('PE',64);pe.writeUInt16LE(0x8664,68);
for(const item of manifest){
 if(item.kind==='pe')put(item.file,pe);
 if(item.kind==='package')put(item.file,'Name: '+item.name+'\r\nVersion: '+item.version+'\r\n\r\nPRIVATE_TOKEN');
}
const lock=Object.entries(pins).map(([k,v])=>k+'=='+v).join('\r\n');
put('requirements.lock',lock);assert.match(check(['--check','runtime'],0),/30 \/ 30/);
put('requirements.lock',lock+'\r\n--index-url PRIVATE_TOKEN');
assert.match(check(['--check','runtime'],1),/锁文件与基线不符/);
put('requirements.lock',lock+'\r\nav==17.1.0');check(['--check','runtime'],1);
put('requirements.lock',lock);
const av=manifest.find(m=>m.name==='av');put(av.file,'Name: av\nVersion: 0');
check(['--check','runtime'],1);
put('models/asr/config.json',JSON.stringify({alignment_heads:[[1,1]],lang_ids:[],suppress_ids:[1],suppress_ids_begin:[0]}));
put('models/asr/tokenizer.json',JSON.stringify({model:{vocab:Object.fromEntries(Array.from({length:40001},(_,i)=>[i,i]))}}));
put('models/asr/vocabulary.txt','word\n'.repeat(40001));
put('models/asr/model.bin','not a real model');
assert.match(check(['--check','asr'],1),/3 \/ 4/);
put('models/asr/config.json','{"secret":"PRIVATE_TOKEN"');
assert.match(check(['--check','asr'],1),/2 \/ 4/);
put('models/en_US-lessac-medium.onnx','not a real model');
put('models/en_US-lessac-medium.onnx.json',JSON.stringify({audio:{sample_rate:22050,quality:'medium'},espeak:{voice:'en-us'},phoneme_type:'espeak'}));
assert.match(check(['--check','tts'],1),/字节数不符/);
put('models/en_US-lessac-medium.onnx.json','{}');assert.match(check(['--check','tts'],1),/0 \/ 2/);
const payload=Buffer.alloc(3*65536+17,43);
for(const group of ['chat','archive']){
 const row=manifest.find(m=>m.group===group&&m.sha256);
 put(row.file,payload);
 const start=reads;maxRead=0;
 assert.match(check(['--check',group],1),/SHA-256 不匹配/);
 assert.ok(reads-start>3&&maxRead<=65536);
 let used=0;
 const fixture=algo=>({
  update(bytes){assert.equal(algo,'sha256');assert.ok(bytes.equals(payload.subarray(used,used+bytes.length)));used+=bytes.length},
  digest(encoding){assert.equal(encoding,'hex');assert.equal(used,payload.length);return row.sha256}
 });
 assert.match(check(['--check',group],0,fixture),/SHA-256 匹配/);
}
assert.equal(opens,closes);
console.log('PASS offline plan, bounded reads, metadata, privacy, hash mismatch and simulated match');
