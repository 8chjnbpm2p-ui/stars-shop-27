import {icon,logo,safe,initials,timeText} from './symbols.js';
import {level,rank,padScale,PAD_SIZE_MIN,PAD_SIZE_MAX} from './profile.js';
import {TEAM,TINT,GEAR,DIFFICULTIES} from './simulation.js';
import {COATS} from './rigs.js';
import {controlsMarkup,ACTIONS} from './input.js';
import {inviteLink} from './online.js';

export const button=(act,img,label,css='',opts='')=>`<button data-act="${act}" class="${css}" ${opts}>${img?icon(img):''}${label?`<span>${label}</span>`:''}</button>`;
const iconButton=(act,img,label,css='square')=>button(act,img,'',css,`aria-label="${label}" title="${label}"`);
const cta=(act,s)=>`<button class="primary" data-act="${act}"><b>${s}</b>${icon('go')}</button>`;
const heading=(title,back='home',extra='')=>`<header class="subhead">${iconButton(back,'back','Назад')}<h1>${title}</h1>${extra}</header>`;
const n2=x=>('0'+x).slice(-2);
const controls=(act,values,active,cls='')=>`<div class="options ${cls}">${values.map(([key,value,disabled])=>`<button data-act="${act}" data-key="${key}" aria-pressed="${key===active}" class="${key===active?'selected':''}" ${disabled?'disabled':''}>${value}</button>`).join('')}</div>`;
const avatar=user=>`<span class="avatar">${initials(user.name)}${user.photo?`<img src="${safe(user.photo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</span>`;
function brand(){
  return `<div class="brand">${logo}<div><strong>STRIKE</strong><i>ARENA</i></div></div>`;
}
function profileButton(user,p){
  return `<button class="profileButton" data-act="profile" aria-label="Профиль">
    ${avatar(user)}<span><b>${safe(user.name)}</b><small>УР. ${n2(level(p))}</small></span>
    <i class="xp"><i style="width:${(p.xp%300)/3}%"></i></i></button>`;
}
const picture=(r,k,alt='')=>`<img draggable="false" alt="${alt}" src="${r.picture(k)}">`;
function selector(id){
  return `<div class="carousel">${iconButton('prev','left','Предыдущий бластер','choice')}
    <div class="markers">${GEAR.map((it,n)=>`<button data-act="gear-id" data-key="${n}" aria-label="${it.name}" class="${n===id?'current':''}"></button>`).join('')}</div>
    ${iconButton('next','right','Следующий бластер','choice')}</div>`;
}
export function home(s){
  const {profile:p,user,renderer:r}=s,n=p.primary,g=GEAR[n];
  return `<section class="layer home screen">
    <div class="spin" data-spin></div>
    <div class="safezone shell">
      <header class="mast">
        ${brand()}<nav>${button('gear','arsenal','Арсенал')}${button('bag','bag','Инвентарь')}${button('friends','user','Друзья','friendsNav')}</nav>
        ${profileButton(user,p)}${iconButton('settings','gear','Настройки')}
      </header>
      <div class="nameplate">
        <div class="indexline"><i></i> ${g.class}</div>
        <h1>${g.name}</h1>
      </div>
      <div class="calibration"><span>${n2(n+1)}<i> / 04</i></span><b></b></div>
      ${selector(n)}
      <footer class="mainActions">
       <button data-act="choose" class="modecard">
        <div class="modephoto">${picture(r,'map','Неоновый терминал')}</div>
        <span><b>${s.matchMode==='duel'?'ДУЭЛЬ <em>1×1</em>':'КОМАНДНЫЙ БОЙ <em>5×5</em>'}</b><small>Выбрать режим</small></span>
        ${icon('right')}
       </button>
       ${button('practice','target','Тренировка','trainNow')}
       ${cta('choose','ИГРАТЬ')}
      </footer>
    </div>
  </section>`;
}
export function choice(s){
  const {renderer:r,team,difficulty,target}=s;
  const duel=s.matchMode==='duel',online=s.opponent==='friend';
  const title=duel?'Дуэль':'Командный бой';
  const modes=controls('matchMode',[['team','5 × 5'],['duel','1 × 1']],s.matchMode,'modeSwitch');
  return `<section class="layer dim screen choose"><div class="safezone shell">
   ${heading(title,'home',modes)}
   <div class="selection">
    <article class="mapview">
      ${picture(r,'map')}
      <div><small>${icon('map')} АРЕНА 01</small><h2>Неоновый терминал</h2>
      <span>${icon('clock')} 03:00 &nbsp; ${icon('teams')} ${duel?(online?'2 игрока':'1 игрок и 1 бот'):(online?'До 5 друзей против ботов':'1 игрок и 9 ботов')}</span></div>
    </article>
    <div class="matchConfig ${duel?'duelConfig':''}">
      <div class="picks"><label>Режим</label>${controls('opponent',[['bot',duel?'С ботом':'С ботами'],['friend',duel?'С другом':'С друзьями']],s.opponent)}</div>
      ${!online?`<label>Твоя команда</label><div class="teams">${TEAM.map((t,i)=>`<button style="--team:${TINT[i]}" data-act="side" data-key="${i}" aria-pressed="${i===team}" class="${team===i?'picked':''}">
        ${picture(r,'pilot'+i)}<b>${t}</b>${team===i?icon('check'):''}</button>`).join('')}</div>`:
        `<div class="onlineExplain"><b>${duel?'Личная дуэль':'Собери свою команду'}</b><small>${duel?'Два игрока, без ботов.':'До пяти друзей в одной команде. Свободные места — боты; соперники — боты.'}<br>Дружеский матч без рейтинга.</small></div>`}
      ${(!online||!duel)?`<div class="picks"><label>Боты</label>${controls('difficulty',DIFFICULTIES.map((v,i)=>[i,v]),difficulty)}</div>`:''}
      <div class="picks"><label>До очков</label>${controls('limit',(duel?[5,10,15]:[15,25,40]).map(n=>[n,n]),target)}</div>
      ${online?`<div class="joinLine"><input id="joinRoom" maxlength="26" autocomplete="off" spellcheck="false" placeholder="Код комнаты" aria-label="Код игровой комнаты">${button('joinFriend','go','Войти')}</div>`:''}
    </div>
   </div>
   <footer class="actionBar"><div class="kit">${picture(r,'gun-'+s.profile.primary+'-'+s.profile.skins[s.profile.primary])}<span><small>ЭКИПИРОВКА</small><b>${GEAR[s.profile.primary].name} + ${s.profile.primary===3?'Пульсар':'Искра'}</b></span>${iconButton('loadout','arsenal','Сменить бластер')}</div>${cta(online?'createFriend':'start',online?'СОЗДАТЬ КОМНАТУ':'В БОЙ')}</footer>
  </div></section>`;
}
export function lobby(s){
  const p=s.lobby||{},room=p.packet,failed=!!p.error;
  const title=room?.mode==='party'?'Лобби 5 × 5':'Лобби 1 × 1';
  const players=room?.players||[];
  const canLaunch=room?.host&&(room.mode==='party'||players.length===2);
  return `<section class="layer dim screen"><div class="safezone shell">
    ${heading(title,'cancelFriend',`<span class="tag">${room?'ДРУЖЕСКИЙ МАТЧ':'ОНЛАЙН'}</span>`)}
    <div class="selection lobbyGrid">
      <article class="mapview">${picture(s.renderer,'map')}<div><small>${icon('map')} АРЕНА 01</small><h2>Неоновый терминал</h2>
      <span>${room?`${players.length} / ${room.capacity} · До ${room.limit} очков`:'Ждём подключения'}</span></div></article>
      <article class="matchConfig onlineLobby">
        ${failed?`<div class="onlineExplain"><b>Не удалось подключиться</b><small>${safe(p.error)}</small></div>`:!room?`<div class="onlineExplain"><b>${safe(p.message||'Подключение…')}</b><small>Сервер может просыпаться около минуты.</small></div>`:`
          <div class="roster">${Array.from({length:room.capacity},(_,i)=>`<div class="rosterSlot ${players[i]?'joined':''}"><span>${players[i]?'●':'+'}</span><b>${players[i]?safe(players[i].name):'Свободно'}</b><small>${i===0?'ХОЗЯИН':players[i]?'ГОТОВ':'ДРУГ'}</small></div>`).join('')}</div>
          <div class="inviteLine"><input readonly value="${safe(inviteLink(room.code))}" aria-label="Ссылка на комнату" id="inviteText">${button('copyInvite','check',p.copied?'Скопировано':'Копировать')}</div>
          <div class="inviteActions">${button('shareInvite','go','Поделиться')}${button('friends','user','Пригласить друзей')}</div>`}
      </article>
    </div>
    <footer class="actionBar"><small class="lobbyStatus">${failed?'Проверь соединение и открой игру через Telegram.':room?.host?(canLaunch?'Всё готово. Начинай матч.':'Пригласи второго игрока.'):room?'Ждём, пока хозяин начнёт матч.':safe(p.message||'')}</small>
      ${canLaunch?cta('launchFriend','В БОЙ'):failed?cta('cancelFriend','НАЗАД'):button('cancelFriend','exit','Выйти из лобби','trainNow')}</footer>
  </div></section>`;
}

