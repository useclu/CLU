from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,json
url=os.environ['CLU_URL']; fixtures=Path(os.environ.get('LOG',Path(__file__).resolve().parent/'fixtures035'))
style={'version':8,'sources':{},'layers':[{'id':'background','type':'background','paint':{'background-color':'#eeeeee'}}]}
modes=['schematic','geographic','service']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 def init():
  page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
  page.route('https://tiles.openfreemap.org/styles/**',lambda r:r.fulfill(json=style,headers={'Access-Control-Allow-Origin':'*'}))
  page.goto(url);page.get_by_text('Continuer',exact=True).click(timeout=30000)
  page.locator('.project-active-pane.is-active .editor-map-surface').wait_for(timeout=30000)
  return page
 def selected(page,mode):
  if mode=='schematic':expect(page.locator('.project-active-pane.is-active .editor-map-surface:visible')).to_have_count(1,timeout=30000)
  elif mode=='geographic':expect(page.locator('.geo-pane:visible')).to_have_count(1,timeout=30000)
  else:expect(page.locator('.service-workspace:visible')).to_have_count(1,timeout=30000)
 def goto(page,mode):
  page.locator('[data-nav-id='+mode+']').click();selected(page,mode)
 def open_file(page,path):
  page.locator('[data-nav-id=file]').click()
  with page.expect_file_chooser(timeout=10000) as fc:page.get_by_role('button',name='Ouvrir un projet',exact=False).click()
  fc.value.set_files(str(path))
 def idb(page):
  return page.evaluate("""async()=>{let q=indexedDB.open('clu-classic-v2');let db=await new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=j});let a=db.transaction('workspace').objectStore('workspace').get('mode-workspaces');let data=await new Promise((r,j)=>{a.onsuccess=()=>r(a.result);a.onerror=j});db.close();return data}""")
 for origin in modes:
  page=init();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  for dest in modes:
   goto(page,origin)
   # actual geographic project contains a network, not just an empty format
   path=Path.cwd()/'public/bibliotheque/projets/clu-demo-geographique.clu' if dest=='geographic' else fixtures/(dest+'.clu')
   open_file(page,path);selected(page,dest)
   if dest=='geographic':page.locator('.geo-rich-label').filter(has_text='Gentilly').first.wait_for(timeout=30000)
   if dest=='service':expect(page.locator('.service-paper:visible')).to_contain_text('Audit A',timeout=30000)
   expect(page.locator('.classic-project-tabs:visible .project-tab')).to_have_count(2,timeout=30000)
   for _ in range(60):
    page.wait_for_timeout(250)
    state=idb(page)
    if dest=='service' or (len(state[dest]['openIds'])==2 and state[dest]['activeId'] in [e['id'] for e in state[dest]['drafts']]):break
   state=idb(page)
   if dest=='service':
    expect(page.locator('.service-paper:visible')).to_contain_text('Audit A',timeout=10000)
    store=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
    assert len(store['openIds'])==2 and store['projects'][-1]['name']=='Fixture D'
   else:
    assert state['active']==dest
    bank=state[dest];assert len(bank['openIds'])==2,(origin,dest,bank['openIds'])
    project=next(e['project'] for e in bank['drafts'] if e['id']==bank['activeId'])
    if dest=='geographic':assert project['line']['cluGeography']['lines']
    else:assert project['line']['color']=='#ab12cd' and not project['line'].get('cluGeography')
   print(origin,'->',dest,'OK',flush=True)
  # Full destination cannot silently overwrite either of the two existing tabs.
  before=idb(page)['geographic']['openIds']
  open_file(page,Path.cwd()/'public/bibliotheque/projets/clu-demo-geographique.clu')
  expect(page.locator('.classic-notice')).to_contain_text('Deux projets maximum')
  assert idb(page)['geographic']['openIds']==before
  assert not errors,errors
  page.close()
 page=init();goto(page,'service');page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name='Exporter au format',exact=True).click()
 page.get_by_role('button',name='PNG',exact=True).click()
 expect(page.locator('.service-notice')).to_contain_text('Ajoute une ligne avant d’exporter')
 page.locator('[data-nav-id=file]').click();page.get_by_role('button',name='Partager le projet').click()
 expect(page.locator('.service-notice')).to_contain_text('Ajoute une ligne avant de partager')
 print('empty service feedback and destination capacity OK',flush=True)
 page.close();b.close()
