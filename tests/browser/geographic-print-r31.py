"""Browser integration: real MapLibre + CLU canvas compositor, local vector fixtures.
No external map service is needed. Test fixtures are intentionally fictional."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import os,base64,io,json
url=os.environ.get('CLU_DEV_URL','http://127.0.0.1:4191/')
out=Path(os.environ.get('CLU_PRINT_TEST_OUT','/tmp/clu-print-r31'))
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1200,'height':900},accept_downloads=True)
 page.on('pageerror',lambda e:print('PAGE ERROR',str(e),flush=True))
 page.goto(url+'version.txt',wait_until='domcontentloaded')
 page.evaluate("""async()=>{
 const {renderGeographicExport}=await import('/src/workspace/geographic/export-map.ts')
 const {downloadDirect}=await import('/src/workspace/export-direct.ts')
 const feature=(kind,coords,type='LineString')=>({type:'Feature',properties:{kind},geometry:{type,coordinates:coords}})
 const rect=(kind,x,y,w,h)=>feature(kind,[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]],'Polygon')
 const basemap=[rect('park',2.275,48.746,.035,.02),rect('park',2.345,48.787,.04,.011),rect('water',2.33,48.748,.012,.06)]
 for(let i=0;i<30;i++){const x=2.24+i*.0065;basemap.push(feature('road',[[x,48.73],[x+.013,48.81]]));for(let j=0;j<12;j++)if((i+j)%3!==0)basemap.push(rect('building',x+.002,48.745+j*.0043,.0021,.0018))}
 for(let j=0;j<16;j++)basemap.push(feature('road',[[2.23,48.739+j*.005],[2.46,48.745+j*.005]]))
 const S='clu-geographic-network',base='base'
 const style={version:8,sources:{[S]:{type:'geojson',data:{type:'FeatureCollection',features:[]}},[base]:{type:'geojson',data:{type:'FeatureCollection',features:basemap}}},layers:[
 {id:'background',type:'background',paint:{'background-color':'#bbb'}},
 ...['park','water','building'].map(k=>({id:k,type:'fill',source:base,filter:['==',['get','kind'],k],paint:{'fill-color':'#777777'}})),
 {id:'road-casing',type:'line',source:base,filter:['==',['get','kind'],'road'],paint:{'line-color':'#999999','line-width':4}},
 {id:'road',type:'line',source:base,filter:['==',['get','kind'],'road'],paint:{'line-color':'#000','line-width':2.5}},
 {id:'clu-path-casing',type:'line',source:S,filter:['all',['==',['get','kind'],'path'],['==',['get','dashed'],false]],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['+',['get','width'],3],'line-offset':['get','offset']}},
 {id:'clu-path',type:'line',source:S,filter:['all',['==',['get','kind'],'path'],['==',['get','dashed'],false]],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['get','width'],'line-offset':['get','offset']}},
 {id:'clu-path-dashed',type:'line',source:S,filter:['all',['==',['get','kind'],'path'],['==',['get','dashed'],true]],paint:{'line-color':['get','color'],'line-width':['get','width'],'line-offset':['get','offset'],'line-dasharray':[2,1.4]}}]}
 const l=(id,mode,index,color)=>({id,mode,index,color,name:mode+' '+index,width:5})
 const conn=(mode,indices)=>({id:mode,$modeConnection:{mode,walk:false,elements:indices.map((index,i)=>({id:mode+i,$modeConnectionElement:{lineIndex:{mode,$builtinLineIndex:{index}},walk:false,ornament:null}}))}})
 const names=['La Clairière','Mare aux Chênes','Bordes Nord','Z.I. Les Ormes','Les Petits Bois','Général de Gaulle','Place de la République','Mairie des Lilas','Jean Moulin','La Vanne','Hôtel de Ville','Le Parc des Sports','Les Vergers','La Fontaine','Les Jardins de la Gare','Place Saint-Georges','Gare Centrale']
 const nodes=names.map((name,i)=>({id:'n'+i,coordinates:[2.26+i*.0105,48.773+Math.sin(i*.83)*.009+Math.sin(i*1.8)*.003],station:{name,details:{name,connections:i===0?[conn('BUS',['393'])]:i===16?[conn('METRO',['1','2']),conn('RER',['A']),conn('TRAIN',['H','L']),conn('TRAM',['T3a','T12']),conn('BUS',['183','393','tvm','tzen1'])]:i===8?[conn('METRO',['5','7']),conn('TRAM',['T9'])]:[],terminus:i===0||i===16,accessible:i===16,subtitle:i===7?'Centre administratif':null}}}))
 const single={schema:1,lines:[l('b','BUS','4214','#d9699a')],nodes,paths:[{id:'p',lineId:'b',nodeIds:nodes.map(n=>n.id)}]}
 const multi=JSON.parse(JSON.stringify(single))
 multi.lines.push(l('m1','METRO','1','#ffcd00'),l('m2','METRO','2','#003ca6'),l('r','RER','A','#ed1c24'))
 multi.nodes.push({id:'n17',coordinates:[2.332,48.794],station:{name:'Université'}},{id:'n18',coordinates:[2.355,48.752],station:{name:'Les Halles'}},{id:'n19',coordinates:[2.395,48.794],station:{name:'Place du Marché'}})
 multi.paths.push({id:'m1p',lineId:'m1',nodeIds:['n17','n8','n18']},{id:'m2p',lineId:'m2',nodeIds:['n18','n8','n19']},{id:'rp',lineId:'r',nodeIds:['n17','n8','n19']})
 window.cluTest=async(kind)=>{
 const net=kind==='single'?single:multi
 const options={width:4096,height:3906,title:true,legend:false,statistics:false,signature:true,travelerFit:true}
 const prior=JSON.stringify([style,net])
 const result=await renderGeographicExport(style,net,'Réseau fictif • démonstration','Fond vectoriel fictif de test',options,false)
 if(prior!==JSON.stringify([style,net]))throw Error('mutated project or map style')
 if(result.diagnostics.labels!==net.nodes.length)throw Error('missing stations')
 window.lastImage=result
 return result
 }
 window.testDownload=async format=>{const image=new Image();image.src=window.lastImage.data;await image.decode();const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;c.getContext('2d').drawImage(image,0,0);await downloadDirect(format,'clu-test',c,false,2,false,true)}
 }""")
 for kind in ['single','multi']:
  result=page.evaluate('(kind)=>window.cluTest(kind)',kind)
  img=Image.open(io.BytesIO(base64.b64decode(result['data'].split(',')[1]))).convert('RGB')
  assert img.width==result['width'] and img.height==result['height']
  assert (img.width/img.height)>1.3
  diag=result['diagnostics']
  assert diag['labels']==(17 if kind=='single' else 20)
  assert diag['terminals']>=2
  assert 'Réseau fictif' not in ' '.join(diag['routeTitles'])
  assert any('La Clairière' in title and 'Gare Centrale' in title for title in diag['routeTitles'])
  assert len(diag['routeTitles'])==(1 if kind=='single' else 4)
  assert diag['groups'][16][0]=={'mode':'METRO','count':2}
  assert diag['groups'][16][1]=={'mode':'RER','count':1}
  assert diag['groups'][16][-1]=={'mode':'BUS','count':4}
  assert img.getpixel((img.width-8,diag['header']//2))==(30,48,62)
  assert img.getpixel((img.width-1,img.height-1))==(255,255,255)
  img.save(out/(kind+'.png'))
  img.thumbnail((1450,900));img.save(out/(kind+'-preview.png'))
  print(kind,result['width'],result['height'],json.dumps(diag),flush=True)
 for fmt in ['png','svg','pdf']:
  with page.expect_download(timeout=90000) as d:
   page.evaluate('(fmt)=>window.testDownload(fmt)',fmt)
  path=out/('actual.'+fmt);d.value.save_as(path)
  if fmt=='png':
   assert Image.open(path).size==(result['width'],result['height'])
  elif fmt=='svg':
   text=path.read_text();assert 'data:image/png' in text and 'data-clu-export-brand' not in text and f'width="{result["width"]}"' in text
  else: assert path.read_bytes().startswith(b'%PDF')
  print('Download',fmt,path.stat().st_size,flush=True)
 b.close()
