"""Native Mini App gyroscope fixture. No physical sensor or network is used."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
fixture="""
window.gyroStarts=0;window.gyroStops=0;window.gyroHandlers={};window.gyroTimer=null;
const gyro={x:0,y:0,z:0,start(opt,cb){gyroStarts++;if(gyroTimer)clearInterval(gyroTimer);gyroTimer=setInterval(()=>gyroHandlers.gyroscopeChanged?.(),20);cb(true)},stop(){gyroStops++;clearInterval(gyroTimer);gyroTimer=null}};
window.Telegram={WebApp:{Gyroscope:gyro,initDataUnsafe:{},safeAreaInset:{left:59,right:59,bottom:10,top:0},
contentSafeAreaInset:{left:0,right:0,bottom:0,top:0},isFullscreen:true,
ready(){},expand(){},disableVerticalSwipes(){},onEvent(n,fn){gyroHandlers[n]=fn},offEvent(n,fn){if(gyroHandlers[n]===fn)delete gyroHandlers[n]}}};
window.setGyro=(x,y)=>{gyro.x=x;gyro.y=y};
"""
with sync_playwright() as pw:
    browser=pw.webkit.launch(headless=True,executable_path=os.environ.get('STRIKE_WEBKIT'))
    page=browser.new_page(viewport={'width':932,'height':430},has_touch=True,is_mobile=True,device_scale_factor=1)
    page.add_init_script(fixture);errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('https://**/*',lambda r:r.abort())
    page.set_default_timeout(90000)
    def click(action,key=None):
        sel='[data-act="'+action+'"]'
        if key is not None: sel+='[data-key="'+str(key)+'"]'
        page.locator(sel).first.click()
    def wait_mode(mode):page.wait_for_function("document.body.dataset.mode==="+repr(mode))
    def yaw():return page.evaluate("window.inspection.s.game.player.yaw")
    def change_from(old):page.wait_for_function("old=>Math.abs(window.inspection.s.game.player.yaw-old)>.1",arg=old,timeout=30000)
    page.goto((root/'.lab/inspect.html').as_uri(),wait_until='domcontentloaded')
    page.wait_for_function("window.inspection && document.body.dataset.mode==='home'&&document.querySelector('#splash').hidden")
    assert page.evaluate('gyroStarts')==0
    click('settings');click('pref',1)
    assert page.locator('[data-act=gyroMode][data-key=off]').get_attribute('aria-pressed')=='true'
    click('gyroMode','always')
    page.locator('[data-setting=gyroSensitivity]').wait_for()
    shots=root/'.lab/gyro-v7';shots.mkdir(exist_ok=True)
    page.screenshot(path=shots/'settings.png')
    click('home');click('practice');wait_mode('run')
    assert page.evaluate('gyroStarts')==1
    old=yaw();page.evaluate('setGyro(1,0)');change_from(old);page.evaluate('setGyro(0,0)')
    click('pause');wait_mode('pause');assert page.evaluate('gyroStops')>=1
    click('settings');click('pref',1);click('gyroMode','ads')
    click('pause');wait_mode('pause');click('resume');wait_mode('run')
    assert page.evaluate('gyroStarts')==2
    # No ADS, no camera response. Wait real simulation ticks, not real time.
    page.evaluate('setGyro(1,0)');before=yaw()
    page.wait_for_timeout(400)
    assert abs(yaw()-before)<.04,(before,yaw())
    page.evaluate("""()=>{const b=document.querySelector('[data-pad=aim]'),r=b.getBoundingClientRect();b.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',pointerId:93,clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true,buttons:1}))}""")
    change_from(before)
    page.evaluate("""()=>{window.dispatchEvent(new PointerEvent('pointerup',{pointerType:'touch',pointerId:93,bubbles:true}));setGyro(0,0)}""")
    click('pause');assert page.evaluate('gyroStops')>=2
    assert not errors,errors
    print('PASS native gyro mock, actual settings, always, ADS-only, camera movement, pause cleanup, no errors')
    browser.close()
