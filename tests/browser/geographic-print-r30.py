from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import os,base64,io
base=Path(__file__).resolve().parent
url=os.environ.get('CLU_DEV_URL','http://127.0.0.1:4191/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1200,'height':900})
 page.on('pageerror',lambda e:print('PAGE ERROR',str(e),flush=True))
 page.on('console',lambda e:print('console',e.text[:150],flush=True) if e.type=='error' else None)
 page.goto(url+'version.txt',wait_until='domcontentloaded')
 result=page.evaluate("""async()=>{
  const {renderGeographicExport}=await import('/src/workspace/geographic/export-map.ts')
  const net={schema:1,lines:[{id:'a',name:'Métro 19 (fictif)',color:'#8c51ac',width:5,index:'19'},{id:'b',name:'Tram T15 (fictif)',color:'#128572',width:5,index:'15'}],nodes:[
    {id:'w',coordinates:[2.30,48.80],station:{name:'Bagneux'}},
    {id:'x',coordinates:[2.34,48.80],station:{name:'Cachan'}},
    {id:'y',coordinates:[2.38,48.80],station:{name:'Villejuif'}},
    {id:'z',coordinates:[2.42,48.80],station:{name:'Vitry-sur-Seine'}},
    {id:'n',coordinates:[2.34,48.84],station:{name:'Gentilly'}},
    {id:'s',coordinates:[2.38,48.76],station:{name:'Les Ardoines'}}],
   paths:[{id:'p',lineId:'a',nodeIds:['n','x','y','s']},{id:'q',lineId:'b',nodeIds:['w','x','y','z']}]}
  const SOURCE='clu-geographic-network',style={version:8,sources:{[SOURCE]:{type:'geojson',data:{type:'FeatureCollection',features:[]}}},layers:[
   {id:'background',type:'background',paint:{'background-color':'#e7eaee'}},
   {id:'clu-path-casing',type:'line',source:SOURCE,filter:['==',['get','kind'],'path'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['+',['get','width'],3],'line-offset':['get','offset']}},
   {id:'clu-path',type:'line',source:SOURCE,filter:['==',['get','kind'],'path'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['get','width'],'line-offset':['get','offset']}},
   {id:'clu-station',type:'circle',source:SOURCE,filter:['==',['get','kind'],'station'],paint:{'circle-radius':['case',['==',['get','terminus'],true],8,['==',['get','interchange'],true],6,5],'circle-color':'#ffffff','circle-stroke-color':['get','color'],'circle-stroke-width':2}}
  ]}
  const prior=JSON.stringify([style,net]),img=await renderGeographicExport(style,net,'Réseau fictif du sud parisien','Fond local de test', {width:4096,height:3000,title:true,legend:true,statistics:false,signature:false},false)
  if(prior!==JSON.stringify([style,net]))throw Error('model modified')
  return img
 }""")
 im=Image.open(io.BytesIO(base64.b64decode(result['data'].split(',')[1]))).convert('RGB')
 assert im.size==(4096,3000),im.size
 # Scan a column crossing the long, parallel shared section. Both colours
 # must be visible and at least 10 export pixels thick.
 colors=[(140,81,172),(18,133,114)]
 counts=[]
 for color in colors:
  best=0
  for x in range(1500,2600,20):
   run=0
   for y in range(300,2600):
    pixel=im.getpixel((x,y))
    run=run+1 if all(abs(pixel[i]-color[i])<6 for i in range(3)) else 0
    best=max(best,run)
  counts.append(best)
 assert min(counts)>=10,counts
 print('Geographic actual render',im.size,'route thickness',counts,'model unchanged',flush=True)
 b.close()
