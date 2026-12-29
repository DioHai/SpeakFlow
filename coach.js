// Local, opt-in spoken English feedback. A suggestion never edits an ASR result.
(function(root){
 'use strict';

 // Change one short span only. Leave disfluencies, topic changes and unclear
 // quantities to the speaker. Earlier rules take precedence over style tips.
'use strict';
// Keep grammatical repairs separate from optional register changes.
function reviewEnglish(raw){
 if(/\b(?:one of|each of|neither of|either of) (?:you|us|them)\b|\border (?:number|#)/i.test(raw))return null;
 const input=raw.trim().replace(/[’‘]/g,"'").replace(/\s+/g,' ');
 const issues=[];
 let text=input;
 function fix(re,replacement,why){
  text=text.replace(re,(before,...args)=>{
   const prefix=text.slice(0,args[args.length-2]);
   if(/(?:does|do|did|doesn't|don't|didn't|can|could|may|might|will|would|should|must|let|make|made)\s+$/i.test(prefix)&&/^(he|she|my |we |they |you |I )/i.test(before))return before;
   let after=typeof replacement==='function'?replacement(...args):replacement;
   if(/^[A-Z]/.test(before))after=after[0].toUpperCase()+after.slice(1);
   issues.push({before,after,why});return after
  })
 }
 fix(/\b(I|we|you|they)\s+(wants|needs|likes|prefers|orders|has)\b/gi,
 (s,v)=>s+' '+(v.toLowerCase()==='has'?'have':v.slice(0,-1)),
 '主语是 I、we、you 或 they 时，一般现在时用动词原形。');
 fix(/\b(he|she|my friend|my wife|my husband)\s+(want|need|like|prefer|have)\b(?!\s+to\s+be)/gi,
 (s,v)=>s+' '+(v.toLowerCase()==='have'?'has':v+'s'),
 '第三人称单数作主语时，一般现在时的谓语要变形。');
 fix(/\b(I|we|they|you) doesn't\b/gi,s=>s+" don't",'这里的否定用 don’t，doesn’t 用于第三人称单数。');
 fix(/\b(he|she|my friend) don't\b/gi,s=>s+" doesn't",'第三人称单数的否定用 doesn’t。');
 fix(/\b(can|could|may|would|will|should) (I|we|you|he|she|they) to (have|get|order|pay|see|bring|try)\b/gi,
 (m,s,v)=>m+' '+s+' '+v,
 '情态动词引导的问句中，主语后接动词原形。');
 fix(/\b(can|could|may|will|should) to (have|get|order|pay|see|bring|try)\b/gi,
 (m,v)=>m+' '+v,'情态动词后直接接动词原形，不加 to。');
 fix(/\b(would like|(?:I|we|she|he|they)'d like|want|wants|need|needs) (order|pay|see|get|try|eat|drink|change|make|take)\b(?= (?:the|a|an|my|our|by|with|for|some|this|that|your|two)\b|[.?!,]?$)/gi,
 (s,v)=>s+' to '+v,'表达想做某事时，want、need 或 would like 后接 to 和动词原形。');
 fix(/\b(two|three|four|five|six|seven|eight|nine|ten|[2-9]|10) (burger|cheeseburger|sandwich|salad|pizza|cup|glass|bottle|plate|fork|spoon|napkin|table|menu|drink|coffee|lemonade|tea)\b(?= *(?:[.,!?]|$|please\b|and\b|with\b|of\b|for\b))/gi,
 (n,v)=>n+' '+v+(/^(glass|sandwich)$/i.test(v)?'es':'s'),'数量超过一份时，可数名词要用复数。');
 fix(/\ba (orange|apple|iced|egg|omelet|espresso|onion)\b/gi,v=>'an '+v,'下一个词以元音音素开头，用 an。');
 fix(/\ban (burger|cheeseburger|sandwich|salad|menu|coffee|tea|lemonade|water|table)\b/gi,v=>'a '+v,'下一个词以辅音音素开头，用 a。');
 fix(/\b(have|get|like|want|order|bring me) (burger|cheeseburger|sandwich|menu|fork|spoon|napkin|table)\b(?= *(?:[.,!?]|$|please\b|with\b|for\b))/gi,
 (v,n)=>v+' a '+n,'这里指一个具体的可数物品，单数名词前通常要有限定词。');
 fix(/\bhow much (is|does) (the |these |those )?(fries|drinks|burgers|sandwiches|salads)\b/gi,
 (_,d,n)=>'how much '+(_.toLowerCase()==='is'?'are':'do')+' '+(d||'')+n,'主语是复数，询价时用 are 或 do。');
 let natural=text,reason='';
 function rephrase(re,fn,why){
  if(reason||!re.test(text))return;
  natural=text.replace(re,fn);reason=why;
 }
 rephrase(/^(?:I want to order|I want|give me|bring me|I need) (?!to\b|you\b|him\b|her\b|them\b)(.+?)[.!?]*$/i,
 (_,item)=>"I'd like "+item+(/please\b/i.test(item)?'.':', please.'),'向服务员点餐时，用 I’d like 比直接提出要求更委婉。');
 rephrase(/^I would like to order (.+?)[.!?]*$/i,
 (_,item)=>"I'd like "+item+(/please\b/i.test(item)?'.':', please.'),'点餐时可直接用 I’d like 加菜名。');
 rephrase(/^can (I|we) pay (?:by|my|with (?:my|a)) card[.?!]*$/i,
 (_,s)=>'Could '+s+' pay by card?','如果你想表达刷卡付款，可以说 pay by card。');
 rephrase(/^how much are (the |these |those )?(fries|drinks|burgers|sandwiches|salads)[.?!]*$/i,
 (_,d,n)=>'How much do '+(d||'')+n+' cost?','询价也可以用 How much do … cost?');
 rephrase(/^(?:can|could|may) (I|we) (?:have|get) (.+?)[.!?]*$/i,
 (_,s,item)=>'Could '+s+' get '+item+(/please\b/i.test(item)?'?':', please?'),'Could … get … 是餐厅里常用的礼貌请求。');
 rephrase(/^(?:the )?(bill|check)(?:,? please)?[.!?]*$/i,
 (_,n)=>'Could we have the '+n+', please?','口语省略可以保留，也可以练习完整问句。');
 rephrase(/^no (onions|ice|sugar)(?:,? please)?[.!?]*$/i,
 (_,n)=>'Could I have it without '+n+', please?','用 without 表达不加某种配料。');
 if(!issues.length&&natural===input)return null;
 return {issues,corrected:text,natural,reason:natural===text?'':reason};
}
function hearAlternative(text){
 const options=[
  [/^(?:bum|boom|hmm|mm)\b/i,'Um'],
  [/^(?:ah|oh)(?=,\s)/i,'Uh'],
  [/\ba nice (?:tea|tee)\b/i,'an iced tea'],
  [/\bpay (?:my car|my card|by car)\b/i,'pay by card'],
  [/\b(?:so|do) water\b/i,'still water'],
  [/\b(?:a )?table (?:four|4) (one|two|three|four|five|six|\d+)\b/i,'a table for $1']
 ];
 for(const [pattern,replacement] of options)if(pattern.test(text))return text.replace(pattern,replacement);
 return ''
}
 const rules=[
  [/\b(I(?:['’]m|\s+am))(?=\s+(?:want|need|would like)\b)/i,
   'I','语法','want 和 need 可以直接跟在 I 后面，would like 前也不用 am。'],
  [/\b((?:can|could|may|would)\s+(?:I|we|you))\s+to(?=\s+(?:get|have|order|see|pay|bring|take|try|add|leave|make|change|cancel)\b)/i,
   '$1','语法','can、could、may 或 would 引出请求时，主语后直接用动词原形。'],
  [/\b((?:would|['’]d)\s+like|want|need)\s+(?=(?:order|have|get|try|see|add|cancel|change|take)\s+(?:a|an|the|some|my|our|one|two|three|another)\b)/i,
   '$1 to ','语法','表达想做某件事时，在动作前加 to。直接说菜名时不用加。'],
  [/\b((?:would|['’]d)\s+)likes\b/i,
   '$1like','语法','would 后用动词原形，主语是 he 或 she 时也一样。'],
  [/^(\s*(?:I|we|you|they)\s+)(wants|needs|likes)(?=\s+(?:a|an|the|some|to|no|another)\b)/i,
   (_,prefix,verb)=>prefix+verb.slice(0,-1),'语法','主语是 I、we、you 或 they 时，这里的动词不用加 s。'],
  [/^(\s*(?:she|he|my friend)\s+)(want|need|like)(?=\s+(?:a|an|the|some|to|no|another)\b)/i,
   (_,prefix,verb)=>prefix+verb+'s','语法','在一般现在时的肯定句中，he、she 或 my friend 后的动词通常加 s。'],
  [/\b((?:don['’]t|doesn['’]t|didn['’]t|do not|does not|did not)\s+)(wants|needs|likes|orders|takes)\b/i,
   (_,prefix,verb)=>prefix+verb.slice(0,-1),'语法','否定式里的 do、does 或 did 已表示时态，后面的动词用原形。'],
  [/\b(a)(?=\s+(?:iced|ice|apple|orange|egg|onion|extra|appetizer|omelet|omelette)\b)/i,
   part=>part+'n','语法','后面的词以元音开头，读起来用 an 更顺。'],
  [/\b(an)(?=\s+(?:table|coffee|tea|burger|cheeseburger|sandwich|salad|soup|lemonade|grilled|chicken|glass|cup|bottle|box)\b)/i,
   part=>part[0],'语法','后面的词以辅音开头，用 a。'],
  [/(^|\s)((?:[2-9]|[1-9]\d+|two|three|four|five|six|seven|eight|nine|ten)\s+)(burger|cheeseburger|salad|sandwich|box|cup|glass|bottle|plate|dollar|menu|napkin|fork|spoon)(?=\s*(?:$|[.!?]|,\s*(?:please|thanks|no|without|with)\b)|\s+(?:with|without|for|please|of|and)\b)/i,
   (_,before,count,noun)=>before+count+noun+(/(?:ch|x|ss)$/i.test(noun)?'es':'s'),
   '语法','数量大于一时，这种可数名词通常要用复数。'],
  [/\b(pay(?:ing)?)\s+by(?=\s+cash\b)/i,
   '$1 in','搭配','用现金付款时更常说 pay in cash。刷卡可以说 pay by card。'],
  [/\b((?:sauce|dressing)\s+on)\s+side\b/i,
   '$1 the side','搭配','想把酱汁另放，可以用固定说法 on the side。'],
  [/^(\s*)I want(?=\s+(?:a|an|some|the|two|three|another)\s+[^.!?]+[.!]?\s*$)/i,
   '$1I’d like','礼貌建议','原句能表达意思。点餐时也可以用 I’d like，语气更委婉。']
 ];

 function review(text){
  const original=typeof text==='string'?text:'';
  const report={original,issues:[]};
  if(!original.trim())return report;
  if(/(?:\[(?:inaudible|unclear|unknown|noise|\?)\]|<unk>|(?:\.{3}|…)\s*$)/i.test(original)){
   report.issues.push({kind:'识别待核',explanation:'这段转写可能不完整。先回听原音，确认自己说了什么。',suggestion:''});
   return report;
  }
  // A number can be a label or a correction, not a count.
  if(/\b(?:number|item|option|table)\s+(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s+(?:burger|glass|box|menu|plate|salad|sandwich)\b/i.test(original)||
   /\b(?:actually|instead|i mean|or maybe)\b/i.test(original))return report;
  for(const [pattern,replacement,kind,explanation] of rules){
   const suggestion=original.replace(pattern,replacement);
   if(suggestion!==original){
    report.issues.push({kind,explanation,suggestion});
    break;
   }
  }
  if(!report.issues.length){
   const extra=reviewEnglish(original);
   if(extra?.issues.length)report.issues.push({kind:'语法',suggestion:extra.corrected,explanation:extra.issues.map(x=>x.why).join(' ')});
  }
  return report;
 }

 function makeWave(samples){
  if(!ArrayBuffer.isView(samples)||Object.prototype.toString.call(samples)!=='[object Int16Array]'||
     !samples.length||samples.length>16000*32||typeof Blob!=='function')return null;
  const bytes=samples.byteLength;
  const buffer=new ArrayBuffer(44+bytes);
  const view=new DataView(buffer);
  const word=(offset,value)=>view.setUint16(offset,value,true);
  const dword=(offset,value)=>view.setUint32(offset,value,true);
  const tag=(offset,text)=>{
   for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));
  };
  tag(0,'RIFF');dword(4,36+bytes);tag(8,'WAVE');tag(12,'fmt ');
  dword(16,16);word(20,1);word(22,1);dword(24,16000);dword(28,32000);
  word(32,2);word(34,16);tag(36,'data');dword(40,bytes);
  for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,samples[i],true);
  return new Blob([buffer],{type:'audio/wav'});
 }

 let stopCurrent=null;
 function createReview(text,pcm,options={}){
  let original=typeof text==='string'?text:'';
  let current=original,ignored=false,disposed=false,confirmed=false;
  let mode='off',finished=!!options.finished;
  let recording=makeWave(pcm),voice=null,url=null;
  pcm=null;text=null;

  const node=(tag,value)=>{
   const element=document.createElement(tag);
   if(value!=null)element.textContent=value;
   return element;
  };
  const button=(label,handler)=>{
   const entry=node('button',label);
   entry.type='button';entry.onclick=handler;
   entry.style.cssText='padding:4px 9px;font-size:14px';
   return entry;
  };
  const element=node('div');
  element.style.cssText='margin:3px 0 10px 12px;overflow-wrap:anywhere';
  const hint=node('div'),label=node('b'),reason=node('span'),example=node('div');
  hint.style.cssText='padding:6px 10px;background:#edf6ef;color:#164b3e;border-radius:9px';
  example.lang='en';hint.append(label,reason,example);
  const corrected=node('div'),details=node('details'),summary=node('summary');
  summary.style.cssText='cursor:pointer;color:#315c52;font-size:14px';
  const transcript=node('div',original);
  transcript.lang='en';
  const field=node('label','我实际说的是');
  const edit=node('textarea');
  edit.rows=2;edit.value=original;edit.lang='en';edit.spellcheck=false;
  edit.setAttribute('autocomplete','off');
  edit.style.cssText='display:block;font:inherit;color:inherit;width:100%;resize:vertical;border:1px solid #89a79a;border-radius:8px;padding:7px;margin:4px 0 8px';
  field.append(edit);
  const actions=node('div');actions.className='row';
  const status=node('small');
  status.setAttribute('role','status');
  status.style.display='block';

  function onVisibility(){if(document.hidden)stopPlayback()}
  function stopPlayback(){
   if(stopCurrent===stopPlayback)stopCurrent=null;
   const active=voice;voice=null;
   if(active){
    active.onended=active.onerror=null;
    active.pause();
    active.removeAttribute?.('src');
   }
   if(url){URL.revokeObjectURL(url);url=null}
   document.removeEventListener?.('visibilitychange',onVisibility);
   root.removeEventListener?.('pagehide',stopPlayback);
   play.textContent='回听原音';
  }
  async function toggleAudio(){
   if(voice){stopPlayback();return}
   if(disposed||!recording||document.hidden)return;
   if(options.beforePlay?.()===false){
    status.textContent='请先停止收音或其他播放。';return;
   }
   if(disposed||!recording)return;
   stopCurrent?.();stopCurrent=stopPlayback;
   const fail=()=>{
    stopPlayback();status.textContent='原音暂时不可播放，可继续核对文字。';
   };
   let active;
   try{
    url=URL.createObjectURL(recording);
    active=voice=new Audio(url);
    active.onended=()=>{if(active===voice)stopPlayback()};
    active.onerror=()=>{if(active===voice)fail()};
    document.addEventListener('visibilitychange',onVisibility);
    root.addEventListener?.('pagehide',stopPlayback);
    play.textContent='停止回听';status.textContent='';
    await active.play();
   }catch{
    if(!active||active===voice)fail();
   }
  }
  const play=button('回听原音',toggleAudio);
  play.hidden=!recording;
  edit.oninput=()=>{
   confirmed=false;status.textContent='草稿已修改，点击「按修正稿复查」后才确认文字。';
  };
  const apply=button('按修正稿复查',()=>{
   if(disposed)return;
   if(!edit.value.trim()){status.textContent='请先填写本句。';return}
   current=edit.value;confirmed=true;ignored=false;render();
   status.textContent=options.practice?'已按修正稿在本页复查，原始转写保留供比对。':'已确认文字并在本页复查，服务员对话记录保持原样。';
  });
  const reset=button('还原识别',()=>{
   if(disposed)return;
   current=edit.value=original;confirmed=false;ignored=false;render();
   status.textContent='已还原机器识别的文字。';
  });
  const ignore=button('忽略本句建议',()=>{
   if(disposed)return;
   ignored=!ignored;render();status.textContent=ignored?'已忽略。':'已恢复。';
  });
  function getReview(){
   if(disposed)return null;
   const visible=!ignored&&(mode==='live'||(mode==='after'&&finished));
   return {original,current,edited:current!==original,confirmed:confirmed&&edit.value===current,ignored,mode,finished,
    issues:visible?review(current).issues:[]};
  }
  function render(){
   if(disposed)return;
   const state=getReview(),issue=state.issues[0];
   corrected.hidden=!state.edited;
   corrected.textContent=state.edited?'本页修正稿　'+current:'';
   hint.hidden=!issue;
   label.textContent=issue?issue.kind+'　':'';
   reason.textContent=issue?.explanation||'';
   example.textContent=issue?.suggestion||'';
   example.hidden=!example.textContent;
   summary.textContent=recording?'核对识别 · 可回听':'核对识别';
   ignore.hidden=mode==='off'||(!ignored&&!issue);
   ignore.textContent=ignored?'恢复本句建议':'忽略本句建议';
  }
  function setMode(next){
   mode=['live','after','off'].includes(next)?next:'off';render();
  }
  function setFinished(value=true){finished=!!value;render()}
  function releaseAudio(){
   stopPlayback();recording=null;play.hidden=true;render();
  }
  function dispose(){
   if(disposed)return;
   disposed=true;releaseAudio();
   original=current=edit.value=transcript.textContent=corrected.textContent=example.textContent='';
   details.ontoggle=edit.oninput=null;
   for(const b of [play,apply,reset,ignore])b.onclick=null;
   options={};element.replaceChildren();element.remove?.();
  }

  details.ontoggle=()=>{if(!details.open)stopPlayback()};
  actions.append(play,apply,reset,ignore);
  const style=reviewEnglish(original);
  if(style?.reason&&!style.issues.length&&!/^Can I get you/i.test(original)){
   actions.append(node('small','可选表达 · '+style.natural+'　'+style.reason));
  }
  const alt=hearAlternative(original);
  if(alt)actions.append(button('核对近音词 · '+alt,()=>{edit.value=alt;edit.oninput();edit.focus?.()}));
  details.append(summary,node('small','机器识别'),transcript,field,actions,
   node('small',options.practice?'修正稿仅在本页使用。切句、重新录音、切到后台或清除转写都会丢弃本次复核。':
    '原文无误也可点「按修正稿复查」确认。本页复查不会重发或修改订单。文字规则无法评价发音。'),status);
  element.append(corrected,hint,details);
  setMode(options.mode??'live');
  return {element,dispose,releaseAudio,stopPlayback,setMode,setFinished,getReview};
 }

 const api=Object.freeze({review,createReview,reviewEnglish,hearAlternative});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SpeakFlowCoach=api;
})(typeof window==='object'?window:globalThis);
