from playwright.sync_api import sync_playwright
from pathlib import Path
import json,os
url=os.environ.get('CLU_URL','http://127.0.0.1:4180/')
cases=[('Métro','Ligne 1'),('RER','RER A'),('Transilien','Transilien P'),('Tramway','Tramway T2'),('Tram-train','TT4'),('VAL','CDGVAL'),('Téléphérique','Câble C1'),('Funiculaire','Funiculaire de Montmartre')]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 results=[]
 for mode,line in cases:
  page=browser.new_page(viewport={'width':1600,'height':1000})
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  try:
   page.goto(url,wait_until='domcontentloaded')
   page.get_by_text('Continuer',exact=True).click(timeout=12000)
   page.get_by_role('button',name='Fichier',exact=True).click()
   page.get_by_text('Utiliser un préréglage',exact=True).click()
   page.get_by_role('button',name=mode,exact=True).click()
   page.get_by_role('button',name=line,exact=True).click(timeout=7000)
   page.get_by_role('button',name='Charger le préréglage',exact=True).click()
   page.wait_for_timeout(900)
   scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
   def info():
    return scope.evaluate("""scope=>{const v=scope.closest('.editor-content').getBoundingClientRect();const branches=[...scope.querySelectorAll('.branch-wrapper[data-branch-id]:not(.free-path-branch)')].map(e=>{const markers=[...e.querySelectorAll(':scope > .branch-elements > .stop-wrapper')].map(s=>{const d=s.querySelector('.dot-wrapper > .dot')||s.querySelector('.dot-wrapper'),r=d.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {id:s.dataset.id,label:s.querySelector('.names').innerText,x,y,w:r.width,h:r.height,gap:parseFloat(s.style.getPropertyValue('--clu-label-gap'))||0}}); const rails=[...e.querySelectorAll(':scope > .line > svg > g[data-line-id] > path')].map(g=>g.getPointAtLength(0).matrixTransform(g.getScreenCTM()).y).filter(Number.isFinite);const gaps=[];for(let i=1;i<markers.length;i++){const a=markers[i-1],b=markers[i],x=(a.x+b.x)/2,y=(a.y+b.y)/2;if(x>v.left+16&&x<v.right-16&&y>v.top+16&&y<v.bottom-16&&scope.contains(document.elementFromPoint(x,y)))gaps.push({x,y});}return {id:e.dataset.branchId,markers,rails,gaps}});return {branches,zoom:scope.closest('.editor-zoom-transform').dataset.viewZoom,selection:scope.querySelectorAll('[data-clu-layer-selected]').length}}""")
   d=info(); n=sum(len(x['markers']) for x in d['branches'])
   assert n>0
   deviations=[min(abs(m['y']-y) for y in br['rails']) for br in d['branches'] if br['rails'] for m in br['markers']]
   dd=max(deviations,default=0)
   assert dd<.2,(mode,dd)
   b=next((br for br in d['branches'] if br['gaps']),None)
   assert b, d
   target=b['gaps'][len(b['gaps'])//2]
   tb=page.locator('[data-creation-tool="STOP"]:visible').bounding_box()
   page.mouse.move(tb['x']+tb['width']/2,tb['y']+tb['height']/2)
   page.mouse.down();page.mouse.move(target['x'],target['y'],steps=1)
   page.mouse.up();page.wait_for_timeout(500)
   after=info(); nn=sum(len(x['markers']) for x in after['branches'])
   old_b=len(b['markers']); new_b=len(next(br['markers'] for br in after['branches'] if br['id']==b['id']))
   assert nn==n+1 and new_b==old_b+1,(mode,n,nn,old_b,new_b)
   assert not errors,errors
   result={'mode':mode,'line':line,'stations':n,'branches':len(d['branches']),'max_marker_offset_px':round(dd,3),'quick_drop':nn,'on_correct_branch':True,'labels_adjusted':sum(m['gap']>0 for br in d['branches'] for m in br['markers']),'selection':after['selection']}
   assert after['selection']==0
   results.append(result)
   print(json.dumps(result,ensure_ascii=False),flush=True)
  except Exception as e:
   print('FAIL',mode,line,str(e)[:1600], 'errors',errors,flush=True)
  finally:page.close()
 browser.close()
 assert len(results)==len(cases), results
