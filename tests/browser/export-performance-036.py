"""Exercise actual export controls; compare with the same script on the previous release."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import os,time,hashlib,xml.etree.ElementTree as ET,zlib,re
url=os.environ['CLU_URL'];out=Path(os.environ['CLU_TEST_OUT']);out.mkdir(parents=True,exist_ok=True)
modes=[('RER','RER A','rer-a'),('Métro','Ligne 1','metro-1'),('Tramway','Tram T9','tram-9')]
if os.environ.get('CLU_ONLY')=='H':modes=[('Transilien','Transilien H','train-h')]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for mode,line,name in modes:
  page=b.new_page(viewport={'width':1800,'height':1000},accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url,wait_until='domcontentloaded');page.get_by_text('Continuer',exact=True).click(timeout=60000)
  page.get_by_role('button',name='Fichier',exact=True).click();page.get_by_text('Utiliser un préréglage',exact=True).click()
  page.get_by_role('button',name=mode,exact=True).click()
  if not page.get_by_role('button',name=line,exact=True).count() and mode=='Tramway':line='Tramway T9'
  page.get_by_role('button',name=line,exact=True).click();page.get_by_role('button',name='Charger le préréglage',exact=True).click()
  page.wait_for_timeout(800)
  if name=='rer-a':
   page.get_by_role('button',name='Outils',exact=True).click();start=time.monotonic()
   page.get_by_role('button',name='Rogner',exact=True).click()
   dialog=page.get_by_role('dialog',name='Rogner le plan')
   dialog.locator('.clu-crop-preview img').wait_for(timeout=90000)
   print('CROP',round(time.monotonic()-start,2),flush=True)
   # Cross the identity panel and exercise relocation in both SVG and PNG.
   dialog.get_by_role('slider',name='Haut').fill('8');dialog.get_by_role('slider',name='Bas').fill('12')
   dialog.get_by_role('slider',name='Gauche').fill('18');dialog.get_by_role('slider',name='Droite').fill('6')
   dialog.get_by_role('button',name='Appliquer',exact=True).click();page.wait_for_timeout(500)
  formats=['PNG','SVG','PDF'] if name in ('rer-a','train-h') else ['PNG']
  for fmt in formats:
   page.locator('[data-nav-id=file]').click();page.get_by_role('button',name='Exporter au format',exact=True).click()
   start=time.monotonic()
   with page.expect_download(timeout=120000) as dl:page.get_by_role('button',name=fmt,exact=True).click(timeout=45000)
   path=out/(name+'.'+fmt.lower());dl.value.save_as(str(path));duration=round(time.monotonic()-start,2)
   if fmt=='PNG':
    img=Image.open(path);img.load();assert img.width>100 and img.height>100
    print(name,fmt,duration,img.size,path.stat().st_size,hashlib.sha256(img.convert('RGB').tobytes()).hexdigest(),flush=True)
   elif fmt=='SVG':
    root=ET.parse(path).getroot();assert root.tag.endswith('svg')
    assert any(e.tag.endswith('foreignObject') for e in root.iter())
    assert any(e.get('data-clu-export-brand')=='true' for e in root.iter())
    if name=='rer-a':assert any(e.get('data-clu-relocated-identity')=='true' for e in root.iter())
    print(name,fmt,duration,root.get('width'),root.get('height'),path.stat().st_size,flush=True)
   else:
    raw=path.read_bytes();m=re.search(rb'/Width (\d+) /Height (\d+) /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length (\d+) >>\nstream\n',raw)
    assert m,'Expected lossless PDF';w,h,size=map(int,m.groups())
    rgb=zlib.decompress(raw[m.end():m.end()+size]);img=Image.open(out/(name+'.png')).convert('RGB')
    assert (w,h)==img.size and rgb==img.tobytes(),'PDF must embed the exact PNG pixels'
    print(name,fmt,duration,(w,h),path.stat().st_size,'lossless pixels identical',flush=True)
  assert not errors,errors
  page.close()
 b.close()
