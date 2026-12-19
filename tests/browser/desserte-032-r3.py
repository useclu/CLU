"""Check R3 parallel branches and direct drag in the mounted editor."""
from playwright.sync_api import sync_playwright
import os,re
from pathlib import Path
url=os.environ.get('CLU_URL','http://127.0.0.1:4197/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-032-r3'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=2,color_scheme='dark',accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=60000)
 page.locator('[data-nav-id=service]').click(timeout=60000)
 page.locator('.service-empty button.primary').click()
 page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
 pk=page.locator('.service-unified-picker')
 pk.get_by_role('button',name='RER',exact=True).click()
 assert pk.locator('[data-preset-kind=preset]').get_by_text('RER B',exact=True).count()==1
 assert pk.locator('[data-preset-kind=blank]').get_by_text('RER A',exact=True).count()==1
 pk.locator('[data-preset-kind=preset]').get_by_text('RER B',exact=True).click()
 page.locator('.service-paper svg').wait_for(timeout=30000)
 page.locator('.p-dialog-mask').wait_for(state='hidden',timeout=15000)
 def current():
  state=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
  return next(p for p in state['projects'] if p['id']==state['activeId'])['lines'][0]
 def find(name,exact=False):
  return next(s['id'] for s in current()['stations'] if (s['name']==name if exact else name in s['name']))
 def slots():
  return {s['id']:(s['displayRow'],s['displaySide']) for s in current()['stations']}
 def label(id):
  return page.locator(f'.service-paper [data-station-id="{id}"]')
 def center(id):
  a=label(id).bounding_box()
  assert a
  return a['x']+a['width']/2,a['y']+a['height']/2
 def visible_pair(a,b):
  label(b).scroll_into_view_if_needed();label(a).scroll_into_view_if_needed()
  aa=center(a);bb=center(b)
  for id,pt in [(a,aa),(b,bb)]:
   hit=page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-station-id]')?.getAttribute('data-station-id')",pt)
   assert hit==id,(hit,id,pt)
  return aa,bb
 def drag(a,b,preview=True,steps=5):
  aa,bb=visible_pair(a,b)
  page.mouse.move(*aa);page.mouse.down();page.mouse.move(*bb,steps=steps)
  if preview:
   actual=page.locator('.service-paper [data-drop-preview]')
   actual.wait_for(state='visible',timeout=3000)
   assert 'Échanger avec' in actual.text_content(),actual.text_content()
   name=next(s['name'] for s in current()['stations'] if s['id']==b)
   assert name in actual.text_content(),(name,actual.text_content())
  # No settling/dwell after pointer reaches the destination.
  page.mouse.up()
 def verify_swap(a,b,steps=5,preview=True):
  before=slots();data=current()
  drag(a,b,preview=preview,steps=steps)
  assert slots()=={**before,a:before[b],b:before[a]},(slots()[a],slots()[b])
  assert current()['routes']==data['routes'] and current()['missions']==data['missions']
  page.locator('[data-nav-id=undo]').click()
  assert slots()==before
 cdg,mitry=find('de Gaulle 2'),find('Mitry');cdg1=find('de Gaulle 1')
 bourg=find('Bourg-la-Reine');sceaux=find('Sceaux',True);parc=find('Parc de Sceaux');robinson=find('Robinson');antony=find('Antony')
 original=slots()
 assert len(original)==47 and original[cdg]==(0,'left') and original[mitry]==(0,'right')
 assert original[bourg][0]+1==original[sceaux][0]==original[parc][0]
 assert original[robinson][0]==original[antony][0]
 assert max(r for r,s in original.values())==40
 assert not any(r==5 for r,s in original.values())
 assert abs(label(cdg).bounding_box()['y']-label(mitry).bounding_box()['y'])<1
 page.screenshot(path=str(out/'B-upper.png'),scale='css')
 verify_swap(cdg,mitry,steps=1,preview=False)
 verify_swap(cdg,cdg1)
 # A drop canceled outside the pane must not make a change.
 label(cdg).scroll_into_view_if_needed();page.mouse.move(*center(cdg));page.mouse.down();page.mouse.move(5,5,steps=6);page.mouse.up()
 assert slots()==original
 # Test explicit property fallback and undo.
 label(cdg).click()
 page.get_by_label('Échanger avec un arrêt').select_option(mitry)
 assert slots()[cdg]==original[mitry] and slots()[mitry]==original[cdg]
 page.locator('[data-nav-id=undo]').click();assert slots()==original
 # Existing project restoration (re-alignment deliberately changes only grid).
 drag(cdg,mitry,preview=True);assert slots()!=original
 page.locator('.service-align-branches').click()
 assert slots()==original
 # Create two distinct real missions using the interface.
 for code in ['CDG','MITRY']:
  page.locator('[data-creation-tool-id=select]').click()
  page.get_by_title('Créer une mission').click()
  page.get_by_placeholder('DOCA').fill(code)
  page.get_by_role('button',name='Créer la mission',exact=True).click()
  page.locator('.p-dialog-mask').wait_for(state='hidden',timeout=15000)
  page.get_by_text('Propriétés de la mission',exact=True).wait_for()
 m1,m2=[m['id'] for m in current()['missions']]
 for mid,station in [(m1,cdg),(m1,robinson),(m2,mitry),(m2,antony)]:
  page.locator(f'.service-paper [data-cell-mission="{mid}"][data-cell-station="{station}"]').click()
 assert set(current()['missions'][0]['servedIds'])=={cdg,robinson}
 assert set(current()['missions'][1]['servedIds'])=={mitry,antony}
 page.locator('[data-creation-tool-id=select]').click()
 # With missions visible, swap paired opposite labels, then adjacent same-side labels.
 label(cdg).scroll_into_view_if_needed()
 page.screenshot(path=str(out/'B-missions-upper.png'),scale='css')
 verify_swap(cdg,mitry)
 verify_swap(cdg,cdg1)
 label(robinson).scroll_into_view_if_needed()
 page.screenshot(path=str(out/'B-missions-lower.png'),scale='css')
 verify_swap(robinson,antony)
 page.set_viewport_size({'width':1100,'height':760})
 verify_swap(sceaux,parc)
 # Move a stop into an empty label cell by directly dropping into the left side
 # of the common trunk, then ensure exactly one stop moved.
 page.set_viewport_size({'width':1440,'height':900})
 before=slots()
 target=find('Bagneux');label(target).scroll_into_view_if_needed();label(sceaux).scroll_into_view_if_needed()
 src=center(sceaux);dst=(center(sceaux)[0],center(target)[1])
 page.mouse.move(*src);page.mouse.down();page.mouse.move(*dst,steps=5)
 page.locator('.service-paper [data-drop-preview]').wait_for()
 assert 'Gauche' in page.locator('.service-paper [data-drop-preview]').text_content()
 page.mouse.up()
 assert slots()=={**before,sceaux:(before[target][0],'left')}
 page.locator('[data-nav-id=undo]').click();assert slots()==before
 # An exported SVG must not include editor overlays or lose paired stops.
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name='Exporter au format',exact=True).click()
 with page.expect_download(timeout=45000) as dl:
  page.get_by_role('button',name='SVG',exact=True).click()
 svg=Path(dl.value.path()).read_text()
 assert 'Robinson' in svg and 'Antony' in svg and 'MITRY' in svg and 'data-editor' not in svg
 (out/'B-missions.svg').write_text(svg)
 assert not errors,errors
 print('R3 browser: parallel branches, fast swaps, live previews, cancellation, undo, fallback, realignment, paired mission edits, narrower viewport and SVG export OK')
 browser.close()
