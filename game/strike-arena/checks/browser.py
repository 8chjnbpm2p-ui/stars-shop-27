"""Black-box tests of the offline HTML. Install Playwright and its browsers separately."""
import argparse
from pathlib import Path
import os
import statistics
import time
from playwright.sync_api import sync_playwright

HTML = Path(__file__).resolve().parents[1] / 'dist' / 'Strike-Arena.html'
KEY = 'strike-arena:v1:guest'
# Mock only the insets and lifecycle. No real credentials, payments or requests.
INSETS = """
window.Telegram={WebApp:{initDataUnsafe:{},safeAreaInset:{left:59,right:59,bottom:21,top:0},
contentSafeAreaInset:{left:0,right:0,bottom:0,top:0},isFullscreen:true,
ready(){},expand(){},onEvent(){},disableVerticalSwipes(){}}};
"""
PROBE = """
window.paints=[];
const proto=WebGL2RenderingContext.prototype,clear=proto.clear;
proto.clear=function(mask){
 if ((mask & this.COLOR_BUFFER_BIT) && document.body?.dataset.mode==='run')
   paints.push([performance.now(),this.drawingBufferWidth,this.drawingBufferHeight]);
 return clear.apply(this,arguments)
}
"""


def wait(w, name, timeout=120_000):
    w.wait_for_selector('body[data-mode="'+name+'"]', state='attached', timeout=timeout)


def tap(w, action, key=None, touch=True):
    sel='[data-act="'+action+'"]'
    if key is not None:
        sel+='[data-key="'+str(key)+'"]'
    b=w.locator(sel).first
    (b.tap if touch else b.click)(timeout=50_000)


def record(w):
    return w.evaluate('k=>JSON.parse(localStorage.getItem(k))', KEY)


def screenshot(w, path, name):
    if path:
        path.mkdir(exist_ok=True, parents=True)
        w.screenshot(path=str(path/(name+'.png')), scale='css', animations='disabled', timeout=100_000)


def load(w):
    w.goto(HTML.as_uri(), wait_until='domcontentloaded')
    w.wait_for_function("document.body.dataset.mode==='home'&&document.querySelector('#splash').hidden")
    assert not w.evaluate("!!window.inspection")
    print("menu ms", round(w.evaluate("performance.getEntriesByName('strike-menu')[0].startTime")),
          "viewport", w.evaluate("[innerWidth,innerHeight,devicePixelRatio]"), flush=True)


def report(w):
    frames=w.evaluate("paints")
    assert len(frames)>1
    start=frames[0][0]
    t=(frames[-1][0]-start)/1000
    gaps=[b[0]-a[0] for a,b in zip(frames,frames[1:])]
    sizes=list(dict.fromkeys(tuple(x[1:]) for x in frames))
    print("run", len(frames),"submitted frames", round(t,2),"s",
          round((len(frames)-1)/t,2),"fps", round(statistics.median(gaps),1),
          "median ms", "buffers", sizes, flush=True)


