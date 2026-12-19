"""Production workspace CSS in an isolated Chromium fixture (not mounted Vue)."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
css=(ROOT/'src/workspace/classic-workspace.css').read_text()
base=(ROOT/'tests/browser/stacked-workspace-r25.py').read_text()
markup=base.split("markup='''",1)[1].split("'''",1)[0]
tabs='''<div class="classic-view-stack"><div class="classic-project-tabs"><div class="classic-glass project-tab-list"><div class="project-tab active"><button>Projet 4</button><button>×</button></div><div class="project-tab"><button>Projet 6</button><button>×</button></div></div><div class="classic-glass project-tab-list"><button>▯</button><button>▤</button></div></div><div class="classic-view-strip"><nav class="classic-modes classic-glass"><button class="active">▱ Schématique</button><button>▥ Géographique</button><button>↕ Desserte</button><button>◎ Prévisualiser ⌄</button></nav></div></div>'''
markup=markup.replace('<div class="classic-view-stack" style="height:68px"></div>',tabs)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for width,height in [(1774,864),(1440,900),(1280,720),(1024,768),(800,700),(600,700)]:
  for nav in ['top','left','right','bottom']:
   for dock in ['left','right','bottom']:
    page.set_viewport_size({'width':width,'height':height});page.set_content('<style>'+css+'</style>'+markup)
    page.evaluate('''([nav,dock])=>{let m=document.querySelector('main');if(nav!=='top')m.classList.add('nav-'+nav);if(dock!=='left'){m.classList.add('tools-'+dock);document.querySelector('#clu-shared-tool-dock').classList.add('classic-tools-'+dock)}}''',[nav,dock])
    r=page.evaluate('''()=>{const g=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};return {left:g('.project-tab-list:first-child'),right:g('.project-tab-list:last-child'),mode:g('.classic-modes'),body:g('.classic-body'),pane:g('.project-active-pane'),stack:g('.classic-view-stack')}}''')
    a,m,c=r['left'],r['mode'],r['right'];assert m['bottom']<=r['body']['y']+.5,(width,nav,dock,r)
    if width>=1280:
     assert a['right']<=m['x']+.5 and m['right']<=c['x']+.5,(width,nav,dock,r)
     assert 10<=m['y']-a['y']<=20,(width,nav,dock,r)
    else:assert a['bottom']<=m['y']+.5 and c['bottom']<=m['y']+.5,(width,nav,dock,r)
    assert m['w']>100 and r['pane']['h']>0,(width,nav,dock,r)
    count+=1
 b.close();print(f'{count} R25.4 mode bar geometry scenarios passed in Chromium (isolated fixture)')
