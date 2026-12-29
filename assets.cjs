// Offline only. All eligible paths are fixed relative to this tool.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pins=Object.freeze({
 'av':'17.1.0',
 'certifi':'2026.11.20',
 'charset-normalizer':'3.5.3',
 'colorama':'0.4.6',
 'coloredlogs':'15.0.1',
 'ctranslate2':'4.9.5',
 'faster-whisper':'1.2.1',
 'filelock':'4.1.0',
 'flatbuffers':'26.12.11',
 'fsspec':'2026.9.0',
 'huggingface_hub':'0.36.2',
 'humanfriendly':'10.1',
 'idna':'3.22',
 'mpmath':'1.3.0',
 'numpy':'1.26.4',
 'onnxruntime':'1.23.2',
 'packaging':'26.4',
 'pathvalidate':'3.3.1',
 'piper-tts':'1.9.2',
 'protobuf':'7.37.1',
 'pyreadline3':'3.8.1',
 'pyyaml':'6.0.5',
 'requests':'2.34.2',
 'sympy':'1.14.0',
 'tokenizers':'0.23.3',
 'tqdm':'4.70.2',
 'typing_extensions':'4.16.0',
 'urllib3':'2.8.1'
});
const baseline='https://github.com/DioHai/SpeakFlow/blob/main/';
const voice='https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/';
const whisper='https://huggingface.co/Systran/faster-whisper-base.en/blob/main/';
const gguf='https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf';
const release='https://github.com/ggml-org/llama.cpp/releases/tag/b7950';
const groups={
 source:['开发版基线','SpeakFlow · MIT',baseline+'README.md','按同一版本恢复项目代码及锁文件，勿混入个人配置。'],
 hotel:['酒店入住','原创课程 MIT · 系统语音条款另核','hotel-course.js 和 render-hotel.ps1','保留课程源文件，运行 render-hotel.ps1 生成 15 句示范音。'],
 addons:['本轮扩展模块','仅本轮补丁，沿用项目许可证','SpeakFlow 当前工作树','按版本恢复前端和服务端模块。原始上游版本可跳过。'],
 course:['静态课程','SpeakFlow · MIT',baseline+'course.js','保留完整静态页面。模型缺失时仍能学习字幕。'],
 audio:['餐厅示范音','Microsoft Zira Desktop · 系统语音条款另核',baseline+'render.ps1','在干净副本中生成 40 句 PCM WAV，再核对缺失的句子编号。保留原音频。'],
 runtime:['Windows x64 / Python 3.10','各 Python 包独立许可',baseline+'requirements.lock','按锁文件在隔离环境准备依赖。只检查版本元数据，仍需验证实际导入。'],
 asr:['英语识别','Systran faster-whisper-base.en · MIT',whisper+'model.bin','从同一来源恢复四个识别文件，保留已有版本直至校验通过。'],
 chat:['对话与 Vulkan 运行库','Qwen3-4B-GGUF · Apache-2.0 / llama.cpp b7950 · MIT，附带库另核',gguf,'先独立核对压缩包。在独立空目录中解压完整版本，避免与旧 DLL 混放。'],
 tts:['英语合成','Piper Lessac medium · 语音及数据条款需单独核对',voice+'MODEL_CARD','音色与配置必须配套，请单独核实音色授权。'],
 archive:['可选安装包','llama.cpp b7950 · MIT，附带库另核',release,'仅校验保留的原始压缩包。本工具不会解压或执行。']
};
const manifest=[];
function add(group,file,kind='source',details={}){
 manifest.push(Object.freeze({group,file,kind,...details}));
}
for(const f of ['LICENSE','README.md','ROADMAP.md','Start.cmd','render.ps1','localweb.py','dialog.py',
 'live.js','capture.js','vad.js','continuous.py','verify.py','test.cjs','integration.cjs'])add('source',f);
