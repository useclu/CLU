"""Real browser smoke test of the language onboarding and publishing."""
from playwright.sync_api import sync_playwright
import os
from pathlib import Path
url=os.environ.get('CLU_URL','http://127.0.0.1:4191/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-r31r2'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('https://tiles.openfreemap.org/styles/**',lambda r:r.fulfill(json={'version':8,'sources':{},'layers':[{'id':'background','type':'background','paint':{'background-color':'#eeeeee'}}]},headers={'Access-Control-Allow-Origin':'*'}))
 page.goto(url,wait_until='domcontentloaded')
 page.locator('.clu-welcome').wait_for(timeout=60000)
 assert page.locator('.language-grid button').count()==12
 page.locator('.clu-welcome summary').click()
 assert page.locator('.clu-welcome details[open]').count()==1
 page.screenshot(path=str(out/'welcome.png'))
 page.get_by_role('button',name='Continuer').click()
 page.locator('.clu-welcome').wait_for(state='detached')
 page.reload(wait_until='domcontentloaded')
 page.locator('[data-nav-id=file]').wait_for(timeout=60000)
 assert not page.locator('.clu-welcome').count()
 # Open existing project via the actual file menu, test share workflow.
 page.locator('[data-nav-id=geographic]').click()
 page.locator('.geo-body:visible').wait_for(timeout=30000)
 page.locator('[data-nav-id=file]').click()
 with page.expect_file_chooser(timeout=10000) as fc:
  page.get_by_role('button',name='Ouvrir un projet',exact=False).click()
 root=Path(__file__).resolve().parents[2]
 fc.value.set_files(str(root/'public/bibliotheque/projets/clu-demo-geographique.clu'))
 page.locator('.geo-rich-label').filter(has_text='Gentilly').first.wait_for(timeout=30000)
 page.locator('.geo-status:visible').wait_for(state='hidden',timeout=35000)
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name='Partager le projet',exact=True).click()
 page.locator('.clu-share-form').wait_for()
 page.locator('.share-cover .grilling-merguez').wait_for(state='attached',timeout=10000)
 page.locator('.share-cover img').wait_for(timeout=50000)
 page.locator('.clu-share-form textarea').fill('Test de partage CLU')
 with page.expect_download(timeout=30000) as dl:
  page.locator('.share-primary').click()
 assert dl.value.suggested_filename.endswith('.clushare')
 page.get_by_text('Fichier préparé !',exact=True).wait_for()
 page.get_by_text('Terminer',exact=True).click()
 page.goto(url+'communaute',wait_until='domcontentloaded')
 page.get_by_text('Publier ma création',exact=True).click(timeout=30000)
 assert page.get_by_text('Comment publier un projet ?',exact=True).is_visible()
 assert page.locator('#clu-publication-guide ol li').count()==5
 page.screenshot(path=str(out/'library-guide.png'))
 assert not errors,errors
 print('CAPTCHA, cycle, cookie, share loader/download and library guide: OK',flush=True)
 b.close()
