from playwright.sync_api import sync_playwright
from pathlib import Path
import os
base=Path(__file__).resolve().parent
url=os.environ.get('CLU_URL','http://127.0.0.1:4180/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1366,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 page.evaluate("document.documentElement.classList.add('dark-mode')")
 page.locator('[data-creation-tool="ANNOTATION"]:visible').click()
 # Adding the annotation launches its properties.
 ann=page.locator('.annotation-properties:visible')
 ann.wait_for(state='visible',timeout=5000)
 ann.locator('textarea').fill('Essai CLU')
 for name in ['Gras','Italique','Souligné','Surligner']:
  button=ann.get_by_role('button',name=name,exact=True);button.click();assert button.get_attribute('aria-pressed')=='true'
 color=ann.locator('#annotation-color-value');color.fill('#123456');color.press('Tab')
 hl=ann.locator('#annotation-highlight-color');hl.fill('#fedcba');hl.press('Tab')
 print('annotation',ann.evaluate("""n=>{let r=n.getBoundingClientRect();return {width:r.width,scroll:n.scrollWidth,buttons:[...n.querySelectorAll('.annotation-styles button')].map(e=>({text:e.innerText,width:e.clientWidth,scroll:e.scrollWidth,height:e.clientHeight}))}}"""),flush=True)
 assert ann.evaluate('n=>n.scrollWidth<=n.clientWidth+1')
 assert ann.locator('.annotation-styles button').evaluate_all('ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1)')
 page.get_by_role('button',name='Fermer',exact=True).last.click();page.wait_for_timeout(300)
 text=scope.locator('.free-annotation').first
 assert 'Essai CLU' in text.inner_text()
 # two projects: choose the inactive one, cancel once, then replace and save copy.
 old=page.locator('.project-tab-name').all_text_contents();assert len(old)==1
 page.get_by_role('button',name='Fichier',exact=True).click();page.locator('.classic-menu-items:visible button').filter(has_text='Nouveau projet').first.click();page.wait_for_timeout(500)
 tabs=page.locator('.project-tab-name');names=tabs.all_text_contents();assert len(names)==2
 active=page.locator('.project-tab.active .project-tab-name').inner_text();inactive=next(n for n in names if n!=active)
 def replacement():
  page.get_by_role('button',name='Fichier',exact=True).click()
  page.locator('.classic-menu-items:visible button').filter(has_text='Nouveau projet').first.click()
  modal=page.locator('.clu-replace-project:visible');modal.wait_for(state='visible')
  cards=modal.locator('.clu-replace-grid button');assert cards.count()==2
  return modal
 modal=replacement();modal.locator('.clu-replace-grid button').filter(has_text=inactive).click()
 assert modal.locator('.clu-replace-grid button[aria-pressed=true] strong').inner_text()==inactive
 modal.get_by_role('button',name='Annuler',exact=True).click();page.wait_for_timeout(350);assert tabs.all_text_contents()==names
 modal=replacement();modal.locator('.clu-replace-grid button').filter(has_text=inactive).click()
 modal.get_by_role('button',name='Enregistrer une copie et remplacer',exact=True).click();page.wait_for_timeout(650)
 after=tabs.all_text_contents();assert len(after)==2 and active in after and inactive not in after,after
 print('replacement',names,'->',after,'inactive project replaced',flush=True)
 assert not errors,errors; b.close()
