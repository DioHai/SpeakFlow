const assert=require('node:assert/strict');
const {measure,words,distance,loadRows,percentile}=require('./speech_quality.cjs');
const sample={id:'example1',reference:"I don’t want two soups.",recognized:"I don't want 2 soups!",status:'ok',
 correct:true,flagged:true,firstAudibleMs:1200,cold:false};
const mistake={id:'example2',reference:"She want one salad",recognized:"She wants one salad",keep:'She want',
 status:'ok',firstAudibleMs:2300,cold:true,interruptionMs:170};
const lost={id:'example3',reference:'No sauce',status:'timeout'};
const score=measure([sample,mistake,lost]);
assert.equal(score.counts.errors,4);assert.equal(score.counts.words,11);
assert.equal(score.percent.wer,36.36);assert.equal(score.counts.failed,1);
assert.equal(score.percent.negationRetention,50);assert.equal(score.percent.numberRetention,50);
assert.equal(score.percent.intentionalErrorRetention,0);
assert.equal(score.percent.falseFlags,100);
assert.equal(score.ms.warm.p95,1200);assert.equal(score.ms.cold.n,1);
assert.equal(score.ms.interrupt.max,170);
assert.equal(measure([lost]).ms.warm.p50,null);
assert.equal(measure([lost]).percent.falseFlags,null);
assert.equal(measure([{...mistake,recognized:mistake.reference}]).percent.intentionalErrorRetention,100);
assert.equal(words("Don’t pay $12.50 at 3:15.").join(' '),"don't pay 12.50 at 3:15");
assert(!JSON.stringify(score).includes('soup'));assert(!JSON.stringify(score).includes('example'));
for(const rows of [[],[sample,sample],[{...sample,cold:1}],[{...sample,keep:'wrong'}],
 [{...mistake,keep:'other'}],[{...sample,firstAudibleMs:-1}],[{...lost,status:'ok'}]]){
 let caught=false;try{measure(rows)}catch{caught=true}assert(caught);
}
assert.equal(loadRows('\uFEFF'+JSON.stringify(sample)+'\r\n\n').length,1);
assert.equal(percentile(Array.from({length:100},(_,i)=>100-i),.95),95);
const alphabet=['a','b','c'];
const all=[[]];
for(let k=0;k<3;k++)for(const a of all.filter(s=>s.length===k))for(const c of alphabet)all.push([...a,c]);
for(const a of all)for(const b of all){
 const d=distance(a,b);
 assert.equal(d,distance(b,a));
 assert(d>=Math.abs(a.length-b.length)&&d<=Math.max(a.length,b.length));
 assert.equal(d===0,a.join('')===b.join(''));
}
console.log('PASS speech scoring, denominator rules, latency quantiles and 1600 distance pairs');
