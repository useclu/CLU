from playwright.sync_api import sync_playwright
from pathlib import Path
import os,math
base=Path(__file__).resolve().parent
url=os.environ.get('CLU_URL','http://127.0.0.1:4180/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1600,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def tool(name):
  r=page.locator('[data-creation-tool="'+name+'"]:visible').bounding_box();assert r,name
  return r['x']+r['width']/2,r['y']+r['height']/2
 def center(loc):
  r=loc.bounding_box();return r['x']+r['width']/2,r['y']+r['height']/2
 def drag(name,pt):
  page.mouse.move(*tool(name));page.mouse.down();page.mouse.move(*pt,steps=1);page.mouse.up();page.wait_for_timeout(400)
 def preview(pt,expected_kind=None,expected_owner=None,side=None):
  page.mouse.move(*pt,steps=1)
  marker=page.locator('.clu-inline-stop')
  marker.wait_for(state='visible',timeout=4000)
  assert page.locator('.placement-simulation').count()==0
  shown=marker.evaluate("""el=>{const r=el.getBoundingClientRect(),cs=getComputedStyle(el),h=el.querySelector('.clu-stop-preview-halo'),hs=getComputedStyle(h),dot=el.querySelector('.dot-wrapper > .dot').getBoundingClientRect();return {id:el.dataset.placementOwner,kind:el.dataset.placementKind,index:Number(el.dataset.placementIndex),side:el.dataset.placementSide,fraction:el.dataset.placementFraction,x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,visible:cs.visibility,opacity:cs.opacity,halo:hs.borderStyle,dot:[dot.width,dot.height]}}""")
  assert shown['w']>=13 and shown['h']>=13 and shown['visible']=='visible' and shown['opacity']=='1' and shown['halo']=='dashed',shown
  assert min(shown['dot'])>5,shown
  if expected_kind:assert shown['kind']==expected_kind,shown
  if expected_owner:assert shown['id']==expected_owner,shown
  if side:assert shown['side']==side,shown
  return shown
 def marks(branch):
  return branch.locator(':scope > .branch-elements > .stop-wrapper').evaluate_all("""ns=>ns.map(n=>{let d=n.querySelector('.dot-wrapper > .dot'),r=d.getBoundingClientRect();return [n.dataset.id,r.x+r.width/2,r.y+r.height/2]})""")
 section=scope.locator('.elements.open[data-native-section-id]').first
 drag('BRANCH',center(section))
 branch=scope.locator('.branch-wrapper[data-branch-id]').first
 bid=branch.get_attribute('data-branch-id')
 for i in range(2):
  drag('STOP',center(branch.locator(':scope > .branch-elements')))
  assert len(marks(branch))==i+1
 for place,reach in [('left',35),('right',35),('middle',0),('left',45),('right',45),('middle',0),('left',10),('right',10)]:
  before=marks(branch);i={'left':0,'right':len(before),'middle':len(before)//2}[place]
  x=before[0][1]-reach if not i else before[-1][1]+reach if i==len(before) else (before[i-1][1]+before[i][1])/2
  y=before[0][2]
  page.mouse.move(*tool('STOP'));page.mouse.down();shown=preview((x,y),'classic',bid)
  assert shown['index']==i,(shown,i)
  if place=='left':assert shown['x']<before[0][1]
  if place=='right':assert shown['x']>before[-1][1]
  assert marks(branch)==before
  page.mouse.up();page.wait_for_timeout(400)
  after=marks(branch);assert len(after)==len(before)+1 and [a[0] for a in after[:i]+after[i+1:]]==[a[0] for a in before],(place,reach,before,after)
  print('classic',place,reach,'index',i,'preview and release agree',flush=True)
 # A real loop on a straight branch, with stops on both lanes, no layout simulation.
 a=marks(branch);m=len(a)//2
 drag('ONE_WAY_LOOP',((a[m-1][1]+a[m][1])/2,a[m][2]))
 loop=scope.locator('.one-way-loop-wrapper').first;lid=loop.get_attribute('data-id')
 for side in ['stops','mainStops','stops','mainStops']:
  pt=loop.locator('.one-way-loop-detour-path').evaluate("""(p,side)=>{let y=side==='mainStops'?50:p.closest('.placement-bottom')?86:14;let q=new DOMPoint(68,y).matrixTransform(p.getScreenCTM());return [q.x,q.y]}""",side)
  loc=loop.locator('.one-way-loop-stops-'+('main' if side=='mainStops' else 'detour')+' > .one-way-loop-stop-slot')
  before=loc.evaluate_all('ns=>ns.map(n=>n.dataset.id)')
  page.mouse.move(*tool('STOP'));page.mouse.down();shown=preview(pt,'loop',lid,side)
  page.mouse.move(pt[0]+1,pt[1]+1);page.wait_for_timeout(100)
  shown2=preview(pt,'loop',lid,side);assert shown2['index']==shown['index']
  page.mouse.up();page.wait_for_timeout(450)
  after=loc.evaluate_all('ns=>ns.map(n=>n.dataset.id)');idx=shown2['index']
  assert after[:idx]+after[idx+1:]==before and len(after)==len(before)+1,(shown2,before,after)
  print('loop',side,'index',idx,'preview and release agree',flush=True)
 # A new independently drawn path, near the existing line, then insert on it.
 page.locator('[data-creation-tool="FREE_DRAW"]:visible').click()
 draw=page.locator('.free-draw-surface:visible');box=draw.bounding_box()
 # Draw in the upper half of the editing viewport, away from the panels.
 x=box['x']+box['width']*.25;y=box['y']+box['height']*.34
 page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+140,y,steps=12);page.mouse.move(x+230,y+90,steps=12);page.mouse.move(x+360,y+90,steps=12);page.mouse.up()
 page.locator('.free-draw-accept').click();page.wait_for_timeout(750)
 free=scope.locator('.free-path-branch').first;fid=free.get_attribute('data-branch-id');rail=free.locator('.free-path-rail')
 def railpoint(f):return rail.evaluate("""(p,f)=>{let q=p.getPointAtLength(p.getTotalLength()*f).matrixTransform(p.getScreenCTM());return [q.x,q.y]}""",f)
 for f in [.18,.56,.84]:
  q=railpoint(f);old=free.locator('.free-stop-anchor').count()
  page.mouse.move(*tool('STOP'));page.mouse.down();shown=preview(q,'free',fid)
  for dx,dy in [(1,1),(-1,1),(0,-1),(0,0)]:
   s=preview([q[0]+dx,q[1]+dy],'free',fid);assert abs(float(s['fraction'])-f)<.04
  page.mouse.up();page.wait_for_timeout(500)
  assert free.locator('.free-stop-anchor').count()==old+1
  print('free',f,'preview fraction',shown['fraction'],'release OK',flush=True)
 assert not errors,errors
 b.close()