export function equipment(s){
  const {renderer:r,profile:p,inspect:id,skin}=s,g=GEAR[id];
  const bag=s.screen==='bag',lvl=level(p),selected=bag?p.skins[id]===skin:p.primary===id;
  const locked=bag&&lvl<COATS[skin].level;
  const rows=[['Импульс',g.damage,g.damage/74],['Темп',Math.round(60/g.delay)+'/мин',.071/g.delay],['Точность',Math.round(100-1190*g.spread)+'%',1-12*g.spread],['Запас',g.capacity+' / '+g.reserve,g.capacity/40],['Перезарядка',String(g.load).replace('.',',')+' с',.955/g.load]];
  return `<section class="layer screen equipment">
    <div data-spin class="spin"></div>
    <div class="safezone shell">
     ${heading(bag?'Инвентарь':'Арсенал',s.gearBack,button(bag?'gear':'bag',bag?'arsenal':'bag',bag?'Арсенал':'Инвентарь','tabLink'))}
     <div class="gearArea">
       <div class="gearCaption"><b>${g.tag}</b><small>${icon('rotate')} Вращение</small></div>
       <div class="spec">
        <small class="indexline"><i></i>${g.class}</small>
        <h2>${g.name}</h2>
        ${bag?`<div class="coats">${COATS.map((x,i)=>`<button data-act="skin" data-key="${i}" class="coat ${i===skin?'selected':''}"><i style="--body:${x.body};--mark:${x.mark||g.accent}"></i><span>${x.name}</span>${x.level>lvl?`<small>${icon('lock')} ${x.level}</small>`:i===p.skins[id]?icon('check'):''}</button>`).join('')}</div>`:
        `<div class="specbars">${rows.map(([title,val,v])=>`<div><label>${title}</label><b>${val}</b><i style="--value:${100*v}%"></i></div>`).join('')}</div>`}
        ${locked?button('profile','lock','С уровня '+COATS[skin].level,'muted-action'):selected?button('equipped','check','Экипировано','equipped','disabled'):cta('equip',bag?'ПРИМЕНИТЬ':'ВЫБРАТЬ')}
       </div>
     </div>
     <footer class="gunlist">${GEAR.map((a,i)=>`<button class="gunitem ${id===i?'selected':''}" data-act="inspect" data-key="${i}">
       ${picture(r,'gun-'+i+'-'+p.skins[i])}<b>${a.name}</b>${p.primary===i?icon('check'):''}
     </button>`).join('')}</footer>
    </div></section>`;
}

