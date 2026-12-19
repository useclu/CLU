<script setup lang="ts">
import {computed,ref,onBeforeUnmount,watch} from 'vue'
import {useDocumentSignature} from '../../../composables/useDocumentSignature'
import {documentSignature} from '../../../core/document-signature.ts'
const signature=useDocumentSignature()
import {serviceTable} from '../../../core/desserte/table.ts'
import {serviceLayout,textWidth,stationLabel,serviceLegend,serviceFooter} from '../../../core/desserte/layout.ts'
import {connectionBadges,indexBadge} from './connection-badges.ts'
import {gridDropTarget,type ServiceLine} from '../../../core/desserte/model.ts'
import type {ServiceDisplayOptions} from '../../../core/desserte/presentation.ts'
const props=defineProps<{line:ServiceLine;periodId:string;periodName:string;visualPeriod?:boolean;selectedMission?:string;selectedStation?:string;interactive?:boolean;draggableStations?:boolean;showFrequency?:boolean;rowHeight?:number;columnWidth?:number;options?:ServiceDisplayOptions}>()
const emit=defineEmits<{'station':[id:string];'mission':[id:string];'cell':[mission:string,station:string];'move-station':[id:string,row:number,side:'left'|'right',targetId?:string]}>()
const table=computed(()=>serviceTable(props.line,props.periodId,props.visualPeriod));const stationNames=computed(()=>new Map(props.line.stations.map(s=>[s.id,s.name])));const named=(id:string)=>stationNames.value.get(id)??''
const lineBadge=computed(()=>props.line.identity?indexBadge(props.line.identity,props.line.customIndices??[]):null)
const namesVisible=computed(()=>props.options?.showNames!==false&&table.value.missions.some(m=>!!m.code&&!m.hideName))
const extraRows=ref(0)
const layout=computed(()=>serviceLayout(table.value.rows.map(r=>({name:r.station.name,side:r.side,row:r.row,accessible:r.station.details?.accessible===true,bold:r.station.details?.terminus===true,badges:props.options?.showConnections===false?[]:connectionBadges(r.station.details?.connections??[],props.line.customIndices??[],r.station.details?.customConnections??[])})),table.value.missions.map(m=>({code:m.hideName||!namesVisible.value?'':m.code,origin:named(m.originId),destination:named(m.destinationId)})),{rowHeight:props.rowHeight??38,missionWidth:props.columnWidth??98,showNames:namesVisible.value,showSummary:props.options?.showSummary!==false,summaryPosition:props.options?.summaryPosition??'bottom',extraRows:extraRows.value},props.line.name+' '+props.line.index+(props.options?.showPeriod!==false?' '+props.periodName:'')))
const footer=computed(()=>serviceFooter(layout.value.chartWidth,layout.value.chartHeight,signature.value))
const x=(i:number)=>layout.value.labelWidth+i*layout.value.columnWidth+layout.value.columnWidth/2;
const counts=computed(()=>{const c=new Map<number,number>();for(const r of table.value.rows)c.set(r.row,(c.get(r.row)??0)+1);return c})
const paired=(i:number)=>counts.value.get(table.value.rows[i].row)===2
const y=(i:number)=>layout.value.rows[i].center+(paired(i)?table.value.rows[i].side==='left'?-8:8:0)
const cellTop=(i:number)=>{const r=layout.value.rows[i];return r.top+2+(paired(i)&&table.value.rows[i].side==='right'?16:0)}
const cellHeight=(i:number)=>paired(i)?table.value.rows[i].side==='left'?16:layout.value.rows[i].height-20:layout.value.rows[i].height-4
const occupiedRowRanks=computed(()=>new Map([...new Set(table.value.rows.map(r=>r.row))].sort((a,b)=>a-b).map((r,i)=>[r,i])))
const dashed=(a:string,b:string)=>{const ra=table.value.rows[rowOf(a)].row,rb=table.value.rows[rowOf(b)].row;return Math.abs(occupiedRowRanks.value.get(ra)!-occupiedRowRanks.value.get(rb)!)>1}
const rowIndex=computed(()=>new Map(table.value.rows.map((r,i)=>[r.station.id,i])))
const rowOf=(id:string)=>rowIndex.value.get(id)!
const color=(i:number)=>props.options?.differentColors===false?props.line.color:table.value.missions[i].color
const foreground=(c:string)=>{const v=c.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);return v&&(.299*parseInt(v[1],16)+.587*parseInt(v[2],16)+.114*parseInt(v[3],16))>156?'#15202b':'#fff'}
const columnX=(i:number)=>18+layout.value.summaryWidths.slice(0,i).reduce((a,b)=>a+b,0)
const headings=computed(()=>['Couleur',...(namesVisible.value?['Mission']:[]),'Origine','Destination','Fréquence'])
const summaryCells=(m:typeof table.value.missions[number])=>[...(namesVisible.value?[m.hideName?'':m.code]:[]),named(m.originId),named(m.destinationId),`${Number(m.frequency.toFixed(2))} tr/h`]
const svg=ref<SVGSVGElement>()
// The drag is an editor-only overlay; coordinates are transformed back to the
// SVG viewBox so responsive sizing, scrolling and split panes cannot skew it.
const gesture=ref<{id:string;pointer:number;startX:number;startY:number;clientX:number;clientY:number;moving:boolean}|null>(null)
type Drop=ReturnType<typeof gridDropTarget>&{targetId?:string}
const drop=ref<Drop|null>(null)
const dropOccupant=computed(()=>drop.value&&table.value.rows.find(r=>r.station.id===drop.value!.targetId&&r.station.id!==gesture.value?.id))
const dropBounds=computed(()=>{const d=drop.value;if(!d)return {x:18,width:1};const i=d.targetId?rowIndex.value.get(d.targetId):undefined;const r=i===undefined?undefined:layout.value.rows[i];return r?{x:r.labelX-10,width:r.labelLimit-r.labelX+10}:{x:d.side==='left'?18:splitX.value,width:Math.max(1,d.side==='left'?splitX.value-18:layout.value.chartWidth-splitX.value-18)}})
const splitX=computed(()=>table.value.rows.some(r=>r.side==='right')?layout.value.labelWidth+table.value.missions.length*layout.value.columnWidth/2:layout.value.chartWidth/2)
let frame=0,edgeSince=0,edgeKey=''
function scrollPane(){return svg.value?.closest<HTMLElement>('.service-paper-scroll')}
// Resolve the visible label itself before inferring an empty grid cell. This
// avoids reliance on pointer-capture routing or rounded SVG viewBox coordinates
// when a station label is actually under the pointer (including paired rows).
function updateDrop(){
 const g=gesture.value,el=svg.value;if(!g||!el)return
 const pane=scrollPane(),bounds=pane?.getBoundingClientRect()
 if(!bounds||g.clientX<bounds.left||g.clientX>bounds.right||g.clientY<bounds.top||g.clientY>bounds.bottom){drop.value=null;return}
 const hit=el.ownerDocument.elementFromPoint(g.clientX,g.clientY)?.closest('[data-station-id]')
 const id=hit&&el.contains(hit)?hit.getAttribute('data-station-id'):null
 const i=id?rowIndex.value.get(id):undefined
 let result:Drop
 if(i!==undefined){
  const r=table.value.rows[i],slot=layout.value.slots[r.row]
  result={row:r.row,side:r.side,top:slot.top,height:slot.height,y:slot.center,targetId:r.station.id}
 }else{
  const r=el.getBoundingClientRect()
  if(!r.width||!r.height){drop.value=null;return}
  // The rendered SVG preserves its aspect ratio. Compute its exact inner
  // viewport from the real CSS box rather than trusting browser-specific CTMs.
  const scale=Math.min(r.width/layout.value.width,r.height/layout.value.height)
  const px=(g.clientX-r.left-(r.width-layout.value.width*scale)/2)/scale-layout.value.chartX
  const py=(g.clientY-r.top-(r.height-layout.value.height*scale)/2)/scale
  if(px<0||px>layout.value.chartWidth){drop.value=null;return}
  result=gridDropTarget(layout.value.slots,layout.value.chartWidth,px,py,splitX.value,props.rowHeight??38)
  const station=table.value.rows.find(r=>r.row===result.row&&r.side===result.side)
  if(station)result.targetId=station.station.id
 }
 const old=drop.value
 if(!old||old.row!==result.row||old.side!==result.side||old.targetId!==result.targetId||old.top!==result.top||old.height!==result.height)drop.value=result
 const realCount=Math.max(-1,...table.value.rows.map(r=>r.row))+1
 if(result.row>=realCount+Math.max(0,extraRows.value-2))extraRows.value=Math.max(extraRows.value+5,result.row-realCount+4)
}
function scrollDrag(now:number){
 frame=0;const g=gesture.value,pane=scrollPane();if(!g?.moving||!pane)return
 const r=pane.getBoundingClientRect()
 // Do not move the paper under a nearly-completed drop. Auto-scroll only
 // after deliberate dwell in a narrow edge band, not while traversing a row.
 const margin=20
 const speed=(v:number,min:number,max:number)=>v<min+margin?-Math.min(16,(min+margin-v)/2):v>max-margin?Math.min(16,(v-max+margin)/2):0
 if(g.clientX>=r.left&&g.clientX<=r.right&&g.clientY>=r.top&&g.clientY<=r.bottom){
  const dx=speed(g.clientX,r.left,r.right),dy=speed(g.clientY,r.top,r.bottom),key=dx||dy?Math.sign(dx)+':'+Math.sign(dy):''
  if(key!==edgeKey){edgeKey=key;edgeSince=now}
  if(key&&now-edgeSince>350){
   const x=pane.scrollLeft,y=pane.scrollTop
   pane.scrollBy(dx,dy)
   if(x!==pane.scrollLeft||y!==pane.scrollTop)updateDrop()
  }
 }else edgeKey=''
 frame=requestAnimationFrame(scrollDrag)
}
// Window-level listeners survive SVG updates, moving across labels and browsers
// where SVG pointer capture is unavailable or is lost during a reactive render.
let listening:Window|null=null
function attachPointerListeners(){
 const w=svg.value?.ownerDocument.defaultView;if(!w)return
 listening=w;w.addEventListener('pointermove',movePointer,true);w.addEventListener('pointerup',endPointer,true);w.addEventListener('pointercancel',cancelPointer,true);w.addEventListener('blur',clearGesture);w.addEventListener('keydown',dragEscape,true);w.addEventListener('scroll',dragScroll,true)
}
function detachPointerListeners(){
 const w=listening;if(!w)return;listening=null
 w.removeEventListener('pointermove',movePointer,true);w.removeEventListener('pointerup',endPointer,true);w.removeEventListener('pointercancel',cancelPointer,true);w.removeEventListener('blur',clearGesture);w.removeEventListener('keydown',dragEscape,true);w.removeEventListener('scroll',dragScroll,true)
}
function dragScroll(){if(gesture.value?.moving)updateDrop()}
function dragEscape(e:KeyboardEvent){if(e.key==='Escape'&&gesture.value){e.preventDefault();e.stopPropagation();clearGesture()}}
function startStation(e:PointerEvent,id:string){
 if(!props.interactive||!props.draggableStations||e.button!==0||e.isPrimary===false)return
 e.preventDefault();clearGesture()
 gesture.value={id,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,clientX:e.clientX,clientY:e.clientY,moving:false}
 attachPointerListeners()
}
function movePointer(e:PointerEvent){
 const g=gesture.value;if(!g||g.pointer!==e.pointerId)return
 g.clientX=e.clientX;g.clientY=e.clientY
 if(!g.moving&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)>=4){g.moving=true;frame=requestAnimationFrame(scrollDrag)}
 if(g.moving){if(e.cancelable)e.preventDefault();updateDrop()}
}
function clearGesture(){gesture.value=null;drop.value=null;extraRows.value=0;if(frame)cancelAnimationFrame(frame);frame=0;edgeKey='';edgeSince=0;detachPointerListeners()}
function endPointer(e:PointerEvent){
 const g=gesture.value;if(!g||g.pointer!==e.pointerId)return
 movePointer(e);const d=drop.value;const {id,moving}=g
 clearGesture()
 if(moving){e.preventDefault();if(d)emit('move-station',id,d.row,d.side,d.targetId)}
 else emit('station',id)
}
function cancelPointer(e:PointerEvent){if(gesture.value?.pointer===e.pointerId)clearGesture()}
function clickStation(e:MouseEvent,id:string){if(!props.draggableStations||e.detail===0)emit('station',id)}
watch(()=>[props.interactive,props.draggableStations,props.line.id],()=>clearGesture());onBeforeUnmount(clearGesture)
function exportSvg(){if(!svg.value)return '';const s=svg.value.cloneNode(true) as SVGSVGElement;s.querySelectorAll('[data-editor]').forEach(n=>n.remove());const credit=s.querySelector('[data-clu-signature]');if(credit)credit.textContent=documentSignature();s.style.removeProperty('--service-natural-width');s.style.removeProperty('--service-min-width');s.setAttribute('xmlns','http://www.w3.org/2000/svg');s.setAttribute('width',String(layout.value.width));s.setAttribute('height',String(layout.value.height));return new XMLSerializer().serializeToString(s)}
defineExpose({exportSvg})
</script>
<template>
<svg ref="svg" :viewBox="`0 0 ${layout.width} ${layout.height}`" :width="layout.width" :height="layout.height" class="service-table" xmlns="http://www.w3.org/2000/svg" :class="{'station-dragging':gesture?.moving}" role="img" :aria-label="`Desserte ${line.name}`" :style="{fontFamily:'Arial,sans-serif',fontSize:'13px','--service-natural-width':layout.width+'px','--service-min-width':Math.min(layout.width,Math.max(360,layout.width*0.65))+'px'}">
 <rect :width="layout.width" :height="layout.height" fill="#fff" rx="8"/>
 <g :transform="`translate(${layout.chartX} 0)`">
 <image v-if="lineBadge?.image" :href="lineBadge.image" x="20" y="18" :width="Math.max(38,textWidth(line.index,16)+16)" height="32" preserveAspectRatio="xMidYMid meet"/><rect v-else x="20" y="18" :width="Math.max(38,textWidth(line.index,16)+16)" height="32" rx="7" :fill="line.color"/><text v-if="!lineBadge?.image" :x="20+Math.max(38,textWidth(line.index,16)+16)/2" y="39" style="font-size:16px" text-anchor="middle" :fill="foreground(line.color)" font-weight="700">{{line.index||'•'}}</text><text :x="32+Math.max(38,textWidth(line.index,16)+16)" y="34" style="font-size:19px" font-weight="700" fill="#17212f">{{line.name}}</text><text x="20" y="66" style="font-size:12px" fill="#687789">{{options?.showPeriod!==false?periodName+' · ':''}}{{line.stations.length}} arrêt{{line.stations.length===1?'':'s'}}</text>
 <g v-for="(m,j) in table.missions" :key="m.id"><rect :x="x(j)-(layout.columnWidth-16)/2" y="72" :width="layout.columnWidth-16" :height="namesVisible&&!m.hideName&&m.code?25:8" rx="4" :fill="color(j)"/><text v-if="namesVisible&&!m.hideName&&m.code" :x="x(j)" y="89" style="font-size:12px" :fill="foreground(color(j))" text-anchor="middle" font-weight="700">{{m.code}}</text><text v-if="showFrequency!==false" :x="x(j)" y="109" text-anchor="middle" style="font-size:11px" fill="#657284">{{Number(m.frequency.toFixed(2))}} tr/h</text><rect v-if="interactive" data-editor="true" :x="x(j)-layout.columnWidth/2+4" y="69" :width="layout.columnWidth-8" height="45" fill="transparent" :stroke="selectedMission===m.id?'#17212f':'transparent'" rx="7" class="clickable" @click="emit('mission',m.id)"/></g>
 <rect v-for="(slot,i) in layout.slots" :key="`slot-${i}`" x="18" :y="slot.top+2" :width="layout.chartWidth-36" :height="slot.height-4" rx="4" :fill="counts.has(i)&&i%2===0?'#f2f5f7':'#ffffff'"/><g v-for="(r,i) in table.rows" :key="r.station.id"><text :x="layout.rows[i].labelX" :y="layout.rows[i].top+20" style="font-size:13px" :fill="r.station.details?.outOfFareZone?'#9a5c13':r.station.details?.future?'#78818d':'#233345'" :text-decoration="r.station.details?.closed?'line-through':undefined" :font-weight="r.station.details?.terminus?'700':'400'">{{stationLabel(r.station.name)}}</text><text v-if="r.station.details?.accessible===true" :x="layout.rows[i].labelX+layout.rows[i].nameWidth+6" :y="layout.rows[i].top+20" style="font-size:13px" fill="#2e68a2">♿</text>
 <g v-for="(b,k) in layout.rows[i].badges" :key="k" :data-connection-badge="b.label" :transform="`translate(${b.x} ${layout.rows[i].top+6+b.y})`">
  <g v-for="(part,j) in b.parts" :key="j" :data-badge-role="part.role??'index'" :transform="`translate(${part.x} ${part.y})`">
   <title>{{part.label}}</title>
   <image v-if="part.image" :href="part.image" :width="part.width" :height="part.height" preserveAspectRatio="xMidYMid meet"/>
   <template v-else>
    <rect v-if="!part.plain" :width="part.width" :height="part.height" :rx="part.shape==='CIRCLE'?part.height/2:part.role==='ornament'?2:4" :fill="part.color"/>
    <text v-for="(content,n) in part.lines" :key="n" :x="part.width/2" :y="(part.height-part.lines.length*(part.fontSize+2))/2+part.fontSize+(n*(part.fontSize+2))" text-anchor="middle" :style="{fontSize:part.fontSize+'px'}" :font-weight="part.plain?'400':'700'" :fill="part.foreground??(part.plain?part.color:foreground(part.color))">{{content}}</text>
   </template>
  </g>
 </g>
 <rect v-if="interactive" data-editor="true" :x="layout.rows[i].labelX-10" :y="layout.rows[i].top+2" :width="layout.rows[i].labelLimit-layout.rows[i].labelX+10" :height="layout.rows[i].height-4" :fill="selectedStation===r.station.id?'#16894d18':'transparent'" class="clickable" :class="{'station-draggable':draggableStations}" :data-station-id="r.station.id" :aria-label="r.station.name" pointer-events="all" @pointerdown="startStation($event,r.station.id)" @click="clickStation($event,r.station.id)"/></g>
 <!-- Draw only actual path segments, independently of the visual row order. -->
 <g v-for="(m,j) in table.missions" :key="m.id"><template v-for="(id,k) in m.path.slice(1)" :key="id"><line :x1="x(j)" :x2="x(j)" :y1="y(rowOf(m.path[k]))" :y2="y(rowOf(id))" :stroke="color(j)" :stroke-dasharray="dashed(m.path[k],id)?'4 4':undefined" stroke-width="3"/></template></g>
 <g v-for="(r,i) in table.rows" :key="r.station.id"><g v-for="(c,j) in r.cells" :key="c.missionId"><template v-if="c.status!=='outside'"><circle v-if="c.status==='served'||c.status==='terminus'" :cx="x(j)" :cy="y(i)" :r="c.status==='terminus'?6.5:5" :fill="c.status==='terminus'?'#fff':color(j)" :stroke="color(j)" stroke-width="2.5"/><path v-else :d="`M${x(j)-6} ${y(i)} H${x(j)+6}`" :stroke="color(j)" stroke-width="2"/></template><rect v-if="interactive" data-editor="true" :x="x(j)-layout.columnWidth/2+5" :y="cellTop(i)" :width="layout.columnWidth-10" :height="cellHeight(i)" fill="transparent" class="clickable" :data-cell-station="r.station.id" :data-cell-mission="c.missionId" @click="emit('cell',c.missionId,r.station.id)"><title>{{r.station.name}} : {{c.status==='passed'?'traversé':c.status==='terminus'?'terminus':c.status==='outside'?'hors mission':'desservi'}}</title></rect></g></g>
 <g v-if="gesture?.moving" data-editor="true" pointer-events="none">
  <template v-for="(slot,i) in layout.slots" :key="`guide-${i}`"><rect v-for="side in ['left','right']" :key="side" :x="side==='left'?18:splitX" :y="slot.top+2" :width="side==='left'?Math.max(1,splitX-18):Math.max(1,layout.chartWidth-splitX-18)" :height="slot.height-4" rx="4" fill="none" stroke="#8a9daf" stroke-dasharray="4 5" stroke-opacity=".4"/></template>
  <g v-if="drop" data-drop-preview="true"><rect :x="dropBounds.x" :y="drop.top+2" :width="dropBounds.width" :height="Math.max(16,drop.height-4)" rx="4" fill="#3478cf" fill-opacity=".16" stroke="#3478cf" stroke-width="2"/><text :x="dropBounds.x+6" :y="drop.top+drop.height-7" font-size="11" font-weight="700" fill="#245a9c">{{dropOccupant?'Échanger avec '+dropOccupant.station.name:named(gesture.id)+' · '+(drop.side==='left'?'Gauche':'Droite')}}</text></g>
 </g>
 <text v-if="!table.rows.length" x="30" y="138" style="font-size:13px" fill="#687789">Ajoute des arrêts pour commencer.</text><text data-clu-legend="true" :y="footer.legendY" x="24" fill="#687789" style="font-size:11px">{{serviceLegend}}</text><text :x="layout.chartWidth-20" :y="footer.signatureY" text-anchor="end" style="font-size:10px" fill="#687789" data-clu-signature="true">{{signature}}</text>
 </g>
 <g v-if="layout.showSummary" :transform="`translate(${layout.summaryX} ${layout.summaryY})`"><text x="18" y="18" style="font-size:15px" font-weight="700" fill="#17212f">Récapitulatif des missions</text><rect x="16" y="27" :width="layout.summaryWidth-24" height="28" fill="#eef2f5" rx="4"/><text v-for="(h,j) in headings" :key="h" :x="columnX(j)+5" y="45" style="font-size:11px" font-weight="700" fill="#233345">{{h}}</text><g v-for="(m,i) in table.missions" :key="m.id"><rect x="16" :y="55+i*28" :width="layout.summaryWidth-24" height="28" :fill="i%2===0?'#fff':'#f6f8fa'"/><circle :cx="columnX(0)+20" :cy="69+i*28" r="6" :fill="color(i)"/><text v-for="(cell,j) in summaryCells(m)" :key="j" :x="columnX(j+1)+5" :y="73+i*28" style="font-size:12px" fill="#233345">{{cell}}</text></g></g>
</svg>
</template>
<style scoped>.service-table{display:block;max-width:none;flex:none}.clickable{cursor:pointer}.clickable:hover{fill:#4a90e51a}.station-draggable{cursor:grab;touch-action:none;pointer-events:all;user-select:none;-webkit-user-select:none}.station-draggable:active{cursor:grabbing}.station-dragging,.station-dragging .clickable{cursor:grabbing;user-select:none}</style>
