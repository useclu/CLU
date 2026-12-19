"""Real-browser release history, migration and compact toolbar regression."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,re
url=os.environ['CLU_URL'];out=Path(os.environ.get('CLU_TEST_OUT','/tmp/clu-038'));out.mkdir(parents=True,exist_ok=True)
languages=['Français','English','Deutsch','Español','Italiano','Português','Nederlands','Polski','日本語','简体中文','한국어','العربية']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1440,'height':900},color_scheme='dark')
 errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
 page.context.add_cookies([{'name':'clu_welcome_037_v1','value':'1','url':url}])
 page.goto(url,wait_until='domcontentloaded')
 welcome=page.locator('.clu-welcome')
 expect(welcome).to_be_visible(timeout=45000)
 expect(welcome.locator('.version')).to_have_text('038 R1')
 welcome.locator('summary').click()
 for language in languages:
  welcome.get_by_role('button',name=language,exact=True).click()
  expect(welcome.locator('section.release-section')).to_have_count(8)
  assert welcome.locator('.release-list').evaluate('e=>e.scrollHeight>e.clientHeight')
  assert welcome.locator('.continue').is_visible()
 welcome.get_by_role('button',name='Français',exact=True).click()
 welcome.locator('.release-list').evaluate('e=>e.scrollTop=0')
 page.screenshot(path=str(out/'history-desktop.png'))
 page.set_viewport_size({'width':390,'height':760})
 assert welcome.evaluate('e=>e.getBoundingClientRect().width<=innerWidth && e.scrollWidth<=e.clientWidth+2')
 welcome.locator('.release-list').evaluate('e=>e.scrollTop=e.scrollHeight')
 page.screenshot(path=str(out/'history-mobile.png'))
 welcome.locator('.continue').click()
 page.set_viewport_size({'width':1440,'height':900})
 page.reload(wait_until='domcontentloaded')
 expect(page.locator('[data-nav-id=file]')).to_be_visible(timeout=45000)
 expect(welcome).to_have_count(0)
 page.locator('[data-nav-id=settings]').click()
 page.get_by_role('button',name='Les nouveautés de CLU',exact=True).click()
 expect(welcome).to_be_visible(timeout=10000)
 expect(welcome.locator('details[open]')).to_have_count(1)
 welcome.locator('.continue').click()
 def stack():return page.locator('.classic-dock-stack:visible').first
 def measure():
  return stack().evaluate('''e=>{let r=e.getBoundingClientRect(),cs=getComputedStyle(e),bs=[...e.querySelectorAll('[data-creation-tool]')].map(x=>x.getBoundingClientRect()),last=Math.max(...bs.map(x=>x.bottom));return {h:r.height,client:e.clientHeight,scroll:e.scrollHeight,empty:r.bottom-last,padding:parseFloat(cs.paddingBottom),n:bs.length,overflow:cs.overflowY}}''')
 for w,h in [(1440,900),(1440,700),(1024,680),(900,540)]:
  page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(130)
  m=measure();print('left',w,h,m,flush=True);assert m['n']==10
  if m['scroll']<=m['client']+1:assert m['empty']<=m['padding']+3,(w,h,m)
  else:
   stack().evaluate('e=>e.scrollTop=e.scrollHeight');m=measure()
   assert m['empty']>=-2 and m['empty']<=m['padding']+4,m
   stack().evaluate('e=>e.scrollTop=0')
 page.set_viewport_size({'width':1440,'height':900})
 page.screenshot(path=str(out/'compact-tools.png'))
 custom=page.locator('[data-nav-id=customize]');custom.click()
 panel=page.locator('.clu-custom-floating')
 panel.get_by_role('button',name='Disposition',exact=True).click()
 for pos in ['right','top','bottom','left']:
  panel.locator('label').filter(has_text=re.compile('^Barre de création')).locator('select').select_option(pos)
  page.wait_for_timeout(160)
  m=measure();print(pos,m,flush=True);assert m['n']==10
  if pos in ['left','right'] and m['scroll']<=m['client']+1:assert m['empty']<=m['padding']+3,m
 # End without modifying any real data.
 assert not errs,errs
 print('038: migration, bilingual/native history contents, mobile sizing, revisit and all dock positions OK',flush=True)
 b.close()
