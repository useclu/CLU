import type { ProtectedIdentity } from '../../core/schematic/paper-identity.ts'

export const identitySelector=[
 '.classic-line-identities','.tram-idfm-header','.tram-mode-index','.bus-mode-box, .bus-index-box',
 '.ratp-preview-header-identity','.sncf-signage-identity','.rtm-header-badge',
 '.bb-header-badge','.tss-head','.ast-badge','.tbm-badge','.cd-title','.tcl-brand'
].join(',')

export function measureProtectedIdentity(paper:HTMLElement):ProtectedIdentity|null{
 const rect=paper.getBoundingClientRect()
 if(!rect.width||!rect.height)return null
 const bounds=[...paper.querySelectorAll(identitySelector)].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0)
 if(!bounds.length)return null
 const l=Math.max(rect.left,Math.min(...bounds.map(r=>r.left))),t=Math.max(rect.top,Math.min(...bounds.map(r=>r.top)))
 const r=Math.min(rect.right,Math.max(...bounds.map(r=>r.right))),b=Math.min(rect.bottom,Math.max(...bounds.map(r=>r.bottom)))
 if(r<=l||b<=t)return null
 return {x:(l-rect.left)/rect.width,y:(t-rect.top)/rect.height,width:(r-l)/rect.width,height:(b-t)/rect.height}
}

// Recreate only the protected identity in the separate live header.
function copyContext(source:Element,target:HTMLElement){
 const css=getComputedStyle(source)
 for(const key of ['font-family','font-size','font-weight','line-height','color','letter-spacing','direction']){
  target.style.setProperty(key,css.getPropertyValue(key))
 }
 for(let i=0;i<css.length;i++){const key=css.item(i);if(key.startsWith('--'))target.style.setProperty(key,css.getPropertyValue(key))}
}
function inertCopy(source:HTMLElement){
 const copy=source.cloneNode(true) as HTMLElement
 copy.inert=true
 copy.setAttribute('aria-hidden','true')
 for(const node of [copy,...copy.querySelectorAll<HTMLElement>('*')]){
  if(!(node instanceof SVGElement))node.removeAttribute('id')
  for(const key of ['data-id','data-branch-id','data-section-element-id','data-annotation-id','data-native-section-id'])if(node.hasAttribute(key))node.setAttribute(key,'crop-copy-'+node.getAttribute(key))
  node.removeAttribute('data-project-session')
 }
 copy.querySelectorAll<HTMLElement>('.export-hide,.native-placement-preview,.branch-element-ghost,.section-ghost').forEach(e=>e.style.setProperty('visibility','hidden','important'))
 copyContext(source,copy)
 return copy
}
export function cloneProtectedIdentity(paper:HTMLElement,host:HTMLElement,region:{x:number;y:number;width:number;height:number}){
 const rect=paper.getBoundingClientRect(),zoom=rect.width/paper.offsetWidth
 if(!zoom||!Number.isFinite(zoom))return
 const nodes=[...paper.querySelectorAll<HTMLElement>(identitySelector)].filter(node=>!node.parentElement?.closest(identitySelector))
 const fragment=document.createDocumentFragment()
 for(const node of nodes){
  const bounds=node.getBoundingClientRect()
  if(!bounds.width||!bounds.height)continue
  const copy=inertCopy(node)
  copy.style.setProperty('font-size',getComputedStyle(node).fontSize,'important')
  Object.assign(copy.style,{position:'absolute',left:((bounds.left-rect.left)/zoom-region.x)+'px',top:((bounds.top-rect.top)/zoom-region.y)+'px',width:bounds.width/zoom+'px',height:bounds.height/zoom+'px',margin:'0',boxSizing:'border-box',transform:'none',pointerEvents:'none'})
  fragment.append(copy)
 }
 host.replaceChildren(fragment)
}
