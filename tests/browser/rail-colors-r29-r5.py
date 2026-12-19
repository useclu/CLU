from playwright.sync_api import sync_playwright
from pathlib import Path
import os
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for mode,line,cls in [('RER','RER A','rer-mode'),('Transilien','Transilien P','transilien-mode')]:
  page=b.new_page(viewport={'width':1800,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
  page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click()
  page.get_by_role('button',name=mode,exact=True).click();page.get_by_role('button',name=line,exact=True).click();page.get_by_role('button',name='Charger le préréglage',exact=True).click();page.wait_for_timeout(600)
  scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
  ordinary=scope.locator('.dot-wrapper.'+cls+' > .dot:not(.connection):not(.terminus):not(.future)')
  info=ordinary.evaluate_all("""ns=>ns.map(n=>{let s=getComputedStyle(n),r=n.getBoundingClientRect(),owner=n.closest('.branch-wrapper'),rail=owner?.querySelector(':scope > .line > svg > g > path');return {fill:s.backgroundColor,border:s.borderColor,borderWidth:s.borderWidth,rail:rail?getComputedStyle(rail).stroke:null,railWidth:rail?parseFloat(getComputedStyle(rail).strokeWidth)*Math.hypot(rail.getScreenCTM().a,rail.getScreenCTM().b):null,w:r.width,h:r.height}})""")
  assert info,mode
  for item in info:
   assert item['fill']=='rgb(255, 255, 255)' and abs(item['w']-item['h'])<.1,item
   if cls=='rer-mode':assert item['border']==item['rail'] and item['borderWidth']!='0px' and item['w']<item['railWidth']*.91,item
   else:assert item['border']==item['rail'] and item['borderWidth']!='0px',item
  c=scope.locator('.dot-wrapper.'+cls+' > .dot.connection:not(.future):not(.terminus)').first
  assert c.count() and c.evaluate("e=>getComputedStyle(e).borderWidth")!='0px'
  print(mode,len(info),'ordinary markers OK',info[0],flush=True)
  assert not errors,errors
  page.close()
 b.close()