def match(w, folder):
    screenshot(w,folder,'home')
    tap(w,'choose')
    tap(w,'side',1)
    tap(w,'difficulty',2)
    tap(w,'limit',15)
    screenshot(w,folder,'teams')
    tap(w,'start')
    wait(w,'run')
    assert w.locator('#goal').text_content()=='ДО 15'
    print('start', flush=True)
    # Active participant through real touch and keyboard input. No mocked clock.
    w.keyboard.down('w')
    w.keyboard.down('Enter')
    w.wait_for_function('Number(document.querySelector("#rounds").textContent)<24')
    w.wait_for_function("document.getElementById('timer').textContent<='02:57'")
    w.keyboard.up('Enter')
    w.keyboard.up('w')
    screenshot(w,folder,'match')
    tap(w,'board')
    wait(w,'board')
    assert w.locator('.row:not(.cols)').count()==10
    assert w.locator('.teamsTable article').nth(1).locator('.me').count()==1
    tap(w,'resume')
    wait(w,'run')
    t=time.monotonic()
    while w.evaluate('document.body.dataset.mode')=='run' and time.monotonic()-t<850:
        print("live",w.evaluate('[blue.textContent,red.textContent,timer.textContent,paints.length]'),flush=True)
        w.evaluate('window.until=performance.now()+12000')
        w.wait_for_function("document.body.dataset.mode!=='run' || performance.now()>window.until",
                            timeout=120_000)
    wait(w,'result',timeout=10000)
    report(w)
    screenshot(w,folder,'result')
    saved=record(w)
    print('saved', {k:saved[k] for k in ('games','rating','xp','history')},flush=True)
    assert saved['games']==1 and saved['xp']>0 and len(saved['history'])==1
    assert saved['history'][0]['team']==1 and max(saved['history'][0]['scores'])<=15
    assert w.locator('.row:not(.cols)').count()==10
    tap(w,'replay')
    wait(w,'run')
    tap(w,'pause')
    tap(w,'confirmExit')
    tap(w,'abandon')
    wait(w,'home')
    assert record(w)==saved
    w.reload()
    wait(w,'home')
    tap(w,'profile')
    assert record(w)==saved and w.locator('.history').count()==1
    screenshot(w,folder,'profile')
    tap(w,'home')
    tap(w,'practice')
    wait(w,'run')
    tap(w,'pause')
    tap(w,'endRange')
    wait(w,'result')
    assert record(w)==saved
    tap(w,'abandon')
    wait(w,'home')


def setup(browser, case, dpr, folder=None, name='chromium'):
    mobile=case!='desktop'
    context=browser.new_context(viewport={'width':932,'height':430} if mobile else {'width':1366,'height':768},
                                device_scale_factor=dpr, has_touch=mobile, is_mobile=mobile,
                                locale='ru-RU', service_workers='block', offline=name=='chromium')
    # WebKit offline mode also blocks file://. Deny HTTP and HTTPS at the routing layer.
    context.route('http://**/*',lambda route:route.abort())
    context.route('https://**/*',lambda route:route.abort())
    w=context.new_page()
    if mobile:
        w.add_init_script(INSETS+MOCK_HOST if case=='host' else INSETS)
    w.add_init_script(PROBE)
    w.set_default_timeout(120_000)
    errors=[]
    def failure(text):
        print('ERROR',str(text)[:500],flush=True)
        errors.append(str(text))
    w.on('pageerror',failure)
    w.on('console',lambda m:failure(m.text) if m.type=='error' else None)
    w.on('request',lambda r:failure('network '+r.url[:100]) if r.url.startswith(('http:', 'https:')) else None)
    try:
        load(w)
        cases={'match':match,'controls':controls,'customization':customization,'desktop':desktop,'timing':timing,'host':host}
        cases[case](w,folder)
        assert not errors, errors
        print("PASS",case,name,browser.version,'no console errors or network requests',flush=True)
    except Exception:
        screenshot(w,folder,'failure')
        raise
    finally:
        context.close()


def timing(w, folder):
    tap(w,'choose')
    tap(w,'limit',15)
    tap(w,'start')
    wait(w,'run')
    w.wait_for_function("paints.length>=6 && paints.at(-1)[0]-paints[0][0]>=15000")
    report(w)
    tap(w,'pause')
    wait(w,'pause')


def center(w,key,index):
    b=w.locator('[data-pad="'+key+'"]').bounding_box()
    return dict(x=round(b['x']+b['width']/2),y=round(b['y']+b['height']/2),id=index)


def held(w):
    return set(w.locator('.action.held').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.pad)'))


def radar(w):
    # Read the marker drawn by the actual minimap. No simulation hooks.
    return w.evaluate("""()=>{
      const px=document.getElementById('map').getContext('2d').getImageData(0,0,256,256).data;
      let x=0,y=0,n=0;
      for(let i=0;i<px.length;i+=4){
        if(px[i]>207 && px[i+1]>235 && px[i+2]<135 && px[i+3]>232){
          x+=((i/4)%256);y+=Math.floor(i/1024);n++;
        }
      }
      return [x/(n||1),y/(n||1),n]
    }""")


