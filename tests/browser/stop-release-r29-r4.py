from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1600,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def drag(tool,x,y,wait=0):
  t=page.locator('[data-creation-tool="'+tool+'"]:visible').bounding_box();assert t,tool
  page.mouse.move(t['x']+t['width']/2,t['y']+t['height']/2);page.mouse.down();page.mouse.move(x+45,y,steps=4);page.mouse.move(x,y)
  if wait:page.wait_for_timeout(wait)
  page.mouse.up();page.wait_for_timeout(400)
 def center(locator):
  r=locator.bounding_box();return r['x']+r['width']/2,r['y']+r['height']/2
 section=scope.locator('.elements.open[data-native-section-id]').first
 drag('BRANCH',*center(section));assert scope.locator('.branch-wrapper[data-branch-id]').count()==1
 branch=scope.locator('.branch-wrapper[data-branch-id]').first
 for i in range(2):
  drag('STOP',*center(branch.locator(':scope > .branch-elements')));assert branch.locator(':scope > .branch-elements > .stop-wrapper').count()==i+1
 def marks():
  return branch.locator(':scope > .branch-elements > .stop-wrapper[data-id]').evaluate_all("""ns=>ns.map(n=>{let d=n.querySelector('.dot-wrapper > .dot'),r=d.getBoundingClientRect();return [n.dataset.id,r.x+r.width/2,r.y+r.height/2]})""")
 for pos in ['middle','left','right','middle','left','middle']:
  a=marks();i={'left':0,'middle':len(a)//2,'right':len(a)}[pos]
  x=a[0][1]-12 if not i else a[-1][1]+12 if i==len(a) else (a[i-1][1]+a[i][1])/2
  print('before',[(round(k[1]),round(k[2])) for k in a],pos,round(x))
  drag('STOP',x,a[0][2])
  c=marks();assert [k[0] for k in c[:i]+c[i+1:]]==[k[0] for k in a];print('expected',i,'got',[j for j,m in enumerate(c) if m[0] not in [o[0] for o in a]],errors)
 page.evaluate("document.documentElement.classList.add('dark-mode')")
 branch.locator('.stop-wrapper[data-id] .dot-wrapper').nth(2).click()
 page.wait_for_timeout(400)
 panel=page.locator('.classic-position-area .stop-position-control:visible').first
 print('panel',panel.count(),flush=True)
 assert panel.count()==1
 if panel.count():
  print(panel.evaluate('(n)=>[getComputedStyle(n).color,getComputedStyle(n).backgroundColor,n.innerText]'))
  assert panel.evaluate('(n)=>getComputedStyle(n).color!==getComputedStyle(n).backgroundColor')
  knob=panel.locator('[role=slider]');knob.press('ArrowRight');print('keyboard',knob.get_attribute('aria-valuenow'))
  assert float(knob.get_attribute('aria-valuenow'))>0
 assert not errors,errors
 b.close()
