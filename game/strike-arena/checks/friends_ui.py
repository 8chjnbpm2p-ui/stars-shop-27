"""Real WebKit friend UI flow with mocked HTTP responses (backend tested separately)."""
import os
from pathlib import Path
import tempfile
import subprocess
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
browser_path=os.environ.get('STRIKE_WEBKIT')
code='SF'+'A'*20
room='SA'+'B'*24
with tempfile.TemporaryDirectory() as temp:
    here=Path(temp)
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'src/friends.js'),
                    '--bundle','--format=iife','--global-name=SAFriends',
                    '--outfile='+str(here/'friends.js')],check=True,capture_output=True)
    js=(here/'friends.js').read_text()
    fixture="""<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width">
<body style="background:#13202c;--tg-top:44px;--tg-left:32px;--tg-right:24px;--tg-bottom:10px"><button data-act="friends" onclick="friends.open()">Друзья</button>
<script>"""+js+"""</script>
<script>
window.requests=[];window.joined=null;window.enabled=false;
const peer={code:'SF'+'A'.repeat(20),name:'<img src=x onerror=alert(1)>',username:'bravo_2'};
const result=()=>enabled?{registered:true,me:{code:'SF'+'C'.repeat(20)},
  friends:[{...peer,status:'lobby'}],incoming:[{...peer,name:'Лина',request:'SR'+'D'.repeat(20)}],outgoing:[],
  invites:[{...peer,invite:'SI'+'E'.repeat(20),mode:'party',members:1,capacity:5}]}:{registered:false,friends:[],incoming:[],outgoing:[],invites:[]};
window.fetchMock=async(url,opt)=>{const a=JSON.parse(opt.body);requests.push(a);if(a.action==='enable')enabled=true;
  const r=result();
  if(a.action==='invite')r.message='Приглашение отправлено в игре.';
  if(a.action==='invite-accept')r.join={code:'SA'+'B'.repeat(24)};
  return {ok:true,json:async()=>r};
};
window.friends=new SAFriends.Friends({api:{initData:'user=%7B%22id%22%3A1%7D&hash=signed&auth_date=1'},
  fetcher:fetchMock,getRoom:()=> 'SA'+'B'.repeat(24),status:()=> 'lobby',join:code=>{joined=code}});
friends.start();
</script></body>"""
    p=here/'panel.html';p.write_text(fixture)
    with sync_playwright() as pw:
        browser=pw.webkit.launch(executable_path=browser_path,headless=True) if browser_path else pw.webkit.launch(headless=True)
        page=browser.new_page(viewport={'width':932,'height':430},has_touch=True,is_mobile=True)
        errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(p.as_uri())
        page.locator('[data-act=friends]').tap()
        page.get_by_role('button',name='Включить друзей').tap()
        page.get_by_text('Твой игровой код:').wait_for()
        inp=page.get_by_role('textbox',name='Код или имя друга')
        inp.fill('@bravo_2')
        page.get_by_role('button',name='Добавить',exact=True).tap()
        page.wait_for_function("requests.some(r=>r.action==='request'&&r.target==='@bravo_2')")
        panel=page.locator('.saFriendsPanel').bounding_box();assert panel['y']>=44 and panel['x']>=32 and panel['x']+panel['width']<=908
        page.get_by_role('button',name='Заявки',exact=True).tap()
        page.get_by_role('button',name='Принять',exact=True).tap()
        page.wait_for_function("requests.some(r=>r.action==='accept')")
        page.get_by_role('button',name='Друзья',exact=True).last.tap()
        if os.environ.get('STRIKE_FRIENDS_SHOTS'):
            shots=Path(os.environ['STRIKE_FRIENDS_SHOTS']);shots.mkdir(parents=True,exist_ok=True);page.screenshot(path=shots/'friends-landscape.png')
        page.get_by_role('button',name='Позвать',exact=True).tap()
        page.get_by_text('Приглашение отправлено в игре.').wait_for()
        assert page.evaluate("requests.some(r=>r.action==='invite'&&r.room==='SA'+'B'.repeat(24))")
        assert page.locator('.saFriendsOverlay img').count()==0
        assert page.locator('.saFriendsOverlay').get_by_text('<img src=x onerror=alert(1)>',exact=False).count()>0
        page.set_viewport_size({'width':390,'height':844})
        box=page.locator('.saFriendsPanel').bounding_box();assert box['x']>=0 and box['x']+box['width']<=391 and box['y']>=0
        page.get_by_role('button',name='Приглашения',exact=True).tap()
        page.get_by_role('button',name='Войти',exact=True).tap()
        page.wait_for_function("joined==='SA'+'B'.repeat(24)")
        assert page.locator('.saFriendsOverlay').count()==0
        assert not errors,errors
        print("PASS friends WebKit opt-in, exact username, accepts request, sends room invite, rejects HTML injection, responsive panel, joins accepted invite")
        browser.close()
