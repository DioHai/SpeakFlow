// A bounded teaching exercise. No speech recognition, external services, payments or storage.
(function(root){
 'use strict';
 const MENU={
  tea:{label:'Iced tea',cents:320,stock:6},
  lemonade:{label:'Lemonade',cents:350,stock:6},
  chicken:{label:'Grilled chicken',cents:1250,stock:4,main:true},
  burger:{label:'Cheeseburger',cents:1050,stock:4,main:true},
  soup:{label:'Soup',cents:300,stock:4}
 };
 const NAMES={
  tea:'tea',teas:'tea','iced tea':'tea','iced teas':'tea',
  lemonade:'lemonade',lemonades:'lemonade',soup:'soup',soups:'soup',
  chicken:'chicken','grilled chicken':'chicken',burger:'burger',burgers:'burger',
  cheeseburger:'burger',cheeseburgers:'burger'
 };
 const COUNTS=['zero','one','two','three','four','five','six','seven','eight','nine'];
 const number=s=>/^[1-9]$/.test(s)?Number(s):COUNTS.indexOf(s);
 const clone=x=>JSON.parse(JSON.stringify(x));
 const dollars=cents=>'$'+Math.floor(cents/100)+'.'+String(cents%100).padStart(2,'0');
 const who=owner=>owner==='me'?'我':'同行人';
 const ownerOf=s=>s==='me'||s==='my'?'me':s?'friend':null;
 const sideName=side=>side==='salad'?'沙拉':'薯条';
 const invalid=message=>({kind:'clarify',message});
 const info=message=>({kind:'info',message});
 const unsafe=s=>typeof s!=='string'||s.length>360||/@|(?:\d[ .-]*){3}|\b(?:cvv|cvc|pin|card number|security code)\b/i.test(s);
 function normalize(s){
  return s.toLowerCase().replace(/[‘’]/g,"'").replace(/[,，]/g,' ')
   .replace(/[.!?。！？]+$/,'').replace(/\s+/g,' ').trim()
   .replace(/^please /,'').replace(/ (?:please|thanks)$/,'').trim();
 }
 function initial(){
  return {party:0,windowRequested:false,place:null,items:[],cancelledSoup:false,
   packed:false,checked:false,together:false,cardAsked:false};
 }
 function describe(item){
  const parts=[who(item.owner)+' · '+MENU[item.sku].label+' × '+item.qty];
  if(item.side)parts.push(sideName(item.side));
  if(item.unsweetened)parts.push('无糖');
  if(item.ice)parts.push(item.ice==='light'?'少冰':'去冰');
  if(item.noOnions)parts.push('不加洋葱');
  if(item.sauce)parts.push('酱汁另放');
  return parts.join('，');
 }
 function bill(state){
  const lines=state.items.map(item=>({description:describe(item),cents:MENU[item.sku].cents*item.qty}));
  return {lines,cents:lines.reduce((sum,row)=>sum+row.cents,0)};
 }
 function evaluate(state){
  function single(sku){
   const rows=state.items.filter(x=>x.sku===sku);
   return rows.length===1&&rows[0].qty===1?rows[0]:null;
  }
  const tea=single('tea'),lemonade=single('lemonade'),chicken=single('chicken'),burger=single('burger');
  const teaOK=tea?.unsweetened&&tea.ice==='light';
  const chickenOK=chicken?.side==='salad',burgerOK=burger?.side==='fries';
  const cancelled=state.cancelledSoup&&!state.items.some(x=>x.sku==='soup');
  const sauce=state.items.some(x=>x.sauce);
  const tasks=[
   ['入座','两人想坐窗边。若没有窗位，确认替代座位。',
    state.party===2&&state.windowRequested&&!!state.place,
    state.party!==2||!state.windowRequested?'A table for two by the window, please.':'A booth is fine.'],
   ['饮品','一杯无糖少冰茶和一杯柠檬水，分属两人。',
    teaOK&&lemonade&&tea.owner!==lemonade.owner,
    !tea?"I'd like an unsweetened iced tea with light ice.":!teaOK?'No sugar and less ice.':
    tea.owner==='me'?'A lemonade for my friend, please.':'A lemonade for me, please.'],
   ['主菜','一份烤鸡配沙拉和一份汉堡配薯条，每人一份。',
    chickenOK&&burgerOK&&chicken.owner!==burger.owner,
    !chicken?"I'll take the grilled chicken with salad.":!chickenOK?'Change the side on the chicken to salad.':
    !burger?(chicken.owner==='me'?'My friend would like a cheeseburger with fries.':'A burger with fries for me.'):
    'Change the side on the burger to fries.'],
   ['调整','酱汁另放，汉堡不加洋葱，先点汤再取消。',
    sauce&&burger?.noOnions&&cancelled,
    !sauce?'Could I get the dressing on the side?':!burger?.noOnions?'Could you leave the onions off the burger?':
    state.items.some(x=>x.sku==='soup')?'Cancel the soup, please.':"I'll have a soup."],
   ['结账','要打包盒和账单，合并付款，并询问能否刷卡。',
    state.packed&&state.checked&&state.together&&state.cardAsked,
    !state.packed?'Could we get a box?':!state.checked?'Could we have the check?':
    !state.together?'Together, please.':'Can I pay by card?']
  ];
  return tasks.map(([title,goal,done,example])=>({title,goal,done:!!done,example}));
 }
 function reference(s){
  const m=s.match(/^(?:(my friend's|my|the) )?([a-z ]+?)(?: for (me|my friend))?$/);
  if(!m||!Object.hasOwn(NAMES,m[2]))return null;
  const a=m[1]==='the'?null:ownerOf(m[1]),b=ownerOf(m[3]);
  if(a&&b&&a!==b)return null;
  return {sku:NAMES[m[2]],owner:a||b};
 }
 function teaPreferences(s){
  const opts={};
  if(!s)return opts;
  const tokens=s.replace(/^with /,'').replace(/^and /,'').split(/ (?:and|with) /);
  for(const word of tokens){
   if(/^(?:no sugar|without sugar|unsweetened|sugar-free)$/.test(word))opts.unsweetened=true;
   else if(/^(?:light ice|less ice|(?:just )?a little ice|easy on the ice)$/.test(word)){
    if(opts.ice==='none')return null;
    opts.ice='light';
   }else if(/^(?:no ice|without ice)$/.test(word)){
    if(opts.ice==='light')return null;
    opts.ice='none';
   }else return null;
  }
  return opts;
 }
 function parseItem(part){
  let owner=null;
  const start=part.match(/^(i|my friend|she|he)(?:'d like| would like| will (?:take|have)|'ll (?:take|have)| (?:want|wants)) /);
  if(start){owner=start[1]==='i'?'me':'friend';part=part.slice(start[0].length)}
  else if(/^(?:can|could|may) i (?:get|have|order) /.test(part)){
   owner='me';part=part.replace(/^(?:can|could|may) i (?:get|have|order) /,'');
  }else part=part.replace(/^(?:(?:can|could) we (?:get|have)|(?:can|could) you bring|add) /,'');
  const suffix=part.match(/ for (me|my friend)$/);
  if(suffix){
   const target=ownerOf(suffix[1]);
   if(owner==='friend'&&owner!==target)return null;
   owner=target;part=part.slice(0,-suffix[0].length);
  }
  const m=part.match(/^(?:(a|an|the|one|two|three|four|five|six|seven|eight|nine|[1-9]) )?(unsweetened )?(iced teas?|teas?|lemonades?|soups?|grilled chicken|chicken|cheeseburgers?|burgers?)(?: (.+))?$/);
  if(!m)return null;
  const sku=NAMES[m[3]],tail=m[4]||'';
  if(m[2]&&sku!=='tea')return null;
  const qty=!m[1]||['a','an','the'].includes(m[1])?(m[3].endsWith('s')?null:1):number(m[1]);
  const item={sku,owner,qty};
  if(sku==='tea'){
   const prefs=teaPreferences(tail);
   if(!prefs)return null;
   if(m[2])item.unsweetened=true;
   Object.assign(item,prefs);
  }else if(MENU[sku].main){
   let rest=tail;
   const side=rest.match(/^with (?:a )?(salad|fries)(?: |$)/);
   if(side){item.side=side[1];rest=rest.slice(side[0].length)}
   if(rest){
    if(sku==='burger'&&/^(?:and |with )?(?:no onions|without onions)$/.test(rest))item.noOnions=true;
    else return null;
   }
  }else if(tail)return null;
  return item;
 }

 // Short, independent service turns. Only the current reply can advance the drill.
 const prompts=[
  ['入座','为两位客人引座。','A table for two, please.',
   ['Right this way, please.','Of course. Right this way, please.','Follow me, please.']],
  ['饮品','询问茶里要不要加糖。','An iced tea for me, please.',
   ['Would you like sugar in your tea?','Would you like some sugar?','Sugar in your tea?']],
  ['主菜','询问配菜二选一。',"I'd like the grilled chicken.",
   ['Fries or salad?','That comes with one side. Fries or salad?','Would you like fries or salad?']],
  ['调整','回应不放洋葱，询问其他需求。',"No onions on the burger, please.",
   ['Sure. Anything else?','Of course. Anything else?','No onions. Anything else?']],
  ['结账','询问一起付还是分开付。','Could we have the check, please?',
   ['Would you like to pay together or separately?','Together or separately?','One check or separate checks?']]
 ];
 function serverSession(challenge){
  let step=0,pending=false,hints=0;
  const bill=()=>({lines:[],cents:0});
  const snapshot=()=>({...initial(),step,guest:prompts[step]?.[2]||''});
  const recap=()=>({role:'server',challenge,hints,changes:step,complete:step===prompts.length,bill:bill(),
   tasks:prompts.map(([title,goal],i)=>({title,goal,done:i<step}))});
  const cancel=()=>{pending=false};
  function preview(text){
   cancel();
   if(unsafe(text)||/\.{2}|…/.test(text))return invalid('请仅输入完整的英语练习回答。');
   if(!prompts[step])return info('本轮已完成，可查看复盘。');
   const reply=normalize(text.trim());
   if(reply==='could you repeat that')return info(prompts[step][2]);
   if(!prompts[step][3].some(line=>normalize(line)===reply)){
    return invalid('本轮未匹配到练习句。可尝试其他表达，未匹配不代表说错。');
   }
   pending=true;
   return {kind:'proposal',message:'这句符合练习模板。请确认后进入下一题。',bill:bill()};
  }
  function confirm(){
   if(!pending)return invalid('请先核对本轮回答。');
   cancel();step++;
   return {kind:'confirmed',message:'已确认第 '+step+' 题。',bill:bill()};
  }
  function hint(){
   if(challenge||!prompts[step])return '';
   hints++;return prompts[step][3][0];
  }
  return {snapshot,preview,confirm,cancel,hint,recap,menu:()=>[],
   undo(){cancel();if(step)step--;return info('已返回上一题。')},
   reset(){cancel();step=hints=0}};
 }
 function createSession(options={}){
  const challenge=options.mode==='challenge';
  if(options.role==='server')return serverSession(challenge);
  const stock={};
  for(const [id,entry] of Object.entries(MENU)){
   const n=options.stock?.[id]??entry.stock;
   if(!Number.isSafeInteger(n)||n<0||n>99)throw RangeError('模拟库存须在 0 到 99 之间');
   stock[id]=n;
  }
  const windowAvailable=options.windowAvailable===true;
  let state=initial(),proposal=null,question=null,past=[],hints=0,changes=0;
  function snapshot(){return clone(state)}
  function cancel(){proposal=null;question=null}
  function reset(){cancel();state=initial();past=[];changes=hints=0}
  function recap(){
   const tasks=evaluate(state).map(({title,goal,done})=>({title,goal,done}));
   const summary=bill(state);
   return {role:'guest',challenge,tasks,hints,changes,bill:summary,complete:tasks.every(t=>t.done)};
  }
  function hint(){
   if(challenge)return '';
   const task=evaluate(state).find(t=>!t.done);
   if(!task)return '任务已完成，可打开复盘。';
   hints++;return task.title+' · '+task.example;
  }
  function undo(){
   cancel();
   if(!past.length)return info('没有可以撤回的操作。');
   state=past.pop();changes--;
   return info('已撤回上一次确认。');
  }
  function ask(message,answer){
   question={message,answer};
   return {kind:'question',message};
  }
  function stage(next,message,response,food=false){
   if(food){
    if(JSON.stringify(next.items)===JSON.stringify(state.items))return info('这项要求已记录，订单未重复修改。');
    for(const [key,cap] of Object.entries(stock)){
     const count=next.items.filter(i=>i.sku===key).reduce((sum,i)=>sum+i.qty,0);
     if(count>cap)return invalid(MENU[key].label+' 模拟库存仅 '+cap+' 份，请减少数量或换一道。');
    }
    // A revised order needs a fresh checkout conversation.
    next.packed=next.together=next.cardAsked=next.checked=false;
   }
   if(JSON.stringify(next)===JSON.stringify(state))return info('这项要求已记录，订单未重复修改。');
   const total=bill(next);
   proposal={next,response};
   return {kind:'proposal',message,bill:total,recheck:food&&(state.packed||state.checked||state.together||state.cardAsked)};
  }
  function confirm(){
   if(!proposal)return invalid('请先核对一条完整的点单要求。');
   const {next,response}=proposal;
   past.push(state);if(past.length>40)past.shift();
   state=next;changes++;cancel();
   return {kind:'confirmed',message:response,bill:bill(state)};
  }
  function ownerQuestion(title,fn){
   return ask(title+' · Who is it for?'+(challenge?'':' 请回答 for me 或 for my friend。'),s=>{
    const m=s.match(/^(?:it['’]s )?(?:for )?(me|my friend)$/);
    return m?fn(ownerOf(m[1])):null;
   });
  }
  function addItems(items,replaceIndex=-1){
   for(const item of items){
    const label=MENU[item.sku].label;
    if(!stock[item.sku])return invalid(label+' 本轮模拟已售完，请换一道。');
    if(!item.qty)return ask(label+' · How many? 请说明份数。',s=>{
     const n=number(s);if(n<=0)return null;
     item.qty=n;return addItems(items,replaceIndex);
    });
    if(!item.owner)return ownerQuestion(label,owner=>{item.owner=owner;return addItems(items,replaceIndex)});
    if(MENU[item.sku].main&&!item.side){
     return ask(label+' · Fries or salad? 选一份配菜。',s=>{
      const m=s.match(/^(?:with |i'll go with )?(?:the |a )?(salad|fries)$/);
      if(!m)return null;
      item.side=m[1];return addItems(items,replaceIndex);
     });
    }
   }
   const next=snapshot();
   const old=replaceIndex>=0?next.items.splice(replaceIndex,1)[0]:null;
   for(const item of items){
    const existing=next.items.find(x=>x.sku===item.sku&&x.owner===item.owner);
    if(existing){
     if(['side','unsweetened','ice','sauce','noOnions'].some(k=>existing[k]!==item[k])){
      return invalid('同一个人的同款已有不同偏好。请明确改单，或先取消原项。');
     }
     existing.qty+=item.qty;
    }else next.items.push({...item});
   }
   const change=old?'替换　'+describe(old)+' → ':'新增　';
   return stage(next,change+items.map(describe).join('；'),'Got it. Anything else?',true);
  }
  function select(test,owner,apply){
   const matches=state.items.map((item,index)=>({item,index})).filter(({item})=>test(item)&&(!owner||item.owner===owner));
   if(!matches.length)return invalid('已确认订单里没有对应项目。请核对品种和归属。');
   if(matches.length>1){
    if(new Set(matches.map(x=>x.item.owner)).size===matches.length){
     return ownerQuestion('有多项符合条件',who=>select(test,who,apply));
    }
    return invalid('有多项符合条件，请同时说明菜名和归属。');
   }
   const next=snapshot(),index=matches[0].index;
   return apply(next,next.items[index],index);
  }
  function swap(ref,text){
   const item=parseItem(text);
   if(!ref||!item||item.sku===ref.sku||item.qty!==1||/^(?:i|we|she|he|my friend|add|can|could|may)\b/.test(text)){
    return invalid('请明确要替换的单份菜品和新菜品。多份请先分开处理。');
   }
   return select(x=>x.sku===ref.sku,ref.owner,(_next,row,index)=>{
    if(row.qty!==1||item.owner&&item.owner!==row.owner){
     return invalid('替换须为同一人的单份菜品，请先核对份数和归属。');
    }
    item.owner=row.owner;
    return addItems([item],index);
   });
  }
  function applyPreference(row,run){
   if(row.qty===1)return run();
   return ask(describe(row)+' · Apply to all?'+(challenge?'':' 如需全部修改，请回答 all。'),s=>{
    if(s==='all'||s==='all of them')return run();
    return null;
   });
  }
  function modify(ref,changes){
   if(!ref)return invalid('请说清楚要修改的品种和归属。');
   return select(x=>x.sku===ref.sku,ref.owner,(next,row)=>{
    if(changes.side&&!MENU[row.sku].main)return invalid('只有主菜可以改配菜。');
    const run=()=>{
     if(changes.side&&changes.side!==row.side)delete row.sauce;
     Object.assign(row,changes);
     return stage(next,'改为　'+describe(row),'I’ve updated your order.',true);
    };
    return changes.qty?run():applyPreference(row,run);
   });
  }
  function remove(ref,amount){
   if(!ref)return invalid('请说明要取消的品种。');
   return select(x=>x.sku===ref.sku,ref.owner,(next,row,index)=>{
    if(!amount&&row.qty>1){
     return ask(challenge?'How many should I remove?':'要取消几份？请回答数量或 all。',s=>{
      if(s==='all')return remove({...ref,owner:row.owner},'all');
      const value=number(s);
      return value>0?remove({...ref,owner:row.owner},value):null;
     });
    }
    const n=amount==='all'?row.qty:amount||1;
    if(n>row.qty)return invalid('取消数量超过已点份数。');
    row.qty-=n;
    if(!row.qty)next.items.splice(index,1);
    if(row.sku==='soup')next.cancelledSoup=true;
    return stage(next,'取消　'+describe({...row,qty:n}),'I’ve removed that from your order.',true);
   });
  }
  function preview(text){
   proposal=null;
   if(unsafe(text)){
    cancel();return invalid('请只输入简短的模拟点餐句子，勿填写真实卡号、密码或个人资料。');
   }
   let s=normalize(text.trim());
   if(/\.{2}|…/.test(text)){
    cancel();return invalid('这句话可能未说完，请完成后重新核对。');
   }
   if(question&&/\b(?:no|nope|not|never|nevermind|neither|cancel|stop|skip|forget|instead|actually|changed my mind|don't|won't|wouldn't)\b/.test(s)){
    cancel();return invalid('已放弃待确认要求，订单未改动。需要时请重新说明完整要求。');
   }
   if(/\b(?:allergy|allergies|allergic|anaphylaxis|intolerance)\b/.test(s)){
    cancel();return invalid('这里只练习英语，不能核实食材或作出过敏安全保证。订单未修改。');
   }
   if(/^(?:please )?(?:could you )?(?:repeat(?: that)?|say that again|speak slowly)$/.test(s)){
    return info(question?.message||'请查看当前订单；可以一次只说一项。');
   }
   if(question){
    const old=question;question=null;
    const response=old.answer(s);
    if(response)return response;
    question=old;
    return {kind:'question',message:'回答还不够明确。'+old.message+' 或点「重说」重新开始。'};
   }
   // Only strip known lead-ins when the entire lesson line matches.
   if(s==='yes please. do you have a table by the window')s='do you have a table by the window';
   if(s==="yes. i'd like the grilled chicken")s="i'd like the grilled chicken";
   if(s==="we'll skip the soup thanks. that's all")s="we'll skip the soup";
   if(s==='it was delicious. could we get a box for the fries')s='could we get a box for the fries';
   if(s==='no thanks. could we have the check')s='could we have the check';
   const next=snapshot();
   const seating=s.match(/^(?:(?:can|could) (?:i|we) (?:get|have) |do you have |(?:we'd|i'd) like )?(?:a )?table for (one|two|three|four|five|six|[1-6])( by the window| near the window)?$/);
   if(seating||/^(?:do you have |could we get )?a table (?:by|near) the window$/.test(s)){
    const size=seating?number(seating[1]):state.party;
    if(!size)return invalid(challenge?'How many people?':'请说明人数，例如 a table for two by the window。');
    const wantsWindow=!seating||!!seating[2];
    next.party=size;next.windowRequested=wantsWindow;
    next.place=wantsWindow?(windowAvailable?'window':null):'regular';
    const unavailable=wantsWindow&&!windowAvailable;
    return stage(next,size+' 人，'+(wantsWindow?'希望靠窗':'普通座位'),
     unavailable?'The window seats are taken. Would a booth be okay?':'Right this way, please.');
   }
   if(/^(?:a booth(?: is fine| is okay)?|yes a booth|a booth works)$/.test(s)){
    if(!state.windowRequested||state.place)return invalid('目前没有待确认的替代座位。');
    next.place='booth';
    return stage(next,'接受卡座，人数 '+next.party,'Great. Here are your menus.');
   }

   const cancelMatch=s.match(/^(?:(?:can|could) (?:you|i|we) |we'll )?(?:cancel|remove|skip) (?:(all|one|two|three|four|five|six|seven|eight|nine|[1-9]) (?:of )?)?(.+)$/);
   if(cancelMatch){
    const amount=cancelMatch[1];
    return remove(reference(cancelMatch[2]),amount&&amount!=='all'?number(amount):amount);
   }
   const quantity=s.match(/^(?:change|make) (.+?) (?:to )?(one|two|three|four|five|six|seven|eight|nine|[1-9])$/);
   if(quantity)return modify(reference(quantity[1]),{qty:number(quantity[2])});
   const side=s.match(/^(?:change|switch) the side (?:on|for) (.+) to (fries|salad)$/);
   if(side)return modify(reference(side[1]),{side:side[2]});
   const replace=s.replace(/^(?:can|could) (?:i|we|you) /,'').match(/^(?:replace (.+?) with |(?:change|switch) (.+?) to |swap (.+?) for )(.+)$/);
   if(replace)return swap(reference(replace[1]||replace[2]||replace[3]),replace[4]);
   const onions=s.match(/^(?:no onions(?: on (.+))?|(?:(?:can|could) you )?leave the onions off (.+))$/);
   if(onions){
    const ref=reference(onions[1]||onions[2]||'burger');
    if(ref?.sku!=='burger')return invalid('请确认要修改的是哪一份汉堡。');
    return modify(ref,{noOnions:true});
   }
   const sauce=s.match(/^(?:(?:can|could) i (?:get|have) )?(?:the )?(dressing|sauce) on the side(?: (?:for|with) (.+))?$/);
   if(sauce){
    const ref=sauce[2]?reference(sauce[2]):null;
    if(sauce[2]&&!ref)return invalid('请说明是哪份主菜的酱汁。');
    return select(i=>MENU[i.sku].main&&(!ref||ref.sku===i.sku)&&(sauce[1]!=='dressing'||i.side==='salad'),
     ref?.owner,(copy,item)=>applyPreference(item,()=>{
      item.sauce=true;
      return stage(copy,'改为　'+describe(item),'Of course. On the side.',true);
     }));
   }
   const preference=s.match(/^(.+?) (?:for|in|on) (my tea|my iced tea|my friend's (?:iced )?tea|the (?:iced )?tea)$/);
   const prefs=teaPreferences((preference?preference[1]:s).replace(/^no sugar please\. and /,'no sugar and '));
   if(s&&prefs&&Object.keys(prefs).length)return modify(preference?reference(preference[2]):{sku:'tea'},prefs);

   const box=s.match(/^(?:(?:can|could) (?:i|we) (?:have|get) )?a (?:to-go )?box( for the fries)?$/);
   const check=/^(?:(?:can|could) (?:i|we) (?:get|have) )?(?:the )?(?:check|bill)$/.test(s);
   const together=/^(?:together|(?:we'd like to |we'll |can we )?pay together|one check)$/.test(s);
   const card=/^(?:can|could|may) (?:i|we) pay (?:by|with a) (?:credit |debit )?card$|^do you (?:take|accept) cards$/.test(s);
   const both=s==='together please. can i pay by card';
   if(box||check||together||card||both){
    if(!state.items.length)return invalid('目前没有已确认的点单项目。');
    if(both){
     next.together=next.cardAsked=true;
     return stage(next,'合并模拟账单并询问能否刷卡，不会发起付款','One check. We accept cards in this exercise.');
    }
    if(box){
     if(box[1]&&!state.items.some(i=>i.side==='fries'))return invalid('订单里还没有薯条。');
     next.packed=true;return stage(next,'要打包盒','I’ll bring you a box.');
    }
    if(check){
     next.checked=true;return stage(next,'索取模拟账单','Here is your check. '+dollars(bill(next).cents)+' in this exercise.');
    }
    if(together){
     next.together=true;return stage(next,'合并模拟账单','One check for everyone.');
    }
    next.cardAsked=true;
    return stage(next,'询问能否刷卡，不会发起付款','Yes, in this exercise. No payment is processed.');
   }

   // Parse the whole utterance. One unsupported clause rejects the entire edit.
   const clauses=s.split(/(?:\.\s+(?:and )?| and (?=(?:(?:a|an|the|one|two|three|four|[1-9]) )?(?:unsweetened |grilled |iced )?(?:tea|lemonade|chicken|burger|cheeseburger|soup|my friend|she|he|i)\b))/);
   const lines=clauses.map(parseItem);
   if(!s||lines.length>4||lines.some(x=>!x))return invalid('没有把握确认整句。请一次说清品种、份数和归属，或用明确的改单句。');
   return addItems(lines);
  }
  return {preview,confirm,cancel,undo,reset,snapshot,recap,hint,
   menu:()=>Object.entries(MENU).map(([id,m])=>({id,label:m.label,cents:m.cents,stock:stock[id]}))};
 }

 function createPanel(options={}){
  let role=options.role==='server'?'server':'guest',challenge=options.mode==='challenge',ended=false;
  let session=createSession(options);
  let proposing=false,question=false,disposed=false,recapping=false;
  const el=(tag,text)=>{
   const node=document.createElement(tag);
   if(text!==undefined)node.textContent=text;
   return node;
  };
  function row(...children){
   const node=el('div');node.className='row';node.style.margin='9px 0';
   node.append(...children);return node;
  }
  function button(text,fn){
   const node=el('button',text);node.type='button';node.onclick=fn;
   node.style.cssText='padding:7px 11px;font-size:14px';
   return node;
  }
  const element=el('details'),summary=el('summary');
  element.style.cssText='margin-top:16px;padding:14px;background:white;border:1px solid #dfe5dc;border-radius:16px;overflow-wrap:anywhere';
  summary.style.cssText='cursor:pointer;font-weight:600';
  const mode=el('select');mode.setAttribute('aria-label','任务提示程度');
  for(const [id,label] of [['guided','分步练习'],['challenge','无提示挑战']]){
   const op=el('option',label);op.value=id;mode.append(op);
  }
  mode.value=challenge?'challenge':'guided';
  const person=el('select');person.setAttribute('aria-label','练习角色');
  for(const [id,label] of [['guest','顾客点单'],['server','服务员应答']]){
   const op=el('option',label);op.value=id;person.append(op);
  }
  person.value=role;
  const menu=el('div'),goal=el('p'),tip=el('div'),order=el('div'),recap=el('div');
  const stock=createSession({...options,role:'guest'}).menu().map(x=>x.label+' '+dollars(x.cents)+(x.stock?'（上限 '+x.stock+' 份）':'（售完）'));
  menu.append(el('b','模拟菜单 · 美元'),el('div',stock.join('　')),
   el('small','每份主菜含一份沙拉或薯条。配菜和打包盒不另计费。示例价格不含税费或小费。'));
  const status=el('div');status.setAttribute('role','status');
  status.style.cssText='padding:9px 12px;background:#eef6ef;color:#17473c;border-radius:10px';
  const field=el('textarea');field.rows=2;field.lang='en';field.spellcheck=false;
  field.setAttribute('autocomplete','off');field.setAttribute('aria-label','英文点单或澄清回答');
  field.style.cssText='display:block;width:100%;resize:vertical;min-height:62px;padding:8px;border:1px solid #89a79a;border-radius:9px;font:inherit;color:inherit';
  const capture=el('input');capture.type='checkbox';
  const consent=el('label');
  consent.append(capture,el('small',' 仅将下一句最终识别带入草稿，仍需手动确认'));
  const check=button('核对英文',preview);
  const accept=button('确认这一步',confirm);accept.className='primary';
  const correct=button('修改英文',()=>edit(false));
  const discard=button('重说',()=>edit(true));
  const back=button('撤回上一步',()=>{if(!ended){clear();status.textContent=session.undo().message;render()}});
  const reveal=button('看一个例句',()=>{if(!challenge){tip.textContent=session.hint();render()}});
  const report=button('查看复盘',()=>{
   if(challenge&&!ended){
    if(!root.confirm('结束本次挑战并查看复盘？未确认的草稿会丢弃，本轮结束后不能继续作答。'))return;
    clear();ended=true;status.textContent='本轮已结束，点击「重新练习」开始新一轮。';
   }
   recapping=!recapping;render();
  });
  const again=button('重新练习',()=>{
   if(root.confirm('清空本次模拟订单和提示次数？课程进度不受影响。'))reset();
  });
  function lines(total){
   return [...total.lines.map(x=>el('div',x.description+'　'+dollars(x.cents))),
    el('b','模拟合计 '+dollars(total.cents))];
  }
  function render(){
   if(disposed)return;
   const result=session.recap(),s=session.snapshot();
   const completed=result.tasks.filter(t=>t.done).length;
   const server=role==='server',title=server?'服务员应答':'顾客点单';
   const testing=challenge&&!ended;
   summary.textContent=title+(testing?' · 无例句挑战':' · 已确认目标 '+completed+' / '+result.tasks.length+' 项');
   const task=result.tasks.find(t=>!t.done);
   menu.hidden=order.hidden=server;
   const brief=server&&result.complete?'本轮已完成，请查看复盘。':testing?(server?'请按顾客要求逐句回应。':'目标　'+result.tasks.map(t=>t.goal).join('')):
    task?task.title+' · '+task.goal:'本轮任务已完成，可查看复盘。';
   goal.textContent=ended?'本轮已结束。':brief+(server&&s.guest?'　顾客说　'+s.guest:'');
   tip.hidden=challenge;reveal.hidden=challenge||!task;
   field.setAttribute('aria-label',server?'英文服务员应答':'英文点单或澄清回答');
   const seat=s.place==='booth'?'卡座':s.place==='window'?'靠窗':s.place?'普通座位':'待确认替代座位';
   order.replaceChildren(el('b',s.party?s.party+' 人 · '+seat:'尚未确认人数'),
    ...lines(result.bill),
    el('div',[s.packed&&'已要打包盒',s.checked&&'已询问账单',s.together&&'合并付款',s.cardAsked&&'已询问刷卡'].filter(Boolean).join(' · ')));
   recap.hidden=!recapping;
   if(recapping){
    recap.replaceChildren(el('b',title+'复盘 · 仅统计已确认内容'),
     ...result.tasks.map(t=>el('div',(t.done?'已完成　':'待练习　')+t.title+' · '+t.goal)),
     el('div',task?'下一轮优先复练　'+task.title:result.hints?'可关闭例句再试一次。':'可换一个角色练习。'),
     el('small','请求例句 '+result.hints+' 次。规则只检查部分表达，不评价发音或语言等级。'));
   }
   report.textContent=recapping?'收起复盘':'查看复盘';
   back.disabled=ended||!result.changes;accept.hidden=correct.hidden=!proposing;
   check.hidden=proposing;field.readOnly=proposing||ended;capture.disabled=proposing||ended;
   check.disabled=discard.disabled=ended;
   check.textContent=question?'核对回答':'核对英文';
   field.placeholder=server?'Reply in English':question?'Answer in English':challenge?'Order in English':'输入简短的英语要求，每次只说一项';
  }
  function clear(){
   proposing=false;question=false;session.cancel();capture.checked=false;
   field.value='';tip.textContent='';
  }
  function edit(remove){
   if(ended)return;
   proposing=false;question=false;session.cancel();capture.checked=false;
   if(remove)field.value='';
   status.textContent='已确认内容保持原样。请重新输入完整回答。';render();field.focus();
  }
  function preview(){
   if(disposed||proposing||ended)return;
   capture.checked=false;
   if(unsafe(field.value)){
    clear();status.textContent='请勿输入真实付款信息或个人资料。仅练习简短的英语点餐。';render();return;
   }
   const result=session.preview(field.value);
   proposing=result.kind==='proposal';
   question=result.kind==='question'||(question&&result.kind==='info');
   if(question)field.value='';
   status.replaceChildren(el('div',result.message));
   if(proposing&&role==='guest'){
    status.append(el('small','确认后的订单预览，尚未生效'),...lines(result.bill));
    if(result.recheck)status.append(el('small','更改菜品后请重新核对结账要求。'));
   }
   render();if(question)field.focus();
  }
  function confirm(){
   if(disposed||!proposing||ended)return;
   const result=session.confirm();
   clear();status.textContent=result.message;render();
  }
  function reset(){
   if(disposed)return;
   clear();session.reset();ended=recapping=false;recap.replaceChildren();
   status.textContent=challenge?'本面板不提供例句。查看复盘将结束作答。':'先核对，再确认，随时可以撤回。';render();
  }
  function offer(text){
   if(disposed||ended||!element.open||!capture.checked)return false;
   capture.checked=false;
   if(proposing||field.value.trim()||unsafe(text)||!text.trim()){
    status.textContent='未填入识别内容。请核对已有草稿，或手动输入。';return false;
   }
   field.value=text;status.textContent='已带入识别草稿。请核对文字，尚未计入本轮。';return true;
  }
  function dispose(){
   if(disposed)return;
   reset();disposed=true;field.oninput=element.ontoggle=mode.onchange=person.onchange=null;
   for(const b of [accept,check,correct,discard,back,reveal,report,again])b.onclick=null;
   element.replaceChildren();element.remove?.();
  }
  field.oninput=()=>{
   capture.checked=false;
   if(unsafe(field.value)){
    field.value='';status.textContent='已移除过长或疑似敏感的内容。请勿输入真实个人信息。';
   }
  };
  mode.onchange=person.onchange=()=>{
   const nextRole=person.value==='server'?'server':'guest',nextChallenge=mode.value==='challenge';
   if(role===nextRole&&challenge===nextChallenge)return;
   const {changes,hints}=session.recap();
   if((changes||hints||field.value||proposing||question||capture.checked)&&
      !root.confirm('切换角色或提示模式会清空本轮草稿、作答、模拟订单与提示次数。要开始新一轮吗？')){
    person.value=role;mode.value=challenge?'challenge':'guided';return;
   }
   role=nextRole;challenge=nextChallenge;
   session=createSession({...options,role,mode:mode.value});reset();
  };
  element.ontoggle=()=>{if(!element.open)capture.checked=false};
  element.append(summary,el('p','角色与提示设置仅限本面板，实时对话角色不变。只识别部分英语表达。不会下单或付款，请勿输入真实卡号、姓名或联系方式。'),
   row(person,mode,reveal),menu,goal,tip,field,row(consent),row(check,accept,correct,discard),status,
   el('hr'),order,row(back,report,again),recap);
  reset();
  return {element,offer,reset,dispose,snapshot:()=>session.snapshot(),recap:()=>({...session.recap(),ended})};
 }

 const api=Object.freeze({createSession,createPanel});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SpeakFlowRestaurant=api;
})(typeof window==='object'?window:globalThis);
