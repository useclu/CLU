from playwright.sync_api import sync_playwright
from pathlib import Path
import base64, os
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1600,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=12000)
 page.get_by_role('button',name='Fichier',exact=True).click()
 page.get_by_text('Utiliser un préréglage',exact=True).click()
 page.get_by_role('button',name='Transilien',exact=True).click()
 page.get_by_role('button',name='Transilien U',exact=True).click(timeout=7000)
 page.get_by_role('button',name='Charger le préréglage',exact=True).click()
 page.wait_for_timeout(1000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def switch_on(which,name):
  loc=scope.locator('.stop-wrapper[data-id] .dot-wrapper').first if which=='start' else scope.locator('.stop-wrapper[data-id] .dot-wrapper').last
  loc.click(timeout=5000)
  page.wait_for_timeout(500)
  cb=page.locator('input[id$="_terminusArrow"]:visible')
  if not cb.count():
   page.get_by_role('button',name='Terminus',exact=True).click(timeout=5000)
  cb=page.locator('input[id$="_terminusArrow"]:visible').first
  if not cb.is_checked():cb.check(force=True)
  page.locator('input[id$="_terminusArrowText"]:visible').first.fill(name)
  page.wait_for_timeout(1000)
  print(which,'arrows',scope.locator('.clu-terminal-arrows text').all_text_contents(),flush=True)
  page.keyboard.press('Escape')
  page.wait_for_timeout(200)
 switch_on('start','Gare de Lyon')
 switch_on('end','Rambouillet')
 info=scope.evaluate("""s=>{let paper=s.querySelector(':scope > .content').getBoundingClientRect();return [...s.querySelectorAll('.clu-terminal-arrows g')].map(g=>{let t=g.querySelector('text'),a=g.querySelector('path');if(!t)return null;let tr=t.getBoundingClientRect(),ar=a.getBoundingClientRect();return {text:t.textContent,side:t.getAttribute('text-anchor'),gap:t.getAttribute('text-anchor')==='end'?ar.left-tr.right:tr.left-ar.right,yDiff:Math.abs((tr.top+tr.bottom-ar.top-ar.bottom)/2),paperLeft:tr.left-paper.left,paperRight:paper.right-tr.right}}).filter(Boolean)}""")
 print('ARROWS',info,flush=True);assert len(info)==2
 for a in info: assert a['gap']>0 and a['yDiff']<3 and a['paperLeft']>=0 and a['paperRight']>=0,a
 assert {a['side'] for a in info}=={'start','end'}
 page.get_by_role('button',name='Fichier',exact=True).click()
 page.get_by_text('Gestionnaire de transport',exact=True).click()
 page.get_by_role('button',name='Nouvelle ligne').click()
 editor=page.locator('.tm-line-editor:visible')
 assert editor.count()==1
 assert not editor.get_by_text('Communauté',exact=True).count()
 assert editor.get_by_text('Image personnalisée',exact=True).is_visible()
 editor.locator('input[type=file]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRf0AAAAASUVORK5CYII=')})
 page.wait_for_timeout(400)
 assert editor.locator('.tm-live-image img').count()==1
 editor.get_by_role('button',name='Enregistrer',exact=True).click()
 page.wait_for_timeout(500)
 assert not page.locator('.tm-line-editor:visible').count()
 page.get_by_role('button',name='Modifier le pictogramme').click()
 assert page.get_by_text('Image personnalisée',exact=True).is_visible()
 assert not page.get_by_text('Communauté',exact=True).count()
 assert not errors,errors
 print('PICTOGRAMME: import, aperçu, sauvegarde et source unique OK',flush=True)
 b.close()
