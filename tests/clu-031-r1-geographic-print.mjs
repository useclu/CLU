import assert from 'node:assert/strict'
import test from 'node:test'
import {printHeaderGroups,printStationGroups,printLineTermini,travelerAspect} from '../core/geographic/print-model.ts'
import {readFileSync} from 'node:fs'
const l=(id,mode,index,color='#dd4477')=>({id,mode,index,color,name:mode+' '+index})
const connection=(mode,indices)=>({id:mode,$modeConnection:{mode,walk:false,elements:indices.map((index,i)=>({id:mode+i,$modeConnectionElement:{lineIndex:{mode,$builtinLineIndex:{index}},walk:false,ornament:null}}))}})
const node=(id,details)=>({id,coordinates:[0,0],station:{name:id,details}})
test('same mode is one row, distinct modes are separate and explicit connections survive export',()=>{
 const lines=[l('1','METRO','1'),l('2','METRO','2'),l('a','RER','A')]
 const station=node('Hub',{connections:[connection('METRO',['1','2','4']),connection('RER',['A','B']),connection('BUS',['393'])]})
 const got=printStationGroups(station,lines)
 assert.deepEqual(got.map(g=>[g.mode,g.indices.map(i=>i.label)]),[['METRO',['1','2','4']],['RER',['A','B']],['BUS',['393']]])
 assert.deepEqual(printHeaderGroups(lines).map(g=>[g.mode,g.indices.map(i=>i.label)]),[['METRO',['1','2']],['RER',['A']]])
 assert.deepEqual(printStationGroups(node('Simple',{connections:[]}),[lines[0]]),[])
 assert.deepEqual(printStationGroups(node('With transfer',{connections:[connection('RER',['A'])]}),[lines[0]]).map(g=>g.mode),['RER'])
})
test('custom image, personal index, mode-only and service groups are kept',()=>{
 const img='data:image/png;base64,AAAA'
 const station=node('Station',{connections:[{id:'c',$modeConnection:{mode:'BUS',walk:false,customPictogram:{image:img},elements:[{id:'e',$modeConnectionElement:{lineIndex:{mode:'BUS',$customLineIndex:{id:'custom'}},walk:false,ornament:null,customPictogram:{image:img}}}]}},{id:'s',$serviceConnection:{elements:[{id:'t',$serviceConnectionElement:{service:'TGV',ornament:null}}]}}],customConnections:[{id:'x',mode:'TRAM',label:'T99',image:img,imageSize:1}]})
 const got=printStationGroups(station,[],[{id:'custom',index:'12',prefix:'B',mode:'BUS',shape:'RECTANGLE',color:'#ff0000',transportModeId:'network-bus'}])
 assert.equal(got.find(g=>g.mode==='network-bus').indices[0].label,'B12')
 assert.equal(got.find(g=>g.mode==='network-bus').image,img)
 assert.equal(got.find(g=>g.mode==='TRAIN').indices[0].service,'TGV')
 assert.equal(got.find(g=>g.mode==='TRAM').indices[0].image,img)
 assert.equal(got.some(g=>g.mode==='BUS'),false)
})
test('legacy mode inference, hidden geometry and tram prefix comparison',()=>{
 assert.equal(printHeaderGroups([{id:'x',name:'Métro 3',index:'3',color:'#112233'}])[0].mode,'METRO')
 const got=printStationGroups(node('H',{connections:[connection('TRAM',['1'])]}),[l('t','TRAM','T1'),l('a','RER','A')])
 assert.equal(got.find(g=>g.mode==='TRAM').indices.length,1)
})
test('terminals are graph leaves, including unnamed end vertices, not junctions',()=>{
 const nodes=[{id:'v',coordinates:[0,0]},...['a','b','c','d','e'].map(n=>node(n,{connections:[]}))]
 const net={schema:1,lines:[l('x','METRO','1')],nodes,paths:[{id:'a',lineId:'x',nodeIds:['v','a','b','c']},{id:'b',lineId:'x',nodeIds:['b','d','e']}]}
 assert.deepEqual(printLineTermini(net,'x').map(n=>n.id).sort(),['a','c','e'])
 net.paths=[{id:'a',lineId:'x',nodeIds:['a','b','c','a']}]
 assert.deepEqual(printLineTermini(net,'x'),[])
})
test('adaptive print aspect for horizontal, vertical and dateline networks',()=>{
 assert.equal(travelerAspect([[2,48],[2.1,48]]),2.45)
 assert.equal(travelerAspect([[2,48],[2,48.2]]),.78)
 assert.ok(travelerAspect([[179,48],[-179,49]])>1)
 assert.equal(travelerAspect([[0,0]]),1.6)
})
test('geographic export does not append schematic signature/footer or modify editor map',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 assert.match(read('src/workspace/ClassicWorkspace.vue'),/downloadDirect\(format,name,image\.canvas,locale.value!=='fr',2,false,true\)/)
 assert.match(read('src/workspace/export-direct.ts'),/prebranded\?content:await brandCanvas/)
 const source=read('src/workspace/geographic/export-map.ts')
 assert.match(source,/pixelRatio:u/)
 assert.match(source,/return \{canvas,get data\(\)\{return canvas.toDataURL/)
 assert.match(source,/placements.length!==entries.length/)
 assert.match(source,/documentSignature\(\)/)
})

test('R2: multi-route titles use named graph termini, all branch destinations, and no project title',async()=>{
 const {printRouteHeaders}=await import('../core/geographic/print-model.ts')
 const lines=[l('1','METRO','1'),l('2','METRO','2'),l('a','RER','A')]
 const nodes=['Gare','Centre','Nord','Sud','Est'].map(n=>node(n,{connections:[]}))
 const paths=[{lineId:'1',nodeIds:['Gare','Centre','Nord']},{lineId:'1',nodeIds:['Centre','Sud']},{lineId:'2',nodeIds:['Nord','Centre','Gare']},{lineId:'2',nodeIds:['Centre','Sud']},{lineId:'a',nodeIds:['Centre','Est']}]
 const headings=printRouteHeaders({lines,nodes,paths})
 assert.equal(headings.length,2)
 assert.deepEqual(headings[0].groups[0].indices.map(i=>i.label),['1','2'])
 for(const name of ['Gare','Nord','Sud'])assert.ok(headings[0].title.includes(name))
 assert.equal(headings[1].title,'Centre  ↔  Est')
})
test('R2: loop and incomplete line never invent an endpoint',async()=>{
 const {printRouteHeaders}=await import('../core/geographic/print-model.ts')
 const lines=[l('1','METRO','1'),l('x','BUS','X')],nodes=['a','b','c'].map(n=>node(n,{connections:[]}))
 const headings=printRouteHeaders({lines,nodes,paths:[{lineId:'1',nodeIds:['a','b','c','a']}]})
 assert.deepEqual(headings.map(h=>h.title),['Boucle','Terminus non renseignés'])
})
