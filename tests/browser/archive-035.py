from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,json
url=os.environ['CLU_URL'];fixtures=Path(__file__).resolve().parent/'fixtures035'
style={'version':8,'sources':{},'layers':[{'id':'background','type':'background','paint':{'background-color':'#eeeeee'}}]}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 page.route('https://tiles.openfreemap.org/styles/**',lambda r:r.fulfill(json=style,headers={'Access-Control-Allow-Origin':'*'}))
 errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
 page.goto(url);page.get_by_text('Continuer',exact=True).click(timeout=30000)
 def file():page.locator('[data-nav-id=file]').click()
 def open_file(payload):
  file()
  with page.expect_file_chooser(timeout=10000) as fc:page.get_by_role('button',name='Ouvrir un projet',exact=False).click()
  fc.value.set_files(payload)
 def idb():
  return page.evaluate("""async()=>{let q=indexedDB.open('clu-classic-v2');let db=await new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=j});let a=db.transaction('workspace').objectStore('workspace').get('mode-workspaces');let data=await new Promise((r,j)=>{a.onsuccess=()=>r(a.result);a.onerror=j});db.close();return data}""")
 def service():return page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
 def menu_backup():
  file();page.get_by_role('button',name='Sauvegardes locales',exact=True).click()
  return page.get_by_role('dialog',name='Sauvegardes locales')
 def close_modal():page.locator('.p-dialog:visible .p-dialog-close-button').first.click()
 s=json.loads((fixtures/'schematic.clu').read_text());g=json.loads((fixtures/'geographic-empty.clu').read_text())
 mixed={'type':'CLU_CLASSIC_LIBRARY','entries':[{'id':'S','name':'Archive S','updatedAt':1,'project':s},{'id':'G','name':'Archive G','updatedAt':1,'project':g}]}
 open_file({'name':'mixed.json','mimeType':'application/json','buffer':json.dumps(mixed).encode()})
 expect(page.get_by_role('dialog',name='Mes projets')).to_be_visible(timeout=30000)
 assert any(e['name']=='Archive S' for e in idb()['schematic']['entries'])
 assert any(e['name']=='Archive G' for e in idb()['geographic']['entries'])
 close_modal()
 page.locator('[data-nav-id=service]').click()
 open_file(str(fixtures/'service.clu'))
 expect(page.locator('.service-paper:visible')).to_contain_text('Audit A',timeout=30000)
 original=service();assert len(original['openIds'])==2
 file();page.get_by_role('button',name='Nouveau projet',exact=False).click()
 dlg=page.get_by_role('dialog',name='Remplacer un projet')
 expect(dlg).to_be_visible()
 dlg.get_by_role('button',name='Annuler').click();assert service()['openIds']==original['openIds']
 file();page.get_by_role('button',name='Nouveau projet',exact=False).click()
 dlg.get_by_role('button',name='Enregistrer et remplacer',exact=False).click()
 expect(dlg).to_be_hidden()
 current=service()
 assert len(current['openIds'])==2 and current['openIds'][0]==original['openIds'][0]
 assert current['saved'][-1]['project']['name']=='Fixture D'
 # Export all Desserte projects, then reimport as copies.
 dlg=menu_backup()
 with page.expect_download(timeout=30000) as dl:dlg.get_by_role('button',name='Exporter les projets de ce mode').click()
 data=json.loads(Path(dl.value.path()).read_text());assert data['type']=='CLU_SERVICE_LIBRARY'
 close_modal()
 oldcount=len(service()['saved'])
 open_file({'name':'service-library.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
 expect(page.get_by_role('dialog',name='Mes projets')).to_be_visible(timeout=30000)
 assert len(service()['saved'])==oldcount+len(data['entries'])
 print('Mixed archives, Desserte replacement/cancel, per-mode archive roundtrip OK',flush=True)
 # Static paths must serve actual index HTML and render without server-side SPA fallback.
 for route in ['workspace','editor','faq','confidentialite','communaute']:
  r=page.goto(url+route,wait_until='domcontentloaded');assert r.status==200,(route,r.status)
  if route in ('workspace','editor'):
   expect(page.locator('.classic-workspace')).to_be_visible(timeout=30000);assert page.url.rstrip('/')==url.rstrip('/')
  elif route=='communaute':expect(page.get_by_text('Publier ma création',exact=True)).to_be_visible(timeout=30000)
  else:expect(page.locator('body')).not_to_be_empty()
  print('direct static route',route,'OK',flush=True)
 assert not errs,errs
 b.close()
