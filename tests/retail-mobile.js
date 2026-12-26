/* Browser regression suite for an isolated QA frame with a temporary DB only. */
async function retailMobile(frame, code, report) {
  const pause = ms => new Promise(done=>setTimeout(done,ms));
  const doc = () => frame.contentDocument;
  const one = s => doc().querySelector(s);
  const many = s => Array.from(doc().querySelectorAll(s));
  const assert = (v,what)=>{if(!v)throw new Error(what);};
  async function ready(selector, text="") {
    for(let i=0;i<130;i++){
      const el=one(selector);
      if(el && el.getClientRects().length && el.innerText.includes(text) && !el.disabled)return el;
      await pause(70);
    }
    throw new Error("Нет "+selector+" "+text+" "+(one(".r-toast:not([hidden])")?.innerText||""));
  }
  const click = async s=>{(await ready(s)).click();await pause(130);};
  function size(label) {
    const d=doc().documentElement;
    assert(d.scrollWidth<=d.clientWidth+1,label+" выходит за экран "+d.scrollWidth+"/"+d.clientWidth);
    for(const n of many(".s27 button,.s27 input,.s27 select,.s27 article,.s27 .r-card strong")){
      if(!n.getClientRects().length) continue;
      const b=n.getBoundingClientRect();
      assert(b.left>=-1&&b.right<=d.clientWidth+1&&n.scrollWidth<=n.clientWidth+2,label+" "+n.className);
    }
  }
  const modes=[["tg",["username"]],["pubg",["player_id"]],["ml",["user_id","zone_id"]],["gi",["uid","server"]],["rb",["region"]]];
  const select = async cat=>{
    await click("#navShop");
    await ready(".r-card","Stars");
    await click('.r-card[data-id="'+cat+'"]');
    if(cat==="tg"){
      await click("#shopTabPremium");
      assert(many("#shopPremiumCategory .products .primary-button").length===3,"Premium");
      await click("#shopTabNFT");await ready(".market-lot");
      assert(many(".market-lot").length===8,"Архив");
      await click(".market-lot");await ready("#marketGiftDialog[open]");
      await click("#marketSelf");await click("#marketRequest .market-button");
      await ready("#marketPreviewDraft","не отправлено");await click("#marketClose");
      await click("#shopTabStars");
      await ready("#shopStarsCategory .primary-button");
      assert(many("#shopStarsCategory .products .primary-button").length===4,"Stars");
    } else await ready(".r-packages");
    size("Каталог "+cat);
    await click(cat==="tg"?"#shopStarsCategory .primary-button":".r-packages button");
    await ready("#r-recipient");
  };
  assert(doc().querySelector(".r-badge")?.innerText.includes("Тест"),"Требуется тестовый режим");
  for(const [w,h] of [[320,568],[360,800],[390,844],[430,932]]){
    frame.width=w;frame.height=h;
    await click("#navShop");await ready(".r-card","Stars");
    const cards=many(".r-card");
    assert(cards.length===5 && cards[0].offsetTop===cards[1].offsetTop
           && cards[1].offsetTop<cards[2].offsetTop && cards[4].offsetTop>cards[3].offsetTop,"Сетка");
    assert(cards.every(c=>c.querySelector("img").naturalWidth>0),"Иллюстрации");
    size("Главная");
    for(const [cat,keys] of modes){
      await select(cat);
      assert(many("#r-recipient [name]").map(f=>f.name).join()===keys.join(),"Поля "+cat);
      size("Получатель "+cat);
      await click("#s27Store .r-back");
      await ready(cat==="tg"?"#shopTabStars":".r-packages");await click("#s27Store .r-back");await ready(".r-card");
    }
    await click("#navOrders");await ready("#s27Orders h1");size("Заказы");
    await click("#navSupport");await click(".amber-faq summary");size("Поддержка");
    await click("#navProfile");size("Профиль");
    await click(".amber-destination");await ready("#gameLibrary");
    assert(many(".game-library-card").length===2,"Игры");size("Игры");
    await click(".game-profile-back");await click(".amber-destination:last-child");await ready("#vpnPage");
    for (const section of many(".vpn-tabs button")){section.click();await pause(35);size("VPN");}
    await click("#vpnPage .back-button");
    report(w+" × "+h+" · 5 разделов, подарки, поля, меню, игры, VPN");
  }
  frame.width=360;frame.height=800;
  await select("gi");
  one("[name=uid]").value="123456789";one("select[name=server]").selectedIndex=1;
  await click("#r-recipient button");await ready("[data-r=pay]");
  assert(one("#s27Store").innerText.includes("Orion"),"Тестовый ник");size("Проверка");
  await click("[data-r=pay]");await ready("#s27Orders article","Ожидает подтверждения");
  const oid=one("#s27Orders article").dataset.order;
  report("Имитация оплаты XTR · проверено");
  await click("#navProfile");await click("[data-r=manager]");
  if(one("#r-login")){one("#r-login input").value=code;await click("#r-login button");}
  await ready(".r-wallet");size("Администратор");
  await click('[data-r=approve][data-id="'+oid+'"]');
  await ready(".r-wallet");
  await ready('#s27Profile [data-order="'+oid+'"]',"Выполнено");
  size("Прибыль");await click('[data-id=audit]');await ready(".r-audit");size("Журнал");
  await click("[data-r=logout]");await ready("#profilePage .amber-destination");
  await click("#navOrders");await ready('#s27Orders [data-order="'+oid+'"]',"Выполнено");
  report("Выдача, журнал, выход · проверено");
  for(const [cat,mode,end] of [["rb","timeout","Выполнено"],["ml","refund","Возвращено"]]){
    await select(cat);
    if(cat==="rb")one("#r-recipient select").selectedIndex=1;
    else {one("[name=user_id]").value="123456789";one("[name=zone_id]").value="1234";}
    await click("#r-recipient button");await ready("[data-r=pay]");await click("[data-r=pay]");
    await ready("#s27Orders article","Ожидает подтверждения");
    const key=one("#s27Orders article").dataset.order;
    await click("#navProfile");await click("[data-r=manager]");
    if(one("#r-login")){one("#r-login input").value=code;await click("#r-login button");}
    await ready("#r-mode");one("#r-mode").value=mode;
    one("#r-mode").dispatchEvent(new Event("change",{bubbles:true}));await pause(500);
    await click('[data-r=approve][data-id="'+key+'"]');
    await ready('#s27Profile [data-order="'+key+'"]',end);
    assert(!one("#s27Profile").innerText.includes("DEMO-NOT-VALID"),"Код в панели");
    await click("[data-r=logout]");await click("#navOrders");
    await ready('#s27Orders [data-order="'+key+'"]',end);
    if(cat==="rb"){
      await click('[data-r=reveal][data-id="'+key+'"]');await ready(".r-code","DEMO-NOT-VALID");
      await click('[data-r=hide]');assert(!one(".r-code"),"Скрытие кода");
    }
    report(cat+" · "+mode+" · "+end);
  }
  await click("#navProfile");await click("[data-r=manager]");
  if(one("#r-login")){one("#r-login input").value=code;await click("#r-login button");}
  await ready("#r-mode");one("#r-mode").value="empty";
  one("#r-mode").dispatchEvent(new Event("change",{bubbles:true}));
  await ready(".r-wallet strong","0,00");await click("[data-r=logout]");
  await click("#navShop");await click('.r-card[data-id="pubg"]');await ready(".r-packages");
  assert(many(".r-packages button").every(b=>b.disabled),"Пустой депозит");
  report("Баланс 0 · покупка заблокирована");
  await click("#navProfile");await click("[data-r=manager]");await ready("#r-login");
  one("#r-login input").value=code;await click("#r-login button");await ready("#r-mode");
  one("#r-mode").value="normal";one("#r-mode").dispatchEvent(new Event("change",{bubbles:true}));
  await pause(600);await click("[data-r=logout]");await click("#navShop");
}
