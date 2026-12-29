'use strict';
// One decoder per turn. Only a complete, ordered reply may enter conversation memory.
class ReplyStream{
 constructor(turn,onText,onAudio){
  this.turn=turn;this.onText=onText;this.onAudio=onAudio;
  this.buffer='';this.text='';this.segments=[];this.done=null;this.phrases=[];
 }
 feed(chunk){
  this.buffer+=chunk;
  if(this.buffer.length>16000000)throw Error('音频段过长');
  let end;
  while((end=this.buffer.indexOf('\n'))!==-1){
   const line=this.buffer.slice(0,end).trim();
   this.buffer=this.buffer.slice(end+1);
   if(!line)continue;
   const evt=JSON.parse(line);
   if(this.done||evt.turn!==this.turn)throw Error('回复轮次无效');
   if(evt.type==='error')throw Error(evt.error||'服务端生成中断');
   if(evt.type==='text'&&!this.text&&typeof evt.text==='string'&&evt.text.trim()){
    this.text=evt.text;this.onText(evt.text);continue;
   }
   if(evt.type==='audio'&&this.text&&typeof evt.audio==='string'&&evt.audio&&typeof evt.text==='string'&&evt.text.trim()){
    if(this.segments.length>=88)throw Error('音频分段过多');
    const url='data:audio/wav;base64,'+evt.audio;
    this.segments.push(url);this.phrases.push(evt.text.trim());this.onAudio(url,evt.text);continue;
   }
   if(evt.type==='done'&&this.segments.length&&typeof evt.reply==='string'&&evt.reply.trim()){
    if(evt.reply.trim()!==this.phrases.join(' '))throw Error('文字与分段朗读不一致');
    if(evt.ms!==undefined&&(!Array.isArray(evt.ms)||evt.ms.length!==4||evt.ms.some(x=>!Number.isFinite(x)||x<0)))throw Error('计时数据无效');
    this.done=evt;continue;
   }
   throw Error('回复顺序错误');
  }
 }
 finish(){
  if(this.buffer.trim())this.feed('\n');
  if(!this.done)throw Error('未收到完整回复');
  return {...this.done,text:this.text,segments:this.segments};
 }
 async read(response,signal){
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  try{
   while(true){
    const item=await reader.read();
    if(signal.aborted)throw Error('本轮已撤销');
    if(item.done)break;
    this.feed(decoder.decode(item.value,{stream:true}));
   }
   this.feed(decoder.decode());
   return this.finish();
  }catch(err){
   try{await reader.cancel()}catch{}
   throw err;
  }finally{reader.releaseLock()}
 }
}

class SpeechPlayback{
 constructor(changed,onFailure){
  this.changed=changed;this.onFailure=onFailure;this.current=null;this.items=[];this.next=null;
 }
 stop(){
  this.items.length=0;
  for(const audio of [this.current,this.next]){
   if(!audio)continue;
   audio.onended=audio.onerror=audio.onplaying=null;
   audio.pause();audio.removeAttribute?.('src');
  }
  this.current=this.next=null;
  this.changed(false);
 }
 add(url,onPlaying){
  this.items.push({url,onPlaying});this.advance();
 }
 advance(){
  if(!this.current&&this.items.length){
   const {url,onPlaying}=this.items.shift();
   const audio=this.current=this.next||new Audio(url);
   this.next=null;
   audio.onplaying=()=>{if(this.current===audio)onPlaying?.()};
   audio.onended=()=>{
    if(this.current!==audio)return;
    this.current=null;
    if(this.items.length)this.advance();
    else this.changed(false);
   };
   const fail=()=>{if(this.current===audio){this.stop();this.onFailure()}};
   audio.onerror=fail;
   this.changed(true);
   audio.play().catch(fail);
  }
  if(this.current&&!this.next&&this.items.length)this.next=new Audio(this.items[0].url);
 }
}