def controls(w,folder):
    # The inventory and arsenal share the same button position. A synthetic
    # WebKit mouse click must not navigate straight back after the touch.
    tap(w,'gear')
    tap(w,'bag')
    w.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
    assert w.evaluate('document.body.dataset.mode')=='bag'
    tap(w,'gear')
    wait(w,'gear')
    tap(w,'home')
    tap(w,'settings')
    tap(w,'quality',0)
    tap(w,'fps',30)
    tap(w,'toggle','showfps')
    tap(w,'pref',1)
    if w.locator('[data-act="toggle"][data-key="autoFire"]').get_attribute('aria-pressed')=='true':
        tap(w,'toggle','autoFire')
    tap(w,'layout')
    chromium=w.context.browser.browser_type.name=='chromium'
    # Chromium exposes real multi-contact dispatch. Playwright WebKit can tap,
    # but exposes no multi-touch protocol. Exercise its independent pointer paths.
    if chromium:
        dev=w.context.new_cdp_session(w)
        def touch(kind,*points):
            dev.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':list(points)})
    else:
        w.add_init_script("""{
          window.contacts=new Map();
          window.updateTouch=([kind,points])=>{
            if(!points.length)points=[...contacts.values()].map(c=>c.pt);
            for(const pt of points){
              let prev=contacts.get(pt.id);
              const target=prev?.target||document.elementFromPoint(pt.x,pt.y);
              const action=kind==='Cancel'?'pointercancel':kind==='End'?'pointerup':prev?'pointermove':'pointerdown';
              target.dispatchEvent(new PointerEvent(action,{bubbles:true,pointerId:pt.id,pointerType:'touch',
                cancelable:true,clientX:pt.x,clientY:pt.y,buttons:kind==='Cancel'||kind==='End'?0:1}));
              if(kind==='End'||kind==='Cancel')contacts.delete(pt.id);
              else contacts.set(pt.id,{target,pt});
            }
          }
        }""")
        def touch(kind,*points):
            w.evaluate("p=>updateTouch(p)",[kind,list(points)])
    if chromium:
        drag=center(w,'jump',11)
        touch('Start',drag)
        touch('Move',{**drag,'x':drag['x']-26,'y':drag['y']-7})
        touch('End')
        assert abs(center(w,'jump',11)['x']-drag['x']+26)<3
    tap(w,'applyLayout')
    tap(w,'home')
    wait(w,'home')
    saved=record(w)['settings']
    assert saved['fps']==30 and saved['quality']=='0' and saved['showfps'] and not saved['autoFire']
    assert not chromium or 'jump' in saved['positions']
    w.reload()
    wait(w,'home')
    assert saved==record(w)['settings']
    tap(w,'practice')
    wait(w,'run')
    assert w.evaluate("document.elementFromPoint(513,168).id==='pads'")
    assert w.locator('.action:visible').count()==8
    for b in w.locator('button:visible').all():
        rect=b.bounding_box()
        assert rect['x']>=58 and rect['y']>=-1 and rect['x']+rect['width']<=874 and rect['y']+rect['height']<=410, rect
    stick,fire,jump=[center(w,k,i+1) for i,k in enumerate(['stick','fire','jump'])]
    look=dict(x=513,y=168,id=4)
    before=radar(w)
    assert before[-1]>8
    touch('Start',stick)
    touch('Start',stick,fire)
    touch('Start',stick,fire,look)
    advanced={**stick,'y':stick['y']-39}
    turned={**look,'x':look['x']+110,'y':look['y']+4}
    touch('Move',advanced,fire,turned)
    touch('Start',advanced,fire,turned,jump)
    assert held(w)=={'stick','fire','jump'}, held(w)
    w.wait_for_function("Number(document.getElementById('rounds').textContent)<=20")
    w.wait_for_function("document.getElementById('timer').textContent>='00:01'")
    # Wait for a radar refresh after the gesture, regardless of how long
    # menu, storage and screenshot actions took on this particular host.
    until=time.monotonic()+25
    after=radar(w)
    while after[1]>before[1]-6 and time.monotonic()<until:
        w.evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))')
        after=radar(w)
    print('markers',before,after,'ammo',w.locator('#rounds').text_content(),
          'pressed',held(w), 'CDP' if chromium else 'PointerEvent',flush=True)
    assert after[0]>before[0]+2 and after[1]<before[1]-3
    screenshot(w,folder,'multi')
    touch('End')
    assert not held(w)
    leftfire=center(w,'leftfire',15)
    touch('Start',leftfire)
    assert held(w)=={'leftfire'}
    touch('Cancel')
    assert not held(w)
    touch('Start',stick)
    touch('Start',stick,fire)
    touch('Cancel')
    assert not held(w)
    duck=w.locator('[data-pad="duck"]')
    duck.tap()
    w.wait_for_selector('.duck.latched')
    duck.tap()
    w.wait_for_selector('.duck.latched',state='detached')
    aim=center(w,'aim',23)
    touch('Start',aim)
    w.wait_for_selector('.aim.latched')
    touch('End')
    w.wait_for_selector('.aim.latched',state='detached')
    touch('Start',aim)
    w.wait_for_selector('.aim.latched')
    touch('Cancel')
    w.wait_for_selector('.aim.latched',state='detached')
    w.locator('[data-pad="reload"]').tap()
    w.wait_for_function("Number(document.getElementById('rounds').textContent)===24")
    w.locator('[data-pad="swap"]').tap()
    w.wait_for_function("document.getElementById('tool').textContent==='Искра'")
    report(w)
    w.set_viewport_size({'width':430,'height':932})
    wait(w,'pause')
    assert w.locator('.mobileTurn').is_visible()
    w.set_viewport_size({'width':932,'height':430})
    w.locator('.mobileTurn').wait_for(state='hidden')
    tap(w,'resume')
    wait(w,'run')
    w.evaluate("window.dispatchEvent(new Event('blur'))")
    wait(w,'pause')
    tap(w,'endRange')
    wait(w,'result')
    tap(w,'replay')
    wait(w,'run')
    tap(w,'pause')
    tap(w,'endRange')
    tap(w,'abandon')
    wait(w,'home')
    assert saved==record(w)['settings'] and record(w)['games']==0



