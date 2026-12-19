import type { GeographicCamera } from '../geographic/model.ts'
import type { PreviewMode } from '../preview-modes.ts'
export type GeographicEditorView={lineId:string;expandedLines:string[];statisticsExpanded:boolean}
export type SessionView={zoom:number;fit:boolean;x:number;y:number;preview:PreviewMode|null;selected:string[];anchor:string|null;collapsed:string[];query:string;treeScroll:number;geographicCamera?:GeographicCamera;geographicEditor?:GeographicEditorView}
export const defaultSessionView=():SessionView=>({zoom:1,fit:true,x:0,y:0,preview:null,selected:[],anchor:null,collapsed:[],query:'',treeScroll:0})