add('source','requirements.lock','lock');
for(const f of ['preflight.py','conversation.js','catalog.js','restaurant.js','study.js','coach.js',
 'speech_protocol.py','owned_model.py','post_review.py'])add('addons',f);
for(const f of ['index.html','course.js','app.js'])add('course',f);
for(let i=0;i<40;i++)add('audio','audio/'+i+'.wav','wave');
for(const f of ['hotel.html','hotel-course.js','hotel.js','render-hotel.ps1'])add('hotel',f);
for(let i=0;i<15;i++)add('hotel','audio/hotel/'+i+'.wav','wave');
add('runtime','requirements.lock','lock');
add('runtime','.venv/Scripts/python.exe','pe');
for(const [name,version] of Object.entries(pins)){
 add('runtime','.venv/Lib/site-packages/'+name.replaceAll('-','_')+'-'+version+'.dist-info/METADATA','package',{name,version});
}
add('asr','models/asr/model.bin','sha256',{
 size:'约 145 MB',sha256:'2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef'
});
for(const [f,kind,size] of [['config.json','asr','约 2.23 kB'],['tokenizer.json','tokens','约 2.13 MB'],['vocabulary.txt','vocab','约 422 kB']]){
 add('asr','models/asr/'+f,kind,{source:whisper+f,size});
}
add('chat','models/Qwen3-4B-Q4_K_M.gguf','sha256',{
 size:'约 2.5 GB',sha256:'7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5'
});
for(const f of ['llama-server.exe','llama.dll','ggml.dll','ggml-base.dll','ggml-vulkan.dll']){
 add('chat','llama/'+f,'pe',{source:release});
}
add('tts','models/en_US-lessac-medium.onnx','sha256',{
 source:voice+'en_US-lessac-medium.onnx',size:'63,201,294 B',bytes:63201294,
 sha256:'5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f'
});
add('tts','models/en_US-lessac-medium.onnx.json','voice',{source:voice+'en_US-lessac-medium.onnx.json',size:'4,885 B'});
add('archive','llama-b7950-bin-win-vulkan-x64.zip','sha256',{
 size:'约 45.4 MB',sha256:'f8e62844d20ad4e9838cfb45efbc50c961c05a43723ffe0531054e0df44d22cd'
});
Object.freeze(manifest);
const messages={
 missing:'缺失',blocked:'仅允许本项目内的普通文件',unreadable:'不可读取',changed:'读取期间文件已改变',
 empty:'空文件',short:'读取不完整',oversize:'超过格式检查上限',length:'字节数不符',
 format:'格式或核心字段异常',version:'依赖版本或锁文件与基线不符',digest:'SHA-256 不匹配，请保留旧文件并独立复核来源',
 verified:'SHA-256 匹配',header:'基础格式通过',declared:'版本声明匹配',present:'文件存在'
};
const passes=new Set(['verified','header','declared','present']);
function need(ok,code='format'){if(!ok)throw Object.assign(new Error('asset'),{reason:code})}
function lock(text){
 const found=new Set();
 for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  if(!line.trim())continue;
  const m=line.trim().match(/^([A-Za-z0-9_-]+)==([A-Za-z0-9.]+)$/);
  need(m,'version');
  const key=m[1].toLowerCase();
  need(!found.has(key)&&Object.hasOwn(pins,key)&&pins[key]===m[2],'version');
  found.add(key);
 }
 need(found.size===Object.keys(pins).length,'version');
}
function metadata(item,text){
 if(item.kind==='lock')return lock(text);
 if(item.kind==='package'){
  const head=text.split(/\r?\n\r?\n/,1)[0];
  const name=/^Name:[ \t]*([A-Za-z0-9_.-]+)[ \t]*\r?$/im.exec(head)?.[1]?.toLowerCase();
  const version=/^Version:[ \t]*([A-Za-z0-9.]+)[ \t]*\r?$/im.exec(head)?.[1];
  const canonical=s=>s?.replace(/[-_.]+/g,'-');
  need(canonical(name)===canonical(item.name)&&version===item.version,'version');
  return;
 }
 if(item.kind==='vocab'){
  need(text.length>100000&&text.trim().split(/\s+/,40001).length>40000);return;
 }
 let data;
 try{data=JSON.parse(text)}catch{need(false)}
 need(data&&typeof data==='object');
 if(item.kind==='asr'){
  need(['alignment_heads','lang_ids','suppress_ids','suppress_ids_begin'].every(k=>Array.isArray(data[k])));
  need(data.alignment_heads.length>0&&data.suppress_ids.length>0);
 }else if(item.kind==='tokens'){
  const vocab=data.model?.vocab;
  need(vocab&&typeof vocab==='object'&&!Array.isArray(vocab)&&Object.keys(vocab).length>40000);
 }else if(item.kind==='voice'){
  need(data.audio?.sample_rate===22050&&data.audio.quality==='medium'&&data.espeak?.voice==='en-us'&&data.phoneme_type==='espeak');
 }else need(false);
}
function wave(read,size){
 const header=read(0,12);
 need(header.toString('latin1',0,4)==='RIFF'&&header.readUInt32LE(4)===size-8&&header.toString('latin1',8)==='WAVE');
 let at=12,align=0,frames=0,chunks=0;
 while(at<size){
  need(++chunks<=512);
  const h=read(at,8),type=h.toString('latin1',0,4),n=h.readUInt32LE(4);at+=8;
  need(at+n<=size);
  if(type==='fmt '){
   need(n>=16&&!align);
   const f=read(at,16),channels=f.readUInt16LE(2),rate=f.readUInt32LE(4),bits=f.readUInt16LE(14);
   align=f.readUInt16LE(12);
   need(f.readUInt16LE(0)===1&&[1,2].includes(channels)&&[8,16,24,32].includes(bits)&&
    align===channels*bits/8&&rate>0&&f.readUInt32LE(8)===rate*align);
  }else if(type==='data'){
   need(align&&n&&n%align===0&&!frames);
   frames=n/align;
  }
  at+=n+n%2;
 }
 need(at===size&&frames>0);
}
function streamed(size,read,hash){
 const digest=hash('sha256'),buffer=Buffer.alloc(64*1024);
 for(let at=0;at<size;at+=buffer.length){
  digest.update(read(at,Math.min(buffer.length,size-at),buffer));
 }
 return digest.digest('hex');
}
function verify(item,size,read,hash){
 need(Number.isSafeInteger(size)&&size>0,'empty');
 if(item.bytes)need(item.bytes===size,'length');
 if(item.kind==='sha256'){
  need(streamed(size,read,hash)===item.sha256,'digest');
  return 'verified';
 }
 if(item.kind==='pe'){
  const dos=read(0,64),pe=dos.readUInt32LE(60);
  need(dos.readUInt16LE(0)===0x5a4d&&pe>=64);
  const head=read(pe,24);
  need(head.readUInt32LE(0)===0x4550&&head.readUInt16LE(4)===0x8664);
 }else if(item.kind==='wave')wave(read,size);
 else if(item.kind==='source'){read(0,1);return 'present'}
 else{
  need(size<=8*1024*1024,'oversize');
  const data=read(0,size).toString('utf8');
  need(!data.includes('\u0000'));
  metadata(item,data);
  if(item.kind==='package'||item.kind==='lock')return 'declared';
 }
 return 'header';
}
function inspect(item,io,hash,snapshot){
 try{
  need(!/^[\\/]{2}/.test(__dirname),'blocked');
  const parts=item.file.split('/');
  let current=__dirname,entry;
  for(const [index,part] of parts.entries()){
   need(/^[A-Za-z0-9_.-]+$/.test(part)&&part!=='.'&&part!=='..','blocked');
   current=path.join(current,part);
   entry=io.lstatSync(current);
   need(!entry.isSymbolicLink(),'blocked');
   if(index<parts.length-1)need(entry.isDirectory(),'blocked');
  }
  need(entry.isFile()&&entry.nlink===1,'blocked');
  const fd=io.openSync(current,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
   const same=()=>{
    const stat=io.fstatSync(fd);
    need(stat.isFile()&&stat.dev===entry.dev&&stat.ino===entry.ino&&stat.nlink===1&&
     stat.size===entry.size&&stat.mtimeMs===entry.mtimeMs&&stat.ctimeMs===entry.ctimeMs,'changed');
   };
   same();
   function read(at,n,buf=Buffer.alloc(n)){
    need(at>=0&&at+n<=entry.size&&n<=buf.length,'short');
    let used=0;
    while(used<n){
     const got=io.readSync(fd,buf,used,n-used,at+used);
     need(got>0,'short');used+=got;
    }
    return buf.subarray(0,n);
   }
   if(snapshot)need(entry.size<=8*1024*1024,'oversize');
   const result=verify(item,entry.size,read,hash);
   if(snapshot){
    const digest=streamed(entry.size,read,hash);
    same();return digest;
   }
   same();return result;
  }finally{io.closeSync(fd)}
 }catch(error){
  if(error.code==='ENOENT')return 'missing';
  return Object.hasOwn(messages,error.reason)&&!passes.has(error.reason)?error.reason:'unreadable';
 }
}
function run(args,print=console.log,io=fs,hash=crypto.createHash){
 const [mode='--plan',scope='all']=args;
 const snapshot=mode==='--snapshot';
 if(args.length>2||!['--plan','--check','--snapshot'].includes(mode)||scope!=='all'&&!Object.hasOwn(groups,scope)||
    snapshot&&!['source','course','addons'].includes(scope)){
  print('用法　node assets.cjs [--plan|--check] [all|source|addons|course|audio|hotel|runtime|asr|chat|tts|archive]');
  print('源码摘要　node assets.cjs --snapshot source|course|addons');
  return 2;
 }
 const plan=mode==='--plan';
 print(plan?'离线清单 · 未检查本机文件':'只读检查 · 不执行项目代码，不加载模型');
 print('餐厅字幕选 course，示范音选 audio，酒店课选 hotel。完整本地对话还需 runtime、asr、chat 和 tts。');
 if(snapshot)print('仅列当前源码字节的 SHA-256 值，需与可信快照比对，换行变化也会改变摘要。');
 if(scope==='all')print('原始压缩包可单独用 --check archive 核对。');
 let failed=0;
 for(const [group,[title,license,source,advice]] of Object.entries(groups)){
  if(scope==='all'?group==='archive'&&!plan:scope!==group)continue;
  print('\n['+group+'] '+title+' · '+license+'\n'+source);
  const items=manifest.filter(i=>i.group===group);
  let pass=0;
  for(const item of items){
   if(plan){
    print('  '+item.file+' · '+(item.size||'体积未锁定')+(item.sha256?' · SHA-256 '+item.sha256:' · 无固定内容摘要'));
    if(item.source)print('  '+item.source);
   }else{
    const result=inspect(item,io,hash,snapshot);
    const digest=snapshot&&/^[0-9a-f]{64}$/.test(result);
    if(passes.has(result)||digest)pass++;
    print('  '+item.file+' · '+(digest?result:messages[result]));
   }
  }
  if(!plan){
   print(title+' · 通过 '+pass+' / '+items.length+' 项基础检查');
   failed+=items.length-pass;
  }
  if(plan||pass<items.length)print(advice);
 }
 print('\n仅标有 SHA-256 匹配的文件通过内容比对。未验证模型可加载性、驱动、权限或实际播放。');
 return failed?1:0;
}
module.exports={run,manifest,pins};
if(require.main===module)process.exitCode=run(process.argv.slice(2));
