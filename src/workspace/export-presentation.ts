import {translateUI} from '../../locales/translate.ts'
import {presentationDimensions,boundedExportScale,type ExportFrame} from '../../core/export-presentation.ts'
const NS='http://www.w3.org/2000/svg'
export function imageReady(data:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Rendu de l’image impossible.'));img.src=data})}
export function svgData(svg:string){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)}
export function rasterSvg(data:string,width:number,height:number){if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data))throw Error('invalid-image');return `<svg xmlns="${NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="${data}"/></svg>`}
export function frameSvg(svg:string,frame:ExportFrame,name:string){const doc=new DOMParser().parseFromString(svg,'image/svg+xml');const inner=doc.documentElement;if(inner.localName!=='svg'||doc.querySelector('parsererror'))throw Error('SVG invalide');const w=Number(inner.getAttribute('width')),h=Number(inner.getAttribute('height')),f=presentationDimensions(w,h,frame);const out=doc.createElementNS(NS,'svg');out.setAttribute('xmlns',NS);out.setAttribute('width',String(f.width));out.setAttribute('height',String(f.height));out.setAttribute('viewBox',`0 0 ${f.width} ${f.height}`);const bg=doc.createElementNS(NS,'rect');bg.setAttribute('width','100%');bg.setAttribute('height','100%');bg.setAttribute('fill',f.fill);out.append(bg);inner.setAttribute('x',String(f.x));inner.setAttribute('y',String(f.y));out.append(inner.cloneNode(true));if(f.header){const title=doc.createElementNS(NS,'text');title.setAttribute('x',String(f.x+16));title.setAttribute('y',String(f.y-22));title.setAttribute('font-family','Arial,sans-serif');title.setAttribute('font-size','24');title.setAttribute('font-weight','600');title.setAttribute('fill','#172638');title.textContent=name;out.append(title)}return new XMLSerializer().serializeToString(out)}
export async function svgToCanvas(svg:string,scale:number,maxSide=8192){const img=await imageReady(svgData(svg));const size=boundedExportScale(img.naturalWidth,img.naturalHeight,scale,maxSide);const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible');ctx.drawImage(img,0,0,size.width,size.height);return {canvas,...size}}
export async function svgToPng(svg:string,scale:number,maxSide=8192){const {canvas,...size}=await svgToCanvas(svg,scale,maxSide);try{return {data:canvas.toDataURL('image/png'),...size}}finally{canvas.width=canvas.height=0}}
export function downloadPresentation(data:string,name:string){const a=document.createElement('a');a.href=data;a.download=name;document.body.append(a);a.click();a.remove()}
export async function printPresentation(win:Window,data:string,name:string,width:number,height:number){win.document.title=name;const css=win.document.createElement('style');css.textContent=`@page{size:${height>width?'portrait':'landscape'};margin:8mm}body{margin:0;display:flex;justify-content:center;align-items:center}img{display:block;max-width:100%;max-height:94vh;object-fit:contain}`;win.document.head.append(css);const img=win.document.createElement('img');img.alt=name;img.src=data;win.document.body.replaceChildren(img);await img.decode();win.focus();win.print()}
export function frameCanvas(source:HTMLCanvasElement,frame:ExportFrame,name:string,scale=1){const d=presentationDimensions(source.width/scale,source.height/scale,frame);const size=boundedExportScale(d.width,d.height,scale);const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponible');ctx.scale(size.width/d.width,size.height/d.height);if(d.fill!=='none'){ctx.fillStyle=d.fill;ctx.fillRect(0,0,d.width,d.height)}ctx.drawImage(source,d.x,d.y,source.width/scale,source.height/scale);if(d.header){ctx.fillStyle='#172638';ctx.font='600 24px Arial,sans-serif';ctx.fillText(name,d.x+16,d.y-22,Math.max(1,d.width-2*d.x-32))}return {data:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height}}

export function createGrillIllustration(){
    // Original CLU barbecue illustration; all animation is local and stops with the overlay.
    const barbecue = document.createElement('div')
    barbecue.setAttribute('aria-hidden', 'true')
    barbecue.style.width = '148px'
    barbecue.style.height = '112px'
    barbecue.innerHTML = `<svg viewBox="0 0 148 112" width="148" height="112" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="74" cy="103" rx="48" ry="4" fill="#64748b" opacity=".15"/>
      <path d="M51 78L37 101M97 78L111 101M74 82V102" stroke="#526172" stroke-width="5" stroke-linecap="round"/>
      <path d="M33 58H115Q109 87 74 88Q39 87 33 58Z" fill="#263645" stroke="#16232d" stroke-width="2"/>
      <ellipse cx="74" cy="59" rx="42" ry="13" fill="#131e27" stroke="#526172" stroke-width="3"/>
      <g fill="#f07636"><ellipse cx="53" cy="63" rx="8" ry="4"/><ellipse cx="75" cy="66" rx="9" ry="4"/><ellipse cx="95" cy="61" rx="8" ry="4"/></g>
      <g stroke="#a7b3bf" stroke-width="2"><path d="M38 54H110M35 59H113M40 64H108M50 49L49 68M64 47L63 71M81 47L81 71M97 49L98 68"/></g>
      <g class="grilling-merguez"><path d="M42 44Q66 24 102 47" fill="none" stroke="#6a291b" stroke-width="15" stroke-linecap="round"/><path d="M42 43Q66 23 102 46" fill="none" stroke="#be4828" stroke-width="11" stroke-linecap="round"/><path d="M47 36l5 8M61 30l4 10M77 32l-2 11M91 37l-5 10" stroke="#51251a" stroke-width="2.7" stroke-linecap="round"/></g>
      <g class="grill-smoke" fill="none" stroke="#9ba8b8" stroke-width="2" stroke-linecap="round"><path d="M53 24q-7-7 0-12t0-10"/><path d="M75 21q7-6 0-12t0-9"/><path d="M96 29q-6-7 0-12t0-10"/></g>
      <g class="grill-flames" fill="#ffb54c"><path d="M61 61q-4-6 3-13q-1 6 5 10q2 5-3 6Z"/><path d="M87 64q-6-6 1-13q0 5 5 10q1 4-6 3Z"/></g>
    </svg>`
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      barbecue.querySelector('.grilling-merguez')?.animate([{transform:'translateY(0)'},{transform:'translateY(-2px)'},{transform:'translateY(0)'}],{duration:1300,iterations:Infinity,easing:'ease-in-out'})
      barbecue.querySelector('.grill-smoke')?.animate([{transform:'translateY(4px)',opacity:.05},{opacity:.8},{transform:'translateY(-6px)',opacity:0}],{duration:1800,iterations:Infinity})
      barbecue.querySelector('.grill-flames')?.animate([{opacity:.3},{opacity:1},{opacity:.3}],{duration:650,iterations:Infinity})
    }

    return barbecue
}

export function createExportLoader(t:(key:string)=>string) {
    const overlay = document.createElement('div')

    overlay.setAttribute('role', 'status')
    overlay.setAttribute('aria-live', 'polite')

    Object.assign(
      overlay.style,
      {
        position: 'fixed',
        inset: '0',
        zIndex: '999999',

        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',

        background: 'rgba(0, 0, 0, 0.38)',

        backdropFilter: 'blur(3px)',
        WebkitBackdropFilter: 'blur(3px)',

        cursor: 'wait',
      },
    )

    const card = document.createElement('div')

    Object.assign(
      card.style,
      {
        display: 'flex',
        flexDirection: 'column',

        alignItems: 'center',
        justifyContent: 'center',

        gap: '0.9rem',

        width: 'min(90vw, 390px)',

        padding: '1.6rem 1.8rem',

        borderRadius: '14px',

        background:
          'var(--p-content-background, white)',

        color:
          'var(--p-text-color, #222)',

        boxShadow:
          '0 15px 45px rgba(0, 0, 0, 0.30)',

        fontFamily: 'inherit',

        textAlign: 'center',
      },
    )

    const barbecue = createGrillIllustration()

    /*
     * =======================================================
     * TITRE
     * =======================================================
     */

    const title =
      document.createElement('div')

    title.textContent =
      t('ui.export_overlay.png.title')

    Object.assign(
      title.style,
      {
        fontSize: '1.05rem',
        fontWeight: '700',
      },
    )

    /*
     * =======================================================
     * MESSAGE PRINCIPAL
     * =======================================================
     */

    const description =
      document.createElement('div')

    description.textContent =
      t('ui.export_overlay.png.description')

    Object.assign(
      description.style,
      {
        fontSize: '0.9rem',

        lineHeight: '1.5',

        opacity: '0.9',
      },
    )

    /*
     * =======================================================
     * AVERTISSEMENT
     * =======================================================
     */

    const warning =
      document.createElement('div')

    Object.assign(
      warning.style,
      {
        display: 'flex',

        alignItems: 'flex-start',

        gap: '0.6rem',

        width: '100%',

        padding: '0.75rem 0.85rem',

        boxSizing: 'border-box',

        borderRadius: '8px',

        background:
          'rgba(245, 158, 11, 0.12)',

        fontSize: '0.8rem',

        lineHeight: '1.45',

        textAlign: 'left',
      },
    )

    const warningIcon =
      document.createElement('div')

    warningIcon.textContent = '⚠️'

    Object.assign(
      warningIcon.style,
      {
        flexShrink: '0',

        fontSize: '1rem',
      },
    )

    const warningText =
      document.createElement('div')

    warningText.textContent =
      t('ui.export_overlay.png.warning')

    warning.append(
      warningIcon,
      warningText,
    )

    /*
     * =======================================================
     * PETITE TOUCHE CLU
     * =======================================================
     */

    const grillMessage =
      document.createElement('div')

    grillMessage.textContent =
      translateUI(document.documentElement.lang,'Pendant ce temps, une merguez grille !','A little time on the grill!')

    Object.assign(
      grillMessage.style,
      {
        fontSize: '0.78rem',

        fontStyle: 'italic',

        opacity: '0.65',
      },
    )

    card.append(
      barbecue,
      title,
      description,
      warning,
      grillMessage,
    )

    overlay.append(card)

    document.body.append(overlay)

    return () => {
      overlay.remove()
    }
  }

  /*
   * Attend que le navigateur ait réellement eu
   * le temps d'afficher le loader avant de lancer
   * le travail lourd de génération du PNG.
   */
export async function waitForLoaderPaint() {
    await new Promise<void>((resolve) => {
      const timer=setTimeout(resolve,150)
      requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve()}))
    })
  }


export async function exportLoaderPaint(english=false,operation?:string){
 const labels:Record<string,string>={
  title:operation??(translateUI(document.documentElement.lang,'Génération de l’image…','Generating image…')),
  description:translateUI(document.documentElement.lang,'CLU prépare votre document.','CLU is preparing your document.'),
  warning:translateUI(document.documentElement.lang,'Gardez cette fenêtre ouverte pendant la génération.','Keep this window open while the document is being prepared.'),
  
 };const remove=createExportLoader(key=>labels[key.split('.').pop()!]??'');
 try{await waitForLoaderPaint();return remove}catch(e){remove();throw e}
}
