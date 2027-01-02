// STRIKE ARENA social panel. Never reads Telegram contacts; the only identity
// sent is Mini App signed initData in an HTTPS request header. Server checks it.
export const FRIENDS_ROUTE='/api/game/strike-arena/friends';
export const FRIENDS_STATUS={online:'В сети',lobby:'В лобби',playing:'В бою',offline:'Не в сети'};
const sleep=message=>({registered:false,friends:[],incoming:[],outgoing:[],invites:[],message});
const formatError=err=>err?.name==='AbortError'?'Сервер долго отвечает. Попробуй снова.':err?.name==='TypeError'?'Нет связи с сервером друзей.':(err?.message||'Друзья временно недоступны.');
const hasAuth=api=>{
  if(typeof api?.initData!=='string'||api.initData.length>15000)return false;
  try{
    const p=new URLSearchParams(api.initData);
    return p.has('auth_date')&&p.has('user')&&p.has('hash');
  }catch{return false}
};
export async function friendsRequest({endpoint,api,packet,signal,keepalive=false,fetcher=globalThis.fetch}){
  if(!hasAuth(api))throw Error('Открой STRIKE ARENA через Telegram.');
  if(!/^https:\/\/[a-z\d][a-z\d.-]+(?::\d+)?$/i.test(endpoint))throw Error('Сервер друзей недоступен.');
  const response=await fetcher(endpoint+FRIENDS_ROUTE,{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':api.initData},
    body:JSON.stringify(packet),credentials:'omit',cache:'no-store',signal,keepalive});
  let value;
  try{value=await response.json()}catch{throw Error('Сервер друзей пока не ответил.')}
  if(!response.ok)throw Error(typeof value?.error==='string'?value.error.slice(0,160):'Друзья временно недоступны.');
  if(!value||typeof value.registered!=='boolean'||!Array.isArray(value.friends)||!Array.isArray(value.incoming)||!Array.isArray(value.outgoing)||!Array.isArray(value.invites))throw Error('Сервер друзей пока не ответил.');
  return value;
}
const el=(tag,css='',txt='')=>{
  const node=document.createElement(tag);if(css)node.className=css;if(txt)node.textContent=txt;return node;
};
const button=(txt,fn,css='')=>{
  const node=el('button',css,txt);node.type='button';node.addEventListener('click',fn);return node;
};
const safeCode=x=>typeof x==='string'&&/^SF[0-9A-F]{20}$/.test(x);
const safeRoom=x=>typeof x==='string'&&/^SA[0-9A-F]{24}$/.test(x);
export function safeFriendPhoto(value){
  if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value)||/[\x00-\x20\x7f]/.test(value))return '';
  try{
    const u=new URL(value),host=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return '';
    if(host==='t.me'||host==='telegram.me'){
      if(!/^\/i\/userpic\/\d+\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)?$/.test(u.pathname))return '';
    }else if(host==='telesco.pe'||/^(?:cdn\d*|[a-z]s\d+)\.telesco\.pe$/.test(host)||host==='telegram.org'||/^(?:cdn\d*|[a-z]s\d+)\.telegram\.org$/.test(host)){
      if(!/^\/file\/[A-Za-z0-9_./~+%=-]+$/.test(u.pathname))return '';
    }else return '';
    return u.href;
  }catch{return ''}
}
const css=`
.saFriendsOverlay{position:fixed;z-index:2147482000;inset:0;background:#02060ad9;display:grid;place-items:center;padding:calc(max(8px,env(safe-area-inset-top))) calc(max(12px,env(safe-area-inset-right))) calc(max(8px,env(safe-area-inset-bottom))) calc(max(12px,env(safe-area-inset-left)));box-sizing:border-box;font:500 14px/1.35 UI,system-ui,sans-serif;color:#f1f5f8;overscroll-behavior:contain}
.saFriendsPanel{width:min(720px,100%);height:min(440px,100%);min-height:180px;background:#111b26;border:1px solid #41566a;border-radius:12px;box-shadow:0 12px 50px #000b;display:flex;flex-direction:column;overflow:hidden}
.saFriendsHead{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #35495b;min-height:52px;box-sizing:border-box}
.saFriendsHead h2{margin:0;font:900 23px/1 Cond,system-ui,sans-serif;letter-spacing:1px;color:#f4f9ff}
.saFriendsHead p{color:#a1b5c6;font-size:12px;margin:0;flex:1}
.saFriendsPanel button{border:1px solid #4f6576;background:#233749;color:#f2f7fa;border-radius:7px;min-height:34px;padding:5px 12px;cursor:pointer;font:700 12px/1.25 UI,system-ui,sans-serif}
.saFriendsPanel button:hover{border-color:#a6eefa;background:#2c4a5d}
.saFriendsPanel button:disabled{opacity:.45;cursor:default}
.saFriendsPanel button.saAccent{background:#bbec42;border-color:#bbec42;color:#0b141a;font-weight:900}
.saFriendsPanel button.saAccent:hover{background:#d7ff70}
.saFriendsPanel button.saClose{width:36px;font-size:22px;padding:1px;flex-shrink:0}
.saFriendsPanel button.saQuiet{background:transparent;color:#9eb4c6;border-color:#394b5a}
.saFriendsPanel .saFriendsBody{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding:12px 16px;box-sizing:border-box}
.saFriendsPanel .saFriendsIntro{height:auto;max-width:510px;margin:auto;padding:20px;display:grid;gap:12px}
.saFriendsPanel h3{margin:0;font-size:16px;color:#f1f5f8}
.saFriendsPanel p.saMuted{font:500 13px/1.4 UI,system-ui,sans-serif;margin:0;color:#a6b8c5}
.saFriendsPanel .saCodeRow,.saFriendsPanel .saAddRow{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.saFriendsPanel .saCodeRow label{font-size:12px;color:#abc1cf}
.saFriendsPanel code{font:700 12px/1.4 ui-monospace,monospace;color:#c7f775;overflow-wrap:anywhere;user-select:all;flex:1}
.saFriendsPanel .saAddRow input{box-sizing:border-box;background:#0a1119;border:1px solid #4c6275;color:#f1f5f8;min-height:36px;border-radius:7px;padding:6px 12px;font:500 14px UI,system-ui,sans-serif;min-width:0;flex:1;user-select:text}
.saFriendsPanel .saFriendsMessage{margin:7px 0;color:#c7ed99;font-size:12px;min-height:16px}
.saFriendsPanel .saFriendsMessage.error{color:#ffc19d}
.saFriendsPanel .saFriendsGroup{display:grid;gap:6px;margin:12px 0}
.saFriendsPanel .saTitle{font-size:12px;color:#9bb3c4;text-transform:uppercase;letter-spacing:.08em;font-weight:800;display:flex;align-items:center;gap:7px}
.saFriendsPanel .saTitle:after{content:'';flex:1;height:1px;background:#35495b}
.saFriendsPanel .saPerson{display:flex;align-items:center;gap:9px;padding:7px 8px;border:1px solid #2e4050;background:#182635;border-radius:8px;min-width:0}
.saFriendsPanel .saPersonAvatar{width:33px;height:33px;flex:none;border-radius:8px;display:grid;place-items:center;background:linear-gradient(130deg,#5b7789,#223344);font-weight:900;font-size:15px;color:#e5f7ff}
.saFriendsPanel .saPersonText{flex:1;min-width:0;display:grid;gap:2px}
.saFriendsPanel .saPersonText b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;font-size:13px}
.saFriendsPanel .saPersonText small{font-size:11px;color:#9db0c0}
.saFriendsPanel .saPersonText small.saState-online,.saFriendsPanel .saPersonText small.saState-lobby{color:#bded75}
.saFriendsPanel .saPersonText small.saState-playing{color:#ffd47d}
.saFriendsPanel .saPersonActions{display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end}
.saFriendsPanel .saBadge{font-size:11px;background:#39566b;border-radius:50px;padding:1px 5px}
[data-act=friends] .saBadge{font-size:11px;border-radius:50%;background:#c9f256;color:#13200b;padding:1px 5px;margin-left:4px;line-height:1.55}
@media(max-width:600px){.saFriendsPanel .saCodeRow{flex-wrap:wrap}.saFriendsPanel .saFriendsHead p{display:none}.saFriendsPanel .saFriendsHead h2{flex:1}.saFriendsPanel .saFriendsBody{padding:9px 10px}.saFriendsPanel .saPerson{gap:5px}.saFriendsPanel button{padding:4px 8px}.saFriendsPanel .saPersonAvatar{width:30px;height:30px}}

/* Social screen uses Telegram content safe areas. */
.saFriendsOverlay{--sa-top:max(var(--tg-top,0px),env(safe-area-inset-top,0px));--sa-right:max(var(--tg-right,0px),env(safe-area-inset-right,0px));--sa-bottom:max(var(--tg-bottom,0px),env(safe-area-inset-bottom,0px));--sa-left:max(var(--tg-left,0px),env(safe-area-inset-left,0px));inset:0 auto auto 0;width:var(--vw,100%);height:var(--vh,100%);padding:calc(var(--sa-top) + 10px) calc(var(--sa-right) + 14px) calc(var(--sa-bottom) + 10px) calc(var(--sa-left) + 14px);background:radial-gradient(ellipse at 87% 3%,#21384b 0,transparent 58%),linear-gradient(120deg,#0b1520,#07111b 64%);display:flex;align-items:stretch;justify-content:center;overflow:hidden}
@media (pointer:coarse) and (orientation:landscape){.saFriendsOverlay[data-telegram=true]{--sa-top:max(44px,var(--tg-top,0px),env(safe-area-inset-top,0px))}}
.saFriendsPanel{width:100%;max-width:1120px;height:100%;min-height:0;margin:0 auto;background:transparent;border:0;border-radius:0;box-shadow:none;overflow:hidden}
.saFriendsHead{min-height:0;height:48px;flex:none;padding:0 0 8px;gap:12px;border-bottom:1px solid #718a9f55}
.saFriendsHead h2{color:#f4f9ff;font:900 italic clamp(21px,3vw,34px)/1 Cond,system-ui,sans-serif;letter-spacing:-.02em}
.saFriendsHead p{color:#9baed0;font-size:10px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;flex:1;margin:0}
.saFriendsHead button.saClose{width:40px;height:38px;min-height:38px;flex:none;font-size:25px;border:1px solid #a7bfd84b;background:#ffffff0b}
.saFriendsPanel button{position:relative;white-space:nowrap;min-height:36px;font-size:12px;border-radius:5px;padding:5px 10px;gap:5px}
.saFriendsPanel button.saAccent{background:var(--lime,#d5ff40);border-color:var(--lime,#d5ff40);border-radius:4px;color:#0c1912}
.saFriendsPanel .saFriendsBody{padding:10px 0 0;touch-action:pan-y;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center}
.saFriendsPanel .saFriendsBody.saList{display:grid;grid-template-columns:minmax(205px,.84fr) minmax(0,1.8fr);gap:10px;align-items:stretch;justify-content:stretch;overflow:hidden}
.saFriendsPanel .saSide,.saFriendsPanel .saMain{border:1px solid #a5bfd326;background:#132330aa;border-radius:8px;min-width:0;min-height:0}
.saFriendsPanel .saSide{padding:11px;display:flex;flex-direction:column;gap:9px;overflow:auto;touch-action:pan-y}
.saFriendsPanel .saSide h3{font:800 16px/1 Cond,system-ui,sans-serif;letter-spacing:.045em;text-transform:uppercase;color:#f1f5f8}
.saFriendsPanel .saCodeRow{margin:0;display:grid;grid-template-columns:1fr auto;gap:5px;align-items:center}
.saFriendsPanel .saCodeRow label{grid-column:1/-1;color:#9eb5c1;font-size:11px}
.saFriendsPanel code{font:700 11px/1.35 ui-monospace,monospace;overflow-wrap:anywhere;min-width:0;color:#d5ff40;user-select:all;touch-action:auto}
.saFriendsPanel .saCodeRow button{min-height:29px;font-size:11px;padding:4px 7px}
.saFriendsPanel .saAddRow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;margin:0}
.saFriendsPanel .saAddRow input{height:39px;min-height:39px;font-size:13px;width:100%;padding:7px 9px;user-select:text;touch-action:auto}
.saFriendsPanel .saAddRow button{min-height:36px;width:auto;padding:5px 9px}
.saFriendsPanel .saMuted{font:500 11px/1.4 UI,system-ui,sans-serif;color:#9eafbf}
.saFriendsPanel .saLobbyHint{display:grid;gap:4px;padding:9px;border-left:3px solid #7d9aae66;background:#0a151d;border-radius:5px;color:#9eb3c5;font-size:11px;line-height:1.35}
.saFriendsPanel .saLobbyHint strong{color:#e8f4fc;font-size:12px}
.saFriendsPanel .saLobbyHint.ready{border-left-color:var(--lime,#d5ff40)}
.saFriendsPanel .saMain{display:flex;flex-direction:column;overflow:hidden;padding:0}
.saFriendsPanel .saTabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:6px;border-bottom:1px solid #5267784d;flex:none}
.saFriendsPanel .saTabs button{background:transparent;border:1px solid transparent;color:#95a9bc;font:800 12px/1.1 Cond,system-ui,sans-serif;min-height:35px;padding:4px;white-space:normal}
.saFriendsPanel .saTabs button[aria-pressed=true]{color:var(--lime,#d5ff40);background:#d5ff4011;border-color:#d5ff404d}
.saFriendsPanel .saTabs .saBadge{border-radius:4px;background:#a5bdd730;color:#d6e8f3;font:700 10px UI,system-ui,sans-serif;padding:2px 5px}
.saFriendsPanel .saTabs button[aria-pressed=true] .saBadge{background:#d5ff40;color:#12200c}
.saFriendsPanel .saFriendsMessage{font-size:11px;min-height:0;flex:none;margin:0;padding:7px 10px;color:#d5ff80;background:#c9ff4f0a;border-bottom:1px solid #a5bfd320}
.saFriendsPanel .saFriendsMessage:empty{display:none}
.saFriendsPanel .saFriendsMessage.error{background:#ff997319;color:#ffc3a5}
.saFriendsPanel .saGroups{min-height:0;flex:1;overflow:auto;touch-action:pan-y;scrollbar-width:thin;padding:8px 9px}
.saFriendsPanel .saFriendsGroup{gap:7px;margin:0 0 10px}
.saFriendsPanel .saTitle{margin:3px 1px;color:#8da7b7;font:800 11px/1.1 UI,system-ui,sans-serif}
.saFriendsPanel .saPerson{padding:9px;gap:9px;min-height:54px;border-color:#9bb9cd26;background:linear-gradient(110deg,#22394b,#182835);border-radius:6px}
.saFriendsPanel .saPersonAvatar{width:36px;height:36px;border-radius:0;background:linear-gradient(135deg,#3b6574,#18293a);font:800 19px/1 Cond,system-ui,sans-serif;color:#d5ff40;clip-path:polygon(0 0,78% 0,100% 23%,100% 100%,0 100%);flex:none}
.saFriendsPanel .saPersonText b{font-size:13px;color:#eff7fd}
.saFriendsPanel .saPersonText small{font-size:11px}
.saFriendsPanel .saPersonActions{gap:5px}
.saFriendsPanel .saPersonActions button{min-height:33px;padding:4px 8px;font-size:11px}
.saFriendsPanel .saEmpty{display:grid;gap:6px;justify-items:center;text-align:center;padding:clamp(12px,4vh,30px) 12px;color:#b1bfcc}
.saFriendsPanel .saEmptyMark{display:grid;place-items:center;width:44px;height:44px;border:1px solid #85a4ba58;border-radius:6px;background:#a6c6d614;color:#d5ff40;font:700 27px/1 Cond,system-ui,sans-serif}
.saFriendsPanel .saEmpty h3{font:800 19px/1 Cond,system-ui,sans-serif;text-transform:uppercase;color:#e4f0f9}
.saFriendsPanel .saEmpty p{max-width:225px;margin:0;font:500 12px/1.45 UI,system-ui,sans-serif;color:#a6b8c5}
.saFriendsPanel .saFriendsIntro{width:min(710px,100%);max-width:100%;margin:auto;padding:14px;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(140px,.8fr);gap:12px;align-items:stretch;background:linear-gradient(120deg,#1d3242b0,#11202c);border:1px solid #879eb54a;border-radius:9px}
.saFriendsPanel .saIntroCopy{display:flex;flex-direction:column;gap:7px;justify-content:center;min-width:0}
.saFriendsPanel .saIntroCopy h3{font:900 italic clamp(22px,3.8vw,32px)/1 Cond,system-ui,sans-serif;letter-spacing:-.02em;text-transform:uppercase;color:#f1f8ff}
.saFriendsPanel .saIntroCopy p{font-size:12px;line-height:1.4}
.saFriendsPanel .saIntroAction{display:grid;align-content:center;gap:8px;padding:10px;background:#081822aa;border-radius:6px;border:1px solid #adc1d327}
.saFriendsPanel .saIntroAction b{font:800 14px/1.2 Cond,system-ui,sans-serif;letter-spacing:.05em;color:#d5ff40;text-transform:uppercase}
.saFriendsPanel .saIntroAction button{width:100%;height:42px;font-size:14px;white-space:normal}
.saFriendsPanel .saIntroAction small{font-size:10px;color:#9eb3c5;line-height:1.4}
@media(max-width:600px) and (orientation:portrait){.saFriendsOverlay{padding-left:calc(var(--sa-left) + 8px);padding-right:calc(var(--sa-right) + 8px)}.saFriendsPanel .saFriendsBody.saList{display:flex;flex-direction:column;overflow:auto;touch-action:pan-y;gap:8px;justify-content:flex-start}.saFriendsPanel .saSide{flex:none;padding:10px;overflow:visible}.saFriendsPanel .saAddRow{grid-template-columns:minmax(0,1fr) auto}.saFriendsPanel .saMain{min-height:240px;flex:1;overflow:visible}.saFriendsPanel .saGroups{overflow:visible;flex:0 1 auto}.saFriendsPanel .saFriendsIntro{grid-template-columns:1fr;padding:12px}.saFriendsPanel .saFriendsHead p{display:none}.saFriendsPanel .saFriendsHead h2{flex:1}.saFriendsPanel .saPerson{padding:6px;gap:5px}}
@media(max-height:350px) and (orientation:landscape){.saFriendsPanel .saFriendsHead{height:41px;padding-bottom:5px}.saFriendsPanel .saFriendsBody{padding-top:6px}.saFriendsPanel .saSide{gap:6px;padding:8px}.saFriendsPanel .saFriendsIntro{padding:9px}.saFriendsPanel .saIntroAction{padding:7px}.saFriendsPanel .saEmpty{padding:8px}}
 .saFriendsPanel .saPersonAvatar{position:relative;overflow:hidden;text-align:center}
.saFriendsPanel .saPersonAvatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.saFriendsPanel .saPersonText small[class^=saState-]{display:flex;align-items:center;gap:5px}
.saFriendsPanel .saPersonText small[class^=saState-]::before{content:'';width:7px;height:7px;flex:none;border-radius:50%;background:currentColor}
.saFriendsPanel .saPersonText small.saState-offline{color:#8e9ba8}
.saFriendsPanel .saPersonText small.saState-unknown{color:#e1b870}
`;
function ensureStyle(){
  if(document.getElementById('strikeFriendsStyle'))return;
  const tag=el('style');tag.id='strikeFriendsStyle';tag.textContent=css;document.head.append(tag);
}
export class Friends{
  constructor({api,user,getRoom=()=>'',join=()=>{},status=()=> 'online',endpoint='https://starsshopbot27.onrender.com',onError=()=>{},fetcher=globalThis.fetch}={}){
    this.api=api;this.user=user;this.getRoom=getRoom;this.join=join;this.status=status;this.endpoint=endpoint;this.onError=onError;this.fetcher=fetcher;
    this.value=sleep('');this.loaded=false;this.tab='friends';this.visible=false;this.started=false;this.closed=false;this.pending=false;this.lastError='';this.note='';this.backoff=0;
    this.inactive=false;this.pageHidden=false;this.queued=false;this.sentStatus='';this.sentTimes=[];
    this.visibility=()=>this.presenceChanged(true);
    this.deactivate=()=>{this.inactive=true;this.presenceChanged(true)};
    this.activate=()=>{this.inactive=false;this.presenceChanged(true)};
    this.pagehide=()=>{this.pageHidden=true;this.presenceChanged(true)};
    this.pageshow=()=>{this.pageHidden=false;this.presenceChanged(true)};
  }
  start(){
    if(this.closed||this.started)return;
    this.started=true;ensureStyle();document.addEventListener('visibilitychange',this.visibility);
    window.addEventListener('pagehide',this.pagehide);window.addEventListener('pageshow',this.pageshow);
    try{this.api?.onEvent?.('deactivated',this.deactivate);this.api?.onEvent?.('activated',this.activate)}catch{}
    if(hasAuth(this.api))this.presenceChanged(true);
  }
  activeStatus(){
    if(document.hidden||this.inactive||this.pageHidden)return 'offline';
    try{const state=this.status();return Object.hasOwn(FRIENDS_STATUS,state)?state:'online'}catch{return 'online'}
  }
  // Reserve two of the server's 30 requests/minute for departure and control actions.
  rateWait(action='sync'){
    const now=Date.now();this.sentTimes=this.sentTimes.filter(t=>now-t<60000);
    const max=action==='offline'?30:action==='sync'?27:29;
    return this.sentTimes.length<max?0:Math.max(100,this.sentTimes[this.sentTimes.length-max]+60020-now);
  }
  presenceChanged(force=false){
    if(this.closed||!this.started||!hasAuth(this.api))return;
    const status=this.activeStatus();
    if(!this.value.registered&&this.loaded&&!this.visible)return;
    if(!force&&this.sentStatus===status)return;
    this.queued=true;
    if(!this.pending)this.sync();
  }
  schedule(){
    clearTimeout(this.timer);
    if(this.closed||!hasAuth(this.api))return;
    const offline=this.activeStatus()==='offline';
    if(offline&&!this.queued)return;
    if(!this.visible&&!this.value.registered&&!this.queued)return;
    const interval=this.visible?4500:13500;
    this.timer=setTimeout(()=>this.sync(),Math.max(this.queued?0:interval,Math.max(0,(this.retryAt||0)-Date.now()),this.rateWait(offline?'offline':'sync')));
  }
  async sync(){
    if(this.closed||!hasAuth(this.api))return;
    if(this.pending){this.queued=true;return}
    const status=this.activeStatus(),action=status==='offline'?'offline':'sync';
    if(action==='offline'&&!this.value.registered){this.queued=false;return}
    if(this.rateWait(action)>0||(this.retryAt||0)>Date.now()){this.schedule();return}
    this.queued=false;
    return this.request(action);
  }
  async request(action,payload={}){
    if(this.closed)return null;
    if(this.pending){if(!this.syncing||action==='sync'||action==='offline'||this.pendingAction)return null;return new Promise(resolve=>{this.pendingAction={action,payload,resolve}})}
    if(this.rateWait(action)>0){this.lastError='Слишком частые запросы. Подожди немного.';this.refreshUI();this.schedule();return null}
    clearTimeout(this.timer);this.sentTimes.push(Date.now());
    this.pending=true;this.syncing=action==='sync'||action==='offline';
    const status=action==='offline'?'offline':this.activeStatus();this.sentStatus=status;
    const controller=new AbortController();this.controller=controller;
    if(!this.syncing){this.message('');this.note=''}
    if(!this.syncing||!this.loaded)this.refreshUI();
    const timeout=setTimeout(()=>controller.abort(),action==='sync'?25000:30000);
    try{
      const data=await friendsRequest({endpoint:this.endpoint,api:this.api,fetcher:this.fetcher,signal:controller.signal,
        packet:{action,status,...payload},keepalive:action==='offline'});
      if(this.closed)return null;
      this.value=data;this.loaded=true;this.lastError='';this.note=typeof data.message==='string'?data.message.slice(0,160):'';this.backoff=0;this.retryAt=0;
      this.badge();
      if(action!=='sync'&&data.join&&safeRoom(data.join.code)){
        this.close();
        try{await this.join(data.join.code)}catch(e){this.lastError=formatError(e);this.open()}
      }
      return data;
    }catch(e){
      if(this.closed)return null;
      this.lastError=formatError(e);this.backoff=Math.min(60000,Math.max(5000,this.backoff*2));this.retryAt=Date.now()+this.backoff;if(action==='offline')this.queued=true;
      if(action!=='sync')try{this.onError(this.lastError)}catch{}
      return null;
    }finally{
      clearTimeout(timeout);this.pending=false;this.syncing=false;if(this.controller===controller)this.controller=null;
      const queuedAction=this.pendingAction;this.pendingAction=null;if(!this.closed){this.refreshUI();if(queuedAction)queuedAction.resolve(this.request(queuedAction.action,queuedAction.payload));else this.schedule()}else queuedAction?.resolve(null);
    }
  }
  badge(){
    const count=this.value.incoming.length+this.value.invites.length;
    for(const node of document.querySelectorAll('[data-act="friends"]')){
      let tag=node.querySelector('.saBadge');
      if(!count){tag?.remove();continue}
      if(!tag){tag=el('span','saBadge');node.append(tag)}
      tag.textContent=String(Math.min(count,99));
      tag.setAttribute('aria-label','Новые запросы и приглашения');
    }
  }
  open(){
    if(this.closed)return;
    ensureStyle();
    if(this.visible){this.refreshUI();return}
    this.start();this.visible=true;
    const overlay=this.overlay=el('div','saFriendsOverlay');overlay.dataset.telegram=String(hasAuth(this.api));
    const panel=el('section','saFriendsPanel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Друзья STRIKE ARENA');
    const header=el('header','saFriendsHead');header.append(el('h2','','ДРУЗЬЯ'),el('p','','STRIKE ARENA / СОЦИАЛЬНЫЙ ЦЕНТР'),button('×',()=>this.close(),'saClose'));
    header.lastChild.setAttribute('aria-label','Закрыть раздел друзей');
    this.body=el('div','saFriendsBody');panel.append(header,this.body);overlay.append(panel);
    overlay.addEventListener('click',e=>{if(e.target===overlay)this.close()});
    document.body.append(overlay);this.kind='';this.refreshUI();
    if(hasAuth(this.api))this.presenceChanged(true);
  }
  close(){
    if(!this.visible)return;
    this.visible=false;this.overlay?.remove();this.overlay=this.body=this.form=this.input=this.msg=this.groups=this.tabs=this.hint=null;
    this.kind='';this.badge();this.schedule();
  }
  dispose(){
    if(this.closed)return;
    this.closed=true;clearTimeout(this.timer);this.controller?.abort();this.visible=false;this.overlay?.remove();this.overlay=null;
    document.removeEventListener('visibilitychange',this.visibility);
    window.removeEventListener('pagehide',this.pagehide);window.removeEventListener('pageshow',this.pageshow);
    try{this.api?.offEvent?.('activated',this.activate);this.api?.offEvent?.('deactivated',this.deactivate)}catch{}
    if(this.value.registered&&hasAuth(this.api)&&this.sentStatus!=='offline'&&!this.rateWait('offline')){
      this.sentTimes.push(Date.now());
      // Same authenticated HTTPS route only; there is no external notification.
      friendsRequest({endpoint:this.endpoint,api:this.api,fetcher:this.fetcher,packet:{action:'offline',status:'offline'},keepalive:true}).catch(()=>{});
    }
    // Server TTL is the fallback when the device is killed before offline arrives.
  }
  message(note,error=false){
    if(!this.msg)return;
    this.msg.classList.toggle('error',error);
    this.msg.textContent=note||'';
  }
  copy(value){
    this.note='';
    const show=()=>{this.note='Код скопирован.';this.refreshUI()};
    if(navigator.clipboard?.writeText)navigator.clipboard.writeText(value).then(show,()=>this.selectCode(value));
    else this.selectCode(value);
  }
  selectCode(value){
    if(this.codeNode){const range=document.createRange();range.selectNodeContents(this.codeNode);const selection=getSelection();selection?.removeAllRanges();selection?.addRange(range)}
    this.note='Выдели и скопируй код: '+value;this.refreshUI();
  }
  refreshUI(){
    if(!this.visible||!this.body)return;
    const logged=hasAuth(this.api);
    const kind=!logged?'guest':this.value.registered?'friends':!this.loaded?(this.pending||!this.lastError?'loading':'failure'):'intro';
    if(this.kind!==kind){
      this.kind=kind;this.body.replaceChildren();this.body.classList.toggle('saList',kind==='friends');
      if(kind==='friends')this.makeList();
      else this.makeIntro(kind);
    }
    const note=this.lastError||this.note||(this.pending&&!this.syncing?'Обновляем…':'');
    this.message(note,!!this.lastError);
    if(kind==='friends'){
      this.codeNode.textContent=this.value.me?.code||'—';
      const waiting=safeRoom(this.getRoom?.()||'');
      this.hint.classList.toggle('ready',waiting);
      this.hint.replaceChildren(el('strong','',waiting?'Лобби открыто':'Приглашения в лобби'),el('span','',waiting?'Нажми «Позвать» рядом с другом. Приглашение на 2 минуты.':'Создай лобби в меню игры, затем вернись сюда.'));
      this.renderGroups();
      this.form.querySelector('button').disabled=this.pending;
    }else if(this.enableButton)this.enableButton.disabled=this.pending;
    for(const b of this.body.querySelectorAll('[data-social-action]'))b.disabled=this.pending||b.dataset.disabled==='true';
  }
  makeIntro(kind){
    this.enableButton=null;const panel=el('div','saFriendsIntro'),copy=el('div','saIntroCopy'),action=el('div','saIntroAction');
    const intro=kind==='intro',guest=kind==='guest',failure=kind==='failure';
    copy.append(el('h3','',guest?'Вход через Telegram':failure?'Нет связи с друзьями':intro?'Собирай команду':'Подключаем друзей'),el('p','saMuted',guest?'Открой STRIKE ARENA из Telegram Mini App.':failure?'Не удалось обновить раздел. Твои друзья и заявки не удалены.':intro?'Добавляй друзей по игровому коду или точному @username. Приглашай в общий матч прямо из лобби.':'Проверяем профиль, заявки и приглашения на сервере.'));
    this.msg=el('p','saFriendsMessage');this.msg.setAttribute('role','status');copy.append(this.msg);
    action.append(el('b','',intro?'Сначала включи друзей':guest?'Нужен аккаунт Telegram':failure?'Попробуй снова':'Загрузка профиля'));
    if(intro){this.enableButton=button('Включить друзей',()=>this.request('enable'),'saAccent');action.append(this.enableButton);action.append(el('small','','Имя и @username видят друзья и получатели запросов. Аватарку — только принятые друзья, если разрешает Telegram. Статусы только в игре.'))}
    else if(failure){this.enableButton=button('Обновить',()=>this.request('sync'),'saAccent');action.append(this.enableButton)}
    else if(guest)action.append(button('К игре',()=>this.close(),'saQuiet'));
    else action.append(el('small','','Это может занять несколько секунд.'));
    panel.append(copy,action);this.body.append(panel);
  }
  makeList(){
    const side=el('aside','saSide');side.append(el('h3','','Мой профиль'));
    const row=el('div','saCodeRow');row.append(el('label','','Твой игровой код:'));
    this.codeNode=el('code');row.append(this.codeNode,button('Копировать',()=>this.copy(this.value.me?.code||''),'saQuiet'));side.append(row);
    side.append(el('h3','','Добавить друга'));
    const form=this.form=el('form','saAddRow');
    this.input=el('input');this.input.placeholder='@username или код SF…';this.input.setAttribute('aria-label','Код или имя друга');this.input.maxLength=40;
    this.input.autocomplete='off';this.input.autocapitalize='none';this.input.spellcheck=false;
    const submit=el('button','saAccent','Добавить');submit.type='submit';form.append(this.input,submit);
    form.addEventListener('submit',async e=>{e.preventDefault();const target=this.input?.value.trim();if(!target)return;
      if(await this.request('request',{target}))if(this.input)this.input.value='';
    });
    this.hint=el('div','saLobbyHint');side.append(form,el('p','saMuted','@username — онлайн. Игровой код — даже офлайн.'),this.hint);
    const main=el('section','saMain'),tabs=el('nav','saTabs');tabs.setAttribute('aria-label','Разделы друзей');this.tabs={};
    for(const [key,title] of [['friends','Друзья'],['requests','Заявки'],['invites','Приглашения']]){
      const b=button(title,()=>{this.tab=key;this.renderGroups()});b.setAttribute('aria-label',title);b.setAttribute('aria-pressed','false');
      b.append(el('span','saBadge','0'));tabs.append(b);this.tabs[key]=b;
    }
    this.msg=el('p','saFriendsMessage');this.msg.setAttribute('role','status');
    this.groups=el('div','saGroups');this.lastTab='';this.groupSignature='';main.append(tabs,this.msg,this.groups);this.body.append(side,main);
  }
  empty(mark,title,detail){
    const e=el('div','saEmpty');e.append(el('div','saEmptyMark',mark),el('h3','',title),el('p','',detail));return e;
  }
  group(title,items,render,empty=''){
    const g=el('section','saFriendsGroup');const heading=el('div','saTitle',title);heading.append(el('span','saBadge',String(items.length)));g.append(heading);
    if(!items.length&&empty)g.append(el('p','saMuted',empty));
    for(const item of items)g.append(render(item));
    return g;
  }
  person(peer,subtitle,actions,status='',accepted=false){
    const row=el('div','saPerson'),name=String(peer.name||'Игрок').slice(0,48);
    const avatar=el('span','saPersonAvatar',Array.from(name.trim())[0]?.toUpperCase()||'•');
    const photo=accepted?safeFriendPhoto(peer.photo_url):'';
    if(photo){const img=el('img');img.alt='';img.referrerPolicy='no-referrer';img.decoding='async';img.addEventListener('error',()=>img.remove(),{once:true});img.src=photo;avatar.append(img)}
    row.append(avatar);
    const txt=el('div','saPersonText');
    txt.append(el('b','',name+(peer.username?' · @'+String(peer.username).slice(0,32):'')),el('small',status?'saState-'+status:'',subtitle));row.append(txt);
    const bar=el('div','saPersonActions');
    for(const [label,action,style='saQuiet',disabled=false] of actions){
      const b=button(label,action,style);b.dataset.socialAction='true';b.dataset.disabled=String(!!disabled);b.disabled=this.pending||disabled;bar.append(b);
    }
    row.append(bar);return row;
  }
  renderGroups(){
    if(!this.groups||!this.tabs)return;
    const v=this.value,room=this.getRoom?.()||'',waiting=safeRoom(room),scroll=this.lastTab===this.tab?this.groups.scrollTop:0;
    this.lastTab=this.tab;
    const signature=JSON.stringify([this.tab,room,!!this.lastError,v.friends,v.incoming,v.outgoing,v.invites.map(({seconds,...invite})=>invite)]);
    if(this.groupSignature===signature)return;
    this.groupSignature=signature;
    const currentStatus=x=>this.lastError?'unknown':Object.hasOwn(FRIENDS_STATUS,x.status)?x.status:'offline';
    const online=v.friends.filter(x=>['online','playing','lobby'].includes(currentStatus(x))).length;
    const counts={friends:(this.lastError?'—':online)+'/'+v.friends.length,requests:v.incoming.length+v.outgoing.length,invites:v.invites.length};
    for(const [key,node] of Object.entries(this.tabs)){node.setAttribute('aria-pressed',String(key===this.tab));node.querySelector('.saBadge').textContent=String(counts[key]);}
    if(this.tab==='invites'){
      this.groups.replaceChildren(v.invites.length?this.group('В лобби зовут',v.invites,x=>this.person(x,(x.mode==='duel'?'Дуэль 1×1':'Команда 5×5')+' · '+x.members+'/'+x.capacity+' в лобби',[
        ['Войти',()=>this.request('invite-accept',{invite:x.invite}),'saAccent'],
        ['Отказаться',()=>this.request('invite-decline',{invite:x.invite})]
      ])):this.empty('→','Приглашений нет','Здесь появятся приглашения твоих друзей в дуэль или общий матч.'));
    }else if(this.tab==='requests'){
      this.groups.replaceChildren();
      if(v.incoming.length)this.groups.append(this.group('Входящие',v.incoming,x=>this.person(x,'Хочет добавить тебя в друзья',[
        ['Принять',()=>this.request('accept',{request:x.request}),'saAccent'],['Отклонить',()=>this.request('decline',{request:x.request})]
      ])));
      if(v.outgoing.length)this.groups.append(this.group('Отправленные',v.outgoing,x=>this.person({name:'Запрос'},'Ожидает принятия',[
        ['Отменить',()=>this.request('cancel',{request:x.request})]
      ])));
      if(!v.incoming.length&&!v.outgoing.length)this.groups.append(this.empty('✓','Заявок нет','Новые запросы в друзья будут здесь. Добавить игрока можно через форму.'));
    }else{
      this.groups.replaceChildren(v.friends.length?this.group(this.lastError?'Нет связи':'В сети: '+online,v.friends,x=>this.person(x,FRIENDS_STATUS[currentStatus(x)]||'Не обновлён',[
        ['Позвать',()=>this.request('invite',{friend:x.code,room}),'saAccent',!waiting||currentStatus(x)==='unknown'||currentStatus(x)==='offline'||currentStatus(x)==='playing'],
        ['Удалить',()=>this.request('remove',{friend:x.code})]
      ],currentStatus(x),true)):this.empty('+','Пока нет друзей','Отправь запрос по точному @username или игровому коду SF. Друг должен его принять.'));
    }
    this.groups.scrollTop=scroll;
  }
}
