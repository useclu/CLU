/** Small UA classifier for the four existing UI decisions, not capability detection. */
export function detectDevice(userAgent: string, platform = '', touchPoints = 0) {
  const ua = userAgent.toLowerCase()
  const ipadDesktop = /mac/i.test(platform) && touchPoints > 1
  const ios = /iphone|ipad|ipod/.test(ua) || ipadDesktop
  const mobile = ios || /android|mobile|windows phone|blackberry|opera mini|iemobile/.test(ua)
  const mac = !ios && (/macintosh|mac os x/.test(ua) || /mac/i.test(platform))
  const firefox = /firefox|fxios/.test(ua)
  const edge = /edg(?:e|a|ios)?\//.test(ua)
  const opera = /opr\/|opera/.test(ua)
  const chrome = /chrome|crios|chromium/.test(ua)
  const safari = /safari/.test(ua) && !firefox && !edge && !opera && !chrome && !/android/.test(ua)
  const name = firefox ? 'Firefox' : edge ? 'Edge' : opera ? 'Opera' : chrome ? 'Chrome' : safari ? 'Safari' : 'Navigateur / Browser'
  return { mobile, mac, firefox, safari, name }
}
