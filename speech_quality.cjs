'use strict';
// Local evaluation. No transcript, path, example ID or failed prompt in the report.
const words=s=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'")
 .match(/[0-9]+(?:[.:][0-9]+)*|[a-z]+(?:'[a-z]+)*|[\p{L}]+/gu)||[];

function distance(a,b){
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){
  const cur=[i+1];
  for(let j=0;j<b.length;j++)cur.push(Math.min(cur[j]+1,prev[j+1]+1,
   prev[j]+Number(a[i]!==b[j])));
  prev=cur;
 }
 return prev[b.length];
}

function contains(tokens,phrase){
 return tokens.some((_,i)=>phrase.every((word,j)=>tokens[i+j]===word));
}

function percentile(values,p){
 if(!values.length)return null;
 const sorted=values.slice().sort((a,b)=>a-b);
 return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)];
}

function measure(samples){
 const counts={total:0,failed:0,exact:0,words:0,errors:0,numberCases:0,numbersKept:0,
  negativeCases:0,negativesKept:0,errorCases:0,errorsKept:0,correctReviewed:0,falseFlags:0};
 const times={cold:[],warm:[],interrupt:[]},ids=new Set();
 const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const number=w=>/^\d/.test(w)||/^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)$/.test(w);
 const negative=w=>/^(?:no|not|never|nothing|neither|nor|without|cannot)$/.test(w)||w.endsWith("n't");
 for(const row of samples){
  counts.total++;
  const check=ok=>{if(!ok)throw Error('样本字段或标签无效，序号 '+counts.total)};
  check(row&&typeof row.id==='string'&&row.id.trim()&&!ids.has(row.id));
  ids.add(row.id);
  check(typeof row.reference==='string'&&row.reference.length<=2048);
  check(['ok','timeout','error'].includes(row.status));
  const ok=row.status==='ok';
  if(ok)check(typeof row.recognized==='string'&&row.recognized.length<=2048);
  const reference=words(row.reference),heard=ok?words(row.recognized):[];
  check(reference.length&&reference.length<=256&&heard.length<=256);
  counts.failed+=Number(!ok);
  counts.words+=reference.length;
  counts.errors+=distance(reference,heard);
  counts.exact+=Number(equal(reference,heard));
  for(const [predicate,total,kept] of [[number,'numberCases','numbersKept'],[negative,'negativeCases','negativesKept']]){
   const expected=reference.filter(predicate);
   if(expected.length){
    counts[total]++;
    counts[kept]+=Number(equal(expected,heard.filter(predicate)));
   }
  }
  if(row.keep!==undefined){
   check(typeof row.keep==='string'&&row.keep.length<=2048&&row.correct!==true);
   const phrase=words(row.keep);
   check(phrase.length&&contains(reference,phrase));
   counts.errorCases++;counts.errorsKept+=Number(contains(heard,phrase));
  }
  if(row.flagged!==undefined)check(typeof row.flagged==='boolean');
  if(row.correct!==undefined)check(typeof row.correct==='boolean');
  if(row.correct===true&&row.flagged!==undefined){
   counts.correctReviewed++;counts.falseFlags+=Number(row.flagged);
  }
  for(const [k,key] of [['firstAudibleMs',row.cold?'cold':'warm'],['interruptionMs','interrupt']]){
   if(row[k]==null)continue;
   check(ok&&Number.isFinite(row[k])&&row[k]>=0);
   if(k==='firstAudibleMs')check(typeof row.cold==='boolean');
   times[key].push(row[k]);
  }
 }
 if(!counts.total)throw Error('没有样本');
 const pct=(hit,n)=>n?Math.round(10000*hit/n)/100:null;
 const summarize=a=>({n:a.length,p50:percentile(a,.5),p95:percentile(a,.95),max:percentile(a,1)});
 return {counts,percent:{
  wer:pct(counts.errors,counts.words),exact:pct(counts.exact,counts.total),
  numberRetention:pct(counts.numbersKept,counts.numberCases),
  negationRetention:pct(counts.negativesKept,counts.negativeCases),
  intentionalErrorRetention:pct(counts.errorsKept,counts.errorCases),
  falseFlags:pct(counts.falseFlags,counts.correctReviewed)
 },ms:Object.fromEntries(Object.entries(times).map(([k,a])=>[k,summarize(a)]))};
}

function loadRows(data){
 return data.replace(/^\uFEFF/,'').split(/\r?\n/).flatMap((line,i)=>{
  if(!line.trim())return [];
  try{return [JSON.parse(line)]}
  catch{throw Error('无效 JSON 行 '+(i+1))}
 });
}

module.exports={words,distance,measure,loadRows,percentile};
if(require.main===module){
 try{
  if(process.argv.length!==3)throw Error('请提供一个本地 JSONL 文件');
  const text=require('node:fs').readFileSync(process.argv[2],'utf8');
  console.log(JSON.stringify(measure(loadRows(text)),null,2));
 }catch(e){
  console.error(e.code?'本地样本不可读':/^(?:请提供|样本字段|没有样本|无效 JSON)/.test(e.message)?e.message:'样本处理失败');
  process.exitCode=1;
 }
}