def customization(w,folder):
    tap(w,'settings')
    tap(w,'quality',0)
    tap(w,'fps',30)
    tap(w,'pref',1)
    slider=lambda key:w.locator('[data-setting="'+key+'"]')
    slider('sensitivity').fill('1.35')
    slider('aimSensitivity').fill('0.78')
    auto=w.locator('[data-act="toggle"][data-key="autoFire"]')
    assert 'Автострельба' in auto.text_content()
    assert w.locator('[data-act="toggle"][data-key="assist"]').count()==0
    if auto.get_attribute('aria-pressed')=='true':
        tap(w,'toggle','autoFire')
    screenshot(w,folder,'sensitivity')
    tap(w,'layout')
    pad=lambda k:w.locator('[data-pad="'+k+'"]')
    sizes=lambda: w.locator('[data-pad]').evaluate_all('(nodes)=>Object.fromEntries(nodes.map(n=>[n.dataset.pad,parseFloat(n.style.width)]))')
    start=sizes()
    pad('fire').tap()
    assert w.locator('#layoutPad').input_value()=='fire'
    slider('padSize').fill('1.3')
    first=sizes()
    assert first['fire']>start['fire'] and all(first[k]==v for k,v in start.items() if k!='fire')
    pad('aim').tap()
    assert w.locator('#layoutPad').input_value()=='aim' and slider('padSize').input_value()=='1'
    slider('padSize').fill('0.82')
    second=sizes()
    assert second['aim']<first['aim'] and all(second[k]==v for k,v in first.items() if k!='aim')
    w.locator('#layoutPad').select_option('stick')
    slider('padSize').fill('1.16')
    final=sizes()
    assert final['stick']>second['stick'] and all(final[k]==v for k,v in second.items() if k!='stick')
    screenshot(w,folder,'individual_sizes')
    tap(w,'applyLayout')
    saved=record(w)['settings']
    assert saved['sizes']=={'fire':1.3,'aim':.82,'stick':1.16} and saved['scale']==1
    assert saved['sensitivity']==1.35 and saved['aimSensitivity']==.78 and not saved['autoFire']
    # Reset is preview-only until the Done button. Cancelling restores all settings.
    tap(w,'layout')
    tap(w,'resetLayout')
    assert sizes()==start
    tap(w,'cancelLayout')
    assert record(w)['settings']==saved
    tap(w,'home')
    w.reload()
    wait(w,'home')
    assert record(w)['settings']==saved
    tap(w,'practice')
    wait(w,'run')
    assert sizes()==final
    w.wait_for_function("document.getElementById('timer').textContent>='00:01'")
    assert w.locator('#rounds').text_content()=='24'
    tap(w,'pause')
    tap(w,'settings')
    tap(w,'pref',1)
    tap(w,'toggle','autoFire')
    assert record(w)['settings']['autoFire'] is True
    tap(w,'pause')
    tap(w,'resume')
    wait(w,'run')
    w.wait_for_function("Number(document.querySelector('#rounds').textContent)<24")
    screenshot(w,folder,'auto_fire')
    tap(w,'pause')
    tap(w,'settings')
    tap(w,'layout')
    tap(w,'resetLayout')
    tap(w,'applyLayout')
    reset=record(w)['settings']
    assert reset['sizes']=={} and reset['scale']==1 and reset['sensitivity']==1.35 and reset['aimSensitivity']==.78
    print("individual sizes persist; ADS and look independently saved; automatic fire verified off/on",flush=True)


