import { createLazyResource } from '../../core/lazy-resource.ts'
export const forkPropertiesResource = createLazyResource(() => import('../../components/editor/dialogs/ForkPropertiesDialog.vue'))
