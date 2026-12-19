import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc'
import {createServiceProject,createServiceLine,addGridStops,moveGridStation,makeAutomaticMission,toggleAutomaticStop,sharedFrequencyPeriod,missionPath} from '../core/desserte/model.ts'
import {defaultServiceDisplay,normalizeServiceDisplay,serializeServiceProject,restoreServiceProject,servicePngDimensions,serviceStationDetails} from '../core/desserte/presentation.ts'
import {serviceTable} from '../core/desserte/table.ts'
import {serviceLayout} from '../core/desserte/layout.ts'

test('R10 display period defaults to visible on old projects and false survives serialization',()=>{
 assert.equal(normalizeServiceDisplay({}).showPeriod,true)
 const p=createServiceProject();const display=normalizeServiceDisplay({...defaultServiceDisplay,showPeriod:false});const restored=restoreServiceProject(JSON.parse(serializeServiceProject(p,display)))
 assert.equal(restored.display.showPeriod,false);assert.deepEqual(restored.project,p)
 const old=restoreServiceProject({format:'clu-desserte',schema:1,project:p,display:{showNames:false}});assert.equal(old.display.showPeriod,true);assert.equal(old.display.showNames,false)
 assert.throws(()=>restoreServiceProject({format:'clu-desserte',schema:2,project:p}),/incompatible/)
})
test('R10 full .clu round trip preserves grid, cross-branch missions, frequency, station details and display',()=>{
 const p=createServiceProject('RER E fictif'),l=createServiceLine('RER E','RER','E','#be79a7');p.lines.push(l);l.identity={mode:'RER',$builtinLineIndex:{index:'E'}}
 const [a,b,c]=addGridStops(l,['A','B','C'],'left',null);const [d,e]=addGridStops(l,['D','E'],'right',b.id);moveGridStation(l,c.id,'left',15);moveGridStation(l,d.id,'right',15)
 a.details={...serviceStationDetails(a),accessible:true,connections:[{id:'g1',$modeConnection:{mode:'METRO',elements:[{id:'e1',$modeConnectionElement:{lineIndex:{mode:'METRO',$builtinLineIndex:{index:'14'}},walk:false,transfer:null,ornament:null,customPictogram:null}}],walk:false,transfer:null,customPictogram:null,customConnections:[]}}]}
 const m=makeAutomaticMission(l,'DOCA');for(const s of [a,b,d,c])toggleAutomaticStop(l,m,s.id);m.color='#3478cf';m.hideName=true;m.frequencies[sharedFrequencyPeriod(p)]=6;p.displayPeriodId=p.periods[5].id
 const display=normalizeServiceDisplay({showPeriod:false,showFrequency:false,showConnections:true,showNames:false,showSummary:true,summaryPosition:'right',differentColors:false,rowHeight:46,missionWidth:150})
 const r=restoreServiceProject(JSON.parse(serializeServiceProject(p,display)));assert.deepEqual(r.project,p);assert.deepEqual(r.display,display);assert.notEqual(r.project,p);assert.deepEqual(missionPath(r.project.lines[0],r.project.lines[0].missions[0]),missionPath(l,m));assert.deepEqual(serviceTable(r.project.lines[0],sharedFrequencyPeriod(r.project),true),serviceTable(l,sharedFrequencyPeriod(p),true))
})
test('R10 summary-free layouts crop all three summary positions, preserving rows',()=>{
 const rows=[{name:'A',badges:[],row:0},{name:'B',badges:[],row:8}],missions=[{code:'M',origin:'A',destination:'B'}]
 for(const summaryPosition of ['bottom','left','right']){const opts={...defaultServiceDisplay,summaryPosition};const full=serviceLayout(rows,missions,opts,'RER E');const cropped=serviceLayout(rows,missions,{...opts,showSummary:false},'RER E');assert.equal(cropped.showSummary,false);assert.equal(cropped.chartX,0);assert.equal(cropped.width,cropped.chartWidth);assert.equal(cropped.height,cropped.chartHeight);assert.deepEqual(cropped.slots,full.slots);assert.ok(cropped.width<full.width||cropped.height<full.height)}
})
test('R10 PNG scales 1–4 exactly within limits, caps large images explicitly',()=>{
 for(const n of [1,2,3,4])assert.deepEqual(servicePngDimensions(600,800,n),{width:600*n,height:800*n,scale:n,limited:false})
 const large=servicePngDimensions(3000,6000,4);assert.equal(large.limited,true);assert.ok(large.width*large.height<=16000000);assert.ok(large.height<=8192);assert.throws(()=>servicePngDimensions(100,100000,3),/SVG/);assert.throws(()=>servicePngDimensions(100,100,5),/invalides/)
})
test('R10 actual Vue scripts and templates compile with independent export rendering',()=>{
 for(const file of ['src/workspace/desserte/ServiceTable.vue','src/workspace/desserte/ServiceWorkspace.vue']){const s=readFileSync(new URL('../'+file,import.meta.url),'utf8');const {descriptor,errors}=parse(s,{filename:file});assert.deepEqual(errors,[]);const script=compileScript(descriptor,{id:'r10'});assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:'r10',compilerOptions:{bindingMetadata:script.bindings}}).errors,[]);if(file.includes('Workspace')){assert.match(s,/showSummary:exportSummary.value/);assert.match(s,/await downloadDirect\(format,name/);assert.match(s,/ref="exportTable"/);assert.match(s,/serializeServiceProject\(active.value/);assert.match(readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8'),/restoreServiceProject\(parsed\)/)}else assert.match(s,/options\?\.showPeriod!==false\?periodName/)}
})
