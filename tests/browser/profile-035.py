from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,json,re
url=os.environ['CLU_URL']
out=Path(os.environ.get('LOG',os.environ.get('CLU_TEST_OUT','/tmp/clu-035-profile')));out.mkdir(parents=True,exist_ok=True)
style={'version':8,'sources':{},'layers':[{'id':'background','type':'background','paint':{'background-color':'#eeeeee'}}]}
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  def newpage():
    page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    page.route('https://tiles.openfreemap.org/styles/**',lambda r:r.fulfill(json=style,headers={'Access-Control-Allow-Origin':'*'}))
    page.on('pageerror',lambda e:print('pageerror',str(e),flush=True))
    page.goto(url,wait_until='domcontentloaded')
    page.get_by_text('Continuer',exact=True).click(timeout=60000)
    page.locator('.project-active-pane.is-active .editor-map-surface').wait_for(timeout=30000)
    return page
  def file(page):
    page.locator('[data-nav-id=file]').click()
  def save(page,name):
    file(page);page.get_by_role('button',name='Enregistrer une copie',exact=False).click()
    dialog=page.get_by_role('dialog',name='Enregistrer une copie')
    dialog.locator('input').fill(name)
    dialog.locator('button[type=submit]').click()
    dialog.wait_for(state='hidden',timeout=20000)
  def idb(page):
    return page.evaluate("""async()=>{let q=indexedDB.open('clu-classic-v2');let db=await new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=j});let store=db.transaction('workspace').objectStore('workspace');let a=store.get('mode-workspaces');let data=await new Promise((r,j)=>{a.onsuccess=()=>r(a.result);a.onerror=j});db.close();return data}""")
  page=newpage()
  save(page,'AUDIT-SCHEMATIQUE')
  page.locator('[data-nav-id=geographic]').click()
  page.locator('.geo-pane').first.wait_for(timeout=30000)
  save(page,'AUDIT-GEOGRAPHIQUE')
  page.locator('[data-nav-id=service]').click()
  page.locator('.service-empty button.primary').click()
  page.get_by_role('button',name='Utiliser un préréglage & lignes personnalisées',exact=False).click()
  pk=page.locator('.service-unified-picker')
  pk.get_by_role('button',name='Métro',exact=True).click()
  pk.locator('[data-preset-kind=preset]').get_by_text('Ligne 14',exact=True).click()
  page.locator('.service-paper svg').wait_for(timeout=30000)
  page.locator('.p-dialog-mask').wait_for(state='hidden',timeout=15000)
  page.once('dialog',lambda d:d.accept('AUDIT-DESSERTE'))
  file(page);page.get_by_role('button',name='Enregistrer une copie',exact=False).click()
  saved=page.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1')).saved.map(p=>p.project.name)")
  state=idb(page)
  print('ORIGINAL IDB:',{k:[e['name'] for e in state[k]['entries']] for k in ['schematic','geographic']},'service saved:',saved,flush=True)
  file(page);page.get_by_role('button',name='Sauvegardes locales',exact=True).click()
  dlg=page.get_by_role('dialog',name='Sauvegardes locales')
  print('Backup menu:',dlg.get_by_role('button').all_text_contents(),flush=True)
  with page.expect_download(timeout=35000) as d:
    dlg.get_by_role('button',name='Exporter une sauvegarde',exact=True).click()
  path=out/'profile-audit-fixture.json';d.value.save_as(str(path))
  profile=json.loads(path.read_text())
  assert profile['profileVersion']==2 and 'modeWorkspaces' in profile
  assert all(n in path.read_text() for n in ['AUDIT-SCHEMATIQUE','AUDIT-GEOGRAPHIQUE','AUDIT-DESSERTE'])
  print('PROFILE KEYS:',list(profile),'has target IDs:',{n:n in path.read_text() for n in ['AUDIT-SCHEMATIQUE','AUDIT-GEOGRAPHIQUE','AUDIT-DESSERTE']},flush=True)
  # New isolated context. No actual user data.
  fresh=newpage()
  save(fresh,'PROJET-LOCAL-AVANT')
  fresh.on('dialog',lambda d:d.accept())
  file(fresh);fresh.get_by_role('button',name='Sauvegardes locales',exact=True).click()
  fresh.get_by_role('dialog',name='Sauvegardes locales').locator('input[type=file]').set_input_files(str(path))
  fresh.get_by_role('button',name='Importer',exact=True).click(timeout=15000)
  fresh.wait_for_timeout(5000)
  fres=fresh.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1')||'null')?.saved?.map(p=>p.project.name)")
  st=idb(fresh)
  print('RESTORED:',{k:[e['name'] for e in st[k]['entries']] for k in ['schematic','geographic']} if st else None,'service:',fres,flush=True)
  assert [e['name'] for e in st['schematic']['entries']]==['AUDIT-SCHEMATIQUE']
  assert [e['name'] for e in st['geographic']['entries']]==['AUDIT-GEOGRAPHIQUE']
  assert fres==['AUDIT-DESSERTE']
  # Restore a historical partial profile. The modern banks must survive.
  old=out/'old-profile.json';old.write_text(json.dumps({'type':'CLU_PROFILE','profileVersion':1,'storage':{}}))
  file(fresh);fresh.get_by_role('button',name='Sauvegardes locales',exact=True).click()
  fresh.get_by_role('dialog',name='Sauvegardes locales').locator('input[type=file]').set_input_files(str(old))
  fresh.get_by_role('button',name='Importer',exact=True).click(timeout=15000)
  fresh.wait_for_timeout(3500)
  st=idb(fresh)
  assert [e['name'] for e in st['schematic']['entries']]==['AUDIT-SCHEMATIQUE']
  assert [e['name'] for e in st['geographic']['entries']]==['AUDIT-GEOGRAPHIQUE']
  assert fresh.evaluate("JSON.parse(localStorage.getItem('clu.desserte.library.v1')).saved[0].project.name")=='AUDIT-DESSERTE'
  print('V1 partial backup preserved the three libraries',flush=True)
  b.close()
