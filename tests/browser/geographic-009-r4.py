"""Isolated CSS geometry, not a Vue/MapLibre integration test."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
css=(root/'src/workspace/classic-workspace.css').read_text()
icon='<svg width="18" height="18"><path d="M1 1L12 12"/></svg>'
row=f'''<div class="geo-layer-row is-selected"><button>{icon}</button><button class="geo-layer-name"><i></i>Une ligne au nom volontairement très long</button><button class="geo-line-target" aria-pressed="true">{icon}</button><button>{icon}</button><button>{icon}</button><button class="geo-line-delete">{icon}</button></div>'''
markup=f'''<div class="classic-workspace"><aside class="classic-inspector geo-inspector" style="height:500px"><div class="classic-panel-head">{icon}<b>Projet et calques</b></div><div class="geo-panel-content"><section class="geo-editor-section"><div class="geo-section-head"><b>Lignes du projet</b><button>+ Ligne</button></div>{row*3}</section><section class="geo-inline-connections"><div class="connections"><section class="connection-card">Mode transport</section><section class="connection-card">Indice de ligne</section></div><div class="quick-add"><button class="quick-add-button">Ajouter un mode</button></div></section></div></aside></div>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for width in [220,240,260,280,300,360,420]:
  for theme in ['', 'dark-mode']:
   page.set_viewport_size({'width':1024,'height':768})
   page.set_content(f'<style>*{{box-sizing:border-box}}{css}</style><style>.classic-workspace{{display:block;position:relative;width:{width}px;height:500px}}.classic-inspector{{position:static;width:100%}}.connections{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}.geo-inline-connections .connections{{grid-template-columns:minmax(0,1fr)!important}}</style>'+markup)
   if theme:page.locator('html').evaluate('(el)=>el.classList.add("dark-mode")')
   r=page.evaluate('''()=>Array.from(document.querySelectorAll('.geo-layer-row')).map(row=>{const r=row.getBoundingClientRect();return [...row.querySelectorAll('button')].map(e=>{const b=e.getBoundingClientRect();return [b.left>=r.left-.5,b.right<=r.right+.5,b.width>0]})})''')
   assert all(all(all(v) for v in row) for row in r),(width,theme,r)
   assert page.locator('.geo-inline-connections .connections').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length===1')
   count+=1
 b.close();print(f'{count} compact inspector geometry scenarios passed (isolated CSS fixture)')
