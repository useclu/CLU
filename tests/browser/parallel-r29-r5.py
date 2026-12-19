from playwright.sync_api import sync_playwright
from pathlib import Path
import os
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1366,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def drag(name,x,y):
  tool=page.locator('[data-creation-tool="'+name+'"]:visible').bounding_box()
  page.mouse.move(tool['x']+tool['width']/2,tool['y']+tool['height']/2);page.mouse.down();page.mouse.move(x,y);page.mouse.up();page.wait_for_timeout(450)
 def center(loc):
  r=loc.bounding_box();return r['x']+r['width']/2,r['y']+r['height']/2
 section=scope.locator('.elements.open[data-native-section-id]').first
 drag('BRANCH',*center(section))
 branch=scope.locator('.branch-wrapper[data-branch-id]').first
 for _ in range(2):drag('STOP',*center(branch.locator(':scope > .branch-elements')))
 box=scope.locator('[data-section-element-kind="BRANCH"]').first.bounding_box()
 drag('FORK',box['x']+box['width']-2,box['y']+box['height']/2)
 fork=scope.locator('[data-section-element-kind="FORK"]').first
 assert fork.count(),scope.inner_text()
 box=fork.bounding_box();drag('PARALLEL_BRANCHES',box['x']+box['width']-2,box['y']+box['height']/2)
 parallel=scope.locator('[data-section-element-kind="PARALLEL_BRANCHES"]').first;assert parallel.count()
 # Each output has a separate exact rail. Add a branch if the paired fork
 # hasn't already created one, then check placement on each output.
 for n in range(2):
  output=parallel.locator('.child-branch[data-output-index="'+str(n)+'"]')
  br=output.locator('.branch-wrapper[data-branch-id]').first
  if not br.count():drag('BRANCH',*center(output.locator('.elements.open').first))
  assert br.count()
  bx,by=center(br.locator(':scope > .branch-elements'))
  count=br.locator(':scope > .branch-elements > .stop-wrapper').count()
  drag('STOP',bx,by);assert br.locator(':scope > .branch-elements > .stop-wrapper').count()==count+1
  print('parallel output',n,'stop placed',flush=True)
 # The structure itself, between its lanes, opens the properties panel.
 page.evaluate("document.documentElement.classList.add('dark-mode')")
 # Use the native structure click, not a layer-selection edit.
 parallel.evaluate("e=>e.click()")
 props=page.locator('.parallel-branches-properties:visible')
 props.wait_for(state='visible',timeout=8000)
 buttons=props.locator('.parallel-alignment button')
 assert buttons.count()==3
 for i in [0,2,1]:
  buttons.nth(i).click();assert buttons.nth(i).get_attribute('aria-pressed')=='true'
  assert buttons.evaluate_all('ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1)')
 print('alignment',buttons.all_text_contents(),props.evaluate('n=>({width:n.clientWidth,scroll:n.scrollWidth})'),flush=True)
 assert not errors,errors
 b.close()
