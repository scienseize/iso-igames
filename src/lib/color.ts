const LIGHT_INK = '#f8fafc'
const DARK_INK = '#0f1217'

function parseRgb(color: string): [number, number, number] | null {
  const c = color.trim().toLowerCase()
  if (c === 'white') return [255, 255, 255]
  if (c === 'black') return [0, 0, 0]
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const raw = hex[1]
    const full = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ]
  }
  const rgb = c.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/)
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  }
  return null
}

/** Pick dark or light text with higher WCAG contrast on the given team color. */
export function contrastInkForColor(color: string): string {
  const rgb = parseRgb(color)
  if (!rgb) return LIGHT_INK
  const toLinear = (v: number) => {
    const s = Math.max(0, Math.min(255, v)) / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  const lum = 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2])
  // Contrast against #0f1217 (L≈0.005) beats #f8fafc (L≈0.955) when L > 0.179
  return lum > 0.179 ? DARK_INK : LIGHT_INK
}