export function profile(s){
  const {user,profile:p,storage}=s;
  const items=[['Матчи',p.games],['Победы',p.wins],['Очки',p.points],['Лучшая серия',p.best]];
  return `<section class="layer dim screen"><div class="safezone shell">
    ${heading('Профиль','home','<small class="tag">'+(storage.persisted?'Локальная статистика':'Данные до закрытия')+'</small>')}
    <div class="playerView">
      <article class="playerData">
       <div class="pname">${avatar(user)}<div><h2>${safe(user.name)}</h2><small>${rank(p)} · Ур. ${level(p)}</small></div></div>
       <div class="xpLine"><div><b>Уровень ${level(p)}</b><span>${p.xp%300} / 300 XP</span></div><i><i style="width:${p.xp%300/3}%"></i></i></div>
       <div class="rating">${icon('rank')}<span>Рейтинг</span><b>${p.rating}</b></div>
       <div class="numbers">${items.map(([k,v])=>`<div><b>${v}</b><small>${k}</small></div>`).join('')}</div>
      </article>
      <article class="records"><h3>История матчей</h3>
      <div class="scroller">${p.history.length?p.history.map(m=>`<div class="history">
       <div><b class="${m.draw?'tie':m.win?'won':'lost'}">${m.draw?'Ничья':m.win?'Победа':'Поражение'}</b><small>${new Date(+m.at).toLocaleDateString('ru-RU')} · ${safe(TEAM[m.team]||'')}</small></div>
       <strong>${safe(m.scores[m.team])} : ${safe(m.scores[1-m.team])}</strong>
       <span>${safe(m.points)} / ${safe(m.falls)} / ${safe(m.help)}</span>
       </div>`).join(''):`<div class="empty">${icon('podium')}<b>Матчей пока нет</b>${button('choose','play','Сыграть 5×5','trainNow')}</div>`}</div></article>
    </div></div></section>`;
}
const range=(name,label,val,min,max,step)=>`<label class="range"><span>${label}</span><input type="range" aria-label="${label}" data-setting="${name}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${Math.round(val*100)}%</output></label>`;
const toggle=(cfg,name,label)=>`<button data-act="toggle" class="toggle" data-key="${name}" aria-pressed="${cfg[name]}"><span>${label}</span><i></i></button>`;
export function settings(s){
  const cfg=s.profile.settings,tab=s.pref;
  const content=[
    `<div class="formline"><b>Графика</b>${controls('quality',[['auto','Авто'],['0','Низкая'],['1','Средняя'],['2','Высокая']],cfg.quality)}</div>
     <div class="formline"><b>Лимит кадров</b>${controls('fps',[[30,'30'],[60,'60'],...(s.fast?[[120,'120']]:[])],Math.min(cfg.fps,s.fast?120:60))}</div>
     ${toggle(cfg,'showfps','Счётчик FPS')}
     <div class="device">${icon('level')}<span>В режиме «Авто» разрешение и детализация зависят от времени кадра.</span></div>`,
    `${range('sensitivity','Чувствительность обзора',cfg.sensitivity,.25,2.5,.05)}
     ${range('aimSensitivity','Чувствительность прицела',cfg.aimSensitivity,.1,2.5,.01)}
     ${s.touch?`<div class="formline gyroLine"><b>Гироскоп</b>${controls('gyroMode',[['off','Выкл.'],['ads','При прицеле'],['always','Всегда']],cfg.gyroMode)}</div>
       ${cfg.gyroMode!=='off'?range('gyroSensitivity','Чувствительность гироскопа',cfg.gyroSensitivity,.1,2.5,.05)+toggle(cfg,'gyroInvertX','Инверсия гироскопа по горизонтали')+toggle(cfg,'gyroInvertY','Инверсия гироскопа по вертикали')+`<div class="gyroInfo"><span id="gyroStatus" role="status">${({ready:'Включится в матче',unavailable:'Датчик недоступен',starting:'Подключение…',active:'Датчик подключён',permission:'Нужно разрешить доступ',denied:'Доступ к движению запрещён'})[s.gyroStatus]||''}</span>${button('gyroPermission','phone','Разрешить датчик','wideLink',['permission','denied'].includes(s.gyroStatus)?'':'hidden')}</div>`:''}`:''}

     ${toggle(cfg,'autoFire','Автострельба по цели')}
     ${s.touch?toggle(cfg,'leftFire','Кнопка огня слева')+toggle(cfg,'floatingStick','Плавающий джойстик'):''}
     ${s.touch?button('layout','phone','Расположение кнопок','wideLink'):`<div class="keys"><span>WASD · движение &nbsp; Пробел · прыжок &nbsp; C · присесть &nbsp; R · зарядка</span><span>ЛКМ · огонь &nbsp; ПКМ · прицел &nbsp; Q · смена &nbsp; Tab · счёт &nbsp; Esc · пауза</span></div>`}`,
    `${toggle(cfg,'music','Музыка меню')}${toggle(cfg,'sfx','Звуки матча')}${toggle(cfg,'vibration','Вибрация')}
     <div class="device">${icon('waves')}<span>Звук и вибрация зависят от настроек устройства.</span></div>`
  ][tab];
  return `<section class="layer dim screen"><div class="safezone shell">
    ${heading('Настройки',s.settingsBack)}
    <div class="settingsGrid"><aside>${['Изображение','Управление','Звук'].map((t,i)=>button('pref',['level','target','waves'][i],t,i===tab?'chosen':'',`data-key="${i}"`)).join('')}</aside>
     <div class="prefBody scroller${tab===1?' controlsPrefs':''}">${content}</div></div>
  </div></section>`;
}
export function layout(s){
  const cfg=s.draft;
  return `<section class="layer screen edit"><div class="pads safezone isTouch" id="arrange">${controlsMarkup()}</div>
   <div class="layoutOptions">
    <div><span>Выбери или перетащи кнопку</span>${button('resetLayout','refresh','Сбросить','reset')}${iconButton('cancelLayout','close','Отмена')}${button('applyLayout','check','Готово','done')}</div>
    <div class="padSizeRow"><select id="layoutPad" aria-label="Выбрать кнопку">
      ${ACTIONS.map(([id,,,,,label])=>`<option value="${id}"${id===s.selectedPad?' selected':''}>${label}</option>`).join('')}
    </select>${range('padSize','Размер кнопки',padScale(cfg,s.selectedPad),PAD_SIZE_MIN,PAD_SIZE_MAX,.01)}</div>
    ${range('opacity','Видимость всех',cfg.opacity,.24,1,.02)}
   </div></section>`;
}
export function pause(s){
  const g=s.game;
  return `<section class="layer dim screen centered"><article class="pauseCard">
   <h2>${g.online?'Меню матча':'Пауза'}</h2><div class="pausedMode">${g.practice?'Тренировка':g.duel?'Дуэль · 1×1':'Командный бой · 5×5'}${g.online?' · матч продолжается':''}</div>
   ${cta('resume','ПРОДОЛЖИТЬ')}
   <div>${button('board','podium','Таблица')}${button('settings','gear','Настройки')}</div>
   ${button(g.practice?'endRange':'confirmExit','exit',g.practice?'Завершить тренировку':'Покинуть матч','flatDanger')}
  </article></section>`;
}
export function confirmExit(){
  return `<section class="layer dim screen centered"><article class="pauseCard">
   <h2>Покинуть матч?</h2><p>Результат этого боя не сохранится.</p>
   ${cta('resume','ПРОДОЛЖИТЬ')}${button('abandon','exit','Выйти в меню','flatDanger')}
  </article></section>`;
}
function scores(g){
  const team=t=>g.actors.filter(a=>a.team===t).sort((a,b)=>b.score-a.score||a.falls-b.falls||b.helps-a.helps);
  return `<div class="teamsTable">${[0,1].map(t=>`<article style="--team:${TINT[t]}">
    <div class="teamTitle"><strong>${TEAM[t]}</strong><span>${g.scores[t]}</span></div>
    <div class="row cols"><span>Игрок</span><b>Очки</b><b>Выбыл</b><b>Помощь</b></div>
    ${team(t).map(a=>`<div class="row ${a===g.player?'me':''}"><span>${safe(a.name)}${a===g.player?' <small>ТЫ</small>':''}</span><b>${a.score}</b><b>${a.falls}</b><b>${a.helps}</b></div>`).join('')}
  </article>`).join('')}</div>`;
}
export function board(s){
  const g=s.game;
  return `<section class="layer dim screen"><div class="safezone shell">
    ${heading('Таблица матча','resume','<b class="timerbadge">'+timeText(Math.ceil(g.remaining))+'</b>')}${scores(g)}
    <footer class="actionBar">${cta('resume','ПРОДОЛЖИТЬ')}</footer></div></section>`;
}
export function result(s){
  const g=s.game,p=g.player,w=g.winner,award=s.award;
  const message=g.practice?'Тренировка':w===-1?'Ничья':w===p.team?'Победа':'Поражение';
  const shots=p.shots?Math.round(100*p.hits/p.shots):0;
  const metrics=[['Время',timeText(g.t)],['Цели',p.score],['Точность',shots+'%'],['Импульсы',p.shots]];
  return `<section class="layer screen results">
   <div class="safezone shell">
    <div class="outcome ${w===p.team?'victory':''}"><h1>${message}</h1>
      ${award?`<div><span>+${award.xp} XP</span><small>Рейтинг ${award.change>=0?'+':''}${award.change}</small>${award.newLevel?'<b>Новый уровень</b>':''}${award.saved?'':'<b>Сохранение недоступно</b>'}</div>`:''}
    </div>
    <div class="finishStats">${g.practice?`<div class="rangeStats">${metrics.map(([l,v])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`:scores(g)}</div>
    <footer class="actionBar">${button('abandon','back','В меню','trainNow')}${cta('replay',g.online?'НОВАЯ КОМНАТА':'ЕЩЁ МАТЧ')}</footer>
   </div></section>`;
}
