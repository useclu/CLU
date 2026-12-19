import { computed } from 'vue'
import { useNow } from '@vueuse/core'
import { documentSignature } from '../core/document-signature.ts'

/** Updates on the local calendar day even when the editor stays open. */
export function useDocumentSignature() {
  const now = useNow({ interval: 1000 })
  return computed(() => documentSignature(now.value))
}
