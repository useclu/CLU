<script setup lang="ts">
import GrillWait from "../GrillWait.vue"
import { useDocumentSignature } from '../../../composables/useDocumentSignature'
import { onMounted, onBeforeUnmount, ref, watch, shallowRef, provide, Teleport } from 'vue'
import { Map as MapLibreMap, ScaleControl, FullscreenControl, type GeoJSONSource, type StyleSpecification, Marker, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { PlacementProjectKey } from '../../../stores/useProject'
import { SessionIndicesKey } from '../../../stores/useCustomLineIndices'
import type { ProjectSession } from '../project-sessions'
import type { GeographicNode } from '../../../core/geographic/model.ts'
import Connections from '../../../components/editor/parts/connection/Connections.vue'
import GeographicLineBadge from './GeographicLineBadge.vue'
import type { GeographicLine } from '../../../core/geographic/model.ts'
import { defaultGeographicCamera, emptyGeography, geographicServedLines, normalizeGeographicCamera, validateGeography, type GeographicCamera, type GeographicNetwork, type GeographicStyle, type Coordinates } from '../../../core/geographic/model.ts'

import type { GeographicExportOptions } from '../../../core/geographic/export-layout.ts'
import { renderGeographicExport } from './export-map'
import { geographicDisplayFeatures } from '../../../core/geographic/display.ts'
import { nearestAnchor, visibleGeography, type GeoAnchor, type GeoTool, type GeoSelection } from '../../../core/geographic/edit.ts'

const signature = useDocumentSignature()
const props = defineProps<{ session: ProjectSession; active: boolean; name: string; camera?: GeographicCamera; network?: GeographicNetwork; styleId: GeographicStyle; english: boolean; tool: GeoTool; selection?: GeoSelection; draft: GeoAnchor[]; draftColor: string; magnet: boolean; activeLineId: string }>()
provide(PlacementProjectKey,props.session.project)
provide(SessionIndicesKey,props.session.indices)
const emit = defineEmits<{ activate: []; 'camera-change': [camera: GeographicCamera]; 'map-click': [click: { coordinates: Coordinates; hit?: GeoAnchor; rawHit?: GeoAnchor }] }>()
const container = ref<HTMLDivElement>(), loading = ref(true), failure = ref(false), dataError = ref(false)
let map: MapLibreMap | undefined, observer: ResizeObserver | undefined, disposed = false, styleReady = false
let tileError = false
const errorDetail = ref('')
let loadTimer: ReturnType<typeof setTimeout> | undefined
function clearLoadTimer() { clearTimeout(loadTimer); loadTimer = undefined }
function beginLoad() { clearLoadTimer(); loadTimer = setTimeout(() => { if (!disposed && loading.value) { loading.value = false; failure.value = true } }, 15000) }
const label = (fr: string, en: string) => props.english ? en : fr
const SOURCE = 'clu-geographic-network', EDIT_SOURCE='clu-geographic-edit'
let labels: Marker[]=[]
let draftLabels: Marker[]=[]
function clearDraftLabels(){for(const marker of draftLabels)marker.remove();draftLabels=[]}
const richLabels=shallowRef<{node:GeographicNode;el:HTMLElement;served:GeographicLine[]}[]>([])
function clearLabels(){clearDraftLabels();for(const marker of labels)marker.remove();labels=[];richLabels.value=[]}
function wrapped(lng:number,lat:number):Coordinates{return [((lng+180)%360+360)%360-180,Math.max(-85.051129,Math.min(85.051129,lat))]}
function screen(c:Coordinates){const center=map!.getCenter().lng;return map!.project([c[0]+360*Math.round((center-c[0])/360),c[1]])}
function mapClick(event:MapMouseEvent){if(props.tool==='pan'||!map||!styleReady||dataError.value)return;const coordinates=wrapped(event.lngLat.lng,event.lngLat.lat);const branchStart=props.tool==='branch'&&!props.draft.length;const labelHit=map.getLayer('clu-station-label')?map.queryRenderedFeatures(event.point,{layers:['clu-station-label']})[0]:undefined;const labelNode=labelHit&&props.network?.nodes.find(n=>n.id===labelHit.id&&n.station&&(!branchStart||props.network?.paths.some(p=>p.lineId===props.activeLineId&&p.nodeIds.includes(n.id))));const hit=labelNode?{coordinates:labelNode.coordinates,nodeId:labelNode.id}:nearestAnchor(props.network??emptyGeography(),event.point,screen,p=>{const c=map!.unproject([p.x,p.y]);return wrapped(c.lng,c.lat)},12,props.tool==='branch'&&!props.draft.length?props.activeLineId||undefined:undefined);emit('map-click',{coordinates,hit:props.magnet?hit:undefined,rawHit:hit})}
function labelClick(node:GeographicNode){if(!styleReady||dataError.value)return;emit('map-click',{coordinates:node.coordinates,rawHit:{coordinates:node.coordinates,nodeId:node.id}})}
function updateTool(){if(!map)return;map.doubleClickZoom[['pan','select'].includes(props.tool)?'enable':'disable']();map.getCanvas().style.cursor=props.tool==='pan'?'grab':props.tool==='select'?'grab':'crosshair'}
function updateEditing(){if(!map||!styleReady)return;clearDraftLabels();const raw=props.network??emptyGeography();validateGeography(raw);const network=visibleGeography(raw);const selected=props.selection;const draft=props.draft??[];const features:any[]=[];if(props.active&&props.tool!=='pan'){for(const node of network.nodes.filter(n=>props.tool!=='select'||!n.station||selected?.id===n.id))features.push({type:'Feature',geometry:{type:'Point',coordinates:node.coordinates},properties:{kind:'vertex',selected:selected?.kind==='node'&&selected.id===node.id,station:!!node.station}});if(selected?.kind==='line'||selected?.kind==='path'){for(const p of network.paths.filter(p=>selected.kind==='line'?p.lineId===selected.id:p.id===selected.id))features.push({type:'Feature',geometry:{type:'LineString',coordinates:p.nodeIds.map(id=>network.nodes.find(n=>n.id===id)!.coordinates)},properties:{kind:'selected-path'}})}if(draft.length>1)features.push({type:'Feature',geometry:{type:'LineString',coordinates:draft.map(a=>a.coordinates)},properties:{kind:'draft',color:props.draftColor}});for(const a of draft){features.push({type:'Feature',geometry:{type:'Point',coordinates:a.coordinates},properties:{kind:'draft-point',station:!!a.stationName}});if(a.stationName){const el=document.createElement('span');el.className='geo-draft-map-label';el.textContent=a.stationName;draftLabels.push(new Marker({element:el,anchor:'top',offset:[0,8]}).setLngLat(a.coordinates).addTo(map))}}}const data={type:'FeatureCollection' as const,features};const src=map.getSource(EDIT_SOURCE) as GeoJSONSource|undefined;if(src)src.setData(data);else{map.addSource(EDIT_SOURCE,{type:'geojson',data});map.addLayer({id:'clu-selected-path',type:'line',source:EDIT_SOURCE,filter:['==',['get','kind'],'selected-path'],paint:{'line-color':'#009cde','line-width':3,'line-dasharray':[2,2]}});map.addLayer({id:'clu-draft-path',type:'line',source:EDIT_SOURCE,filter:['==',['get','kind'],'draft'],paint:{'line-color':['get','color'],'line-width':5,'line-dasharray':[2,1]}});map.addLayer({id:'clu-edit-nodes',type:'circle',source:EDIT_SOURCE,filter:['in',['get','kind'],['literal',['vertex','draft-point']]],paint:{'circle-radius':['case',['==',['get','selected'],true],8,['==',['get','station'],true],5,3.5],'circle-color':['case',['==',['get','selected'],true],'#009cde','#ffffff'],'circle-stroke-color':'#25466b','circle-stroke-width':2}})}}
function mapStyle(): string | StyleSpecification {
  if (props.styleId === 'ign') return { version: 8, sources: { ign: { type: 'raster', tiles: ['https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'], tileSize: 256, maxzoom: 19, attribution: '© IGN – Géoplateforme' } }, layers: [{id:'ign-plan',type:'raster',source:'ign'}] }
  return `https://tiles.openfreemap.org/styles/${props.styleId}`
}
function updateNetwork() {
  if (!map || !styleReady) return
  try {
    const raw = props.network ?? emptyGeography()
    validateGeography(raw)
    const visible = visibleGeography(props.network ?? emptyGeography())
    const memberships=geographicServedLines(visible)
    const data = geographicDisplayFeatures(visible,memberships)
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined
    if (source) source.setData(data)
    else {
      map.addSource(SOURCE, { type: 'geojson', data })
      map.addLayer({ id: 'clu-path-casing', type: 'line', source: SOURCE, filter: ['all',['==',['get','kind'],'path'],['==',['get','dashed'],false]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['+', ['get','width'], 3], 'line-offset':['get','offset'] } })
      map.addLayer({ id: 'clu-path', type: 'line', source: SOURCE, filter: ['all',['==',['get','kind'],'path'],['==',['get','dashed'],false]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get','width'], 'line-offset':['get','offset'] } })
      map.addLayer({ id:'clu-path-dashed',type:'line',source:SOURCE,filter:['all',['==',['get','kind'],'path'],['==',['get','dashed'],true]],layout:{'line-cap':'butt','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['get','width'],'line-offset':['get','offset'],'line-dasharray':[2,1.4]}})
      map.addLayer({id:'clu-fare-zone',type:'circle',source:SOURCE,filter:['all',['==',['get','kind'],'station'],['==',['get','outOfFareZone'],true]],paint:{'circle-radius':11,'circle-color':'#f59e0b','circle-opacity':0.25,'circle-stroke-color':'#b45309','circle-stroke-width':1}})
      map.addLayer({ id: 'clu-station', type: 'circle', source: SOURCE, filter: ['==', ['get', 'kind'], 'station'], paint: { 'circle-radius': ['case',['==',['get','terminus'],true],8,['==',['get','interchange'],true],6,5], 'circle-color': ['case',['==',['get','closed'],true],'#b9bdc4',['==',['get','terminus'],true],['get','color'],'#ffffff'], 'circle-stroke-color': ['case',['==',['get','terminus'],true],'#fff',['get','color']], 'circle-opacity':['case',['==',['get','offLine'],true],0.28,['==',['get','future'],true],0.65,1], 'circle-stroke-opacity':['case',['==',['get','offLine'],true],0.28,1], 'circle-stroke-width': ['case',['==',['get','terminus'],true],3,['==',['get','interchange'],true],3,2] } })

      // Raster styles have no glyph endpoint; use DOM labels in that case.
      if (map.getStyle()?.glyphs) map.addLayer({ id: 'clu-station-label', type: 'symbol', source: SOURCE, filter: ['all',['==', ['get', 'kind'], 'station'],['==',['get','rich'],false]], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.15] }, paint: { 'text-color': '#172638', 'text-halo-color': '#fff', 'text-halo-width': 2 } })
    }
    clearLabels()
    const rich: {node:GeographicNode;el:HTMLElement;served:GeographicLine[]}[]=[]
    const hasGlyphs=!!map.getStyle()?.glyphs
    for (const node of visible.nodes.filter(n=>n.station&&(!hasGlyphs||n.station.details||(memberships.get(n.id)?.length??0)>1))) {
      const el=document.createElement('div');el.className='geo-station-label';labels.push(new Marker({element:el,anchor:'left',offset:[10,0]}).setLngLat(node.coordinates).addTo(map));rich.push({node,el,served:memberships.get(node.id)??[]})
    }
    richLabels.value=rich
    updateEditing()
    dataError.value = false
  } catch { dataError.value = true }
}
function saveCamera() {
  if (!map || disposed) return
  const center = map.getCenter().wrap()
  const camera = normalizeGeographicCamera({ center: [center.lng, center.lat], zoom: map.getZoom() })
  if (camera) emit('camera-change', camera)
}
function changeStyle() {
  if (!map) return
  clearLabels()
  loading.value = true; failure.value = false; styleReady = false; tileError = false; errorDetail.value = ''; beginLoad()
  try { map.setStyle(mapStyle(), { diff: false }) } catch { clearLoadTimer(); failure.value = true; loading.value = false }
}
function createMap() {
  if (disposed || !container.value) return
  const previousCamera=map?normalizeGeographicCamera({center:[map.getCenter().wrap().lng,map.getCenter().lat],zoom:map.getZoom()}):undefined
  observer?.disconnect(); clearLabels(); map?.remove(); map = undefined
  failure.value = false; loading.value = true; styleReady = false; tileError = false; errorDetail.value = ''; beginLoad()
  const camera = previousCamera ?? normalizeGeographicCamera(props.camera) ?? defaultGeographicCamera()
  try {
    map = new MapLibreMap({ container: container.value, style: mapStyle(), center: camera.center, zoom: camera.zoom, minZoom: 0, maxZoom: 20, maxPitch: 0, canvasContextAttributes:{preserveDrawingBuffer:true}, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } })
    map.touchZoomRotate.disableRotation()
    map.addControl(new ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right')
    if (document.fullscreenEnabled) map.addControl(new FullscreenControl(), 'top-right')
    map.on('style.load', () => { styleReady = true; updateNetwork(); map?.resize() })
    map.on('idle', () => { if (!styleReady) return; clearLoadTimer(); loading.value = false; failure.value = tileError })
    map.on('error', (event) => { tileError = true; errorDetail.value = event.error?.message?.slice(0,180) || ''; if (!styleReady) { clearLoadTimer(); failure.value = true; loading.value = false } else if (!loading.value) failure.value = true })
    map.on('moveend', saveCamera)
    map.on('click', mapClick); updateTool()
    observer = new ResizeObserver(() => map?.resize()); observer.observe(container.value)
    if (!previousCamera && !props.camera) map.fitBounds([[1.44,48.10],[3.56,49.24]], { padding: 25, maxZoom: 9, duration: 0 })
  } catch { clearLoadTimer(); map?.remove(); map = undefined; failure.value = true; loading.value = false }
}
function zoomIn() { map?.zoomIn() }
function zoomOut() { map?.zoomOut() }
function recenter() {
  if (!map) return
  // Fit only actual coordinates. Circular longitude bounds avoid spanning the globe at the date line.
  let points: GeographicNetwork['nodes'][number]['coordinates'][] = []
  try { if (props.network) { validateGeography(props.network); points = visibleGeography(props.network).nodes.map(n => n.coordinates) } } catch { dataError.value = true }
  if (!points.length || dataError.value) { resetView(); return }
  if (points.length === 1) { map.easeTo({ center: points[0], zoom: 14 }); return }
  const lons = points.map(p => (p[0] + 360) % 360).sort((a, b) => a - b)
  let gap = -1, start = lons[0]
  for (let i = 0; i < lons.length; i++) { const next = i === lons.length - 1 ? lons[0] + 360 : lons[i + 1]; if (next - lons[i] > gap) { gap = next - lons[i]; start = next % 360 } }
  let south = 90, north = -90
  for (const p of points) { south = Math.min(south, p[1]); north = Math.max(north, p[1]) }
  const west = start > 180 ? start - 360 : start
  map.fitBounds([[west, Math.max(-85.051129, Math.min(85.051129, south))], [west + 360 - gap, Math.max(-85.051129, Math.min(85.051129, north))]], { padding: 42, maxZoom: 15 })
}
function resetView() { map?.fitBounds([[1.44,48.10],[3.56,49.24]], { padding: 25, maxZoom: 9, bearing: 0, pitch: 0 }) }
function goTo(lon: number, lat: number) { if (Number.isFinite(lon) && Number.isFinite(lat) && lon >= -180 && lon <= 180 && lat >= -85 && lat <= 85) map?.easeTo({ center: [lon, lat], zoom: Math.max(13, map.getZoom()) }) }
async function exportImage(options:GeographicExportOptions){
 const instance=map
 if(!instance||!styleReady||loading.value||failure.value||dataError.value)throw Error('map-not-ready')
 const style=instance.getStyle();if(!style)throw Error('map-not-ready')
 const network=visibleGeography(props.network??emptyGeography())
 const credit=props.styleId==='ign'?'© IGN – Géoplateforme':'OpenFreeMap · © OpenStreetMap'
 return renderGeographicExport(style,network,props.name,credit,options,props.english,{indices:[...props.session.indices.indices,...props.session.indices.projectIndices],modePictograms:props.session.project.line.customModePictograms})
}
defineExpose({ zoomIn, zoomOut, recenter, goTo, resetView, exportImage })
watch(() => props.styleId, changeStyle)
watch(() => props.network, updateNetwork, { deep: true })
watch(()=>[props.tool,props.selection,props.draft,props.active,props.draftColor],()=>{updateTool();if(styleReady)try{updateEditing()}catch{dataError.value=true}},{deep:true})
onMounted(createMap)
onBeforeUnmount(() => { saveCamera(); disposed = true; clearLoadTimer(); observer?.disconnect(); clearLabels(); map?.remove(); map = undefined })
</script>
<template>
  <div class="geo-pane" :class="{'is-active':active}" @pointerdown.capture="emit('activate')" @wheel.passive="emit('activate')" @focusin="emit('activate')">
    <div ref="container" class="geo-map" :aria-label="label('Carte de '+name,'Map of '+name)"/>
    <Teleport v-for="entry in richLabels" :key="entry.node.id" :to="entry.el">
      <div class="geo-rich-label" @click.stop="labelClick(entry.node)" :class="{'geo-offline':entry.node.station?.details?.offLine,'geo-future':entry.node.station?.details?.future,'geo-label-selectable':['select','draw','branch','delete'].includes(tool)}">
        <div class="geo-label-name" :class="{'geo-closed':entry.node.station?.details?.closed}">
          <span v-if="entry.node.station?.details?.accessible===true" aria-label="UFR">♿</span><span>{{entry.node.station?.name}}</span><img v-for="image in entry.node.station?.details?.nameStyle?.images??(entry.node.station?.details?.nameStyle?.image?[{id:'legacy',image:entry.node.station.details.nameStyle.image,imageSize:entry.node.station.details.nameStyle.imageSize??1}]:[])" :key="image.id" :src="image.image" alt="" :style="{height:Math.max(8,Math.min(32,12*image.imageSize))+'px'}"/>
          <span v-if="entry.node.station?.details?.future" class="geo-station-tag">{{label('Futur','Future')}}</span><span v-if="entry.node.station?.details?.outOfFareZone" class="geo-station-tag geo-fare-tag">{{label('Hors zone','Outside zone')}}</span><span v-if="entry.node.station?.details?.offLine" class="geo-station-tag">{{label('Hors plan','Off map')}}</span>
        </div>
        <div v-if="entry.served.length>1" class="geo-shared-lines"><GeographicLineBadge v-for="line in entry.served" :key="line.id" :line="line"/></div>
        <Connections v-if="entry.node.station?.details?.connections.length||entry.node.station?.details?.customConnections?.length" :connections="entry.node.station?.details?.connections??[]" :custom-connections="entry.node.station?.details?.customConnections??[]"/>
      </div>
    </Teleport>
    <div class="geo-map-label classic-glass"><strong>{{name}}</strong><span v-if="active">{{label('Actif','Active')}}</span></div>
    <div v-if="loading" class="geo-status classic-glass" ><GrillWait compact :label="label('Chargement de la carte…','Loading map…')"/></div>
    <div v-if="failure" class="geo-status geo-map-error classic-glass" role="status"><span>{{label('Le fond de carte a rencontré une erreur. Réessaie ou choisis le plan IGN (France) dans Projet et calques.','Basemap encountered an error. Retry or choose the IGN map (France) in Project and layers.')}}</span><small v-if="errorDetail" class="geo-error-detail">{{errorDetail}}</small><button type="button" @click="createMap">{{label('Réessayer','Retry')}}</button></div>
    <div v-if="dataError" class="geo-status geo-data-error classic-glass" role="alert">{{label('Données géographiques invalides. Le projet original est conservé.','Invalid geographic data. The original project is preserved.')}}</div>
    <div class="geo-attribution"><span class="geo-map-signature">{{signature}}</span><template v-if="styleId!=='ign'"><a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></template><span v-else>© IGN – Géoplateforme</span></div>
  </div>
</template>
