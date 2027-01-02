// STRIKE ARENA social panel. Never reads Telegram contacts; the only identity
// sent is Mini App signed initData in an HTTPS request header. Server checks it.
export const FRIENDS_ROUTE='/api/game/strike-arena/friends';
export const FRIENDS_STATUS={online:'В игре',lobby:'В лобби',playing:'В бою',offline:'Не в сети'};
const sleep=message=>({registered:false,friends:[],incoming:[],outgoing:[],invites:[],message});
const formatError=err=>err?.name==='AbortError'?'Сервер долго отвечает. Попробуй снова.':err?.name==='TypeError'?'Нет связи с сервером друзей.':(err?.message||'Друзья временно недоступны.');
const hasAuth=api=>{
  if(typeof api?.initData!=='string'||api.initData.length>15000)return false;
  try{
    const p=new URLSearchParams(api.initData);
    return p.has('auth_date')&&p.has('user')&&p.has('hash');
  }catch{return false}
};
export async function friendsRequest({endpoint,api,packet,signal,fetcher=globalThis.fetch}){
  if(!hasAuth(api))throw Error('Открой STRIKE ARENA через Telegram.');
  if(!/^https:\/\/[a-z\d][a-z\d.-]+(?::\d+)?$/i.test(endpoint))throw Error('Сервер друзей недоступен.');
  const response=await fetcher(endpoint+FRIENDS_ROUTE,{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':api.initData},
    body:JSON.stringify(packet),credentials:'omit',cache:'no-store',signal});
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
`;
function ensureStyle(){
  if(document.getElementById('strikeFriendsStyle'))return;
  const tag=el('style');tag.id='strikeFriendsStyle';tag.textContent=css;document.head.append(tag);
}
export class Friends{
  constructor({api,user,getRoom=()=>'',join=()=>{},status=()=> 'online',endpoint='https://starsshopbot27.onrender.com',onError=()=>{},fetcher=globalThis.fetch}={}){
    this.api=api;this.user=user;this.getRoom=getRoom;this.join=join;this.status=status;this.endpoint=endpoint;this.onError=onError;this.fetcher=fetcher;
    this.value=sleep('');this.visible=false;this.started=false;this.closed=false;this.pending=false;this.lastError='';this.note='';this.backoff=15000;
    this.visibility=()=>{if(!document.hidden){this.badge();this.sync()}};
  }
  start(){
    if(this.closed||this.started)return;
    this.started=true;ensureStyle();document.addEventListener('visibilitychange',this.visibility);
    if(hasAuth(this.api))this.sync();
  }
  activeStatus(){
    if(document.hidden)return 'offline';
    try{const state=this.status();return Object.hasOwn(FRIENDS_STATUS,state)?state:'online'}catch{return 'online'}
  }
  schedule(){
    clearTimeout(this.timer);
    if(!this.closed&&hasAuth(this.api)&&(this.visible||this.value.registered)){
      this.timer=setTimeout(()=>{if(document.hidden)this.schedule();else this.sync()},this.backoff);
    }
  }
  async sync(){
    if(this.closed||this.pending||!hasAuth(this.api)||document.hidden)return;
    return this.request('sync');
  }
  async request(action,payload={}){
    if(this.closed||this.pending)return null;
    this.pending=true;
    const controller=new AbortController();this.controller=controller;
    this.message('');
    this.refreshUI();
    const timeout=setTimeout(()=>controller.abort(),action==='sync'?25000:30000);
    try{
      const data=await friendsRequest({endpoint:this.endpoint,api:this.api,fetcher:this.fetcher,signal:controller.signal,
        packet:{action,status:this.activeStatus(),...payload}});
      if(this.closed)return null;
      this.value=data;this.lastError='';this.note=typeof data.message==='string'?data.message.slice(0,160):'';this.backoff=15000;
      this.badge();
      if(action!=='sync'&&data.join&&safeRoom(data.join.code)){
        this.close();
        try{await this.join(data.join.code)}catch(e){this.lastError=formatError(e);this.open()}
      }
      return data;
    }catch(e){
      if(this.closed)return null;
      this.lastError=formatError(e);this.backoff=Math.min(60000,this.backoff*2);
      if(action!=='sync')try{this.onError(this.lastError)}catch{}
      return null;
    }finally{
      clearTimeout(timeout);this.pending=false;if(this.controller===controller)this.controller=null;
      if(!this.closed){this.refreshUI();this.schedule()}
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
    const overlay=this.overlay=el('div','saFriendsOverlay');
    const panel=el('section','saFriendsPanel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Друзья STRIKE ARENA');
    const header=el('header','saFriendsHead');header.append(el('h2','','ДРУЗЬЯ'),el('p','','Статусы только в STRIKE ARENA'),button('×',()=>this.close(),'saClose'));
    header.lastChild.setAttribute('aria-label','Закрыть раздел друзей');
    this.body=el('div','saFriendsBody');panel.append(header,this.body);overlay.append(panel);
    overlay.addEventListener('click',e=>{if(e.target===overlay)this.close()});
    document.body.append(overlay);this.kind='';this.refreshUI();
    if(hasAuth(this.api))this.sync();
  }
  close(){
    if(!this.visible)return;
    this.visible=false;this.overlay?.remove();this.overlay=this.body=this.form=this.input=this.msg=this.groups=null;
    this.kind='';this.badge();this.schedule();
  }
  dispose(){
    if(this.closed)return;
    this.closed=true;clearTimeout(this.timer);this.controller?.abort();this.visible=false;this.overlay?.remove();this.overlay=null;
    document.removeEventListener('visibilitychange',this.visibility);
    // Presence expires automatically after 55s. Do not send auth to an
    // external notification or persist it in localStorage during unload.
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
    const kind=!logged?'guest':this.value.registered?'friends':'intro';
    if(this.kind!==kind){
      this.kind=kind;this.body.replaceChildren();
      if(kind==='friends')this.makeList();
      else this.makeIntro(kind);
    }
    const note=this.lastError||this.note|| (this.pending?'Обновляем…':'');
    this.message(note,!!this.lastError);
    if(kind==='friends'){
      this.codeNode.textContent=this.value.me?.code||'—';
      this.renderGroups();
      this.form.querySelector('button').disabled=this.pending;
    }else if(this.enableButton)this.enableButton.disabled=this.pending;
    for(const b of this.body.querySelectorAll('[data-social-action]'))b.disabled=this.pending||b.dataset.disabled==='true';
  }
  makeIntro(kind){
    this.enableButton=null;const panel=el('div','saFriendsIntro');
    panel.append(el('h3','',kind==='guest'?'Вход через Telegram':'Собирай друзей в лобби'));
    panel.append(el('p','saMuted',kind==='guest'?'Друзья доступны, если открыть игру из Telegram Mini App.':'Включи друзей, чтобы обменяться запросами по игровому коду или точному @username. Имя увидят друзья и получатели запросов. Статус показывает только активность в этой игре.'));
    this.msg=el('p','saFriendsMessage');this.msg.setAttribute('role','status');
    if(kind==='intro'){this.enableButton=button('Включить друзей',()=>this.request('enable'),'saAccent');panel.append(this.enableButton)}
    panel.append(this.msg);this.body.append(panel);
  }
  makeList(){
    const row=el('div','saCodeRow');row.append(el('label','','Твой игровой код:'));
    this.codeNode=el('code');row.append(this.codeNode,button('Копировать',()=>this.copy(this.value.me?.code||''),'saQuiet'));this.body.append(row);
    const form=this.form=el('form','saAddRow');
    this.input=el('input');this.input.placeholder='@username или код SF…';this.input.setAttribute('aria-label','Код или имя друга');this.input.maxLength=40;
    this.input.autocomplete='off';this.input.autocapitalize='none';this.input.spellcheck=false;
    const submit=el('button','saAccent','Добавить');submit.type='submit';form.append(this.input,submit);
    form.addEventListener('submit',async e=>{e.preventDefault();const target=this.input?.value.trim();if(!target)return;
      if(await this.request('request',{target}))if(this.input)this.input.value='';
    });
    this.body.append(form,el('p','saMuted','@username найдёт игрока, который сейчас в STRIKE ARENA. Код работает и офлайн.'));
    this.msg=el('p','saFriendsMessage');this.msg.setAttribute('role','status');this.body.append(this.msg);
    this.groups=el('div');this.body.append(this.groups);
  }
  group(title,items,render,empty=''){
    const g=el('section','saFriendsGroup');const heading=el('div','saTitle',title);heading.append(el('span','saBadge',String(items.length)));g.append(heading);
    if(!items.length&&empty)g.append(el('p','saMuted',empty));
    for(const item of items)g.append(render(item));
    return g;
  }
  person(peer,subtitle,actions,status=''){
    const row=el('div','saPerson'),name=String(peer.name||'Игрок').slice(0,48);
    row.append(el('span','saPersonAvatar',Array.from(name.trim())[0]?.toUpperCase()||'•'));
    const txt=el('div','saPersonText');
    txt.append(el('b','',name+(peer.username?' · @'+String(peer.username).slice(0,32):'')),el('small',status?'saState-'+status:'',subtitle));row.append(txt);
    const bar=el('div','saPersonActions');
    for(const [label,action,style='saQuiet',disabled=false] of actions){
      const b=button(label,action,style);b.dataset.socialAction='true';b.dataset.disabled=String(!!disabled);b.disabled=this.pending||disabled;bar.append(b);
    }
    row.append(bar);return row;
  }
  renderGroups(){
    if(!this.groups)return;
    const v=this.value,room=this.getRoom?.()||'',waiting=safeRoom(room);
    this.groups.replaceChildren(
      this.group('В лобби зовут',v.invites,x=>this.person(x,(x.mode==='duel'?'Дуэль 1×1':'Команда 5×5')+' · '+x.members+'/'+x.capacity+' в лобби',[
        ['Войти',()=>this.request('invite-accept',{invite:x.invite}),'saAccent'],
        ['Отказаться',()=>this.request('invite-decline',{invite:x.invite})]
      ])),
      this.group('Запросы',v.incoming,x=>this.person(x,'Хочет добавить тебя в друзья',[
        ['Принять',()=>this.request('accept',{request:x.request}),'saAccent'],['Отклонить',()=>this.request('decline',{request:x.request})]
      ])),
      this.group('Друзья',v.friends,x=>this.person(x,FRIENDS_STATUS[x.status]||'Не в сети',[
        ['Позвать',()=>this.request('invite',{friend:x.code,room}),'saAccent',!waiting||x.status==='offline'||x.status==='playing'],
        ['Удалить',()=>this.request('remove',{friend:x.code})]
      ],x.status),v.friends.length?'':'Пока никого. Добавь друга по коду или имени.'),
      this.group('Отправленные запросы',v.outgoing,x=>this.person({name:'Запрос'},'Ожидает принятия',[
        ['Отменить',()=>this.request('cancel',{request:x.request})]
      ]))
    );
    this.groups.append(el('p','saMuted',waiting?'Приглашение появится у друга в игре и действует 2 минуты.':'Чтобы позвать друзей, сначала создай лобби.'));
  }
}