def desktop(w,folder):
    click=lambda action:tap(w,action,touch=False)
    click('practice')
    wait(w,'run')
    assert w.locator('.action:visible').count()==0
    assert w.evaluate("document.elementFromPoint(684,388).id==='pads'")
    k=w.keyboard
    before=radar(w)
    k.down('w')
    k.press('Space')
    w.mouse.move(682,384)
    w.mouse.down()
    w.mouse.move(780,402,steps=3)
    w.wait_for_function("Number(document.getElementById('rounds').textContent)<21")
    w.mouse.up()
    # Measure movement after the last mouse delta. The browser can take
    # several frames to deliver a drag when GPU readbacks are expensive.
    w.evaluate("""()=>{
      window.practiceTime=()=>document.getElementById("timer").textContent.split(":")
        .reduce((a,b)=>60*a+Number(b),0);
      window.stopAt=practiceTime()+2;
    }""")
    w.wait_for_function("practiceTime()>=stopAt")
    k.up('w')
    after=radar(w)
    print('WASD', before,after,'locked',w.evaluate('!!document.pointerLockElement'),flush=True)
    assert before[1]>after[1]+4
    # Unlocked WebKit can supply only absolute coordinates. Under Chromium
    # pointer lock, reject synthetic jumps to (0,0) from the compositor.
    if w.evaluate('!!document.pointerLockElement'):
        assert after[0]>before[0]-6
    else:
        assert after[0]>before[0]+1.5
    k.down('c')
    w.wait_for_selector('.duck.latched',state='attached')
    k.up('c')
    k.press('r')
    w.wait_for_function("Number(document.getElementById('rounds').textContent)===24")
    k.press('q')
    w.wait_for_function("document.getElementById('tool').textContent==='Искра'")
    screenshot(w,folder,'desktop')
    k.press('Tab')
    wait(w,'board')
    k.press('Tab')
    wait(w,'run')
    k.press('Escape')
    wait(w,'pause')
    k.press('Escape')
    wait(w,'run')
    k.press('p')
    wait(w,'pause')
    click('endRange')
    wait(w,'result')
    click('abandon')
    wait(w,'home')


