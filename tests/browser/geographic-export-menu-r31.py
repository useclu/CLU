"""End-to-end menu export of the bundled example on a local map-style fixture."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import os,json
root=Path(__file__).resolve().parents[2]
url=os.environ.get('CLU_URL','http://127.0.0.1:4191/')
style={'version':8,'sources':{},'layers':[{'id':'background','type':'background','paint':{'background-color':'#eeeeee'}}]}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:print('Console',m.type,m.text[:250],flush=True) if m.type in ['error','warning'] else None)
 page.route('https://tiles.openfreemap.org/styles/**',lambda route:route.fulfill(json=style,headers={'Access-Control-Allow-Origin':'*'}))
 page.goto(url,wait_until='domcontentloaded')
 page.get_by_text('Continuer',exact=True).click(timeout=60000)
 page.locator('[data-nav-id=geographic]').click(timeout=30000)
 page.locator('.geo-body:visible').wait_for(timeout=30000)
 page.locator('[data-nav-id=file]').click()
 with page.expect_file_chooser(timeout=10000) as fc:
  page.get_by_role('button',name='Ouvrir un projet',exact=False).click()
 fc.value.set_files(str(root/'public/bibliotheque/projets/clu-demo-geographique.clu'))
 page.locator('.geo-rich-label').filter(has_text='Gentilly').first.wait_for(timeout=30000)
 print('Demo imported',flush=True)
 page.locator('.geo-status:visible').wait_for(state='hidden',timeout=35000)
 page.locator('[data-nav-id=file]').click()
 page.get_by_role('button',name='Exporter au format').click()
 downloads=[]
 page.on('download',lambda d:downloads.append(d))
 page.get_by_role('button',name='PNG',exact=True).click()
 for _ in range(65):
  if downloads:break
  page.wait_for_timeout(1500)
  notices=page.locator('.classic-notice[role=alert]:visible').all_text_contents()
  if any('Export impossible' in n or 'trop dense' in n for n in notices):raise AssertionError(notices)
 assert downloads,('no download',page.locator('.classic-notice').all_text_contents(),errors)
 output=Path(os.environ.get('CLU_PRINT_MENU_OUT','/tmp/clu-geo-menu.png'));downloads[0].save_as(output)
 img=Image.open(output).convert('RGB')
 assert img.width<=4096 and img.height<=3906
 assert img.width*img.height<=16000000
 assert img.getpixel((img.width-2,10))==(30,48,62) # dark header starts at y=0
 assert img.getpixel((img.width-2,img.height-2))==(255,255,255)
 # No second brand footer, and returning to editor still works.
 assert not errors,errors
 page.locator('[data-nav-id=schematic]').click(timeout=30000)
 page.locator('.project-active-pane.is-active .editor-map-surface').wait_for(timeout=30000)
 print('Actual menu PNG downloaded',img.size,'schematic mode still opens, errors:',errors,flush=True)
 b.close()
