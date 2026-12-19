"""Isolated layout test of the common CLU shell + Desserte-specific CSS.
Does not mount Vue, call MapLibre or test real editor interactions."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
css=(root/'src/workspace/classic-workspace.css').read_text()+'\n'+(root/'src/workspace/desserte/service.css').read_text()
icon='<svg width="18" height="18" viewBox="0 0 24 24"><path d="M4 4L20 20M4 20L20 4" stroke="currentColor"/></svg>'
nav=lambda labels: ''.join(f'<button>{icon}<small>{x}</small></button>' for x in labels)
header=f'<header class="classic-header classic-glass labels-both"><div class="classic-nav labels-both"><div class="classic-nav-group group-0"><strong class="classic-brand">CLU</strong>{nav(["Fichier"])}</div><div class="classic-nav-group group-1">{nav(["Annuler","Rétablir"])}</div><div class="classic-nav-group group-2">{nav(["Bibliothèque","Personnaliser","CLU Social","Réglages"])}</div></div></header>'
island=f'<div class="classic-view-stack clu-island-stack"><div class="classic-view-strip clu-island-strip"><nav class="classic-modes classic-glass clu-dynamic-island">'+''.join(f'<button>{icon}<span>{n}</span></button>' for n in ['Schématique','Géographique','Desserte','Prévisualiser'])+'<div class="classic-zoom-slot clu-island-zoom"><div class="editor-view-controls"><button>−</button><button>100 %</button><button>+</button></div></div></nav></div><div class="classic-project-tabs"><div class="classic-glass project-tab-list"><div class="project-tab active"><button class="project-tab-name">Projet 1</button><button>×</button></div><button>+</button></div><div class="classic-glass project-tab-list"><button>Vue</button><button>Double</button></div></div></div>'
row='<div class="service-line-row selected" style="--line-color:#16894d"><button class="service-line-name"><span class="service-index" style="background:#16894d">D</span><span>Une ligne au nom volontairement très long</span></button><button>'+icon+'</button><button class="danger">'+icon+'</button></div>'
panel=f'<aside class="service-inspector classic-inspector classic-glass geo-inspector"><div class="classic-panel-head service-inspector-head">{icon}<b>Projet et calques</b></div><div class="geo-panel-content service-inspector-content"><strong>Projet 1</strong><div class="geo-section-head"><b>Lignes du projet</b><button class="geo-primary">{icon}Créer une ligne</button></div><div class="service-list">'+row*12+'</div><div class="service-bottom"><b>Période d’exploitation</b><select><option>Journée</option></select><button>Ajouter une période</button></div></div></aside>'
bar='<div class="geo-toolbar classic-glass">'+''.join(f'<button>{icon}<span>{n}</span></button>' for n in ['Sélection','Arrêt','Desserte','Branche','Supprimer','Centrer'])+'</div>'
pane='<section class="service-pane geo-pane selected"><div class="service-pane-head"><strong>Projet 1</strong><span>RER D</span><select><option>Journée</option></select></div><div class="service-paper-scroll"><div class="service-paper"><svg width="600" height="1200" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="1200" fill="white"/></svg></div></div></section>'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for w,h in [(1024,680),(1280,720),(1440,900),(1728,1117)]:
  for pw in [220,300,420]:
   for theme in ['', 'dark-mode']:
    for split in [False,True]:
     for dock in ['left','right','bottom']:
      for swap in [False,True]:
       body=f'<div class="service-workspace classic-body geo-body"><section class="geo-canvas service-canvas geo-tools-{dock}">{bar}<div class="service-panes geo-panes'+(' geo-stacked' if split else '')+'">'+pane+('<div class="geo-divider project-divider"></div>'+pane if split else '')+'</div></section>'+panel+'</div>'
       page.set_viewport_size({'width':w,'height':h});page.set_content(f'<html class="{theme}"><style>*{{box-sizing:border-box}}{css}</style><body><main class="classic-workspace clu-island-layout service-mode'+(' r25-multiproject' if split else '')+(' panel-left' if swap else '')+f'" style="--classic-panel:{pw}px">'+header+island+body+'</main></body></html>')
       res=page.evaluate('''()=>{const r=q=>document.querySelector(q).getBoundingClientRect();const body=r('.service-workspace'),p=r('.service-inspector'),c=r('.service-canvas'),t=r('.geo-toolbar'),f=r('.service-bottom');return {positive:c.width>0&&c.height>0&&p.width>0&&p.height>0&&t.width>0&&t.height>0,inside:p.top>=body.top-1&&p.bottom<=body.bottom+1&&f.bottom<=p.bottom+1,noOverlap:c.right<=p.left+1||p.right<=c.left+1,rows:[...document.querySelectorAll('.service-line-row')].every(row=>{const a=row.getBoundingClientRect();return [...row.children].every(el=>{const b=el.getBoundingClientRect();return b.left>=a.left-1&&b.right<=a.right+1})})}}''')
       assert all(res.values()),(w,h,pw,theme,split,dock,swap,res)
       count+=1
 b.close();print(f'{count} isolated Desserte CSS scenarios passed')