MOCK_HOST = """
const api=Telegram.WebApp;
window.hostEvents=[];
api.ready=()=>hostEvents.push('ready');
api.expand=()=>hostEvents.push('expand');
api.disableVerticalSwipes=()=>hostEvents.push('swipes');
api.BackButton={onClick(handler){window.backAction=handler}};
api.isFullscreen=false;api.isVersionAtLeast=()=>true;
api.requestFullscreen=()=>hostEvents.push('fullscreen');
// WebKit clears window.name when a file URL reloads. Only this test tab
// should retain the simulated host identity across reloads.
if(sessionStorage.getItem('strike-test-member')==='yes'){
  api.initDataUnsafe.user={id:185345,first_name:'Саша <A>',username:'guesttest'};
}
"""


def host(w,folder):
    assert w.evaluate("hostEvents.join(',')")=='ready,expand,swipes'
    assert w.locator('.profileButton b').text_content()=='Гость'
    tap(w,'next')
    assert record(w)['primary']==1
    guest=record(w)
    w.evaluate("sessionStorage.setItem('strike-test-member','yes')")
    w.reload()
    wait(w,'home')
    assert w.evaluate('Telegram.WebApp.initDataUnsafe.user?.id')==185345
    assert w.locator('.profileButton b').text_content()=='Саша <A>'
    assert w.locator('.profileButton a').count()==0
    assert w.locator('.nameplate h1').text_content()=='Пульсар'
    tap(w,'bag')
    tap(w,'skin',1)
    tap(w,'equip')
    tap(w,'gear')
    tap(w,'inspect',2)
    tap(w,'equip')
    tap(w,'home')
    own=w.evaluate("JSON.parse(localStorage.getItem('strike-arena:v1:tg-185345'))")
    assert own['primary']==2 and own['skins'][0]==1 and record(w)==guest
    assert w.evaluate("localStorage.length")==2
    tap(w,'profile')
    w.evaluate("backAction()")
    wait(w,'home')
    tap(w,'practice')
    wait(w,'run')
    assert w.evaluate("hostEvents.includes('fullscreen')")
    assert w.locator('#tool').text_content()=='Зенит'
    w.evaluate("backAction()")
    wait(w,'pause')
    tap(w,'settings')
    tap(w,'pref',2)
    tap(w,'toggle','music')
    tap(w,'toggle','vibration')
    tap(w,'pause')
    tap(w,'resume')
    wait(w,'run')
    if w.evaluate("""()=>{
      window.loss=document.getElementById('world').getContext('webgl2').getExtension('WEBGL_lose_context');
      return Boolean(window.loss)
    }"""):
        w.evaluate('loss.loseContext()')
        wait(w,'pause')
        w.locator('#splash').wait_for(state='visible')
        w.evaluate("loss.restoreContext()")
        w.locator('#splash').wait_for(state='hidden')
        tap(w,'resume')
        wait(w,'run')
        print('GPU reset and resume passed',flush=True)
    tap(w,'pause')
    tap(w,'endRange')
    tap(w,'abandon')
    w.evaluate("sessionStorage.removeItem('strike-test-member')")
    w.reload()
    wait(w,'home')
    assert w.locator('.profileButton b').text_content()=='Гость'
    assert w.locator('.nameplate h1').text_content()=='Вихрь'
    assert record(w)==guest


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--browser', choices=['chromium','webkit'],default='chromium')
    p.add_argument('--case', choices=['match','timing','desktop','controls','customization','host'],default='match')
    p.add_argument('--dpr',type=float,default=1)
    p.add_argument('--shots',type=Path)
    args=p.parse_args()
    with sync_playwright() as pw:
        options={'headless':True}
        path=os.environ.get('STRIKE_'+args.browser.upper())
        if path:
            options['executable_path']=path
        if args.browser=='chromium' and os.environ.get('STRIKE_SOFTWARE'):
            options['args']=['--no-zygote','--in-process-gpu','--use-gl=angle','--disable-gpu-compositing',
                             '--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader','--use-angle=swiftshader',
                             '--disable-dev-shm-usage','--disable-background-timer-throttling','--ignore-gpu-blocklist']
        b=getattr(pw,args.browser).launch(**options)
        try:
            setup(b,args.case,args.dpr,args.shots,args.browser)
        finally:
            b.close()


if __name__=='__main__':
    main()
