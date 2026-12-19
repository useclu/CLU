import { detectDevice } from '../../core/device.ts'
const device = typeof navigator === 'undefined'
  ? detectDevice('')
  : detectDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
export const isMacOS = device.mac
export const isMobile = device.mobile
export const isFirefox = device.firefox
export const isSafari = device.safari
export const browserName = () => device.name
