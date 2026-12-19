"""End-to-end: checkbox challenge, unified catalogue, branch import, period visibility."""
from playwright.sync_api import sync_playwright
import os, json
from pathlib import Path
url=os.environ.get('CLU_URL','http://127.0.0.1:4192/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-032'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded')
 check=page.locator('#clu-welcome-check');check.wait_for(timeout=60000)
 assert page.eval_on_selector('.welcome-dialog','el=>getComputedStyle(el,"::backdrop").backgroundColor')=='rgb(0, 0, 0)'
 check.click()
 page.locator('.welcome-grid button').first.wait_for()
 assert page.locator('.welcome-grid button').count()==9
 page.screenshot(path=str(out/'captcha.png'))
 page.get_by_text('Vérifier (facultatif)',exact=True).click()
 page.get_by_text('Même notre IA a un doute.',exact=False).wait_for()
 for i in [0,3,5,8]:page.locator('.welcome-grid button').nth(i).click()
 page.get_by_text('Vérifier (facultatif)',exact=True).click()
 page.locator('.welcome-dialog').wait_for(state='detached')
 page.locator('[data-nav-id=service]').click(timeout=60000)
 page.locator('.service-workspace:visible').wait_for(timeout=30000)
 page.locator('.service-empty button.primary').click()
 page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
 picker=page.locator('.service-unified-picker')
 picker.wait_for()
 page.screenshot(path=str(out/'catalogue.png'))
 assert picker.get_by_text('Avec préréglage',exact=True).is_visible()
 picker.get_by_role('button',name='Bus',exact=True).click()
 assert picker.get_by_text('Sans préréglage',exact=True).is_visible()
 picker.get_by_role('button',name='RER',exact=True).click()
 card=picker.locator('[data-preset-kind=preset]').filter(has_text='RER E')
 assert card.count()==1,card.all_text_contents()
 card.click()
 page.locator('.service-paper svg').wait_for(timeout=30000)
 state=lambda:page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1'))")
 l=state()['projects'][0]['lines'][0]
 assert len(l['stations'])==35 and len(l['routes'])==2
 assert len(set(s['displaySide'] for s in l['stations']))==2
 period=page.locator('.service-period-section select')
 period.select_option('')
 assert not page.locator('.service-paper svg').get_by_text('Journée',exact=False).count()
 page.screenshot(path=str(out/'E-hidden-period.png'))
 page.reload(wait_until='domcontentloaded')
 page.locator('[data-nav-id=service]').click(timeout=60000)
 page.locator('.service-period-section select').wait_for(timeout=60000)
 assert page.locator('.service-period-section select').input_value()==''
 assert not page.locator('.service-paper svg').get_by_text('Journée',exact=False).count()
 period=page.locator('.service-period-section select')
 period.select_option(label='Journée')
 assert page.locator('.service-paper svg').get_by_text('Journée',exact=False).count()
 period.select_option('')
 page.locator('[data-nav-id=file]').click()
 with page.expect_download(timeout=15000) as dl:
  page.get_by_role('button',name='Exporter un projet',exact=True).click()
 data=json.loads(Path(dl.value.path()).read_text())
 assert data['display']['showPeriod'] is False
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name='Exporter au format',exact=True).click()
 with page.expect_download(timeout=45000) as dl:
  page.get_by_role('button',name='SVG',exact=True).click()
 svg=Path(dl.value.path()).read_text()
 assert 'Journée' not in svg and 'RER E' in svg
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('dialog').get_by_role('button',name='Nouveau projet',exact=False).click()
 page.locator('.service-empty button.primary').click()
 page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
 picker=page.locator('.service-unified-picker')
 picker.get_by_role('button',name='Bus',exact=True).click()
 picker.get_by_role('textbox',name='Rechercher une ligne').fill('Est-Éclair')
 picker.locator('[data-preset-kind=blank]').filter(has_text='Est-Éclair').click()
 page.locator('.service-paper svg').wait_for(timeout=15000)
 st=state();blank=next(p for p in st['projects'] if p['id']==st['activeId'])['lines'][0]
 assert blank['stations']==[] and blank['identity']['$builtinLineIndex']['index']=='est-eclair'
 print('E imported, branch grid and hide/show persisted; errors:',errors,flush=True)
 assert not errors,errors
 b.close()
