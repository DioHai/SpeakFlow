// Deterministic tests with an in-memory document. No web server, model, devices or account.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
process.chdir(__dirname);
const {createSession}=require('./restaurant.js');
const s=createSession();
const state=()=>JSON.stringify(s.snapshot());
const price=()=>s.recap().bill.cents;
const commit=(phrase,session=s)=>{
 const before=JSON.stringify(session.snapshot());
 const pending=session.preview(phrase);
 assert.equal(pending.kind,'proposal',phrase);
 assert.equal(JSON.stringify(session.snapshot()),before,'preview mutated order');
 const accepted=session.confirm();
 assert.equal(accepted.kind,'confirmed');
 assert.equal(accepted.bill.cents,pending.bill.cents);
 assert.equal(session.confirm().kind,'clarify');
 return accepted;
};
const reject=phrase=>{
 const before=state();
 assert.equal(s.preview(phrase).kind,'clarify',phrase);
 assert.equal(s.confirm().kind,'clarify');
 assert.equal(state(),before);
};
assert.equal(s.menu().every(item=>Number.isSafeInteger(item.cents)),true);
assert.equal(s.recap().complete,false);
reject('Table number two.');
reject('Table two, please.');
reject('Do you have a table by the window?');
commit('Table for two, please.');
assert.match(commit('Do you have a table by the window?').message,/booth/);
assert.equal(s.recap().tasks[0].done,false);
reject('Yes.');
commit('A booth is fine.');
assert.equal(s.recap().tasks[0].done,true);
commit("I'll have an iced tea. My friend would like a lemonade.");
assert.equal(price(),670);
assert.equal(s.recap().tasks[1].done,false);
commit('No sugar, please. And just a little ice.');
const drinks=s.snapshot().items;
assert.ok(drinks[0].unsweetened);
assert.equal(drinks[0].ice,'light');
assert.equal(drinks[1].owner,'friend');
assert.equal(drinks[1].unsweetened,undefined);
assert.equal(drinks[1].ice,undefined);
assert.equal(s.recap().tasks[1].done,true);
assert.equal(s.preview("I’d like the grilled chicken.").kind,'question');
assert.equal(s.preview('Could you repeat that?').kind,'info');
assert.equal(s.preview('Both please').kind,'question');
assert.equal(price(),670);
commit("I'll go with the salad.");
commit('She’d like a cheeseburger with fries.');
assert.equal(s.recap().tasks[2].done,true);
assert.equal(price(),2970);
commit('Could I get the dressing on the side?');
commit('Could you leave the onions off the burger?');
reject('Cancel the soup.');
commit("I'll have a soup.");
assert.equal(price(),3270);
reject("Don't cancel the soup.");
reject('Cancel the soup and add a juice.');
reject('Cancel two soups.');
assert.equal(price(),3270);
commit("We'll skip the soup, thanks.");
assert.equal(price(),2970);
assert.equal(s.recap().tasks[3].done,true);
commit('Could we get a box for the fries?');
commit('Could we have the check, please?');
commit('Together, please.');
commit('Can I pay by card?');
assert.equal(s.recap().complete,true);
assert.equal(s.recap().hints,0);
assert.equal(s.preview('No onions, please.').kind,'info');
assert.equal(s.recap().complete,true);
reject('Pay now with card number 0000 0000 0000 0000');
reject('I am allergic to nuts.');
reject('Please email me at nobody@example.invalid');
assert.equal(s.recap().complete,true);
assert.equal(s.preview('Change the side on my chicken to fries.').recheck,true);
s.cancel();
commit('Change the side on my chicken to fries.');
assert.equal(s.snapshot().items[2].sauce,undefined);
assert.equal(s.recap().tasks[2].done,false);
assert.equal(s.snapshot().checked,false);
s.undo();assert.equal(s.recap().complete,true);
commit('Make my tea two.');
assert.equal(s.recap().tasks[1].done,false);
assert.equal(price(),3290);
s.undo();assert.equal(price(),2970);
const detached=s.snapshot();detached.items.length=0;assert.equal(price(),2970);
s.reset();assert.equal(price(),0);
assert.ok(s.hint().length);assert.equal(s.recap().hints,1);

