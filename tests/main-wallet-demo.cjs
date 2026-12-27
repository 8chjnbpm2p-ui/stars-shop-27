const {readFileSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),D=require('../retail/web/cart-demo.js');
const src=readFileSync('retail/web/mini.js','utf8'),catalog=readFileSync('retail/web/preview-data.js','utf8');
async function run(owner){
 let calls=[], handlers={},els={}, modHandlers={};
 const el=id=>els[id]??=({id,innerHTML:'',textContent:'',className:'',classList:{contains(){return false}},prepend(node){this.child=node},setAttribute(){},removeAttribute(){},querySelector(){return el('walletSpan')},insertAdjacentHTML(where,html){this.innerHTML+=html}});
 const modal=el("s27WalletDialog");Object.assign(modal,{open:false,showModal(){this.open=true},close(){this.open=false},addEventListener(n,f){modHandlers[n]=f},replaceChildren(){}});
 const document={currentScript:{dataset:{}},getElementById:el,createElement:()=>el('ordersOut'),documentElement:{lang:'ru'},addEventListener(n,f){handlers[n]=f},hidden:false};
 const w={S27CartDemo:D,Telegram:{WebApp:{initData:"fixture"}}};
 const ctx={document,window:w,location:{hostname:"example.test"},API_BASE:"https://fixture.example",showPage(p){if(p==="orders")w.MiroWallet.orders()},setInterval(){},setTimeout(){},clearTimeout(){},fetch:async(url,cfg)=>{calls.push(url);if(url.endsWith('owner-test'))return {status:owner?200:403,ok:owner,json:async()=>({mode:"simulation",test_balance:1000000,currency:"UZS"})};if(url.includes('wallet?page='))return {status:200,ok:true,json:async()=>({balance:0,operations:[],requests:[],more:false})};return {status:404,ok:false,json:async()=>({})}}};
 vm.createContext(ctx);vm.runInContext(catalog,ctx);vm.runInContext(src,ctx);
 const sleep=()=>new Promise(r=>setImmediate(r));
 const click=async(cmd,id="")=>{const b=cmd==="wallet"?el("s27WalletOpen"):{dataset:cmd==="buy"?{sku:id}:{mini:cmd+(id?":"+id:"")},disabled:false};handlers.click({target:{closest:()=>b},preventDefault(){}});await sleep();await sleep()};
 await click("wallet");assert.match(modal.innerHTML,/••••/);
 if(!owner){assert.doesNotMatch(modal.innerHTML,/test-start/);assert.equal(w.MiroWallet.xtr,true);console.log('Non-owner: masked card only, no test entry');return}
 assert.match(modal.innerHTML,/test-start/);
 await click("test-start");assert.equal(w.MiroWallet.xtr,false);assert.match(modal.innerHTML,/1\D000\D000 сум/);
 const n=calls.length;
 await click("test-topup");await click("test-preset","50000");await click("test-reserve");assert.match(modal.innerHTML,/50\D000 сум/);assert.match(modal.innerHTML,/••••/);
 await click("test-request");el("mwTestVerified").value="49999";await click("test-credit");assert.match(el("mwError").textContent,/не совпадает/);
 el("mwTestVerified").value="50000";await click("test-credit");assert.match(modal.innerHTML,/1\D050\D000 сум/);
 const offers=await w.MiroWallet.offers();assert.equal(offers.length,93);assert.equal(offers[0].price,11000);
 await click("buy",offers[0].id);assert.match(modal.innerHTML,/Тестовая покупка/);await click("test-buy",offers[0].id);assert.match(el('ordersOut').innerHTML,/DEMO-/);assert.match(el('ordersOut').innerHTML,/11\D000 сум/);
 await click("wallet");assert.match(modal.innerHTML,/1\D039\D000 сум/);
 await click("test-order-reject","DEMO-2");await click("wallet");assert.match(modal.innerHTML,/1\D050\D000 сум/);
 assert.equal(calls.length,n,'simulation must not make network requests');await click("test-exit");assert.equal(w.MiroWallet.xtr,true);
 console.log('Owner: masked card, 50k confirmation, 93 mock offers, 11k purchase/refund, exit; zero live calls.');
}
(async()=>{await run(true);await run(false)})().catch(e=>{console.error(e);process.exitCode=1});
