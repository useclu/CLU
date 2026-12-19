import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import ts from 'typescript'
import * as geometry from '../core/desserte/badge-geometry.ts'
import {serviceLayout,textWidth,stationLabel} from '../core/desserte/layout.ts'
import {defaultServiceDisplay,serializeServiceProject,restoreServiceProject,serviceStationDetails} from '../core/desserte/presentation.ts'
import {createServiceProject,createServiceLine,addGridStops} from '../core/desserte/model.ts'
const file=p=>new URL('../'+p,import.meta.url)
const asset=p=>{const f=file('assets/svg/'+p);if(!existsSync(f))return;const raw=readFileSync(f,'utf8');return {image:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(raw),ratio:geometry.svgAspectRatio(raw)??1}}
const mod={exports:{}}
const src=readFileSync(file('src/workspace/desserte/connection-badges.ts'),'utf8')
const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
new Function('require','module','exports',code)(id=>{
 const modules={'../../../data/lines':{BUILTIN_LINES:[]},'../../../core/index-visual.ts':{indexGraphic:()=>({src:asset('lines/metro/metro_1.svg').image})},'./pictograms.ts':{embeddedPictoInfo:asset},'../../../core/desserte/badge-geometry.ts':geometry}
 assert.ok(Object.hasOwn(modules,id),id);return modules[id]
},mod,mod.exports)
const {connectionBadges,indexBadge}=mod.exports
const mode=(mode,indices,fields={})=>({id:'mode'+mode,$modeConnection:{mode,walk:false,transfer:null,elements:indices.map((index,i)=>({id:'i'+i,$modeConnectionElement:{lineIndex:{mode,$builtinLineIndex:{index}},walk:false,ornament:null}})),...fields}})
const service=(services,fields={})=>({id:'services',$serviceConnection:{walk:false,elements:services.map((service,i)=>({id:'s'+i,$serviceConnectionElement:{service,ornament:null}})),...fields}})
const mark=(position,body)=>({id:'ornament',position,...body})
test('033 actual asset sizes: square railway service is compact, wide service preserves its proportions, bold station gap',()=>{
 const groups=[mode('METRO',['15','16','17','13']),mode('RER',['D'])]
 const sl=[mode('METRO',['3','9','12','13']),mode('RER',['E']),mode('TRAIN',['J','L']),service(['MAIN_STATION'])]
 const rows=[{name:'Saint-Denis – Pleyel',bold:true,badges:connectionBadges(groups,[])},{name:'Saint-Lazare',badges:connectionBadges(sl,[])},{name:'Airport',badges:connectionBadges([service(['ROISSY_BUS','ORLYVAL_LARGE'])],[])}]
 const l=serviceLayout(rows,[],defaultServiceDisplay,'RER E')
 assert.equal(l.rows[0].badges[0].x,l.rows[0].labelX+Math.ceil(textWidth(rows[0].name,13,true))+geometry.NAME_BADGE_GAP)
 assert.ok(l.rows[0].badges.every(b=>b.y===0))
 assert.ok(l.rows[1].badges.every(b=>b.y===0),'Saint-Lazare railway picto is not forced onto its own row')
 const last=l.rows[1].badges.at(-1).parts[0];assert.equal(last.width,last.height);assert.ok(last.height<=l.rows[1].badges[0].parts[0].height)
 for(const b of l.rows[2].badges){const p=b.parts[0];assert.ok(Math.abs(p.width/p.height-p.ratio)<.0001);assert.ok(p.height<=20)}
 assert.equal(stationLabel('Gare\n du Nord'),'Gare du Nord')
})
test('033 group walks and individual transfers retain their associated marks, durations and decorations',()=>{
 const m=mode('METRO',['1','2'],{walk:true,transfer:{mode:'WALK',durationMinutes:6}})
 m.$modeConnection.elements[1].$modeConnectionElement.transfer={mode:'WALK',durationMinutes:3}
 m.$modeConnection.elements[0].$modeConnectionElement.ornament=mark('RIGHT',{$airportOrnament:{airport:'CDG'}})
 m.$modeConnection.elements[1].$modeConnectionElement.ornament=mark('BOTTOM',{$textOrnament:{text:'Passage\n couvert'}})
 const s=service(['AIRPORT','MAIN_STATION'],{walk:true})
 s.$serviceConnection.elements[0].$serviceConnectionElement.ornament=mark('RIGHT',{$airportNameOrnament:{name:'Roissy'}})
 const bs=connectionBadges([m,s],[])
 assert.equal(bs.length,4)
 assert.deepEqual(bs[0].prefix.map(x=>x.label),['À pied','6 min'])
 assert.deepEqual(bs[1].prefix.map(x=>x.label),['À pied','3 min'])
 assert.deepEqual(bs[2].prefix.map(x=>x.label),['À pied']);assert.equal(bs[3].prefix,undefined)
 const a=geometry.badgeGeometry(bs[0],textWidth),b=geometry.badgeGeometry(bs[1],textWidth),c=geometry.badgeGeometry(bs[2],textWidth)
 assert.equal(a.parts.at(-1).label,'CDG');assert.ok(a.parts.at(-1).x>=a.parts.at(-2).x+a.parts.at(-2).width)
 assert.equal(b.parts.at(-1).label,'Passage\n couvert');assert.ok(b.parts.at(-1).y>=b.parts.at(-2).y+b.parts.at(-2).height)
 assert.equal(c.parts.at(-1).label,'Roissy');assert.equal(c.parts.at(-1).foreground,'#ffce00')
 assert.ok(bs[2].image.includes('data:image/svg+xml'))
})
test('033 wrap exactly when needed, keeps ornaments intact, and reserves enough paired row height',()=>{
 const m=mode('METRO',Array.from({length:30},(_,i)=>String(i%17+1)))
 m.$modeConnection.elements[2].$modeConnectionElement.ornament=mark('BOTTOM',{$textOrnament:{text:'Longue correspondance'}})
 const rows=[{name:'Gare principale',side:'left',row:0,badges:connectionBadges([m],[])},{name:'Droite',side:'right',row:0,badges:connectionBadges([service(['MAIN_STATION'])],[])}]
 const d=serviceLayout(rows,[],defaultServiceDisplay,'Test')
 assert.equal(d.rows[0].top,d.rows[1].top);assert.ok(d.rows[0].height>38)
 let lineY=0,lastRight=0
 for(const b of d.rows[0].badges){
  assert.ok(b.x+b.width<=d.rows[0].labelLimit+.001);assert.ok(b.y+b.height+6<=d.rows[0].height)
  if(b.y===lineY)assert.ok(b.x>=lastRight);else{assert.ok(lastRight+geometry.BADGE_GAP+b.width>d.rows[0].labelLimit);lineY=b.y}
  lastRight=b.x+b.width
  for(const part of b.parts){assert.ok(part.x>=0&&part.y>=0);assert.ok(part.x+part.width<=b.width+.001&&part.y+part.height<=b.height+.001)}
 }
})
test('033 transfer and decorations survive project roundtrip; empty placeholders not drawn',()=>{
 const p=createServiceProject(),l=createServiceLine('Test');p.lines=[l]
 const [a]=addGridStops(l,['Station'],'right',null)
 const m=mode('METRO',['1'],{walk:true})
 m.$modeConnection.elements[0].$modeConnectionElement.ornament=mark('RIGHT',{$textOrnament:{text:'Texte'}})
 const s=service(['AIRPORT']);s.$serviceConnection.elements[0].$serviceConnectionElement.ornament=mark('RIGHT',{$airportNameOrnament:{name:'Terminal'}})
 const legacy={id:'legacy',mode:'BUS',label:'92',image:asset('lines/bus/393.svg').image,imageSize:1}
 a.details={...serviceStationDetails(a),connections:[m,s,service([null])],customConnections:[legacy]}
 const f=restoreServiceProject(JSON.parse(serializeServiceProject(p,defaultServiceDisplay))).project
 assert.deepEqual(f.lines[0].stations[0].details,a.details)
 const b=connectionBadges(a.details.connections,[],a.details.customConnections)
 assert.equal(b.length,3);assert.equal(b[0].ornament.part.label,'Texte');assert.equal(b[1].ornament.part.label,'Terminal')
 assert.equal(b[2].label,'92')
})
test('033 geometry reads local image proportions, not internal service name length',()=>{
 assert.equal(geometry.svgAspectRatio('<svg width="90" height="30">'),3)
 assert.equal(geometry.svgAspectRatio('<svg viewBox="0 0 500 100">'),5)
 assert.equal(geometry.imageAspectRatio(asset('services/main_station.svg').image),1)
 const p=geometry.badgeGeometry(indexBadge({mode:'METRO',$builtinLineIndex:{index:'15'}},[]),textWidth)
 assert.equal(p.width,20);assert.equal(p.height,20)
})
