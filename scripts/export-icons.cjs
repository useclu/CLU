const fs = require('node:fs')
const path = require('node:path')
const iconSetPath = path.resolve(__dirname, '../public/assets/icons')

// The catalogue is generated only from trusted, local, checked-in artwork.
// Preserve the root fill and the original paths, without an archive extractor,
// remote fetcher, or SVG optimizer dependency.
function buildIconSet(iconsPath = path.join(iconSetPath, 'files')) {
  const icons = Object.create(null)
  for (const name of fs.readdirSync(iconsPath).filter(x => x.endsWith('.svg')).sort()) {
    if (!/^[a-z0-9-]+\.svg$/.test(name)) throw new Error(`Invalid icon filename: ${name}`)
    const source = fs.readFileSync(path.join(iconsPath, name), 'utf8').trim()
    const match = /^<svg\s+([^>]+)>([\s\S]*)<\/svg>$/.exec(source)
    if (!match || !/\bviewBox="0 0 512 512"/.test(match[1]) || !/\bfill="none"/.test(match[1])) throw new Error(`Unexpected SVG root: ${name}`)
    const body = match[2].trim()
    // The existing collection consists exclusively of basic, self-closing geometry.
    // Reject references, event handlers, styles, scripts and unexpected attributes.
    const attrs = new Set(['d', 'fill', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'points', 'transform'])
    const tags = /<(path|circle|rect|line|polyline|polygon|ellipse)\s+([^<>]*?)\s*\/>/g
    let count = 0
    const rest = body.replace(tags, (_, tag, properties) => {
      count++
      const leftovers = properties.replace(/([a-zA-Z][\w-]*)="([^"<>]*)"/g, (_, key, value) => {
        if (!attrs.has(key) || /url\s*\(|[&]/i.test(value)) throw new Error(`Unsafe attribute ${key}: ${name}`)
        return ''
      })
      if (leftovers.trim()) throw new Error(`Unexpected attributes: ${name}`)
      return ''
    })
    if (!count || rest.trim()) throw new Error(`Unexpected SVG geometry: ${name}`)
    icons[name.slice(0, -4)] = { body: `<g fill="none">${body.replace(/>\s+</g, '><')}</g>` }
  }
  if (!Object.keys(icons).length) throw new Error('No local icons found')
  return { prefix: 'clu', icons, width: 512, height: 512 }
}
module.exports = { buildIconSet }
if (require.main === module) {
  const output = buildIconSet()
  fs.writeFileSync(path.join(iconSetPath, 'clu.json'), `${JSON.stringify(output, null, 2)}\n`)
  console.log(`Generated ${Object.keys(output.icons).length} local CLU icons`)
}
