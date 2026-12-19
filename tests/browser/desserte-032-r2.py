"""Browser verification of the stricter preset catalogue and real pointer swaps."""
from playwright.sync_api import sync_playwright
import os
from pathlib import Path
url=os.environ.get('CLU_URL','http://127.0.0.1:4196/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-032-r2'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900},color_scheme='dark')
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=60000)
 page.locator('[data-nav-id=service]').click(timeout=60000)
 def picker():
  page.locator('.service-empty button.primary').click()
  page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
  return page.locator('.service-unified-picker')
 def current():
  state=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
  return next(p for p in state['projects'] if p['id']==state['activeId'])['lines'][0]
 pk=picker()
 pk.get_by_role('button',name='Transilien',exact=True).click()
 for idx in ['H','J','L','N','P','R']:
  assert pk.locator('[data-preset-kind=blank]').get_by_text('Transilien '+idx,exact=True).count()==1,idx
 page.screenshot(path=str(out/'train-catalogue.png'))
 pk.get_by_role('button',name='RER',exact=True).click()
 for idx in ['A','C','D']:assert pk.locator('[data-preset-kind=blank]').get_by_text('RER '+idx,exact=True).count()==1
 for idx in ['B','E']:assert pk.locator('[data-preset-kind=preset]').get_by_text('RER '+idx,exact=True).count()==1
 page.screenshot(path=str(out/'rer-catalogue.png'))
 pk.locator('[data-preset-kind=preset]').get_by_text('RER E',exact=True).click()
 page.locator('.service-paper svg').wait_for(timeout=30000)
 page.locator('.p-dialog-mask').wait_for(state='hidden',timeout=15000)
 l=current();stations=sorted(l['stations'],key=lambda s:s['displayRow'])
 assert len(stations)==35 and len({(s['displayRow'],s['displaySide']) for s in stations})==35
 a,b1=stations[:2]
 def drag(src,dst):
  A=page.locator(f'[data-station-id="{src["id"]}"]')
  B=page.locator(f'[data-station-id="{dst["id"]}"]')
  B.scroll_into_view_if_needed()
  A.scroll_into_view_if_needed()
  aa=A.bounding_box();bb=B.bounding_box()
  assert aa and bb
  page.mouse.move(aa['x']+aa['width']/2,aa['y']+aa['height']/2)
  page.mouse.down()
  page.mouse.move(bb['x']+bb['width']/2,bb['y']+bb['height']/2,steps=12)
  page.wait_for_timeout(100)
  page.mouse.up()
 def slot(id):
  s=next(s for s in current()['stations'] if s['id']==id)
  return s['displayRow'],s['displaySide']
 before_a=slot(a['id']);before_b=slot(b1['id'])
 drag(a,b1)
 assert slot(a['id'])==before_b and slot(b1['id'])==before_a,(slot(a['id']),slot(b1['id']))
 assert current()['routes']==l['routes']
 page.locator('[data-nav-id=undo]').click()
 assert slot(a['id'])==before_a and slot(b1['id'])==before_b
 r=next(s for s in stations if 'Chelles' in s['name']);left=next(s for s in stations if 'Rosny' in s['name'])
 rslot=slot(r['id']);lslot=slot(left['id'])
 drag(r,left)
 assert slot(r['id'])==lslot and slot(left['id'])==rslot,(slot(r['id']),slot(left['id']))
 assert current()['routes']==l['routes']
 page.locator('[data-nav-id=undo]').click()
 assert slot(r['id'])==rslot and slot(left['id'])==lslot
 page.screenshot(path=str(out/'E-after-swap-undo.png'))
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('dialog').get_by_role('button',name='Nouveau projet',exact=False).click()
 pk=picker()
 pk.get_by_role('button',name='Transilien',exact=True).click()
 pk.locator('[data-preset-kind=blank]').get_by_text('Transilien J',exact=True).click()
 page.locator('.service-paper svg').wait_for(timeout=15000)
 blank=current()
 assert blank['stations']==[] and blank['identity']['$builtinLineIndex']['index']=='J'
 assert not errors,errors
 print('R2 catalogue, green E import, same-side and cross-side drag swaps, undo, and red J identity: OK')
 b.close()
