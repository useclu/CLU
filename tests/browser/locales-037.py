"""Exercise the real welcome, language switching, light/dark and old-cookie migration."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
url=os.environ.get('CLU_URL','http://127.0.0.1:4197/')
out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-037'));out.mkdir(parents=True,exist_ok=True)
languages={'fr':('Français','Fichier'),'en':('English','File'),'de':('Deutsch','Datei'),'es':('Español','Archivo'),'it':('Italiano','File'),'pt':('Português','Ficheiro'),'nl':('Nederlands','Bestand'),'pl':('Polski','Plik'),'ja':('日本語','ファイル'),'zh':('简体中文','文件'),'ko':('한국어','파일'),'ar':('العربية','ملف')}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1440,'height':900},color_scheme='dark')
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.context.add_cookies([{'name':'clu_welcome_parody_v3','value':'1','url':url}])
 page.goto(url,wait_until='domcontentloaded')
 page.locator('.clu-welcome').wait_for(timeout=45000)
 assert page.locator('.language-grid button').count()==12
 page.locator('.clu-welcome summary').click()
 assert page.locator('.clu-welcome details[open]').count()==1
 page.screenshot(path=str(out/'welcome.png'))
 page.get_by_role('button',name='العربية').click()
 assert page.locator('.clu-welcome').get_attribute('dir')=='rtl'
 page.screenshot(path=str(out/'welcome-ar.png'))
 page.locator('.clu-welcome .continue').click()
 page.locator('[data-nav-id=file]').wait_for(timeout=45000)
 page.wait_for_function("document.documentElement.lang==='ar' && document.querySelector('[data-nav-id=file]').textContent.trim()==='ملف'")
 page.reload(wait_until='domcontentloaded')
 page.locator('[data-nav-id=file]').wait_for(timeout=45000)
 assert not page.locator('.clu-welcome').count()
 page.locator('[data-nav-id=settings]').click()
 settings=page.locator('.classic-settings-menu')
 language=settings.locator('select').filter(has=page.locator('option[value=ar]'))
 for code,(_,label) in languages.items():
  language.select_option(code)
  page.wait_for_function("([code,label])=>document.documentElement.lang===code && document.querySelector('[data-nav-id=file]').textContent.trim()===label",arg=[code,label],timeout=10000)
  assert page.evaluate("localStorage.getItem('clu-locale')")==code
  print('Locale',code,label,flush=True)
 language.select_option('fr')
 page.wait_for_function("document.documentElement.lang==='fr'")
 theme=settings.locator('select').filter(has=page.locator('option[value=light]'))
 theme.select_option('light')
 page.wait_for_function("!document.documentElement.classList.contains('dark-mode') && document.documentElement.style.colorScheme==='light'")
 light=page.locator('.classic-workspace').evaluate("e=>getComputedStyle(e).getPropertyValue('--classic-bg').trim()")
 page.screenshot(path=str(out/'light.png'))
 theme.select_option('dark')
 page.wait_for_function("document.documentElement.classList.contains('dark-mode') && document.documentElement.style.colorScheme==='dark'")
 dark=page.locator('.classic-workspace').evaluate("e=>getComputedStyle(e).getPropertyValue('--classic-bg').trim()")
 assert light!=dark,(light,dark)
 print('Themes',light,dark,flush=True)
 page.screenshot(path=str(out/'dark.png'))
 page.reload(wait_until='domcontentloaded');page.locator('[data-nav-id=file]').wait_for(timeout=45000)
 assert page.locator('html').evaluate("e=>e.classList.contains('dark-mode')")
 assert not page.locator('.clu-welcome').count()
 assert not errors,errors
 print('Welcome migration, all 12 locales, persistence and theme OK',flush=True)
 b.close()
