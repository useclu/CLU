from playwright.sync_api import sync_playwright
from pathlib import Path
import os,re
base=Path(__file__).resolve().parent
url=os.environ.get('CLU_URL','http://127.0.0.1:4199/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM',str(base/'chromium')),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1440,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=60000)
 root=page.locator('main.classic-workspace')
 def custom():
  page.locator('[data-nav-id=customize]').click(timeout=10000)
  return page.locator('.clu-custom-floating')
 def sel(panel,label,value):
  panel.locator('label').filter(has_text=re.compile("^"+re.escape(label))).locator('select').select_option(value,timeout=4500);page.wait_for_timeout(80)
 def order():return page.locator('[data-nav-id]').evaluate_all('es=>es.map(e=>e.dataset.navId)')
 def geometry():
  return root.evaluate("""e=>Object.fromEntries([...e.querySelectorAll('[data-nav-id],.classic-nav-group')].map(x=>{let r=x.getBoundingClientRect();return [x.dataset.navId||x.className.match(/group-[0-9]/)[0],{x:r.x,y:r.y,w:r.width,h:r.height}]}))""")
 def stable_swap(panel,button,ids):
  before=geometry()
  panel.get_by_role('button',name=button,exact=True).click()
  page.wait_for_timeout(100)
  after=geometry()
  assert len([x for x in after if x.startswith('group-')])==3
  for key in before:
   if key not in ids: assert abs(before[key]['x']-after[key]['x'])<1 and abs(before[key]['y']-after[key]['y'])<1,(button,key,before[key],after[key])
  assert abs(min(before[x]['x'] for x in ids)-min(after[x]['x'] for x in ids))<1
  assert before[ids[0]]['x']!=after[ids[0]]['x']
 def measure():
  return root.evaluate("""e=>({header:e.querySelector('.classic-header').getBoundingClientRect().height,buttons:[...e.querySelectorAll('[data-nav-id]')].map(x=>({id:x.dataset.navId,w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height})),tool:e.querySelector('.toolbox-area,.geo-toolbar')?.getBoundingClientRect().width,stack:e.querySelector('.classic-dock-stack,.geo-toolbar')?.getBoundingClientRect().height})""")
 panel=custom()
 panel.get_by_role('button',name='Apparence',exact=True).click()
 baseline=measure();sel(panel,'Libellés','icons');icons=measure();sel(panel,'Libellés','text');txt=measure()
 print('sizes',baseline,icons,txt,flush=True)
 assert icons['header']<baseline['header'] and txt['header']<baseline['header']
 assert sum(x['w'] for x in icons['buttons'])<sum(x['w'] for x in baseline['buttons'])
 assert icons['tool']<baseline['tool'] and txt['tool']<baseline['tool']
 assert icons['stack']<baseline['stack'] and txt['stack']<baseline['stack']
 sel(panel,'Thème','light');panel.get_by_role('button',name='Émeraude',exact=True).click();page.wait_for_timeout(200)
 assert root.evaluate("e=>getComputedStyle(e).backgroundImage.includes('radial-gradient')")
 assert not page.locator('html').evaluate("e=>e.classList.contains('dark-mode')")
 page.screenshot(path=str(base/'custom-light-030r3.png'))
 sel(panel,'Thème','dark');page.wait_for_timeout(150);assert page.locator('html').evaluate("e=>e.classList.contains('dark-mode')")
 page.screenshot(path=str(base/'custom-dark-030r3.png'))
 sel(panel,'Libellés','both')
 panel.get_by_role('button',name='Disposition',exact=True).click()
 expected=order();assert panel.locator('[data-order-id]').count()==len(expected)
 stable_swap(panel,'Monter Géographique',['geographic','schematic'])
 expected[expected.index('geographic')-1:expected.index('geographic')+1]=['geographic','schematic']
 assert order()==expected,(order(),expected)
 stable_swap(panel,'Monter Bibliothèque',['community','tools'])
 assert order()!=expected
 stable_swap(panel,'Monter Rétablir',['redo','undo'])
 stable_swap(panel,'Monter Réglages',['settings','customize'])
 panel.get_by_role('button',name='Apparence',exact=True).click();sel(panel,'Libellés','icons');panel.get_by_role('button',name='Disposition',exact=True).click()
 def bounds():
  return root.evaluate("""e=>{let a=e.querySelector('.clu-project-strip').getBoundingClientRect(),p=e.querySelector('.clu-project-positioner').getBoundingClientRect(),b=[...e.querySelectorAll(':scope>.classic-body')].find(x=>x.getBoundingClientRect().height>0).getBoundingClientRect(),h=e.querySelector('.classic-header').getBoundingClientRect();let box=r=>({x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom});return {a:box(a),p:box(p),b:box(b),h:box(h)}}""")
 for dock in ['top','bottom','left','right']:
  sel(panel,'Barre principale',dock)
  for corner in ['top-left','top-right','bottom-left','bottom-right']:
   sel(panel,'Encoche projets & zoom',corner)
   page.wait_for_timeout(80);z=bounds()
   assert z['b']['h']>250,(dock,corner,z)
   assert abs(z['p']['x']-z['a']['x'])<3 if corner.endswith('left') else abs(z['p']['right']-z['a']['right'])<3,(dock,corner,z)
   assert z['a']['bottom']<=z['b']['y']+1 if corner.startswith('top') else z['a']['y']>=z['b']['bottom']-1,(dock,corner,z)
 print('all 16 edge combinations OK',flush=True)
 sel(panel,'Barre principale','top');sel(panel,'Encoche projets & zoom','top-right');sel(panel,'Encoche projets & zoom','free')
 page.wait_for_timeout(100);z=bounds();assert abs(z['a']['y']-z['b']['y'])<7,z
 assert abs(z['p']['right']-z['a']['right'])<3,z
 handle=page.get_by_role('button',name='Déplacer l’encoche',exact=True);h=handle.bounding_box()
 page.mouse.move(h['x']+h['width']/2,h['y']+h['height']/2);page.mouse.down();page.mouse.move(h['x']+h['width']/2-170,h['y']+h['height']/2+180,steps=8);page.mouse.up()
 after=bounds();print('free drag',z['p'],after['p'],flush=True);assert after['p']['y']>z['p']['y']+100 and after['p']['x']<z['p']['x']-90
 expected=order();panel.get_by_role('button',name='Appliquer',exact=True).click()
 saved=page.evaluate("JSON.parse(localStorage.getItem('clu.workspace.preferences'))");assert saved['islandDock']=='free' and saved['islandY']>0
 for mode in ['geographic','service','schematic']:
  page.locator('[data-nav-id='+mode+']').click();page.wait_for_timeout(300)
  if mode=='geographic':page.locator('.geo-body:visible').wait_for(timeout=15000)
  if mode=='service':page.locator('.service-workspace:visible').wait_for(timeout=15000)
  panel=custom();ids=panel.locator('[data-order-id]').evaluate_all('es=>es.map(x=>x.dataset.orderId)')
  assert ids==order(),(mode,ids,order())
  assert all(x in ids for x in ['community','customize','settings','schematic','geographic','service'])
  if mode=='service':assert 'display' in ids
  if mode=='schematic':assert ids==expected
  else:
   panel.get_by_role('button',name='Apparence',exact=True).click()
   sel(panel,'Libellés','both');full=measure();sel(panel,'Libellés','icons');compact=measure();sel(panel,'Libellés','text');textonly=measure()
   assert compact['header']<full['header'] and textonly['header']<full['header'],(mode,full,compact,textonly)
   panel.get_by_role('button',name='Disposition',exact=True).click()
   panel.get_by_role('button',name='Apparence',exact=True).click();sel(panel,'Libellés','both');panel.get_by_role('button',name='Disposition',exact=True).click()
   stable_swap(panel,'Monter Géographique',['geographic','schematic'])
   orderSaved=order()
   creation=panel.locator('[data-creation-order-id]').evaluate_all('es=>es.map(x=>x.dataset.creationOrderId)')
   toolbar=page.locator('.geo-toolbar:visible [data-creation-tool-id]')
   assert toolbar.evaluate_all('es=>es.map(x=>x.dataset.creationToolId)')==creation,(mode,creation)
   panel.get_by_role('button',name='Monter Centrer',exact=True).click()
   creation[-2:]=[creation[-1],creation[-2]]
   assert toolbar.evaluate_all('es=>es.map(x=>x.dataset.creationToolId)')==creation,(mode,creation)
   panel.get_by_role('button',name='Appliquer',exact=True).click()
   storage=page.evaluate("(mode)=>JSON.parse(localStorage.getItem('clu.workspace.nav.'+mode))",mode)
   assert [x for x in storage if x in orderSaved]==orderSaved
   pref=page.evaluate("(mode)=>JSON.parse(localStorage.getItem('clu.workspace.preferences.'+mode))",mode)
   assert pref['geoToolOrder' if mode=='geographic' else 'serviceToolOrder']==creation
   continue
  page.keyboard.press('Escape')
 page.reload(wait_until='domcontentloaded');page.locator('[data-nav-id=customize]').wait_for(timeout=20000);page.wait_for_timeout(400)
 assert order()==expected,(order(),expected)
 assert root.evaluate("e=>e.classList.contains('island-free')")
 print('mode-specific order + reload OK; errors:',errors,flush=True)
 assert not errors,errors
 b.close()
