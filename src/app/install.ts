import { defineAsyncComponent, type App, type Component } from 'vue'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import installI18n from '../../plugins/i18n'
import { customTheme } from './theme'
import { regionalPreviews } from './regional-previews'
import Passthrough from '../../utils/passthrough'
import EditorErrorBoundary from './EditorErrorBoundary.vue'
import CluFixed from '../../layouts/default-fixed-size.vue'
import CluDefault from '../../layouts/default.vue'
import CluReset from '../../layouts/reset.vue'
import '@unocss/reset/tailwind-compat.css'
import 'virtual:uno.css'
import '../../assets/style/custom.css'
import '../../assets/style/glass.css'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import ColorPicker from 'primevue/colorpicker'
import ConfirmDialog from 'primevue/confirmdialog'
import Dialog from '../workspace/DockedDialog.vue'
import Divider from 'primevue/divider'
import InputGroup from 'primevue/inputgroup'
import InputGroupAddon from 'primevue/inputgroupaddon'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Popover from 'primevue/popover'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Tab from 'primevue/tab'
import TabList from 'primevue/tablist'
import TabPanel from 'primevue/tabpanel'
import TabPanels from 'primevue/tabpanels'
import Tabs from 'primevue/tabs'
import Tag from 'primevue/tag'
import Textarea from 'primevue/textarea'
import Toast from 'primevue/toast'
import ToggleSwitch from 'primevue/toggleswitch'

export async function installClu(app: App) {
  await installI18n(app)
  app.use(PrimeVue, { theme: { preset: customTheme, options: { darkModeSelector: '.dark-mode' } }, pt: Passthrough })
  app.use(ToastService); app.use(ConfirmationService)
  const components = import.meta.glob(['../../components/**/*.vue', '!../../components/navigation/dialogs/TransportManager.vue', '!../../components/navigation/dialogs/PresetSelector.vue', '!../../components/editor/dialogs/ForkPropertiesDialog.vue', '!../../components/editor/dialogs/BranchPropertiesDialog.vue', '!../../components/editor/dialogs/WarpAddDialog.vue', '!../../components/ui/Topbar.vue', '!../../components/editor/{astuce,bibus,design,ilevia,rtm,star,tbm,tcl,tisseo}/*Preview.vue'], { eager: true, import: 'default' })
  for (const [path, component] of Object.entries(components)) app.component(path.split('/').pop()!.replace(/\.vue$/, ''), component as Component)
  const widgets = { ...regionalPreviews, Topbar: defineAsyncComponent(() => import('../../components/ui/Topbar.vue')), Button, Checkbox, ColorPicker, ConfirmDialog, Dialog, Divider, InputGroup, InputGroupAddon, InputText, Message, Popover, Select, SelectButton, Tab, TabList, TabPanel, TabPanels, Tabs, Tag, Textarea, Toast, ToggleSwitch, EditorErrorBoundary, CluFixed, CluDefault, CluReset }
  for (const [name, component] of Object.entries(widgets)) app.component(name, component)
}
