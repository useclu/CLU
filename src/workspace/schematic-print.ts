import { schematicPrintScale } from '../../core/schematic/paper-identity.ts'
import { imageReady, svgData } from './export-presentation'
import { boundedExportScale } from '../../core/export-presentation.ts'
/** Export-only enhancement of the detached, styled DOM snapshot. Never changes
 * the live geometry, the station model, or the user's chosen line thickness. */
export function printableSchematic(svg:string,paper:HTMLElement):string {
 if(!paper.querySelector('.sections-group'))return svg
 const {rail,label}=schematicPrintScale(paper.clientWidth,parseFloat(getComputedStyle(paper).fontSize))
 if(rail<=1&&label<=1)return svg
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml')
 if(doc.querySelector('parsererror'))throw Error('SVG invalide')
 for(const el of doc.querySelectorAll<SVGElement>('.clu-print-rail,.line-to-fork-extension,.multi-line-fork-path')){
  const style=el.style,old=style.strokeWidth||el.getAttribute('stroke-width')||''
  const m=old.match(/^([\d.]+)(px|em)?$/)
  if(!m)continue
  // Keep the additional thickness conservative in shared line corridors.
  const branch=el.closest('.branch-wrapper'),count=branch?.querySelectorAll(':scope > .line > svg > g[data-line-id]').length??1
  const factor=count>1?Math.min(rail,1.08):rail
  style.strokeWidth=String(Number(m[1])*factor)+(m[2]||'px')
 }
 const selector='.sections-group .names .tilted-text > *', live=Array.from(paper.querySelectorAll<HTMLElement>(selector)), edge=paper.getBoundingClientRect()
 const labels=Array.from(doc.querySelectorAll<HTMLElement>(selector))
 for(const [i,el] of labels.entries()){
  // Use the already computed rotation and transform origin. Station centres
  // and the positions of the label anchors never change.
  const old=el.style.transform
  const desired=el.closest('.tram-horizontal')?Math.min(label,1.10):label
  // Limit the enlargement against the measured original paper bounds. The
  // diagonal extent is conservative even for a tilted name with an off-centre
  // pivot. Never grow a name outside the capture or shrink the original.
  const rect=live.length===labels.length?live[i]?.getBoundingClientRect():undefined
  const extent=rect?Math.hypot(rect.width,rect.height):0
  const margin=rect?Math.min(rect.left-edge.left,edge.right-rect.right,rect.top-edge.top,edge.bottom-rect.bottom):0
  const factor=extent>0?Math.max(1,Math.min(desired,1+Math.max(0,margin-2)/extent)):1
  if(factor<=1)continue
  el.style.transform=(old&&old!=='none'?old+' ':'')+`scale(${factor})`
 }
 return new XMLSerializer().serializeToString(doc)
}
export async function printableCanvas(svg:string,width:number,height:number,scale:number){
 const size=boundedExportScale(width,height,scale,16384)
 const image=await imageReady(svgData(svg)),canvas=document.createElement('canvas')
 canvas.width=size.width;canvas.height=size.height
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
 ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas
}
