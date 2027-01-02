"""Real WebKit friend UI flow with mocked HTTP responses (backend tested separately)."""
import os
import base64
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
window.requests=[];window.joined=null;window.enabled=false;window.peerStatus='lobby';
const peer={code:'SF'+'A'.repeat(20),name:'<img src=x onerror=alert(1)>',username:'bravo_2',photo_url:'https://t.me.evil.test/i/userpic/320/fake.jpg'};
const goodPeer={code:'SF'+'D'.repeat(20),name:'Тест',username:'photo_test',photo_url:'https://t.me/i/userpic/320/Example123.jpg'};
const result=()=>enabled?{registered:true,me:{code:'SF'+'C'.repeat(20)},
  friends:[{...peer,status:peerStatus},{...goodPeer,status:'online'}],incoming:[{...goodPeer,name:'Лина',request:'SR'+'D'.repeat(20)}],outgoing:[],
  invites:[{...goodPeer,invite:'SI'+'E'.repeat(20),mode:'party',members:1,capacity:5}]}:{registered:false,friends:[],incoming:[],outgoing:[],invites:[]};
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
        photo_requests=[]
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGPMmPGeARtgwio6aCUAhWoB/zoghH0AAAAASUVORK5CYII=')
        def route(r):
            photo_requests.append(r.request.url)
            if r.request.url=='https://t.me/i/userpic/320/Example123.jpg':
                r.fulfill(status=200,content_type='image/png',body=png)
            else:r.abort()
        page.route('https://**/*',route)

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
        assert page.locator('.saFriendsOverlay img').count()==0
        page.get_by_role('button',name='Принять',exact=True).tap()
        page.wait_for_function("requests.some(r=>r.action==='accept')")
        page.get_by_role('button',name='Друзья',exact=True).last.tap()
        if os.environ.get('STRIKE_FRIENDS_SHOTS'):
            shots=Path(os.environ['STRIKE_FRIENDS_SHOTS']);shots.mkdir(parents=True,exist_ok=True);page.screenshot(path=shots/'friends-landscape.png')
        page.locator('.saFriendsOverlay img').wait_for()
        page.wait_for_function("document.querySelector('.saFriendsOverlay img')?.naturalWidth===8")
        assert page.locator('.saFriendsOverlay img').count()==1
        assert page.locator('.saFriendsOverlay img').get_attribute('referrerpolicy')=='no-referrer'
        page.evaluate("peerStatus='playing'")
        page.wait_for_function("document.querySelector('.saState-playing')",timeout=12000)
        page.evaluate("peerStatus='lobby'")
        page.wait_for_function("document.querySelector('.saState-lobby')",timeout=12000)
        page.get_by_role('button',name='Позвать',exact=True).first.tap()
        page.get_by_text('Приглашение отправлено в игре.').wait_for()
        assert page.evaluate("requests.some(r=>r.action==='invite'&&r.room==='SA'+'B'.repeat(24))")
        assert all(u=='https://t.me/i/userpic/320/Example123.jpg' for u in photo_requests),photo_requests
        assert photo_requests
        assert page.locator('.saFriendsOverlay').get_by_text('<img src=x onerror=alert(1)>',exact=False).count()>0
        page.set_viewport_size({'width':390,'height':844})
        box=page.locator('.saFriendsPanel').bounding_box();assert box['x']>=0 and box['x']+box['width']<=391 and box['y']>=0
        page.get_by_role('button',name='Приглашения',exact=True).tap()
        assert page.locator('.saFriendsOverlay img').count()==0
        page.get_by_role('button',name='Войти',exact=True).tap()
        page.wait_for_function("joined==='SA'+'B'.repeat(24)")
        assert page.locator('.saFriendsOverlay').count()==0
        assert not errors,errors
        print("PASS friends WebKit opt-in, avatar loaded only for accepted friend, live polling, exact username, request, invite, safe UI and responsive panel")
        browser.close()