assert.equal(s.preview('A lemonade, please.').kind,'question');
commit('For my friend.');
assert.equal(s.snapshot().items[0].owner,'friend');
commit("Could I get an unsweetened iced tea with less ice?");
assert.equal(s.recap().tasks[1].done,true);
assert.equal(s.preview('Two soups.').kind,'question');
s.cancel();assert.equal(s.confirm().kind,'clarify');
assert.equal(price(),670);
commit('Two soups for my friend.');
assert.equal(s.preview('Cancel the soup.').kind,'question');
commit('One.');
assert.equal(price(),970);
commit('One soup for me.');
assert.equal(s.preview('Cancel one soup.').kind,'question');
commit('For me.');
assert.equal(price(),970);
commit("Cancel my friend's soup.");
assert.equal(price(),670);
reject('Make my tea zero.');
reject('Change my tea to 9.');
reject('No ice and light ice.');
reject("A lemonade for me and I don't want chicken.");
reject("I might want a burger or a chicken.");
reject("A tea for me, but not for my friend.");
reject('Three table for two.');
reject('A box for the fries.');
s.preview('I would like a soup.');reject('Actually, never mind.');
assert.equal(price(),670);
s.reset();
commit('An unsweetened tea with light ice for me and a lemonade for my friend.');
assert.equal(s.recap().tasks[1].done,true);
commit('A tea for my friend.');
assert.equal(s.preview('No sugar.').kind,'question');
commit('For my friend.');
assert.equal(s.snapshot().items.find(i=>i.owner==='friend'&&i.sku==='tea').unsweetened,true);
assert.equal(s.recap().tasks[1].done,false);
const closed=createSession({stock:{burger:0},windowAvailable:true});
commit('Could we get a table for two near the window?',closed);
assert.equal(closed.recap().tasks[0].done,true);
assert.equal(closed.preview('Could I get a burger with fries?').kind,'clarify');
assert.equal(closed.recap().bill.cents,0);
assert.throws(()=>createSession({stock:{tea:-1}}));

// Use the actual course utterances across all five scenes, plus the missing
// guest turns for party size, accepting a booth and ordering before cancellation.
const lesson={};
vm.runInNewContext(fs.readFileSync('course.js','utf8')+'\n;lesson.rows=lines.map(row=>row[0]);',{lesson});
const rows=lesson.rows;
const guest=createSession({mode:'challenge'});
assert.equal(guest.hint(),'');assert.equal(guest.recap().hints,0);
assert.equal(guest.preview(rows[1]).message.includes('table for two'),false);
for(const line of ['Table for two.',rows[1],'A booth is fine.',rows[13],rows[15]])commit(line,guest);
assert.equal(guest.preview(rows[17]).kind,'question');
assert.equal(guest.preview('Could you repeat that?').kind,'info');
assert.equal(guest.preview('Actually, never mind.').kind,'clarify');
assert.equal(guest.preview(rows[19]).kind,'clarify');
assert.equal(guest.confirm().kind,'clarify');assert.equal(guest.recap().bill.cents,670);
assert.equal(guest.preview(rows[17]).kind,'question');
for(const line of [rows[19],rows[21],rows[25],rows[27],'One soup for me.',rows[31],rows[33],rows[35],rows[37]])commit(line,guest);
assert.equal(guest.recap().complete,true);assert.equal(guest.recap().bill.cents,2970);
assert.equal(guest.recap().hints,0);
const waiter=createSession({role:'server',mode:'challenge'});
assert.equal(waiter.hint(),'');assert.equal(waiter.recap().hints,0);
for(const correct of [rows[2],rows[14],rows[18],rows[26],rows[36]]){
 const turn=waiter.snapshot().step;
 assert.ok(waiter.snapshot().guest.length>0);
 assert.equal(waiter.preview('Could you repeat that?').kind,'info');
 assert.equal(waiter.preview('No. '+correct).kind,'clarify');
 assert.equal(waiter.confirm().kind,'clarify');assert.equal(waiter.snapshot().step,turn);
 commit(correct,waiter);
}
assert.equal(waiter.recap().complete,true);assert.equal(waiter.recap().bill.cents,0);
waiter.undo();assert.equal(waiter.snapshot().step,4);waiter.reset();assert.equal(waiter.snapshot().step,0);

