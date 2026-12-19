import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeStopAngle,stopNameAngle,labelFootprint,normalizePaperCrop,bubbleOpacity,trackDash,directionCaption,terminalArrowGeometry} from '../core/schematic/visual-options.ts'
import {classicInsertion} from '../core/schematic/dropRail.ts'
import {parseCatalogue,filterLibrary} from '../src/workspace/library-catalogue.ts'
import {normalizePreferences,normalizeToolOrder,creationTools} from '../src/workspace/preferences.ts'
test('029 angles accept every mode, old horizontal tram presets and custom bounds',()=>{assert.equal(stopNameAngle({mode:'TRAM',tramStyle:'HORIZONTAL'}),0);for(const mode of ['METRO','RER','TRAM','TRAM_TRAIN','TRAIN','CABLE','VAL','BUS'])for(const angle of [0,-30,-45,-60,-90,25])assert.equal(stopNameAngle({mode,stopNameAngle:angle}),angle);assert.equal(normalizeStopAngle(-120),-90)})
test('029 stop footprints remain positive and horizontal names reserve space',()=>{for(const angle of [0,-30,-45,-60,-90,90])assert.ok(labelFootprint('Rue de la République','',angle)>=2.15);assert.ok(labelFootprint('Rue de la République','',0)>labelFootprint('A','',0))})
test('029 crop bounds leave positive paper and recover corrupt previous values',()=>{assert.deepEqual(normalizePaperCrop({top:400,left:-3,right:20,bottom:NaN}),{top:45,left:0,right:20,bottom:0})})
test('029 customization preserves all tools, order and validated accents',()=>{const order=normalizeToolOrder(['FORK','FORK','UNKNOWN','BRANCH']);assert.equal(order[0],'FORK');assert.equal(order[1],'BRANCH');assert.equal(order.length,creationTools.length);const prefs=normalizePreferences({toolDock:'top',islandDock:'bottom',accent:'#eb6175',toolOrder:order});assert.equal(prefs.toolDock,'top');assert.equal(prefs.islandDock,'bottom');assert.equal(prefs.accent,'#eb6175');assert.deepEqual(prefs.toolOrder,order);assert.match(normalizePreferences({accent:'transparent'}).accent,/^#[a-f0-9]{6}$/i)})
test('029 bubble scales opacity and arrow caption does not duplicate vers',()=>{assert.ok(bubbleOpacity(10)<bubbleOpacity(1));assert.ok(bubbleOpacity(1000)>0);assert.equal(directionCaption('Nation','Vers République'),'Vers République');assert.equal(directionCaption('Nation'),'Vers Nation');assert.equal(directionCaption('Nation','Versailles'),'Vers Versailles');assert.equal(stopNameAngle({mode:'BUS'}),-30);assert.notEqual(trackDash('DOTTED'),trackDash('LONG_DASH'))})

test('029 library parses and searches 1000 creations without loading their individual files',()=>{const projects=Array.from({length:1000},(_,i)=>({id:'map-'+i,title:'Projet '+i,author:'Auteur '+i,description:i===976?'Réseau francilien':'Réseau régional',type:i%2?'service':'schematic',date:'2026-12-16',image:'projets/map-'+i+'.png',file:'projets/map-'+i+'.clu'}));const catalogue=parseCatalogue({version:1,projects});assert.equal(catalogue.length,1000);assert.equal(filterLibrary(catalogue,'schematic','',[]).length,500);assert.equal(filterLibrary(catalogue,'all','francilien auteur 976',[])[0].id,'map-976');assert.equal(filterLibrary(catalogue,'saved','',['map-976']).length,1);assert.equal(catalogue.slice(0,24).length,24)})
test('029 placement uses marker center even if long labels extend past the stop box',()=>{const child=(id,x)=>({dataset:{id},classList:{contains:()=>false},matches:()=>false,querySelector:sel=>sel==='.dot-wrapper'?{getBoundingClientRect:()=>({left:x-5,width:10})}:null,getBoundingClientRect:()=>({left:x-50,width:200})});const owner={querySelectorAll:()=>[child('a',20),child('b',60),child('c',100)]};assert.deepEqual(classicInsertion(owner,{x:40,y:30}),{index:1,point:{x:40,y:30}});assert.deepEqual(classicInsertion(owner,{x:59,y:30},undefined,2),{index:2,point:{x:80,y:30}})})

test('station insertion follows the current screen coordinates, even after a scroll',()=>{
 let offset=0
 const owner={querySelectorAll:()=>[20,60,100].map(x=>({dataset:{id:String(x)},matches:()=>false,classList:{contains:()=>false},querySelector:()=>null,getBoundingClientRect:()=>({left:x+offset-5,width:10})}))}
 for(const [x,i] of [[10,0],[40,1],[80,2],[102,3],[98,2],[18,0]])assert.equal(classicInsertion(owner,{x,y:0},undefined,3).index,i)
 offset=-20
 assert.equal(classicInsertion(owner,{x:87,y:0}).index,3)
})

test('029 R4 terminal arrow is compact and caption sits outside the tip on the rail axis',()=>{for(const width of [.375,1.5]){const unit=32,x=100,y=55,l=terminalArrowGeometry(x,y,unit,width,'start'),r=terminalArrowGeometry(x,y,unit,width,'end');assert.ok(l.x<l.tip&&l.tip<x);assert.ok(r.x>r.tip&&r.tip>x);assert.equal(l.y,y);assert.equal(r.y,y);assert.equal(l.anchor,'end');assert.equal(r.anchor,'start');assert.ok(x-l.tip<unit*(.94+Math.max(.58,width*.7)));assert.ok(Math.abs((x-l.tip)-(r.tip-x))<1e-8)}})
