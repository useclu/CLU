from playwright.sync_api import sync_playwright
import os
from pathlib import Path
base=Path(__file__).resolve().parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1280,'height':840})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(os.environ.get('CLU_URL','http://127.0.0.1:4180/'),wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 tabs=page.locator('.project-tab-name')
 page.get_by_role('button',name='Nouveau projet',exact=True).click();page.wait_for_timeout(500)
 names=tabs.all_text_contents();assert len(names)==2,names
 active=page.locator('.project-tab.active .project-tab-name').inner_text()
 inactive=next(n for n in names if n!=active)
 def close(name):
  page.get_by_role('button',name='Fermer le projet '+name,exact=True).click()
  modal=page.locator('.clu-close-project:visible');modal.wait_for()
  assert modal.locator('.clu-close-summary strong').inner_text()==name
  assert modal.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
  return modal
 dlg=close(inactive);dlg.get_by_role('button',name='Annuler',exact=True).click();page.wait_for_timeout(200)
 assert tabs.all_text_contents()==names
 dlg=close(inactive)
 dlg.get_by_role('button',name='Enregistrer une copie et fermer',exact=False).click();page.wait_for_timeout(600)
 assert tabs.all_text_contents()==[active],tabs.all_text_contents()
 old_id=page.locator('.project-active-pane.is-active').get_attribute('data-project-session')
 dlg=close(active);dlg.get_by_role('button',name='Fermer sans enregistrer',exact=False).click();page.wait_for_timeout(600)
 assert len(tabs.all_text_contents())==1 and page.locator('.project-active-pane.is-active').get_attribute('data-project-session')!=old_id
 print('close: inactive cancel, save copy, discard last and create fresh tab OK',flush=True)
 assert not errors,errors
 b.close()
