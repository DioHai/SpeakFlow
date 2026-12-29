// Offline regression suite. No browser, network requests, microphone or audio files.
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
process.chdir(__dirname);
const {review}=require('./coach.js');
const course=vm.runInNewContext(fs.readFileSync('course.js','utf8')+'\nlines.map(row=>row[0]);',{});
assert.equal(course.length,40);
const valid=[
 'Table two burger, please.', 'Number three salad.', 'I want the tea instead of coffee.',
 'One burger, actually two burger.', 'I mean two burger.',
 'No onions, please.','No, thanks.', 'Table for two.', 'One more, please.',
 'Two coffees, no cream.', 'Two chicken salad sandwiches.', 'Two dollar bills.',
 'Two coffee cups.', 'On the side, please.', 'Not too much ice.',
 'Just water.', 'Can I pay by card?', 'Could we pay in cash?',
 'Could I have an iced tea?', 'How would she like the burger cooked?',
 'Does my friend need a fork?', 'Would she like some tea?', 'Would you like to order now?',
 'No ice in either drink.', "I don’t want any soup.", 'Order number two, please.',
 'I want to order the same thing.', 'One of you wants a salad.', 'I would like order number five.',
 'I like the salad.', 'There are 2.5 glasses left.', '', '   '
];
for(const text of [...course,...valid]){
 const r=review(text);
 assert.equal(r.original,text);assert.equal(r.issues.length,0,text);
}
const samples=[
 ['I am want a table for 2.','I want a table for 2.'],
 ['Can I to get a box?','Can I get a box?'],
 ["I'd like order a salad, no onions.","I'd like to order a salad, no onions."],
 ['I’d like have two coffees.','I’d like to have two coffees.'],
 ['She would likes the chicken.','She would like the chicken.'],
 ['I wants no onions.','I want no onions.'],
 ['My friend want the burger.','My friend wants the burger.'],
 ["I don't wants any ice.","I don't want any ice."],
 ['She doesn’t likes onions.','She doesn’t like onions.'],
 ['I did not order a iced tea.','I did not order an iced tea.'],
 ['An chicken sandwich, please.','A chicken sandwich, please.'],
 ['Two burger without pickles.','Two burgers without pickles.'],
 ['3 box of fries.','3 boxes of fries.'],
 ['Two glass of water.','Two glasses of water.'],
 ['Two sandwich, please.','Two sandwiches, please.'],
 ['Can we pay by cash?','Can we pay in cash?'],
 ['Could I have the dressing on side?','Could I have the dressing on the side?'],
 ['I want the salad.','I’d like the salad.']
];
for(const [text,suggestion] of samples){
 const r=review(text);
 assert.equal(r.original,text);assert.equal(r.issues.length,1,text);
 assert.equal(r.issues[0].suggestion,suggestion,text);
 assert.ok(r.issues[0].explanation.length>0);
}
assert.equal(review('I want the salad.').issues[0].kind,'礼貌建议');
assert.equal(review('I want two burger, no onions.').issues[0].kind,'语法');
assert.equal(review('[inaudible] two burger').issues[0].suggestion,'');
assert.equal(review('I would like…').issues[0].kind,'识别待核');

const listeners=new Map(),urls=new Map(),audios=[];
const events={
 addEventListener(name,fn){listeners.set(name,fn)},
 removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name)}
};
function element(tag){
 return {tag,style:{},children:[],hidden:false,textContent:'',
  setAttribute(key,val){this[key]=val},append(...list){this.children.push(...list)},
  replaceChildren(...list){this.children=list},remove(){this.removed=true},
  set innerHTML(value){throw Error('Do not parse transcript markup')}
 };
}
const document={...events,hidden:false,createElement:element};
let next=0,rejectPlay=false;
const ctx={document,window:{...events},
 Blob:class{constructor([data],options){this.data=data;this.type=options.type}},
 URL:{
  createObjectURL(blob){const url='blob:test-'+(++next);urls.set(url,blob);return url},
  revokeObjectURL(url){assert.equal(urls.delete(url),true)}
 },
 Audio:class{
  constructor(url){this.src=url;audios.push(this)}
  async play(){if(rejectPlay)throw Error('blocked')}
  pause(){this.paused=true}
  removeAttribute(k){delete this[k]}
 }
};
vm.runInNewContext(fs.readFileSync('coach.js','utf8'),ctx);
const {createReview}=ctx.window.SpeakFlowCoach;
const walk=node=>[node,...node.children.flatMap(walk)];
const find=(card,tag,text)=>walk(card.element).find(n=>n.tag===tag&&(!text||n.textContent===text));
const click=(card,text)=>find(card,'button',text).onclick();

