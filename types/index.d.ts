import type { ComputedRef, Ref } from 'vue'
import './model.d.ts'

declare global {
  export interface LineContext {
    color: Ref<string>
    lineThickness: Ref<number>
    lineStyle: Ref<LineStyle>
    dotsColorPolicy: Ref<DotsColorPolicy>
    frameTerminusNames: Ref<boolean>
  }

  export interface StopContext {
    margins: {
      leftMargin: {
        name: string
        connections: string
      }
      rightMargin: {
        name: string
        subtitle: string
        connections: string
      }
    }
    namesWidth: ComputedRef<string>
    inverted: ComputedRef<boolean>
  }

}

export {}