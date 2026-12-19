from playwright.sync_api import sync_playwright
from pathlib import Path
import os,time
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1440,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4192/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=60000)
 page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click();page.get_by_role('button',name='RER',exact=True).click();page.get_by_role('button',name='RER A',exact=True).click();page.get_by_role('button',name='Charger le préréglage',exact=True).click();page.wait_for_timeout(1000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def metrics():
  return scope.evaluate("""e=>{let f=e.closest('.editor-zoom-space'),r=e.getBoundingClientRect(),a=e.querySelector('.classic-line-identities'),ar=a.getBoundingClientRect();return {w:e.clientWidth,h:e.clientHeight,frameW:f.clientWidth,frameH:f.clientHeight,z:+e.closest('.editor-zoom-transform').dataset.viewZoom,stops:e.querySelectorAll('.stop-wrapper').length,clipped:f.classList.contains('editor-cropped-paper'),identity:f.querySelector('.editor-crop-identity-source')?.children.length??0,id:{left:(ar.left-r.left)/r.width,right:(ar.right-r.left)/r.width}}}""")
 initial=metrics();print('initial',initial,flush=True)
 page.get_by_role('button',name='Outils',exact=True).click()
 def open_crop():
  start=time.monotonic()
  page.get_by_role('button',name='Rogner',exact=True).click()
  modal=page.get_by_role('dialog',name='Rogner le plan')
  modal.locator('.clu-crop-preview img').wait_for(timeout=90000)
  page.wait_for_function("()=>{const e=document.querySelector('.clu-crop-preview img');return e?.complete&&e.naturalWidth>0}")
  print('preview ready seconds',round(time.monotonic()-start,2),flush=True)
  return modal
 modal=open_crop()
 def check_dialog():
  out=modal.evaluate("""e=>{const stage=e.querySelector('.clu-crop-stage'),p=e.querySelector('.clu-crop-preview'),r=e.getBoundingClientRect(),s=stage.getBoundingClientRect(),a=p.getBoundingClientRect(),button=e.querySelector('.clu-crop-primary').getBoundingClientRect();return {scroll:e.scrollWidth,client:e.clientWidth,viewport:innerWidth,modalW:r.width,stage:[s.width,s.height],preview:[a.width,a.height],fits:a.left>=s.left-.5&&a.right<=s.right+.5&&a.top>=s.top-.5&&a.bottom<=s.bottom+.5,button:button.right<=r.right&&button.bottom<=r.bottom}}""")
  print('dialog',out,flush=True)
  assert out['scroll']<=out['client']+1 and out['fits'] and out['button'],out
 check_dialog()
 page.set_viewport_size({'width':900,'height':650});page.wait_for_timeout(300);check_dialog()
 modal.get_by_role('slider',name='Haut').fill('8')
 modal.get_by_role('slider',name='Bas').fill('12')
 modal.get_by_role('slider',name='Gauche').fill(str(round(initial['id']['right']*100)+2))
 modal.get_by_role('slider',name='Droite').fill('8')
 page.set_viewport_size({'width':1440,'height':900})
 modal.get_by_role('button',name='Appliquer',exact=True).click();page.wait_for_timeout(500)
 after=metrics();print('cropped',after,flush=True);assert after['clipped'] and after['stops']==initial['stops'] and after['identity']>0,after
 assert after['frameW']/after['z'] < initial['w']*.93,after
 visible=scope.evaluate("""e=>[...e.querySelectorAll('.stop-wrapper .dot')].filter(d=>{const r=d.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit&&e.contains(hit)}).length""")
 print('visible station hit targets',visible,flush=True);assert visible>10,visible
 assert not page.get_by_role('button',name='Afficher le plan entier',exact=True).count()
 assert not page.get_by_role('button',name='Afficher le cadre rogné',exact=True).count()
 assert metrics()['clipped']
 modal=open_crop();modal.get_by_role('button',name='Réinitialiser',exact=True).click();modal.get_by_role('button',name='Annuler',exact=True).click();page.wait_for_timeout(200);assert metrics()['clipped']
 modal=open_crop();modal.get_by_role('button',name='Réinitialiser',exact=True).click();modal.get_by_role('button',name='Appliquer',exact=True).click();page.wait_for_timeout(300);assert not metrics()['clipped']
 print('reset and cancellation OK',flush=True)
 assert not errors,errors
 b.close()
