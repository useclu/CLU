"""CSS geometry only: isolated browser fixture, not a live MapLibre/Vue mount."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
css=(root/'src/workspace/classic-workspace.css').read_text()
markup='''<main class="classic-workspace clu-island-layout geo-mode" style="--classic-panel:260px;--clu-radius-bar:15px;--clu-fill-thumb:#c9d6e5;--clu-fill-hover:#dde5ed"><header class="classic-header classic-glass"><div class="classic-nav"><div class="classic-nav-group group-0"><strong class="classic-brand">CLU</strong><button>Fichier</button><button>Outils</button></div><div class="classic-nav-group group-1"><button>Annuler</button><button>Rétablir</button></div><div class="classic-nav-group group-2"><button>CLU Social</button><button>Bibliothèque</button><button>Personnaliser</button><button>Réglages</button></div></div></header><div class="classic-view-stack clu-island-stack"><div class="classic-view-strip clu-island-strip"><nav class="classic-modes classic-glass clu-dynamic-island"><button>Schématique</button><button class="active">Géographique</button><button>Desserte</button><button>Prévisualiser</button><div class="classic-zoom-slot clu-island-zoom"><div class="editor-view-controls"><button>−</button><button>10.0</button><button>+</button></div></div></nav></div><div class="classic-project-tabs"><div class="classic-glass project-tab-list"><div class="project-tab active"><button>Projet 1</button><button>×</button></div><div class="project-tab"><button>Projet 2</button><button>×</button></div></div><div class="classic-glass project-tab-list"><button>▯</button><button>▤</button></div></div></div><div class="classic-body geo-body"><section class="geo-canvas" style="--geo-top:44fr;--geo-bottom:56fr"><div class="geo-toolbar classic-glass"><div class="geo-tool-active">Déplacer</div><button>Centrer</button><button>Réglages</button></div><div class="geo-panes"><div class="geo-pane is-active"><div class="geo-map maplibregl-map"></div><div class="geo-map-label classic-glass">Projet 1</div></div></div></section><aside class="classic-inspector classic-glass geo-inspector"><div class="classic-panel-head">Projet et carte</div><div class="geo-panel-content"><label>Fond de carte<select><option>Clair</option></select></label></div></aside></div></main>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for w,h in [(1774,864),(1440,900),(1280,720),(1024,768),(800,700),(600,700),(390,844)]:
  for nav in ['top','left','right','bottom']:
   for dock in ['left','right','bottom']:
    for split in [False,True]:
     page.set_viewport_size({'width':w,'height':h});page.set_content('<style>html,body{margin:0;box-sizing:border-box}*,*::before,*::after{box-sizing:border-box}</style><style>'+css+'</style><style>.maplibregl-map{position:relative;overflow:hidden}</style>'+markup)
     page.evaluate('''([nav,dock,split])=>{let m=document.querySelector('main');if(nav!=='top')m.classList.add('nav-'+nav);if(dock!=='left'){m.classList.add('tools-'+dock);document.querySelector('.geo-canvas').classList.add('geo-tools-'+dock)}if(split){m.classList.add('r25-multiproject');let panes=document.querySelector('.geo-panes');panes.classList.add('geo-stacked');panes.insertAdjacentHTML('beforeend','<div class="geo-divider project-divider"></div><div class="geo-pane pane-bottom"><div class="geo-map maplibregl-map"></div></div>')}}''',[nav,dock,split])
     r=page.evaluate('''()=>{const g=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};return {island:g('.clu-dynamic-island'),tabs:g('.classic-project-tabs'),body:g('.geo-body'),map:g('.geo-pane'),inner:g('.geo-map'),toolbar:g('.geo-toolbar'),last:document.querySelector('.pane-bottom')?g('.pane-bottom'):null}}''')
     assert r['island']['bottom']<=r['tabs']['y']+.5,(w,nav,dock,split,r)
     assert r['tabs']['bottom']<=r['body']['y']+.5,(w,nav,dock,split,r)
     assert r['map']['w']>50 and r['map']['h']>40,(w,nav,dock,split,r)
     assert r['inner']['w']>=r['map']['w']-3 and r['inner']['h']>=r['map']['h']-3,(w,nav,dock,split,r)
     if split: assert r['last']['y']>r['map']['bottom'] and r['last']['h']>40,(w,nav,dock,split,r)
     count+=1
 b.close();print(f'{count} island/map layout scenarios passed in Chromium (isolated CSS fixture)')
