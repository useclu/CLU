"""Desserte correspondence rendering, live editor, export and library navigation."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from xml.etree import ElementTree as ET
import os,re,json
url=os.environ.get('CLU_URL','http://127.0.0.1:4198/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-033-r1'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1,color_scheme='dark',accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=60000)
 page.locator('[data-nav-id=service]').click(timeout=60000)
 page.locator('.service-empty button.primary').click()
 page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
 pk=page.locator('.service-unified-picker')
 pk.get_by_role('button',name='Métro',exact=True).click()
 pk.locator('[data-preset-kind=preset]').get_by_text('Ligne 14',exact=True).click()
 page.locator('.service-paper svg').wait_for(timeout=30000)
 page.locator('.p-dialog-mask').wait_for(state='hidden',timeout=15000)
 def current():
  state=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
  return next(p for p in state['projects'] if p['id']==state['activeId'])['lines'][0]
 def find(name):return next(s['id'] for s in current()['stations'] if name in s['name'])
 def label(id):return page.locator(f'.service-paper [data-station-id="{id}"]')
 def row(id):return label(id).locator('..')
 def data(id):return next(s for s in current()['stations'] if s['id']==id)
 def geometry(id):
  return label(id).evaluate("""e=>{const node=e.parentElement,t=node.querySelector('text').getBBox();return {right:t.x+t.width,badges:[...node.querySelectorAll('[data-connection-badge]')].map(g=>({name:g.dataset.connectionBadge,x:g.transform.baseVal.getItem(0).matrix.e,y:g.transform.baseVal.getItem(0).matrix.f,w:g.getBBox().width,h:g.getBBox().height}))}}""")
 pleyel,lazare=find('Pleyel'),find('Lazare')
 for sid in [pleyel,lazare]:
  g=geometry(sid);assert g['badges'][0]['x']-g['right']>=11,(sid,g)
 g=geometry(lazare);assert len(g['badges'])==8 and len({b['y'] for b in g['badges']})==1,g
 assert g['badges'][-1]['name']=='Gare grandes lignes' and g['badges'][-1]['h']==18,g
 assert row(pleyel).locator('[data-badge-role=transfer] image').count()==2
 label(lazare).scroll_into_view_if_needed()
 page.screenshot(path=str(out/'14-before.png'),scale='css')
 label(lazare).click();page.locator('button.geo-connections-action').click()
 dialog=page.locator('.p-dialog:visible').first
 dialog.get_by_text('Correspondance piétonne',exact=True).click()
 assert data(lazare)['details']['connections'][-1]['$serviceConnection']['walk']
 expect(row(lazare).locator('[data-connection-badge="Gare grandes lignes"] [data-badge-role=transfer] image')).to_have_count(1)
 dialog.locator('.transfer-toggle').first.click()
 dialog.get_by_text('Activer un déplacement',exact=True).click()
 assert data(lazare)['details']['connections'][0]['$modeConnection']['transfer']['mode']=='WALK'
 expect(row(lazare).locator('[data-connection-badge="3"] [data-badge-role=transfer] image')).to_have_count(1)
 dialog.locator('input[id$="_durationMinutes"]').first.fill('6')
 assert data(lazare)['details']['connections'][0]['$modeConnection']['transfer']['durationMinutes']==6
 expect(row(lazare).locator('[data-badge-role=transfer] text').filter(has_text='6 min')).to_have_count(1)
 # Add a text ornament and move it below the line index.
 dialog.get_by_role('button',name='Décoration',exact=True).first.click()
 editor=page.get_by_role('dialog',name='Éditeur de décoration')
 editor.get_by_text('Afficher une décoration',exact=True).click()
 editor.get_by_role('tab',name='Texte',exact=True).click()
 editor.locator('textarea').fill('Accès test')
 editor.get_by_role('combobox').click()
 page.get_by_role('option',name='En dessous',exact=True).click()
 ornament=data(lazare)['details']['connections'][0]['$modeConnection']['elements'][0]['$modeConnectionElement']['ornament']
 assert ornament['position']=='BOTTOM' and ornament['$textOrnament']['text']=='Accès test',ornament
 expect(row(lazare).locator('[data-badge-role=ornament] text').filter(has_text='Accès test')).to_have_count(1)
 editor.locator('.p-dialog-close-button').click()
 dialog.get_by_role('button',name='Fermer',exact=True).last.click()
 label(lazare).scroll_into_view_if_needed()
 page.screenshot(path=str(out/'14-decorated.png'),scale='css')
 # Airport name is also editable in its dedicated service ornament.
 orly=find('Aéroport')
 label(orly).click()
 page.locator('button.geo-connections-action').click()
 airport_group=next(i for i,g in enumerate(data(orly)['details']['connections']) if any(e['$serviceConnectionElement']['service']=='AIRPORT' for e in g.get('$serviceConnection',{}).get('elements',[])))
 dialog.locator('.connection-card').nth(airport_group).get_by_role('button',name='Décoration',exact=True).click()
 editor.locator('input[type=text]').fill('Orly test')
 expect(row(orly).locator('[data-badge-role=ornament] text').filter(has_text='Orly test')).to_have_count(1)
 editor.locator('.p-dialog-close-button').click()
 dialog.get_by_role('button',name='Fermer',exact=True).last.click()
 # Reload the saved working project, then export SVG and PNG.
 page.reload(wait_until='domcontentloaded')
 page.locator('[data-nav-id=service]').click()
 page.locator('.service-paper svg').wait_for(timeout=30000)
 expect(row(lazare).locator('[data-badge-role=ornament] text').filter(has_text='Accès test')).to_have_count(1)
 for fmt in ['SVG','PNG']:
  page.locator('[data-nav-id=file]').click()
  page.get_by_role('button',name='Exporter au format',exact=True).click()
  with page.expect_download(timeout=60000) as dl:page.get_by_role('button',name=fmt,exact=True).click()
  path=out/('14-decorated.'+fmt.lower());dl.value.save_as(str(path))
  if fmt=='SVG':
   root=ET.parse(path).getroot();assert any(g.attrib.get('data-badge-role')=='transfer' for g in root.iter())
   assert any(g.attrib.get('data-badge-role')=='ornament' and 'Accès test' in ''.join(g.itertext()) for g in root.iter())
  else:
   from PIL import Image
   im=Image.open(path);assert im.width>1000 and im.height>1000;im.verify()
 print('033: exact alignment, no unnecessary wrap, real walking/duration and text/airport decoration edits, reload and SVG/PNG export OK')
 # Open the third choice and verify it lands in the shared library, filtered to Desserte.
 # Use the actual edited project as a test-only published creation. The real
 # catalogue bundled with CLU contains no Desserte entry yet.
 state=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
 source=next(p for p in state['projects'] if p['id']==state['activeId'])
 original_id=source['id']
 fixture={'format':'clu-desserte','schema':1,'project':source}
 catalogue={'version':1,'projects':[{'id':'test-desserte','title':'Desserte de test','author':'Test','description':'Fixture locale','date':'2026-12-18','type':'service','image':'projets/test-desserte.png','file':'projets/test-desserte.clu'}]}
 page.route('**/bibliotheque/catalogue.json',lambda route:route.fulfill(json=catalogue))
 page.route('**/bibliotheque/projets/test-desserte.clu',lambda route:route.fulfill(json=fixture))
 page.route('**/bibliotheque/projets/test-desserte.png',lambda route:route.fulfill(path=str(out/'14-before.png'),content_type='image/png'))
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name=re.compile(r'Nouveau projet Ctrl')).click()
 page.locator('.service-empty button.primary').click()
 page.get_by_role('button',name='Retrouver un projet dans la bibliothèque',exact=False).click()
 expect(page.locator('.library-filters').get_by_role('button',name='Desserte',exact=True)).to_have_attribute('aria-pressed','true',timeout=20000)
 assert 'type=service' in page.url,page.url
 page.get_by_role('link',name='Ouvrir dans CLU',exact=True).click()
 expect(page.locator('.service-paper svg')).to_be_visible(timeout=30000)
 page.wait_for_function('''()=>{const s=JSON.parse(localStorage.getItem('clu.desserte.library.v1'));return s.projects.find(p=>p.id===s.activeId)?.name==='Desserte de test'}''',timeout=30000)
 opened=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
 assert len(opened['openIds'])==2 and original_id in opened['openIds']
 assert next(p for p in opened['projects'] if p['id']==original_id)==source
 assert next(p for p in opened['projects'] if p['id']==opened['activeId'])['lines']==source['lines']
 assert not errors,errors
 print('033: shared library entry, Desserte filter, full import with two tabs, no page errors OK')
 browser.close()
