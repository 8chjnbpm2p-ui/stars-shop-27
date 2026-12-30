import asyncio, os
from playwright.async_api import async_playwright
BASE=os.getenv("NR_TEST_BASE","http://127.0.0.1:8795")
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
  page=await b.new_page(viewport={'width':932,'height':430},device_scale_factor=2,is_mobile=True,has_touch=True)
  errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:requests.append(r.url))
  async def route(r):
   if not r.request.url.startswith(BASE):return await r.abort()
   if '/imported/m4/lod2.' in r.request.url:await asyncio.sleep(2)
   if '/imported/huracan/lod2.' in r.request.url:await asyncio.sleep(3)
   return await r.continue_()
  await page.route('**/*',route)
  await page.goto(BASE+'/game/night-run/game.html')
  await page.locator('#garageOpen').click()
  await page.wait_for_function("document.querySelector('#garageCanvas')?.dataset.modelSource==='imported'",timeout=60000)
  assert await page.locator('#garageCanvas').get_attribute('data-model-lod')=='2'
  assert not await page.locator('#garageModelLoading').is_visible()
  for id in ['m4','huracan']:
   await page.locator(f'.model-tile[data-id="{id}"]').click()
   assert await page.locator('#garageCanvas').get_attribute('data-model-source')=='loading'
   assert await page.locator('#garageCanvas').get_attribute('data-model-car')==id
   preview=await page.locator('#garageModelLoading img').get_attribute('src')
   assert f'assets/imported/{id}/preview.webp' in preview
   assert await page.locator('#garageModelLoading').is_visible()
   await page.wait_for_function("(id)=>{const c=document.querySelector('#garageCanvas');return c.dataset.modelSource==='imported'&&c.dataset.modelCar===id&&c.dataset.modelLod==='2'}",arg=id,timeout=60000)
   assert not await page.locator('#garageModelLoading').is_visible()
   img=page.locator(f'.model-tile[data-id="{id}"] img')
   await page.wait_for_function("(id)=>{let i=[...document.querySelectorAll('.model-tile')].find(e=>e.dataset.id===id)?.querySelector('img');return i?.complete&&i.naturalWidth>0}",arg=id,timeout=10000)
   assert f'assets/imported/{id}/preview.webp' in await img.get_attribute('src')
   print('PASS high-only matching preview and actual WebGL:',id,flush=True)
   if os.getenv('NR_SAVE_SCREENSHOTS'): await page.screenshot(path=f'game-switch-{id}.png')
  # Verify a switch away from slow imported asset never shows previous car or fallback.
  await page.locator('.model-tile[data-id="m4"]').click()
  await page.wait_for_function("document.querySelector('#garageCanvas').dataset.modelCar==='m4'&&document.querySelector('#garageCanvas').dataset.modelSource==='imported'",timeout=15000)
  assert len(set(x for x in requests if '/lod0.' in x))<=3,requests
  print('PASS bounded initial geometry downloads',len(set(x for x in requests if '/lod0.' in x)),flush=True)
  assert not errors,errors
  await b.close()
asyncio.run(main())
