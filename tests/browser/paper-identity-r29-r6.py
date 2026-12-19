from playwright.sync_api import sync_playwright
from PIL import Image
from pathlib import Path
import os,re,xml.etree.ElementTree as ET, tempfile
base=Path(__file__).resolve().parent
url=os.environ.get('CLU_URL','http://127.0.0.1:4180/')
with sync_playwright() as p, tempfile.TemporaryDirectory() as temp:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 page=b.new_page(viewport={'width':1800,'height':1000},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=30000)
 def preset(mode,line):
  page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click();page.get_by_role('button',name=mode,exact=True).click();page.get_by_role('button',name=line,exact=True).click();page.get_by_role('button',name='Charger le préréglage',exact=True).click();page.wait_for_timeout(1200)
 scope=page.locator('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
 def metrics():
  return scope.evaluate("""e=>{let r=e.getBoundingClientRect(),a=e.querySelector('.classic-line-identities'),t=e.querySelector('.sections-group'),ar=a.getBoundingClientRect(),i=a.querySelector('.classic-line-indices').getBoundingClientRect();return {w:e.clientWidth,h:e.clientHeight,route:t.offsetWidth,scale:+getComputedStyle(a).getPropertyValue('--clu-identity-scale'),share:i.width/r.width,id:{x:(ar.x-r.x)/r.width,y:(ar.y-r.y)/r.height,w:ar.width/r.width,h:ar.height/r.height},stops:t.querySelectorAll('.stop-wrapper').length}}""")
 preset('Transilien','Transilien H')
 info=metrics();print('H',info,flush=True);assert info['scale']>1.7 and info['share']>.025,info
 def export(fmt,out):
  page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Exporter au format',exact=True).click()
  with page.expect_download(timeout=120000) as event:
   page.get_by_role('button',name=fmt,exact=True).click()
   page.locator('.grilling-merguez').wait_for(state='attached',timeout=15000)
  event.value.save_as(str(out));page.locator('.grilling-merguez').wait_for(state='detached',timeout=15000)
 if not os.environ.get('SVG_ONLY'):
  full=Path(temp)/'H.png';export('PNG',full)
  im=Image.open(full).convert('RGB');print('full PNG',im.size,flush=True)
  im.thumbnail((2048,1024));im.save(Path(temp)/'H-r6-full.png')
 # Crop a slice through the badge's previous location while keeping the rest of the track.
 page.get_by_role('button',name='Outils',exact=True).click();page.get_by_role('button',name='Rogner',exact=True).click()
 modal=page.get_by_role('dialog',name='Rogner le plan');modal.locator('.clu-crop-preview img').wait_for(timeout=60000)
 top=modal.locator('input[type=range]').nth(0);left=modal.locator('input[type=range]').nth(2)
 top.fill('12');left.fill(str(min(45,max(15,round((info['id']['x']+info['id']['w']/2)*100)))))
 print('crop values',top.input_value(),left.input_value(),flush=True)
 modal.get_by_role('button',name='Appliquer',exact=True).click()
 if not os.environ.get('SVG_ONLY'):
  cropped=Path(temp)/'H-crop.png';export('PNG',cropped)
  img=Image.open(cropped).convert('RGB');print('cropped PNG',img.size,flush=True)
  # The relocated badge is present in the top left in the new strip. H brown.
  band=img.crop((0,0,int(img.width*.25),int(img.height*.15)))
  brown=sum(1 for r,g,bv in band.getdata() if r>g+15 and g>bv+10 and 65<r<200 and 40<g<160)
  assert brown>50,brown
  print('protected brown badge pixels',brown,flush=True)
  img.thumbnail((2048,1024));img.save(Path(temp)/'H-r6-crop.png')
 # Confirm SVG retains its intrinsic SVG data, actual route and identity.
 svg=Path(temp)/'H-crop.svg';export('SVG',svg)
 s=svg.read_text();tree=ET.fromstring(s);print('cropped SVG',tree.attrib['width'],tree.attrib['height'],len(s),flush=True)
 assert 'useclu.pro' in s and 'data-clu-relocated-identity' in s and 'foreignObject' in s
 # Render the downloaded SVG as a real image in Chromium, not just parse XML.
 verify=b.new_page(viewport={'width':1800,'height':1000})
 verify.goto(svg.as_uri(),wait_until='load');verify.wait_for_timeout(500)
 verify.evaluate("""()=>{const svg=document.documentElement;svg.setAttribute('width','1700');svg.removeAttribute('height');svg.setAttribute('height','850');svg.setAttribute('preserveAspectRatio','xMinYMin meet')}""")
 verify.screenshot(path=str(Path(temp)/'H-r6-svg.png'))
 ss=Image.open(Path(temp)/'H-r6-svg.png').convert('RGB');ss=ss.crop((0,0,1700,850))
 samples=sum(1 for r,g,bv in ss.getdata() if r>g+15 and g>bv+10 and 65<r<200 and 40<g<160)
 print('SVG brown pixels',samples,flush=True);assert samples>500,samples
 assert not errors,errors
 b.close()
