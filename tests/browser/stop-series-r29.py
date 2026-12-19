from playwright.sync_api import sync_playwright
from pathlib import Path
import json, time,sys
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1600,'height':1000})
 page.on('pageerror',lambda e:print('ERROR',e,flush=True))
 page.on('console',lambda m:print('console:',m.text[:200],flush=True) if 'Placement' in m.text else None)
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=30000)
 page.wait_for_timeout(500)
 page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click()
 mode=sys.argv[1] if len(sys.argv)>1 else 'Tramway'; line=sys.argv[2] if len(sys.argv)>2 else 'Tramway T2'
 page.get_by_role('button',name=mode,exact=True).click();page.get_by_role('button',name=line,exact=True).click();page.get_by_role('button',name='Charger le préréglage',exact=True).click()
 page.wait_for_timeout(1000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 dots=scope.locator('.stop-wrapper')

 page.set_default_timeout(5000)
 tool=page.locator('[data-creation-tool="STOP"]:visible')
 def markers():
  return scope.locator('.branch-elements > .stop-wrapper[data-id]').evaluate_all("""ls=>ls.map(s=>{let d=s.querySelector('.dot-wrapper > .dot'),r=d.getBoundingClientRect();return [s.dataset.id,r.x+r.width/2,r.y+r.height/2,getComputedStyle(d).backgroundColor,getComputedStyle(d).position,s.innerText.slice(0,14)]})""")
 print('before',markers()[:5],flush=True)
 tool.click()
 print('armed',tool.get_attribute('data-stamping'),flush=True)
 for where in ['left','middle','right','left','middle','right']:
  prev=markers()
  i={'left':0,'middle':len(prev)//2,'right':len(prev)}[where]
  x=prev[0][1]-6 if i==0 else prev[-1][1]+6 if i==len(prev) else (prev[i][1]+prev[i-1][1])/2
  y=prev[0][2]
  page.mouse.move(x,y,steps=12);page.wait_for_timeout(230)
  print('hover',where,page.locator('.clu-inline-stop').count(),page.locator('.placement-simulation').count(),flush=True)
  assert page.locator('.clu-inline-stop').count()==1 and page.locator('.placement-simulation').count()==0
  page.mouse.click(x,y);page.wait_for_timeout(400)
  cur=markers()
  assert len(cur)==len(prev)+1 and [z[0] for z in cur[:i]+cur[i+1:]]==[z[0] for z in prev], (where,i)
  print('placed',len(prev),len(cur),i,[k for k,z in enumerate(cur) if z[0] not in [v[0] for v in prev]],flush=True)
 page.mouse.move(x,y+2);page.keyboard.press('Escape');page.wait_for_timeout(250);print('escape',tool.get_attribute('data-stamping'),page.locator('.clu-inline-stop').count(),flush=True)
 assert not tool.get_attribute('data-stamping') and not page.locator('.clu-inline-stop').count()
 b.close()
