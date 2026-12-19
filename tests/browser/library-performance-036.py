from playwright.sync_api import sync_playwright,expect
import os,time
url=os.environ['CLU_URL'];projects=[{'id':f'project-{i}','title':f'Réseau {i:04d}','author':'Élodie' if i%2==0 else 'Vincent','type':'service' if i%3==0 else 'schematic','description':'Métro et tram fictifs','date':'2026-12-18','image':'projets/clu-demo-geographique.png','file':'projets/clu-demo-geographique.clu','social':'https://x.com/CLU'} for i in range(1500)]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1500,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 broken=True
 def route(r):
  if broken:r.abort()
  else:r.fulfill(json={'version':1,'projects':projects})
 page.route('**/bibliotheque/catalogue.json',route)
 page.goto(url+'communaute',wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=30000)
 expect(page.get_by_text('La Bibliothèque est indisponible.',exact=True)).to_be_visible(timeout=15000)
 broken=False;start=time.monotonic();page.get_by_role('button',name='Réessayer',exact=True).click()
 expect(page.locator('.library-card')).to_have_count(24,timeout=15000)
 print('1500 entries, first 24 cards',round(time.monotonic()-start,3),'seconds',flush=True)
 expect(page.locator('.library-section-head span')).to_contain_text('1500 créations')
 page.get_by_role('button',name='Afficher plus de créations',exact=False).click();expect(page.locator('.library-card')).to_have_count(48)
 query=page.get_by_role('searchbox',name='Rechercher un projet');start=time.monotonic();query.fill('reseau 1498 elodie metro')
 expect(page.locator('.library-card')).to_have_count(1);expect(page.locator('.lib-project-title')).to_have_text('Réseau 1498')
 print('accent-insensitive search',round(time.monotonic()-start,3),'seconds',flush=True)
 page.locator('.lib-bookmark').click();query.fill('');page.get_by_role('button',name='Enregistrés',exact=True).click()
 expect(page.locator('.library-card')).to_have_count(1);expect(page.locator('.lib-project-title')).to_have_text('Réseau 1498')
 page.reload(wait_until='domcontentloaded');page.get_by_role('button',name='Enregistrés',exact=True).click();expect(page.locator('.library-card')).to_have_count(1)
 assert not errors,errors
 print('Retry, paging, accent search and persistent bookmark: OK',flush=True)
 b.close()