s.reset();commit('Two iced teas for me.');commit('One tea for my friend.');
assert.equal(s.preview('No sugar in my tea.').kind,'question');
assert.equal(s.preview('One.').kind,'question');assert.equal(s.snapshot().items[0].unsweetened,undefined);
commit('All.');commit("Less ice in my friend's tea.");
assert.equal(s.snapshot().items[0].unsweetened,true);assert.equal(s.snapshot().items[0].ice,undefined);
assert.equal(s.snapshot().items[1].unsweetened,undefined);assert.equal(s.snapshot().items[1].ice,'light');
for(const bad of [
 'My friend would like a tea for me.',"I don't want a lemonade.",
 'Cancel my two teas, but not both.',"Don't replace my tea with a lemonade.",
 'Replace my teas with a lemonade.',"Replace my friend's tea with a soup for me.",
 "Replace my friend's tea with two soups.","Swap my friend's tea for one soup and a burger.",
 'No ice and less ice for my tea.',"Change my friend's tea to zero.",
 'One tea for me...','No thanks. Could we not have the check?',
 'Together please. Can I pay by card? Actually separately.'
])reject(bad);
assert.equal(s.preview("Replace my friend's tea with a burger.").kind,'question');
reject('Cancel that.');reject('Salad.');assert.equal(price(),960);
assert.equal(s.preview("Replace my friend's tea with a burger.").kind,'question');
commit('Fries.');assert.equal(price(),1690);
const main=s.snapshot().items.find(item=>item.owner==='friend');
assert.equal(main.side,'fries');assert.equal(main.ice,undefined);assert.equal(main.qty,1);
commit("Swap my friend's burger for a soup.");assert.equal(price(),940);
commit("Could you change my friend's soup to an iced tea with no ice?");assert.equal(price(),960);
s.undo();assert.equal(price(),940);
const sold=createSession({stock:{soup:0}});
commit('A tea for me.',sold);
assert.equal(sold.preview('Replace my tea with a soup.').kind,'clarify');
assert.equal(sold.confirm().kind,'clarify');assert.equal(sold.recap().bill.cents,320);

// Walk a deterministic mix of valid, partial, cancelled and repeated operations.
const flow=createSession();
const choices=['A tea for me.','A tea for my friend.','Two soups for me.',
 'One soup for my friend.','Cancel the soup.','No sugar.','For me.','For my friend.',
 'Change my tea to two.','Could I get a burger?','Fries.', 'Salad.', 'Unknown request.',
 'Make my soup three.','Cancel all soups.','No onions.','An iced tea for my friend.'];
let seed=31;
for(let i=0;i<120;i++){
 seed=(seed*16807)%2147483647;
 const before=JSON.stringify(flow.snapshot());
 const next=flow.preview(choices[seed%choices.length]);
 assert.equal(JSON.stringify(flow.snapshot()),before);
 if(seed%13===0)flow.undo();
 else if(seed%7===0)flow.cancel();
 else if(next.kind==='proposal')flow.confirm();
 const order=flow.snapshot().items;
 const total=flow.menu().reduce((sum,item)=>{
  const count=order.filter(row=>row.sku===item.id).reduce((n,row)=>n+row.qty,0);
  assert.ok(Number.isSafeInteger(count)&&count>=0&&count<=item.stock);
  return sum+count*item.cents;
 },0);
 assert.equal(flow.recap().bill.cents,total);
 assert.equal(new Set(order.map(x=>x.owner+'-'+x.sku)).size,order.length);
 assert.ok(order.every(x=>x.qty>0&&x.owner&&(!['burger','chicken'].includes(x.sku)||x.side)));
}

