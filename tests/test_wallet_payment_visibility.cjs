const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),mini=fs.readFileSync('retail/web/mini.js','utf8');
const ids=new Map(),events={},calls=[];
function node(id){return {id,hidden:false,disabled:false,open:false,innerHTML:'',textContent:'',
  classList:{add(){},remove(){},contains(){return false}},prepend(){},showModal(){this.open=true},
  addEventListener(){},setAttribute(){},removeAttribute(){},querySelector(){return null}}}
const get=id=>{if(!ids.has(id))ids.set(id,node(id));return ids.get(id)};
const document={currentScript:{dataset:{}},documentElement:{lang:'ru'},getElementById:get,
  createElement:()=>node('test'),addEventListener:(name,f)=>{events[name]=f},hidden:false};
const env={document,location:{hostname:'shop.example'},API_BASE:'https://example.test',
  window:{Telegram:{WebApp:{initData:'test-fixture'}}},setInterval(){},clearTimeout(){},
  fetch:async(u)=>{calls.push(u);return {ok:true,status:200,json:async()=>({balance:15000,operations:[],requests:[],more:false})}}};
vm.runInNewContext(mini,env);
async function run(){
  events.click({target:{closest:()=>get('s27WalletOpen')},preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  const dialog=get('s27WalletDialog').innerHTML;
  assert(!dialog.includes('Xolis'));
  assert(!dialog.includes('xolis-test'));
  assert(dialog.includes('Stars'));
  assert(dialog.includes('15'));
  assert(!dialog.includes('Перевод на карту')&&!dialog.includes('card-menu'));
  assert(!/data-mini="[^"]*xolis/i.test(dialog));
  assert.equal(calls.length,1);
  assert(calls[0].includes('/api/retail/wallet?'));
  // Historic order UI must not display personal card or send another payment.
  const start=html.indexOf('function showExistingPayment('),end=html.indexOf('\nfunction leavePayment()',start);
  assert(start>=0&&end>start);
  const legacy={document,formatOrderProduct:()=> 'Test order',normalizeUsername:x=>x};
  get('amberPaySummary').dataset={};
  vm.createContext(legacy);vm.runInContext(html.slice(start,end),legacy);
  legacy.showExistingPayment({id:'test',price:50000,username:'test'},'SYNTHETIC-PRIVATE-DETAILS',true);
  assert.equal(get('amberCardPayment').hidden,true);
  assert.equal(get('amberPayCardNumber').textContent,'');
  assert.equal(get('paymentDetails').textContent,'');
  assert.equal(get('paidButton').disabled,true);
  assert.equal(get('paidButton').hidden,true);
  assert.equal(get('paymentSupport').hidden,false);
  assert.equal(legacy.currentPaymentDetails,'');
  assert(html.includes('mini.js?v=39'));
  assert(!/\b(?:\d[ -]?){13,18}\d\b/.test(html.match(/<script type="text\/plain" id="owner-wallet-code">([\s\S]*?)<\/script>/)[1]));
  // Normal browser has no Telegram credentials; Xolis is visibly test-only.
  const browserEvents={},browserIds=new Map();
  const browserGet=k=>{if(!browserIds.has(k))browserIds.set(k,node(k));return browserIds.get(k)};
  const browserDoc={...document,getElementById:browserGet,addEventListener:(n,f)=>{browserEvents[n]=f}};
  const win={S27XolisMode:{isTelegramContext:()=>false},Telegram:{WebApp:{initData:""}}};
  const browserEnv={...env,window:win,document:browserDoc};
  vm.runInNewContext(mini,browserEnv);
  browserEvents.click({target:{closest:()=>browserGet("s27WalletOpen")},preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  const ordinary=browserGet("s27WalletDialog").innerHTML;
  assert(ordinary.includes("Xolis")&&ordinary.includes('data-mini="xolis-test"')&&ordinary.includes("Тест"));
  assert(!ordinary.includes("Перевод на карту"));
  console.log('PASS readonly balance retained; no personal transfer, no Xolis checkout, no P2P detail in legacy order');
}
run().catch(e=>{console.error(e);process.exitCode=1});
