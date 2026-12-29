// Metadata is the default. --audio checks local PCM WAVs. No application scripts are evaluated.
'use strict';
const {compile,createRestaurant}=require('./catalog.js');
function parseLegacy(source){
 const text=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 const match=/^const scenes = \[([^\n\]]+)\];\nconst lines = \x60([^\x60]+)\x60\.split\('\\n'\)\.map\(s=>s\.split\('\|'\)\);$/.exec(text);
 if(!match||/\\|\$\{/.test(match[2]))throw Error('course.js 结构不符合餐厅课程基线，未执行输入文件。');
 const scenes=match[1].split(',').map(name=>{
  if(!/^'[^'\\]+'$/.test(name.trim()))throw Error('场景标题格式有误');
  return name.trim().slice(1,-1);
 });
 return createRestaurant(scenes,match[2].split('\n').map(line=>line.split('|')));
}
function readWave(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<44)throw Error('WAV 缺失或太短');
 const size=bytes.byteLength,v=new DataView(bytes.buffer,bytes.byteOffset,size);
 const u16=n=>v.getUint16(n,true),u32=n=>v.getUint32(n,true);
 const tag=n=>String.fromCharCode(...bytes.subarray(n,n+4));
 if(tag(0)!=='RIFF'||tag(8)!=='WAVE'||u32(4)!==size-8)throw Error('WAV 文件头或长度异常');
 let rate=0,align=0,data=0,offset=12;
 while(offset+8<=size){
  const type=tag(offset),count=u32(offset+4),start=offset+8;
  if(start+count>size)throw Error('WAV 数据不完整');
  if(type==='fmt '){
   if(rate||count<16||u16(start)!==1)throw Error('需要普通 PCM 音频');
   rate=u32(start+4);align=u16(start+12);
   const channels=u16(start+2),bits=u16(start+14);
   if(!rate||![1,2].includes(channels)||![8,16,24,32].includes(bits)||
     align!==channels*bits/8||u32(start+8)!==rate*align)throw Error('采样率或声道格式异常');
  }
  if(type==='data'){
   if(!rate||data||!count||count%align)throw Error('WAV 帧不完整');
   data=count;
  }
  offset=start+count+(count%2);
 }
 if(offset!==size||!data)throw Error('WAV 不含完整数据');
 return {frames:data/align,rate,seconds:data/align/rate};
}
function verifyMedia(course,load){
 const pack=course.toJSON(),errors=[],warnings=[];
 let index=0;
 for(const scene of pack.scenes){
  for(const item of scene.lines){
   const at=course.id+' / '+scene.title+' / 第 '+(++index)+' 句 / '+item.id+' / '+item.audio;
   try{
    const {bytes,sha256}=load(item.audio);
    const media=readWave(bytes);
    if(item.sha256&&item.sha256!==sha256)throw Error('SHA-256 不匹配');
    if(!/^[0-9a-f]{64}$/.test(sha256))throw Error('未获取有效校验值');
    item.sha256=sha256;
    const shortest=Math.min(...(item.ms||pack.rounds.map(r=>r.ms)))/1000;
    if(media.seconds>shortest)throw Error('原速超过最短引导时长');
    if(media.seconds/0.7>shortest)warnings.push(at+' · 0.7 倍速可能无法完整播放');
   }catch(error){errors.push(at+' · '+error.message)}
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {course:compile(pack),warnings};
}
function main(args){
 const fs=require('node:fs'),path=require('node:path');
 let input=null,output=null,audio=false;
 for(let i=0;i<args.length;i++){
  if(args[i]==='--audio')audio=true;
  else if(args[i]==='--pack'&&args[i+1])input=path.resolve(args[++i]);
  else if(args[i]==='--out'&&args[i+1])output=args[++i];
  else throw Error('用法：node check-course.cjs [--pack 文件.json] [--audio] [--out 新文件名.json]');
 }
 const file=input||path.join(__dirname,'course.js'),root=fs.realpathSync(path.dirname(file));
 const metadata=fs.statSync(file);
 if(!metadata.isFile()||metadata.size>8*1024*1024)throw Error('课程清单须为不超过 8 MiB 的普通文件');
 const source=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
 let course=input?compile(JSON.parse(source)):parseLegacy(source);
 if(audio){
  const {createHash}=require('node:crypto');
  const inspected=verifyMedia(course,relative=>{
   let resolved;
   try{resolved=fs.realpathSync(path.join(root,relative))}
   catch{throw Error('文件缺失或不可读')}
   const tail=path.relative(root,resolved);
   if(path.isAbsolute(tail)||tail==='..'||tail.startsWith('..'+path.sep))throw Error('资源超出课程目录');
   const stat=fs.statSync(resolved);
   if(!stat.isFile()||stat.size>16*1024*1024)throw Error('需要不超过 16 MiB 的普通 WAV 文件');
   const bytes=fs.readFileSync(resolved);
   return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  course=inspected.course;
  for(const warning of inspected.warnings)console.warn(warning);
 }
 if(output){
  if(path.basename(output)!==output||!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.json$/i.test(output)||
     /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(output))throw Error('请指定课程目录内的新 JSON 文件名');
  fs.writeFileSync(path.join(root,output),JSON.stringify(course.toJSON(),null,2)+'\n',{encoding:'utf8',flag:'wx'});
 }
 console.log(course.title+' · v'+course.version+' · '+course.scenes.length+' 个场景 · '+course.length+
  ' 句 · '+course.cues.length+' 个节点 · '+course.duration+' 秒 · '+(audio?'已核对音频':'仅核对清单，未检查音频'));
}
module.exports={parseLegacy,readWave,verifyMedia};
if(require.main===module){
 try{main(process.argv.slice(2))}
 catch(error){console.error('课程校验失败\n'+error.message);process.exitCode=1}
}
