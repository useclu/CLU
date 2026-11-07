/**
 * Plan de réseau — indices de lignes dans le style des plans régionaux :
 * RER et trains en carré arrondi, métro en rond, tram et câble en lettres
 * encadrées de deux filets de couleur.
 */
import type { PlanLine } from './graph'

type Ctx = CanvasRenderingContext2D

export const PLAN_FONT_FAMILY = '"CLU Fira", "Fira Sans", "Helvetica Neue", Arial, sans-serif'

function luminance(color: string) {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return 0.4
  const value = Number.parseInt(match[1]!, 16)
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
}

/** Texte noir sur les couleurs claires (jaune, citron…), blanc sinon. */
export function badgeTextColor(color: string) {
  return luminance(color) > 0.36 ? '#1f262f' : '#ffffff'
}

/** Texte affiché dans l'indice : « M2 » devient « 2 » dans le rond du métro. */
export function badgeText(line: Pick<PlanLine, 'code' | 'kind'>) {
  const code = String(line.code || '?').trim()
  if (line.kind === 'METRO' && /^M\d/i.test(code)) return code.slice(1)
  return code
}

type BadgeShape = 'square' | 'circle' | 'bars' | 'rounded' | 'diamond'

function badgeShape(line: Pick<PlanLine, 'kind' | 'badgeStyle'> & { code: string }): BadgeShape {
  if (line.badgeStyle === 'ROUNDED') return 'rounded'
  if (line.badgeStyle === 'SQUARE') return 'square'
  if (line.badgeStyle === 'DIAMOND') return 'diamond'
  switch (line.kind) {
    case 'METRO': return 'circle'
    case 'TRAM':
    case 'CABLE': return 'bars'
    case 'BUS':
    case 'OTHER': return 'rounded'
    default: return 'square'
  }
}

function roundRect(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function badgeFont(height: number, text: string) {
  const size = height * (text.length >= 3 ? 0.56 : 0.66)
  return `600 ${size}px ${PLAN_FONT_FAMILY}`
}

export function measurePlanBadge(ctx: Ctx, line: Pick<PlanLine, 'code' | 'kind' | 'badgeStyle'>, height: number) {
  const text = badgeText(line)
  const shape = badgeShape(line)
  ctx.font = badgeFont(height, text)
  const textWidth = ctx.measureText(text).width
  if (shape === 'circle' && text.length <= 2) return height
  if (shape === 'bars') return Math.max(height * 0.9, textWidth + height * 0.22)
  if (shape === 'diamond') return Math.max(height * 1.1, textWidth + height * 0.7)
  return Math.max(height, textWidth + height * 0.42)
}

/** Dessine l'indice ; renvoie sa largeur. (x, y) = coin haut gauche. */
export function drawPlanBadge(ctx: Ctx, line: Pick<PlanLine, 'code' | 'kind' | 'color' | 'badgeStyle'>, x: number, y: number, height: number) {
  const text = badgeText(line)
  const shape = badgeShape(line)
  const width = measurePlanBadge(ctx, line, height)
  ctx.save()
  ctx.font = badgeFont(height, text)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const cx = x + width / 2
  const cy = y + height / 2
  if (shape === 'bars') {
    const bar = Math.max(1.4, height * 0.13)
    ctx.fillStyle = line.color
    ctx.fillRect(x, y, width, bar)
    ctx.fillRect(x, y + height - bar, width, bar)
    ctx.fillStyle = '#1f262f'
    ctx.fillText(text, cx, cy + height * 0.03)
    ctx.restore()
    return width
  }
  ctx.fillStyle = line.color
  if (shape === 'circle' && text.length <= 2) {
    ctx.beginPath()
    ctx.arc(cx, cy, height / 2, 0, Math.PI * 2)
    ctx.fill()
  }
  else if (shape === 'diamond') {
    ctx.beginPath()
    ctx.moveTo(x, cy)
    ctx.lineTo(x + height * 0.35, y)
    ctx.lineTo(x + width - height * 0.35, y)
    ctx.lineTo(x + width, cy)
    ctx.lineTo(x + width - height * 0.35, y + height)
    ctx.lineTo(x + height * 0.35, y + height)
    ctx.closePath()
    ctx.fill()
  }
  else {
    roundRect(ctx, x, y, width, height, shape === 'square' ? height * 0.2 : shape === 'circle' ? height / 2 : height * 0.34)
    ctx.fill()
  }
  ctx.fillStyle = badgeTextColor(line.color)
  ctx.fillText(text, cx, cy + height * 0.04)
  ctx.restore()
  return width
}