(async()=>{
 let allow=false;
 const pcm=new Int16Array([11,-32768,1234,32767,99]);
 const card=createReview('Two burger.',pcm.subarray(1,4),{mode:'after',beforePlay:()=>allow});
 pcm.fill(0);
 assert.equal(card.getReview().issues.length,0);
 card.setFinished();assert.equal(card.getReview().issues.length,1);
 card.setFinished(false);assert.equal(card.getReview().issues.length,0);
 card.setMode('live');click(card,'忽略本句建议');assert.equal(card.getReview().issues.length,0);
 click(card,'恢复本句建议');assert.equal(card.getReview().issues.length,1);
 const field=find(card,'textarea');
 assert.equal(card.getReview().confirmed,false);
 click(card,'按修正稿复查');
 assert.equal(card.getReview().confirmed,true);assert.equal(card.getReview().edited,false);
 field.value="I don't want any onions.";field.oninput();
 assert.equal(card.getReview().confirmed,false);assert.equal(card.getReview().current,'Two burger.');
 click(card,'按修正稿复查');assert.equal(card.getReview().confirmed,true);
 assert.equal(card.getReview().current,"I don't want any onions.");
 click(card,'还原识别');assert.equal(card.getReview().confirmed,false);
 field.value=' ';click(card,'按修正稿复查');assert.equal(card.getReview().edited,false);
 field.value='Two burgers.';click(card,'按修正稿复查');
 assert.equal(card.getReview().confirmed,true);
 assert.equal(card.getReview().current,'Two burgers.');
 assert.equal(card.getReview().original,'Two burger.');
 assert.equal(card.getReview().issues.length,0);
 click(card,'还原识别');assert.equal(card.getReview().issues.length,1);
 card.setMode('off');assert.equal(card.getReview().issues.length,0);

 await click(card,'回听原音');assert.equal(urls.size,0);
 allow=true;await click(card,'回听原音');
 const first=audios.at(-1),blob=urls.get(first.src),wav=new DataView(blob.data);
 assert.equal(blob.type,'audio/wav');assert.equal(wav.byteLength,50);
 assert.equal(wav.getUint32(0),0x52494646);assert.equal(wav.getUint32(4,true),42);
 assert.equal(wav.getUint32(8),0x57415645);assert.equal(wav.getUint16(22,true),1);
 assert.equal(wav.getUint32(24,true),16000);assert.equal(wav.getUint16(34,true),16);
 assert.equal(wav.getUint32(40,true),6);assert.equal(wav.getInt16(44,true),-32768);
 assert.equal(wav.getInt16(46,true),1234);assert.equal(wav.getInt16(48,true),32767);
 const late=first.onended;
 const other=createReview('<img src=x onerror=bad>',new Int16Array(2));
 await click(other,'回听原音');assert.ok(first.paused);
 late();assert.equal(urls.size,1);
 audios.at(-1).onended();assert.equal(urls.size,0);
 rejectPlay=true;await click(card,'回听原音');assert.equal(urls.size,0);
 rejectPlay=false;await click(card,'回听原音');
 document.hidden=true;listeners.get('visibilitychange')();assert.equal(urls.size,0);
 document.hidden=false;
 await click(card,'回听原音');card.releaseAudio();card.releaseAudio();
 assert.equal(urls.size,0);assert.ok(find(card,'button','回听原音').hidden);
 assert.equal(card.getReview().current,'Two burger.');
 await click(other,'回听原音');other.dispose();other.dispose();
 assert.equal(urls.size,0);assert.equal(listeners.size,0);assert.equal(other.getReview(),null);
 card.dispose();assert.equal(field.value,'');assert.ok(card.element.removed);
 for(const raw of [null,new Int16Array(),new Float32Array(1),new Int16Array(512001)]){
  const silent=createReview('No ice.',raw);
  assert.ok(find(silent,'button','回听原音').hidden);silent.dispose();
 }
 console.log('PASS',course.length,'course lines,',valid.length,'controls,',samples.length,'suggestions, review state and audio cleanup');
})().catch(error=>{console.error(error);process.exitCode=1});
