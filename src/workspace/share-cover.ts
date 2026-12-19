import { waitForRegionalPreview } from '../app/preview-readiness'
import { classicSheetCropOptions, measureRightCropWidth } from '../../utils/exportAutoCrop'
import { validateCover } from './library-share'
function fitCanvas(image:CanvasImageSource,w:number,h:number){
 const scale=Math.min(1,1800/Math.max(w,h));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('Couverture indisponible.');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,w,h,0,0,canvas.width,canvas.height);return validateCover(canvas.toDataURL('image/png'))
}
export async function schematicCover(paper:HTMLElement,mode:string|null,current:()=>boolean){
 await waitForRegionalPreview(paper,mode,current);await document.fonts.ready
 if(!current())throw Error('Le projet a changé.')
 const w=paper.clientWidth,h=paper.clientHeight;if(!w||!h)throw Error('Aperçu indisponible.')
 const {paperCanvas}=await import('./paper-snapshot')
 if(!current())throw Error('Le projet a changé.')
 const canvas=await paperCanvas(paper,{pixelRatio:Math.min(2,1800/Math.max(w,h)),canvasWidth:w,canvasHeight:h,filter:el=>!el.className?.toString()?.includes('export-hide')})
 if(!current())throw Error('Le projet a changé.')
 const crop=classicSheetCropOptions(paper,canvas.width,canvas.height)
 return fitCanvas(canvas,crop?measureRightCropWidth(canvas,canvas.width,canvas.height,crop):canvas.width,canvas.height)
}
export async function svgCover(svg:string){
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));try{const image=new Image();await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Couverture indisponible.'));image.src=url});return fitCanvas(image,image.naturalWidth,image.naturalHeight)}finally{URL.revokeObjectURL(url)}
}
export async function fileCover(file:File){
 if(file.type!=='image/png'||file.size>12*1024*1024)throw Error('Choisis un fichier PNG de moins de 12 Mo.')
 const url=URL.createObjectURL(file);try{const image=new Image();await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('PNG illisible.'));image.src=url});return fitCanvas(image,image.naturalWidth,image.naturalHeight)}finally{URL.revokeObjectURL(url)}
}
