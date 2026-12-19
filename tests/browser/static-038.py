"""Check real production routes as served by a plain static HTTP server."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urljoin
from pathlib import Path
import os
url=os.environ['CLU_URL']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1440,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.context.add_cookies([{'name':'clu_welcome_038_v1','value':'1','url':url}])
 for path in ['','communaute/','faq/','confidentialite/','workspace/','editor/','404.html','bibliotheque/catalogue.json','LICENSE.txt','NOTICE.txt','version.txt','.nojekyll','licenses/LICENSE-FiraSans-OFL','licenses/LICENSE-D-DIN-PRO-OFL']:
  res=page.request.get(urljoin(url,path));assert res.ok,(path,res.status)
 for path,selector in [('','[data-nav-id=file]'),('communaute/','.library-page'),('faq/','h1'),('confidentialite/','.privacy-page'),('workspace/','[data-nav-id=file]'),('editor/','[data-nav-id=file]')]:
  page.goto(urljoin(url,path),wait_until='domcontentloaded')
  expect(page.locator(selector).first).to_be_visible(timeout=30000)
  print(path or '/',page.url,flush=True)
 page.goto(urljoin(url,'confidentialite/'),wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='Confidentialité et données locales')).to_be_visible(timeout=15000)
 expect(page.locator('.privacy-page')).to_contain_text('Géoplateforme')
 expect(page.locator('.privacy-page')).to_contain_text('rien n’est publié automatiquement')
 assert not errors,errors
 print('Static direct routes, privacy notice and public release files OK',flush=True)
 b.close()
