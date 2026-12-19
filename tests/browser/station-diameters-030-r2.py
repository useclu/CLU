from playwright.sync_api import sync_playwright
from pathlib import Path
import os
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM',str(base/'chromium')),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for mode,line,cls in [('RER','RER A','rer-mode'),('Transilien','Transilien H','transilien-mode'),('Métro','Ligne 1','metro-mode'),('Tramway','Tramway T9','tram-mode')]:
  page=b.new_page(viewport={'width':1800,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4199/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
  page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click()
  page.get_by_role('button',name=mode,exact=True).click()
  if not page.get_by_role('button',name=line,exact=True).count():
   print('available lines',page.locator('.p-dialog button').all_text_contents(),flush=True)
   if mode=='Tramway':line='Tram T9'
  page.get_by_role('button',name=line,exact=True).click(timeout=6000);page.get_by_role('button',name='Charger le préréglage',exact=True).click();page.wait_for_timeout(800)
  scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
  data=scope.evaluate("""(root,cls)=>[...root.querySelectorAll('.dot-wrapper.'+cls+' > .dot')].map(n=>{let s=getComputedStyle(n),r=n.getBoundingClientRect();return {transfer:n.classList.contains('connection'),terminal:n.classList.contains('terminus'),future:n.classList.contains('future'),fill:s.backgroundColor,border:s.borderColor,borderWidth:s.borderWidth,w:r.width,h:r.height}})""",cls)
  normal=[d for d in data if not d['transfer'] and not d['terminal'] and not d['future']];inter=[d for d in data if d['transfer'] and not d['terminal'] and not d['future']]
  print(mode,len(normal),len(inter),normal[:1],inter[:1],flush=True)
  assert normal and inter
  assert all(abs(d['w']-d['h'])<.2 for d in data)
  assert all(abs(normal[0]['w']-d['w'])<.2 for d in data),(mode,normal[0],[d for d in data if abs(normal[0]['w']-d['w'])>=.2])
  assert normal[0]['fill']==inter[0]['fill'] or cls in ('metro-mode','tram-mode')
  assert inter[0]['border']=='rgb(21, 21, 21)' or inter[0]['border'] in ('rgb(0, 0, 0)','rgb(34, 34, 34)')
  assert not errors,errors
  if mode=='RER':page.screenshot(path=str(base/'rer-points-030r3.png'))
  page.close()
 b.close()
