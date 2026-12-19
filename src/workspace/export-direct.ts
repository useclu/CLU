import {signatureFooterHeight,protectedCropLayout,type ProtectedIdentity} from '../../core/schematic/paper-identity.ts'
import {boundedExportScale} from '../../core/export-presentation.ts'
import {downloadPresentation,imageReady,svgData,svgToCanvas,rasterSvg} from './export-presentation'
import {exportPdfBytes} from '../../core/export-pdf.ts'
export type DirectFormat='png'|'svg'|'pdf'
const NS='http://www.w3.org/2000/svg'
const LOGO='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAARCAYAAAC8XK78AAADxklEQVR42r2VbWjVZRjGf9fzP+fs5Wxzzk2dLyOdCdXKkoohBmOlORhmJEXRhyRJo9UXqVCjLCFa2YsViZgUZUUgITGkHCTEXCToWjlnNHSmW2pqc5tuZ+f/f+4+nBNmqWVoz8Pz5Xo+XPd93fd13+J/PDoQAsQRVUCI6NSVI0sDyFAxRm4W9oh7EcuBFLBKV4rcFAMf1SOewxiDsOz3WKCADPP22GVn35/GggDCqA6xDuME8Blg2XcLUAOEwO5/VCDqEECuS9gcPNeaqTUcDna4uPex6/y5me9PYzjA7gDeRRzDWIToEAYSGJOA+4BBxOaLBhDudQwNGvlJGr7eldvYti+Rf8+cMz0V5eELPuQgQmYcQq7zq0StvzPVhCWDGoyNQD/YQ6B2YdjU+Hk53EVr6Y2Ccss//luw8NNtyfzxpZElYjbBPGsQHwKfSGyVbP7cadu4vufo7LxUuB6n08BipHaZvyA5wAV7wCzA7/XYgG4sTPrKSeMi2vYlVF01PKjAnlbIt8AY4HkbDtaGs+6q2d8zo77jmvIpXRVljyeHhncdnFhGY+O8s4rucWAIRzlCQK/8sVz8r6lCDAtkgyHKXG8gqoGNOEZOnaLrp77S6b584pfPFq95u1m3DyHsYy2cWfd+9zuFbfdX6iS4ihKsub3Vr968gtt6hgj/LLJ5oFKwIqvxMkUdugF4OQu8l6kdAKVgyzEGnGzR+IIjo9MWf7WPUWXeZGCZ/okF/q2VH5Q2jM4rjvLixvRx2NqPIr20qU9X9Xu8QFjGhAaQBxRl6LQmBswD5mYAZmEWkjFpgGhzcVuqhBXhow1IOZhtFZbGwCRyUunYuKOn633XkWKeqBXth6E3bMbZm0D0R+oIDHlBJdgyIA18oajDVYO9BqSRXs/6VsQtdD9yoO74D9O2z756fSoRc/K22KBFgJ/yINDvjAlLvIIXzel7jS0aYDDVbQPDbyC6iEN8ZP3ZHuh0YDjEZAyPt8MK9zghKwEs9HYykKDqMcCPd6PzVv1SklzQfNPUgi11Mx649ZsDn6/ccDdptxQwh9zDwCuYNQMNZj+fNFwk5BM0/bup+VdgRI/gFGB+5BnNn7laDtyW3ZER2xQ5tWata2AVGI8i7QCWAL1nWEeRF5cy389rw8DFCX1qMskEVjPdwu96ArpP1AOzz5khYhvwFNAbc5WMCi99tfwtAI8n8inANbGzewE58bHKix8yfAMEO8GCrHCG0QfRGblcFD753xbX+cC0WwIEMWykVuZvRq6FoKAFn/Ixv+6y7q7fAd+cmfC5DZXOAAAAAElFTkSuQmCC'
export const bestExportScale=(w:number,h:number)=>boundedExportScale(w,h,16384,16384)
const stampDate=()=>new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date())
const footerHeight=signatureFooterHeight
function footerSvg(w:number,h:number,english:boolean,adaptive=false){
 const f=footerHeight(w,h,adaptive)
 if(adaptive){const size=Math.min(f*.62,w/38);return `<g data-clu-export-brand="true"><rect x="0" y="${h}" width="${w}" height="${f}" fill="#fff"/><text x="${f*.35}" y="${h+f*.70}" font-family="Arial,sans-serif" font-weight="600" font-size="${size}" fill="#26394f">CLU · useclu.pro · ${stampDate()}</text></g>`}
 const font=Math.min(f*.29,w/35),brand=Math.min(f*.42,w/23),left=f*.38,mid=h+f/2
 return `<g data-clu-export-brand="true"><rect x="0" y="${h}" width="${w}" height="${f}" fill="#fff"/><path d="M0 ${h+.5}H${w}" stroke="#dce3e9"/><image href="${LOGO}" x="${left}" y="${mid-brand*.44}" width="${brand*1.8}" height="${brand*.95}" preserveAspectRatio="xMidYMid meet"/><text x="${left+brand*2.1}" y="${mid+brand*.34}" font-family="Arial,sans-serif" font-size="${brand}" font-weight="800" fill="#1d3142">CLU<tspan fill="#328eb7">.</tspan></text><text x="${left+brand*5.1}" y="${mid+font*.35}" font-family="Arial,sans-serif" font-size="${font}" fill="#344456">${english?'Created with CLU':'Créé avec CLU'} · useclu.pro</text><text x="${w-left}" y="${mid+font*.35}" text-anchor="end" font-family="Arial,sans-serif" font-size="${font*(adaptive?.93:.85)}" fill="#344456">${stampDate()}</text></g>`
}
export function brandSvg(svg:string,english=false,adaptive=false){
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),inner=doc.documentElement
 if(inner.localName!=='svg'||doc.querySelector('parsererror'))throw Error('SVG invalide')
 const w=Number(inner.getAttribute('width')),h=Number(inner.getAttribute('height'))
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('Dimensions invalides')
 const f=footerHeight(w,h,adaptive)
 const outer=doc.createElementNS(NS,'svg');outer.setAttribute('xmlns',NS);outer.setAttribute('width',String(w));outer.setAttribute('height',String(Math.ceil(h+f)));outer.setAttribute('viewBox',`0 0 ${w} ${Math.ceil(h+f)}`)
 outer.append(inner.cloneNode(true));const footer=new DOMParser().parseFromString(`<svg xmlns="${NS}">${footerSvg(w,h,english,adaptive)}</svg>`,'image/svg+xml');outer.append(doc.importNode(footer.documentElement.firstElementChild!,true))
 return new XMLSerializer().serializeToString(outer)
}
export async function brandCanvas(source:HTMLCanvasElement,english=false,logicalScale=1,adaptive=false){
 const w=source.width/logicalScale,h=source.height/logicalScale,f=footerHeight(w,h,adaptive),size=adaptive?{width:source.width,height:source.height+Math.max(1,Math.ceil(f*logicalScale)),scale:logicalScale}:boundedExportScale(w,h+f,logicalScale,16384)
 const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,size.width,Math.round(h*size.scale))
 const brand=await imageReady(svgData(`<svg xmlns="${NS}" width="${w}" height="${f}" viewBox="0 ${h} ${w} ${f}">${footerSvg(w,h,english,adaptive)}</svg>`))
 ctx.drawImage(brand,0,Math.round(h*size.scale),size.width,canvas.height-Math.round(h*size.scale))
 return canvas
}
function saveBlob(blob:Blob,filename:string){const url=URL.createObjectURL(blob);downloadPresentation(url,filename);setTimeout(()=>URL.revokeObjectURL(url),30000)}
function pngBlob(canvas:HTMLCanvasElement){return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG indisponible')),'image/png'))}
async function canvasPdf(canvas:HTMLCanvasElement){
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
 if(typeof CompressionStream!=='undefined'){
  // A large image can contain tens of millions of pixels. Stream RGB strips
  // into the same lossless deflate encoder instead of allocating two entire
  // uncompressed copies of the image (RGBA + RGB).
  const width=canvas.width,height=canvas.height,rows=Math.max(1,Math.floor(1048576/width));let y=0
  const source=new ReadableStream<Uint8Array>({pull(controller){
   if(y>=height){controller.close();return}
   const count=Math.min(rows,height-y),rgba=ctx.getImageData(0,y,width,count).data,rgb=new Uint8Array(width*count*3)
   for(let i=0,j=0;i<rgba.length;i+=4,j+=3){rgb[j]=rgba[i];rgb[j+1]=rgba[i+1];rgb[j+2]=rgba[i+2]}
   y+=count;controller.enqueue(rgb)
  }})
  const stream=source.pipeThrough(new CompressionStream('deflate'))
  return exportPdfBytes(canvas.width,canvas.height,new Uint8Array(await new Response(stream).arrayBuffer()),'FlateDecode')
 }
 const jpg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PDF indisponible')),'image/jpeg',1))
 return exportPdfBytes(canvas.width,canvas.height,new Uint8Array(await jpg.arrayBuffer()),'DCTDecode')
}
export async function downloadDirect(format:DirectFormat,name:string,content:string|HTMLCanvasElement,english=false,logicalScale=1,adaptive=false,prebranded=false){
 const filename=name+'.'+format
 if(typeof content==='string'){
  const svg=prebranded?content:brandSvg(content,english,adaptive)
  if(format==='svg'){saveBlob(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),filename);return}
  const {canvas}=await svgToCanvas(svg,16384,16384)
  try{
   if(format==='png'){saveBlob(await pngBlob(canvas),filename);return}
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
   // Composite transparent areas on white, as in the previous PDF path.
   ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation='source-over'
   saveBlob(new Blob([await canvasPdf(canvas)],{type:'application/pdf'}),filename);return
  }finally{canvas.width=canvas.height=0}

 }
 const canvas=prebranded?content:await brandCanvas(content,english,logicalScale,adaptive)
 try{
  if(format==='svg'){saveBlob(new Blob([rasterSvg(canvas.toDataURL('image/png'),canvas.width,canvas.height)],{type:'image/svg+xml'}),filename);return}
  if(format==='png'){saveBlob(await pngBlob(canvas),filename);return}
  saveBlob(new Blob([await canvasPdf(canvas)],{type:'application/pdf'}),filename)
 }finally{if(!prebranded)canvas.width=canvas.height=0}
}


