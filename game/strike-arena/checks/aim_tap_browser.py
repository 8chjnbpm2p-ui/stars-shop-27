"""WebKit gameplay regression: manual ADS/reload and quick pistol taps.
Usage: STRIKE_WEBKIT=/path/to/pw_run.sh python checks/aim_tap_browser.py [--html FILE]
"""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
import browser as b

def exercise(w, folder):
    b.tap(w,'settings')
    b.tap(w,'quality',0)
    b.tap(w,'fps',30)
    b.tap(w,'pref',1)
    if w.locator('[data-act="toggle"][data-key="autoFire"]').get_attribute('aria-pressed')=='true':
        b.tap(w,'toggle','autoFire')
    b.tap(w,'home')
    b.tap(w,'practice')
    b.wait(w,'run')
    pad=lambda key:w.locator('[data-pad="'+key+'"]')
    ammo=lambda n:w.wait_for_function("document.getElementById('rounds').textContent===String("+str(n)+")")
    latch=lambda:pad('aim').evaluate("e=>e.classList.contains('latched')")
    def aim_event(kind):
        w.evaluate('''kind=>{
          const f=document.querySelector('[data-pad="aim"]'),r=f.getBoundingClientRect();
          f.dispatchEvent(new PointerEvent(kind,{bubbles:true,cancelable:true,pointerType:'touch',
            pointerId:817,clientX:r.x+r.width/2,clientY:r.y+r.height/2,buttons:kind==='pointerdown'?1:0}));
        }''',kind)
    def begin_aim():
        aim_event('pointerdown')
        w.wait_for_selector('.aim.latched')
        w.wait_for_function('hudCross===false')
    def end_aim(kind='pointerup'):
        aim_event(kind)
        w.wait_for_selector('.aim.latched',state='detached')
        w.wait_for_function('hudCross===true')
    pad('swap').tap()
    w.wait_for_function("document.getElementById('tool').textContent==='Искра'")
    ammo(14)
    # Wait two seconds of the actual practice game clock, because a slow
    # software WebKit renderer need not advance at wall-clock speed.
    stamp=w.evaluate("document.getElementById('timer').textContent.split(':').reduce((n,x)=>n*60+Number(x),0)")
    w.wait_for_function("old=>document.getElementById('timer').textContent.split(':').reduce((n,x)=>n*60+Number(x),0)>=old+2",arg=stamp)
    print('pistol ready',flush=True)
    # Verify both release and cancellation, and trace the actual HUD canvas
    # (the default center dot has radius 1.51 in the CSS-scaled drawing).
    w.wait_for_function('hudCross===true')
    begin_aim()
    b.screenshot(w,folder,'hold_no_crosshair')
    end_aim()
    b.screenshot(w,folder,'release_crosshair')
    begin_aim()
    end_aim('pointercancel')
    begin_aim()
    end_aim('lostpointercapture')
    begin_aim()
    pad('fire').tap()
    ammo(13)
    print('aimed shot',flush=True)
    pad('reload').tap()
    w.wait_for_selector('.aim.latched',state='detached')
    ammo(14)
    # Watch several actual frames after ammo replenishment, not only the
    # temporary ADS exit during the reload animation.
    w.evaluate("""()=>new Promise(resolve=>{
      let n=20;
      const frame=()=>{if(--n===0)resolve(true);else requestAnimationFrame(frame)};
      requestAnimationFrame(frame);
    })""")
    assert not latch(),'ADS should stay out after the magazine refills while held'
    w.wait_for_function('hudCross===true')
    print('reload off',flush=True)
    b.screenshot(w,folder,'reload_finished')
    end_aim()
    begin_aim()
    # A second short pulse is dispatched by the real button as soon as the
    # first round is removed by gameplay (same frame, before next simulation).
    w.evaluate("""()=>{
      const f=document.querySelector('[data-pad="fire"]'),rounds=document.querySelector('#rounds');
      function pulse(id){
        const r=f.getBoundingClientRect();
        const options={bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,clientX:r.x+r.width/2,clientY:r.y+r.height/2};
        f.dispatchEvent(new PointerEvent('pointerdown',{...options,buttons:1}));
        f.dispatchEvent(new PointerEvent('pointerup',{...options,buttons:0}));
      }
      window.rapidSecond=false;
      const obs=new MutationObserver(()=>{
        if(rounds.textContent==='13'){
          obs.disconnect();window.rapidSecond=true;pulse(819);
        }
      });
      obs.observe(rounds,{childList:true,subtree:true,characterData:true});
      pulse(818)
    }""")
    ammo(12)
    assert w.evaluate('rapidSecond')
    # After releasing both taps there should not be a spontaneous third.
    w.evaluate("""()=>new Promise(resolve=>{
      let n=12;
      const frame=()=>{if(--n===0)resolve(true);else requestAnimationFrame(frame)};
      requestAnimationFrame(frame);
    })""")
    assert w.locator('#rounds').text_content()=='12'
    b.screenshot(w,folder,'rapid_pistol_taps')
    end_aim()
    b.tap(w,'pause')
    b.wait(w,'pause')
    print("PASS actual WebKit hold/release/cancel/lost capture, HUD crosshair hidden in ADS, reload holds blocked until release; rapid taps preserved",flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--html', type=Path, default=b.HTML)
    parser.add_argument('--shots', type=Path)
    args=parser.parse_args()
    b.HTML=args.html.resolve()
    with sync_playwright() as pw:
        browser=pw.webkit.launch(headless=True,executable_path=os.environ.get('STRIKE_WEBKIT'))
        context=browser.new_context(viewport={'width':932,'height':430},device_scale_factor=1,has_touch=True,is_mobile=True,locale='ru-RU',service_workers='block')
        errors=[]
        context.route('http://**/*',lambda route:route.abort())
        context.route('https://**/*',lambda route:route.abort())
        w=context.new_page()
        w.add_init_script(b.INSETS+b.PROBE+'''
          window.hudCross=false;
          const hudProto=CanvasRenderingContext2D.prototype,clearHUD=hudProto.clearRect,arcHUD=hudProto.arc;
          hudProto.clearRect=function(...args){
            if(this.canvas.id==='response')window.hudCross=false;
            return clearHUD.apply(this,args);
          };
          hudProto.arc=function(...args){
            if(this.canvas.id==='response'&&Math.abs(args[2]-1.51)<.0001)window.hudCross=true;
            return arcHUD.apply(this,args);
          };
        ''')
        w.set_default_timeout(120_000)
        w.on('pageerror',lambda e:errors.append(str(e)))
        w.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        w.on('request',lambda r:errors.append('network '+r.url) if r.url.startswith(('http:','https:')) else None)
        try:
            b.load(w)
            exercise(w,args.shots)
            assert not errors,errors
            print('PASS no page or console errors',flush=True)
        except Exception:
            b.screenshot(w,args.shots,'failure')
            raise
        finally:
            context.close()
            browser.close()

if __name__=='__main__':main()
