import { useEventBus } from '@vueuse/core'
import { inject, getCurrentInstance, onMounted, onUnmounted } from 'vue'
import { ElementGrabbingSignal } from '~/utils/symbols'

type ElementType =
  | 'STOP'
  | 'SPACER'
  | 'AREA_SEPARATOR'
  | 'ONE_WAY_LOOP'
  | 'BRANCH'
  | 'FORK'
  | 'VERTICAL_SEGMENT'
  | 'PARALLEL_BRANCHES'
  | 'LOOP'
  | null

interface ElementGrabbingEvent {
  type: ElementType
}

export default function useElementGrabbing(
  onGrab: (event: ElementGrabbingEvent) => void = () => {},
) {
  const simulation = getCurrentInstance() ? inject('clu-placement-simulation', false) : false
  if (simulation) return { grab: (_type: ElementType) => {}, release: () => {} }
  const signal = getCurrentInstance()?inject<symbol>('clu-session-grabbing',ElementGrabbingSignal):ElementGrabbingSignal
  const eventBus = useEventBus<ElementGrabbingEvent>(signal)

  onMounted(() => {
    eventBus.on(onGrab)
  })

  onUnmounted(() => {
    eventBus.off(onGrab)
  })

  const grab = (type: ElementType) => {
    eventBus.emit({ type })
  }

  const release = () => {
    eventBus.emit({ type: null })
  }

  return { grab, release }
}