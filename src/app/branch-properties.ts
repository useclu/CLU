import { createLazyResource } from '../../core/lazy-resource.ts'
export const branchPropertiesResource = createLazyResource(() => import('../../components/editor/dialogs/BranchPropertiesDialog.vue'))
