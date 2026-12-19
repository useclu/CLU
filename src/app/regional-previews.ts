import { defineAsyncComponent, defineComponent, h, type Component } from 'vue'
import type { RegionalPreview } from './preview-readiness'

const loaders = {
  TCL: () => import('../../components/editor/tcl/TclPlanPreview.vue'),
  RTM: () => import('../../components/editor/rtm/RtmPlanPreview.vue'),
  ILEVIA: () => import('../../components/editor/ilevia/IleviaPlanPreview.vue'),
  STAR: () => import('../../components/editor/star/StarPlanPreview.vue'),
  TBM: () => import('../../components/editor/tbm/TbmPlanPreview.vue'),
  BIBUS: () => import('../../components/editor/bibus/BibusPlanPreview.vue'),
  TISSEO: () => import('../../components/editor/tisseo/TisseoPlanPreview.vue'),
  ASTUCE: () => import('../../components/editor/astuce/AstucePlanPreview.vue'),
  CLU_DESIGN: () => import('../../components/editor/design/CluDesignPreview.vue'),
} satisfies Record<RegionalPreview, () => Promise<{ default: Component }>>

const Loading = defineComponent({ inheritAttrs: false, setup: () => () => h('div', { role: 'status', class: 'clu-preview-loading' }, 'Chargement de la prévisualisation…') })
const Failed = defineComponent({ inheritAttrs: false, setup: () => () => h('div', { role: 'alert', class: 'clu-preview-loading', 'data-clu-preview-error': '' }, 'Prévisualisation indisponible. Revenez au schéma et réessayez.') })
function deferred(mode: RegionalPreview) {
  return defineAsyncComponent({ loader: loaders[mode], loadingComponent: Loading, errorComponent: Failed, delay: 0, timeout: 20000, suspensible: false })
}

/** Only the chosen preview and its CSS enter the browser. The live schematic
 * and the hidden placement simulations remain synchronously registered. */
export const regionalPreviews = {
  TclPlanPreview: deferred('TCL'), RtmPlanPreview: deferred('RTM'),
  IleviaPlanPreview: deferred('ILEVIA'), StarPlanPreview: deferred('STAR'),
  TbmPlanPreview: deferred('TBM'), BibusPlanPreview: deferred('BIBUS'),
  TisseoPlanPreview: deferred('TISSEO'), AstucePlanPreview: deferred('ASTUCE'),
  CluDesignPreview: deferred('CLU_DESIGN'),
}
