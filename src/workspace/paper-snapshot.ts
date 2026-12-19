/** Capture the same styled DOM as html-to-image, without repeatedly materializing
 * inherited theme tokens on every stop/icon. The pinned library still handles
 * embedded fonts, images and the uncommon DOM types via its original path. */
import { toSvg, toCanvas, getFontEmbedCSS } from 'html-to-image'
export { getFontEmbedCSS }
import { embedImages } from 'html-to-image/es/embed-images.js'
import { embedWebFonts } from 'html-to-image/es/embed-webfonts.js'
import { clonePseudoElements } from 'html-to-image/es/clone-pseudos.js'
import { getImageSize, getPixelRatio, checkCanvasDimensions, createImage } from 'html-to-image/es/util.js'
import type { Options } from 'html-to-image/es/types.js'
const NS='http://www.w3.org/2000/svg'
type Variables=Map<string,string>
const special='canvas,video,iframe,input,select,textarea,slot,use,object,embed,style'
const serialize=(el:Element)=>new XMLSerializer().serializeToString(el)
const uri=(svg:string)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
class UnsupportedSnapshot extends Error {}
/** Pin behavior to html-to-image 1.11.11. Leave unusual elements to the
 * reference renderer rather than approximating them. */
function clonePaper(source:Node,options:Options,parentVars:Variables,isRoot=false):Node|null{
 if(!isRoot&&options.filter&&!options.filter(source as HTMLElement))return null
 const clone=source.cloneNode(false)
 if(!(source instanceof Element)||!(clone instanceof Element))return clone
 if(source.matches(special)||source.shadowRoot)throw new UnsupportedSnapshot()
 const computed=getComputedStyle(source)
 const target=(clone as HTMLElement|SVGElement).style
 let vars=parentVars
 if(target){
  // WebKit supplies cssText directly. Retain the reference behavior there.
  if(computed.cssText){target.cssText=computed.cssText;target.transformOrigin=computed.transformOrigin;vars=new Map()}
  else{
   vars=new Map()
   const declarations:string[]=[]
   // Keep author-only inline declarations, but don't let their !important
   // priority defeat the frozen values, as in setProperty in the reference.
   for(let i=0;i<target.length;i++){const key=target.item(i);if(!key.startsWith('--')&&(!computed.getPropertyValue(key)||(key==='d'&&clone.hasAttribute('d'))))declarations.push(key+':'+target.getPropertyValue(key)+(target.getPropertyPriority(key)?' !important':'')+';')}
   for(let i=0;i<computed.length;i++){
    const name=computed.item(i);let value=computed.getPropertyValue(name)
    if(name.startsWith('--')){
     vars.set(name,value)
     // A computed custom property already inherited with this exact value
     // does not need its own declaration in the detached document.
     if(parentVars.get(name)===value)continue
    }
    if(name==='font-size'&&value.endsWith('px'))value=(Math.floor(parseFloat(value))-.1)+'px'
    if(name==='d'&&clone.getAttribute('d'))value='path('+clone.getAttribute('d')+')'
    declarations.push(name+':'+value+';')
   }
   // Missing computed custom properties may have been explicitly unset.
   for(const key of parentVars.keys())if(!vars.has(key))declarations.push(key+':initial;')
   target.cssText=declarations.join('')
  }
 }
 for(const child of source.childNodes){const copied=clonePaper(child,options,vars);if(copied)clone.appendChild(copied)}
 clonePseudoElements(source as HTMLElement,clone as HTMLElement)
 return clone
}
async function capturePaper(el:HTMLElement,options:Options){
 const {width,height}=getImageSize(el,options)
 const cloned=clonePaper(el,options,new Map(),true) as HTMLElement
 await embedWebFonts(cloned,options)
 await embedImages(cloned,options)
 const svg=document.createElementNS(NS,'svg'),foreign=document.createElementNS(NS,'foreignObject')
 svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));svg.setAttribute('viewBox',`0 0 ${width} ${height}`)
 foreign.setAttribute('width','100%');foreign.setAttribute('height','100%');foreign.setAttribute('x','0');foreign.setAttribute('y','0');foreign.setAttribute('externalResourcesRequired','true')
 svg.append(foreign);foreign.append(cloned)
 return serialize(svg)
}
export async function paperSvg(el:HTMLElement,options:Options={}){
 // Only CLU's own schematic paper uses this optimized path. Regional layouts
 // and any unexpected content continue to use the reference renderer.
 if(el.querySelector('.sections-group')&&!options.style&&!options.backgroundColor&&!options.width&&!options.height){
  try{return await capturePaper(el,options)}catch(error){if(!(error instanceof UnsupportedSnapshot))console.warn('CLU: snapshot fallback',error)}
 }
 const raw=await toSvg(el,options)
 return decodeURIComponent(raw.slice(raw.indexOf(',')+1))
}
export async function paperCanvas(el:HTMLElement,options:Options={}){
 if(!el.querySelector('.sections-group')||options.style||options.backgroundColor||options.width||options.height)return toCanvas(el,options)
 const {width,height}=getImageSize(el,options),ratio=options.pixelRatio||getPixelRatio()
 let image:HTMLImageElement
 try{image=await createImage(uri(await paperSvg(el,options)))}catch{return toCanvas(el,options)}
 const canvas=document.createElement('canvas')
 // Preserve reference dimensions and rounding exactly, including canvas cap.
 canvas.width=(options.canvasWidth||width)*ratio;canvas.height=(options.canvasHeight||height)*ratio
 if(!options.skipAutoScale)checkCanvasDimensions(canvas)
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
 ctx.drawImage(image,0,0,canvas.width,canvas.height)
 return canvas
}
