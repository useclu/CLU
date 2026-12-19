from playwright.sync_api import sync_playwright
import os
url=os.environ.get('CLU_URL','http://127.0.0.1:4180/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1600,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def drag(tool,x,y,wait=0):
  t=page.locator('[data-creation-tool="'+tool+'"]:visible').bounding_box();assert t,tool
  page.mouse.move(t['x']+t['width']/2,t['y']+t['height']/2);page.mouse.down();page.mouse.move(x,y,steps=1)
  if wait:page.wait_for_timeout(wait)
  page.mouse.up();page.wait_for_timeout(400)
 def center(locator):
  r=locator.bounding_box();return r['x']+r['width']/2,r['y']+r['height']/2
 section=scope.locator('.elements.open[data-native-section-id]').first
 drag('BRANCH',*center(section));assert scope.locator('.branch-wrapper[data-branch-id]').count()==1
 branch=scope.locator('.branch-wrapper[data-branch-id]').first
 for i in range(2):
  drag('STOP',*center(branch.locator(':scope > .branch-elements')));assert branch.locator(':scope > .branch-elements > .stop-wrapper').count()==i+1
 def rail_pos():
  return branch.evaluate("""b=>{const p=b.querySelector(':scope > .line > svg > g > path');const r=p.getPointAtLength(p.getTotalLength()/2).matrixTransform(p.getScreenCTM());return [r.x,r.y]}""")
 drag('ONE_WAY_LOOP',*rail_pos());assert scope.locator('.one-way-loop-wrapper').count()==1
 print('quick one-way loop inserted',flush=True)
 path=scope.locator('.one-way-loop-detour-path').first
 pt=path.evaluate("""p=>{let y=p.closest('.placement-bottom')?86:14;let pt=new DOMPoint(50,y).matrixTransform(p.getScreenCTM());return [pt.x,pt.y]}""")
 drag('STOP',*pt)
 assert scope.locator('.one-way-loop-stop-slot').count()==1
 print('stop added inside one-way loop',flush=True)
 # insert a turn after the branch
 r=branch.bounding_box();drag('LOOP',r['x']+r['width']-2,r['y']+r['height']/2)
 assert scope.locator('[data-section-element-kind="LOOP"]').count()==1
 print('quick demi-tour inserted',flush=True)
 assert not errors,errors
 b.close()
