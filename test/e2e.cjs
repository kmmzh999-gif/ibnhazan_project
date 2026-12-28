// يحتاج خادماً محلياً يعمل بقاعدة بيانات فارغة: npm run dev -- --port 8799
const {chromium}=require('playwright');const U='http://localhost:8799',W=__dirname+'/out/';
const PW=/^ADMIN_PASSWORD=(.*)$/m.exec(require('fs').readFileSync(__dirname+'/../.dev.vars','utf8'))[1].trim();
let bad=0;const ok=(n,v,x='')=>{if(!v)bad++;console.log(v?'ok  ':'FAIL',n,x)};
(async()=>{const b=await chromium.launch();const errs=[];
const ctx=async o=>{const c=await b.newContext(o);const p=await c.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>/Content Security/.test(m.text())&&errs.push(m.text()));await p.route(/fonts\.g/,r=>r.abort());return[c,p]};
const post=(p,path,d,o=U)=>p.request.post(U+path,{data:d,headers:{origin:o}});
const[c,p]=await ctx({viewport:{width:1366,height:850}});
ok('state needs auth',(await p.request.get(U+'/api/state')).status()===401);ok('write needs auth',(await post(p,'/api/w',{op:'set',path:'committees/x',data:{num:'1'}})).status()===401);
ok('foreign origin refused',(await post(p,'/api/login',{name:'admin',pass:PW},'https://evil.example')).status()===403);
await p.goto(U);await p.waitForSelector('#vLogin:not([hidden])');await p.screenshot({path:W+'login.png'});
await p.fill('#lName','admin');await p.fill('#lPass','111111');await p.click('#lGo');await p.waitForFunction(()=>document.querySelector('#lMsg').textContent);ok('wrong pw',true,await p.textContent('#lMsg'));
await p.fill('#lName','آدمن');await p.fill('#lPass',PW.replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]));await p.click('#lGo');await p.waitForSelector('#vDash:not([hidden])');ok('login arabic digits',true);
await p.waitForFunction(()=>/متصل/.test(document.querySelector('#status').textContent));
await p.click('[data-go=admin]');for(const[k,v]of Object.entries({bFrom:1,bTo:6,b1:10,b2:8,b3:7}))await p.fill('#'+k,''+v);await p.click('#bGo');await p.waitForFunction(()=>/أُنشئت/.test(document.querySelector('#bMsg').textContent));
await p.click('#cList [data-edit]');await p.fill('#fProc','مراقب أ');await p.fill('#fStu','طالب سري');await p.click('#fSave');await p.waitForFunction(()=>/تم حفظ/.test(document.querySelector('#fMsg').textContent));
const st=await(await p.request.get(U+'/api/state')).json();const id=Object.entries(st.committees).find(([,d])=>d.num==='1')[0];ok('committees',Object.keys(st.committees).length===6);
const[pop]=await Promise.all([c.waitForEvent('page'),p.click('#printBtn')]);ok('print page',(await pop.locator('svg').count())===6);await pop.close();
await p.click('[data-go=dash]');
const[mc,m]=await ctx({viewport:{width:390,height:844}});await m.goto(U+'/c/'+id);await m.waitForSelector('#pForm:not([hidden])');ok('no login on phone',await m.isHidden('#vLogin'));
ok('names hidden',!(await(await m.request.get(U+'/api/c/'+id)).text()).includes('طالب سري'));ok('proctor prefilled',await m.inputValue('#pName')==='مراقب أ');
await m.click('[data-k="أقلام رصاص"]');await m.fill('#pQty','4');await m.fill('#pStu','جلوس 12');const t0=Date.now();await m.click('#pSend');await p.waitForSelector('#toast:not([hidden])');ok('arrives',true,Date.now()-t0+'ms '+await p.textContent('#toastTxt'));
await m.waitForFunction(()=>/وصل/.test(document.querySelector('#pMsg').textContent));await p.screenshot({path:W+'live.png'});
await p.click('.rq [data-act=go]');await m.waitForFunction(()=>/في الطريق/.test(document.querySelector('#pMsg').textContent));await p.click('.rq [data-act=done]');await m.waitForFunction(()=>/: تم/.test(document.querySelector('#pMsg').textContent));ok('reply live',true,await m.textContent('#pMsg'));await m.screenshot({path:W+'phone.png'});
// انقطاع الشبكة
await mc.setOffline(true);await m.click('[data-k="دورة المياه"]');await m.click('#pSend');await m.waitForTimeout(500);ok('offline queued',/لا يوجد اتصال/.test(await m.textContent('#pMsg')),await m.textContent('#pMsg'));await mc.setOffline(false);await p.waitForFunction(()=>/دورة المياه/.test(document.querySelector('#queue').textContent),null,{timeout:12000});ok('sent after reconnect',true);
await p.click('[data-room]');await p.click('#dKinds [data-k="ورقة إجابة"]');await p.waitForFunction(()=>/سُجّل/.test(document.querySelector('#dMsg').textContent));await p.click('#dX');
await p.click('[data-go=prog]');await p.click('[data-step="0"]');await p.waitForTimeout(300);ok('progress saved',Object.keys((await(await p.request.get(U+'/api/state')).json()).meta.progress.cells).length===1);
await p.click('[data-go=users]');await p.fill('#uName','control2');await p.fill('#uPass','abc12345');await p.click('#uForm button');await p.waitForSelector('[data-udel]');
const[sc,s]=await ctx({});await post(s,'/api/login',{name:'control2',pass:'abc12345'});ok('staff cannot manage users',(await post(s,'/api/users',{})).status()===403);ok('staff cannot reset admin',(await post(s,'/api/password',{name:'admin',old:'abc12345',pass:'hacked11'})).status()===200&&(await post(s,'/api/login',{name:'admin',pass:PW})).status()===200);
await p.click('[data-udel]');await p.click('[data-udel]');await p.waitForFunction(()=>!document.querySelector('[data-udel]'));ok('deleted user locked out',(await post(s,'/api/login',{name:'control2',pass:'hacked11'})).status()===401);
await p.click('[data-go=log]');const[dl]=await Promise.all([p.waitForEvent('download'),p.click('#csvBtn')]);ok('csv',dl.suggestedFilename()==='exam-requests.csv');
await p.reload();await p.waitForSelector('#logBody b');ok('stays signed in + data persists',true);
ok('bad id',(await post(m,'/api/c/'+id,{id:'x',type:'a'})).status()===400);ok('unknown committee',(await post(m,'/api/c/nope',{id:'r12345678a',type:'a'})).status()===404);
let r=0;for(let i=0;i<18;i++)if((await post(m,'/api/c/'+id,{id:'rflood000'+i.toString(36)+'z',type:'ماء'})).status()===429)r++;ok('flood limited',r>0,r);
await p.click('#outBtn');await p.waitForSelector('#vLogin:not([hidden])');ok('logout',(await p.request.get(U+'/api/state')).status()===401);
let lock=0;for(let i=0;i<10;i++)lock=(await post(m,'/api/login',{name:'admin',pass:'0000'+i+'0'})).status();ok('lockout',lock===429);
for(const v of[p])ok('no overflow',await m.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0);
ok('no page errors',!errs.length,errs.join('|'));console.log('failures',bad);await b.close()})().catch(e=>{console.log('CRASH',e.message);process.exit(1)})
