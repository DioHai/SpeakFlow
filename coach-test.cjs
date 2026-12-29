const review=require('./coach.js').reviewEnglish,assert=require('assert'),fs=require('fs');
if(process.argv.includes('--batch')){
 const a=JSON.parse(fs.readFileSync(0,'utf8'));
 console.log(JSON.stringify(a.map(s=>{const start=performance.now(),r=review(s);return {review:r,ms:performance.now()-start}})));
}else{
 const good=['Does she want a salad?','Would she like fries?','Can my friend have a drink?','Two burgers, please.','No onions, please.','I want a table for two.','Can I pay with cash?','I want to pay by card.','We need to order.','I would like some water.'];
 const script=fs.readFileSync('course.js','utf8').split(String.fromCharCode(96))[1].split('\n').map(x=>x.split('|')[0]);
 for(const s of good.concat(script))assert(!review(s)?.issues.length,s);
 for(const [s,t] of [['I wants two burger.','I want two burgers.'],['She want a salad.','She wants a salad.'],['I would like order a pizza.','I would like to order a pizza.'],['Can I to pay by card?','Can I pay by card?'],['How much is the fries?','How much are the fries?'],['I want a orange juice.','I want an orange juice.']])assert.equal(review(s).corrected,t);
 assert.equal(review('No onions, please.').natural,'Could I have it without onions, please?');
 console.log('PASS 50 controls and 6 repairs')
}