function element(tag){
 return {tag,style:{},children:[],textContent:'',value:'',
  append(...kids){this.children.push(...kids)},setAttribute(k,v){this[k]=v},
  replaceChildren(...kids){this.children=kids},remove(){this.removed=true},focus(){},
  set innerHTML(v){throw Error('Unexpected HTML')}
 };
}
const ctx={window:{confirm:()=>true},document:{createElement:element}};
vm.runInNewContext(fs.readFileSync('restaurant.js','utf8'),ctx);
const panel=ctx.window.SpeakFlowRestaurant.createPanel({mode:'challenge'});
const walk=n=>[n,...n.children.flatMap(walk)];
const find=(tag,label)=>walk(panel.element).find(n=>n.tag===tag&&(!label||n.textContent===label));
const click=label=>find('button',label).onclick();
const field=find('textarea'),consent=find('input');
assert.equal(panel.offer("I'll have a soup."),false);
panel.element.open=true;
assert.equal(panel.offer("I'll have a soup."),false);
consent.checked=true;
assert.equal(panel.offer("I'll have a soup."),true);
assert.equal(panel.offer('Cancel the soup.'),false);
click('核对英文');assert.equal(panel.recap().bill.cents,0);assert.ok(field.readOnly);
click('修改英文');assert.equal(panel.recap().bill.cents,0);
field.value='A lemonade for me.';field.oninput();click('核对英文');click('确认这一步');
assert.equal(panel.recap().bill.cents,350);
click('撤回上一步');assert.equal(panel.recap().bill.cents,0);
consent.checked=true;
assert.equal(panel.offer('abc@example.invalid'),false);assert.equal(field.value,'');
field.value='0000 0000';field.oninput();assert.equal(field.value,'');
click('查看复盘');click('重新练习');assert.equal(panel.recap().changes,0);
const selector=label=>walk(panel.element).find(n=>n['aria-label']===label);
const mode=selector('任务提示程度'),role=selector('练习角色');
assert.equal(find('button','看一个例句').hidden,true);
click('看一个例句');assert.equal(panel.recap().hints,0);
mode.value='guided';mode.onchange();click('看一个例句');assert.equal(panel.recap().hints,1);
consent.checked=true;ctx.window.confirm=()=>false;
mode.value='challenge';mode.onchange();
assert.equal(mode.value,'guided');assert.equal(panel.recap().hints,1);
ctx.window.confirm=()=>true;mode.value='challenge';mode.onchange();
assert.equal(panel.recap().hints,0);assert.equal(consent.checked,false);
assert.equal(walk(panel.element).some(n=>n.textContent.includes('A table for two by the window')),false);
field.value='A soup for me.';field.oninput();click('核对英文');
click('查看复盘');assert.equal(panel.recap().ended,true);assert.equal(panel.recap().bill.cents,0);
click('确认这一步');assert.equal(panel.recap().changes,0);assert.ok(field.readOnly);
consent.checked=true;assert.equal(panel.offer('A soup for me.'),false);
click('重新练习');assert.equal(panel.recap().ended,false);
role.value='server';role.onchange();assert.equal(panel.recap().role,'server');
field.value=rows[2];field.oninput();click('核对英文');click('确认这一步');
assert.equal(panel.snapshot().step,1);
role.value='guest';role.onchange();assert.equal(panel.recap().changes,0);
assert.equal(panel.recap().role,'guest');assert.equal(panel.snapshot().items.length,0);
panel.dispose();panel.dispose();assert.ok(panel.element.removed);
assert.equal(panel.offer('A tea for me.'),false);
console.log('PASS restaurant tasks, integer bill, confirmation, ownership, ordering, changes, safety and panel');