// The identity occupies its own header/panel in each schematic format. Use only
// that region, never the track or an arbitrary white-space rectangle.
export { measureProtectedIdentity } from './paper-crop-visual'
export function cropCanvas(source:HTMLCanvasElement,crop:import('../../core/schematic/visual-options').PaperCrop,identity?:ProtectedIdentity|null){
 if(!Object.values(crop).some(Boolean))return source
 const layout=protectedCropLayout(source.width,source.height,crop,identity),{body,header,target,source:region}=layout
 const out=document.createElement('canvas');out.width=layout.width;out.height=layout.height
 const ctx=out.getContext('2d');if(!ctx)throw Error('Canvas indisponible')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height)
 ctx.drawImage(source,body.x,body.y,body.width,body.height,0,header,body.width,body.height)
 if(target&&region){
  // The original identity may be partially inside the body crop. Clear only
  // its intersection; the relocated copy is fully visible in the top strip.
  const l=Math.max(body.x,region.x),t=Math.max(body.y,region.y),r=Math.min(body.x+body.width,region.x+region.width),b=Math.min(body.y+body.height,region.y+region.height)
  if(r>l&&b>t)ctx.fillRect(l-body.x,t-body.y+header,r-l,b-t)
  ctx.drawImage(source,region.x,region.y,region.width,region.height,target.x,target.y,target.width,target.height)
 }
 return out
}
export function cropSvg(svg:string,crop:import('../../core/schematic/visual-options').PaperCrop,identity?:ProtectedIdentity|null){
 if(!Object.values(crop).some(Boolean))return svg
 const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),inner=doc.documentElement
 const w=Number(inner.getAttribute('width')),h=Number(inner.getAttribute('height'))
 if(!w||!h||doc.querySelector('parsererror'))throw Error('SVG invalide')
 const layout=protectedCropLayout(w,h,crop,identity),{body,header,target,source:region}=layout
 const outer=doc.createElementNS(NS,'svg');outer.setAttribute('xmlns',NS)
 outer.setAttribute('width',String(layout.width));outer.setAttribute('height',String(layout.height));outer.setAttribute('viewBox',`0 0 ${layout.width} ${layout.height}`)
 const create=(name:string,attrs:Record<string,string|number>)=>{const el=doc.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el}
 outer.append(create('rect',{width:layout.width,height:layout.height,fill:'#fff'}))
 if(!target||!region){
  inner.setAttribute('x',String(-body.x));inner.setAttribute('y',String(-body.y));outer.append(inner.cloneNode(true))
 }else{
  // Chromium and Safari do not reliably paint HTML foreignObjects through
  // SVG <use>. Use two clipped, standalone viewports instead; the relocated
  // copy receives its own IDs so local SVG gradients and clip paths stay valid.
  const viewport=(source:{x:number;y:number;width:number;height:number},dest:{x:number;y:number;width:number;height:number},duplicate=false)=>{
   const view=create('svg',{...dest,viewBox:`${source.x} ${source.y} ${source.width} ${source.height}`,overflow:'hidden'})
   const original=inner.cloneNode(true) as SVGSVGElement
   original.setAttribute('x','0');original.setAttribute('y','0')
   if(duplicate){
    original.setAttribute('data-clu-relocated-identity','true')
    const ids=new Map<string,string>()
    for(const element of [original,...original.querySelectorAll('[id]')]){
     const previous=element.getAttribute('id')
     if(previous){const next='clu-relocated-'+previous;ids.set(previous,next);element.setAttribute('id',next)}
    }
    for(const element of [original,...original.querySelectorAll('*')]){
     for(const attr of [...element.attributes]){
      let value=attr.value.replace(/url\((['"]?)#([^)'"]+)\1\)/g,(all,quote,id)=>ids.has(id)?`url(${quote}#${ids.get(id)}${quote})`:all)
      if((attr.localName==='href')&&value.startsWith('#')&&ids.has(value.slice(1)))value='#'+ids.get(value.slice(1))
      if(value!==attr.value)attr.value=value
     }
    }
   }
   view.append(original);return view
  }
  outer.append(viewport(body,{x:0,y:header,width:body.width,height:body.height}))
  const l=Math.max(body.x,region.x),t=Math.max(body.y,region.y),r=Math.min(body.x+body.width,region.x+region.width),b=Math.min(body.y+body.height,region.y+region.height)
  if(r>l&&b>t)outer.append(create('rect',{x:l-body.x,y:t-body.y+header,width:r-l,height:b-t,fill:'#fff'}))
  outer.append(viewport(region,target,true))
 }
 return new XMLSerializer().serializeToString(outer)
}
