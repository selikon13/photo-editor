// Document model and all pixel work. The document is immutable: every edit creates a new object,
// so history is simply a list of past documents.
export type Pt = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse'

type Base = {
  id: string; name: string
  x: number; y: number // layer center in canvas coordinates
  w: number; h: number
  rot: number; opacity: number; visible: boolean; locked: boolean
}
export type BitmapLayer = Base & { type: 'image' | 'paint'; src: HTMLCanvasElement }
export type ShapeLayer = Base & { type: 'shape'; kind: ShapeKind; stroke: string; strokeWidth: number; fill: string | null }
export type TextLayer = Base & { type: 'text'; text: string; color: string; fontSize: number; font: string; bold: boolean }
export type Layer = BitmapLayer | ShapeLayer | TextLayer
export type Doc = { w: number; h: number; layers: Layer[] }

export const uid = () => Math.random().toString(36).slice(2, 10)
export const isBitmap = (l: Layer): l is BitmapLayer => l.type === 'image' || l.type === 'paint'
export const isLine = (l: Layer): boolean => l.type === 'shape' && (l.kind === 'line' || l.kind === 'arrow')

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}
export function ctxOf(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Не удалось создать холст: возможно, фото слишком большое')
  return ctx
}
export function cloneCanvas(src: HTMLCanvasElement) {
  const c = makeCanvas(src.width, src.height)
  ctxOf(c).drawImage(src, 0, 0)
  return c
}

export function rotate(p: Pt, a: number): Pt {
  const c = Math.cos(a), s = Math.sin(a)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}
/** Canvas point -> layer coordinates relative to its center */
export const toLocal = (l: Layer, p: Pt) => rotate({ x: p.x - l.x, y: p.y - l.y }, -l.rot)
export function fromLocal(l: Layer, p: Pt): Pt {
  const r = rotate(p, l.rot)
  return { x: r.x + l.x, y: r.y + l.y }
}

// ---------- text ----------
const LINE = 1.25
const fontOf = (l: TextLayer) => `${l.bold ? 700 : 400} ${l.fontSize}px ${l.font}`
let measureCtx: CanvasRenderingContext2D | null = null
/** Recalculates the size of a text layer, keeping its top left corner in place */
export function fitText(l: TextLayer): TextLayer {
  measureCtx ??= ctxOf(makeCanvas(1, 1))
  measureCtx.font = fontOf(l)
  const lines = l.text.split('\n')
  const w = Math.max(l.fontSize * 0.4, ...lines.map(s => measureCtx!.measureText(s).width))
  const h = lines.length * l.fontSize * LINE
  const d = rotate({ x: (w - l.w) / 2, y: (h - l.h) / 2 }, l.rot)
  return { ...l, w, h, x: l.x + d.x, y: l.y + d.y }
}

// ---------- rendering ----------
function paintContent(ctx: CanvasRenderingContext2D, l: Layer) {
  const { w, h } = l
  if (isBitmap(l)) { ctx.drawImage(l.src, -w / 2, -h / 2, w, h); return }
  if (l.type === 'text') {
    ctx.font = fontOf(l); ctx.fillStyle = l.color; ctx.textBaseline = 'middle'
    l.text.split('\n').forEach((s, i) => ctx.fillText(s, -w / 2, -h / 2 + (i + 0.5) * l.fontSize * LINE))
    return
  }
  const sw = l.strokeWidth
  ctx.beginPath()
  if (l.kind === 'line') {
    ctx.lineCap = 'round'; ctx.lineWidth = sw; ctx.strokeStyle = l.stroke
    ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke()
  } else if (l.kind === 'arrow') {
    const head = Math.min(w, sw * 4 + 6), half = head * 0.45, t = sw / 2, neck = w / 2 - head
    ctx.fillStyle = l.stroke
    ctx.moveTo(-w / 2, -t); ctx.lineTo(neck, -t); ctx.lineTo(neck, -half); ctx.lineTo(w / 2, 0)
    ctx.lineTo(neck, half); ctx.lineTo(neck, t); ctx.lineTo(-w / 2, t); ctx.closePath(); ctx.fill()
  } else {
    if (l.kind === 'rect') ctx.rect(-w / 2, -h / 2, w, h)
    else ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
    if (l.fill) { ctx.fillStyle = l.fill; ctx.fill() }
    if (sw > 0) { ctx.lineWidth = sw; ctx.strokeStyle = l.stroke; ctx.stroke() }
  }
}
let scratch: HTMLCanvasElement | null = null
export function drawLayer(ctx: CanvasRenderingContext2D, l: Layer) {
  if (!l.visible || l.opacity <= 0) return
  const place = (c: CanvasRenderingContext2D) => { c.translate(l.x, l.y); c.rotate(l.rot); paintContent(c, l) }
  ctx.save()
  if (l.opacity < 1 && l.type === 'shape' && l.fill) {
    // Fill and stroke overlap: draw the shape separately to keep the opacity even
    const { width, height } = ctx.canvas
    scratch ??= makeCanvas(1, 1)
    scratch.width = width; scratch.height = height
    const t = ctxOf(scratch)
    t.setTransform(ctx.getTransform())
    place(t)
    ctx.globalAlpha = l.opacity
    ctx.resetTransform()
    ctx.drawImage(scratch, 0, 0)
  } else {
    ctx.globalAlpha = l.opacity
    place(ctx)
  }
  ctx.restore()
}
export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[]) {
  for (const l of layers) drawLayer(ctx, l)
}
export function flatten(doc: Doc, layers = doc.layers, background?: string) {
  const c = makeCanvas(doc.w, doc.h), ctx = ctxOf(c)
  ctx.imageSmoothingQuality = 'high'
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, c.width, c.height) }
  drawLayers(ctx, layers)
  return c
}

let probe: CanvasRenderingContext2D | null = null
/** Color of a single pixel: draws the layers into a 1×1 canvas */
export function samplePixel(layers: Layer[], p: Pt) {
  probe ??= makeCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  probe.resetTransform(); probe.clearRect(0, 0, 1, 1)
  probe.translate(-Math.floor(p.x), -Math.floor(p.y))
  drawLayers(probe, layers)
  return probe.getImageData(0, 0, 1, 1).data
}
export function sampleHex(doc: Doc, p: Pt): string | null {
  if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return null
  const [r, g, b, a] = samplePixel(doc.layers, p)
  return a === 0 ? null : '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
}

export function inBox(l: Layer, p: Pt, pad = 0) {
  const q = toLocal(l, p)
  return Math.abs(q.x) <= l.w / 2 + pad && Math.abs(q.y) <= l.h / 2 + pad
}
export function hitLayer(doc: Doc, p: Pt, pad: number): Layer | null {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i]
    if (!l.visible || l.locked || !inBox(l, p, isBitmap(l) ? 0 : pad)) continue
    // Transparent spots of bitmap layers do not count as a hit
    if (isBitmap(l) && samplePixel([{ ...l, opacity: 1 }], p)[3] < 8) continue
    return l
  }
  return null
}

// ---------- drawing ----------
export function newPaintLayer(doc: Doc, name: string): BitmapLayer {
  return {
    id: uid(), type: 'paint', name, src: makeCanvas(doc.w, doc.h), x: doc.w / 2, y: doc.h / 2,
    w: doc.w, h: doc.h, rot: 0, opacity: 1, visible: true, locked: false,
  }
}
/** Copy of a paint layer whose pixels line up with the canvas pixels */
export function alignedCopy(doc: Doc, l: BitmapLayer): BitmapLayer {
  const same = l.rot === 0 && l.w === doc.w && l.h === doc.h && l.x === doc.w / 2 && l.y === doc.h / 2
    && l.src.width === doc.w && l.src.height === doc.h
  const src = same ? cloneCanvas(l.src) : flatten(doc, [{ ...l, opacity: 1, visible: true }])
  return { ...l, src, x: doc.w / 2, y: doc.h / 2, w: doc.w, h: doc.h, rot: 0 }
}

/** Pixels similar to the given one: a connected area or all similar ones in the image. 1 means a match. */
function similarMask(img: ImageData, p: Pt, tolerancePct: number, contiguous = true): Uint8Array {
  const { width: w, height: h, data } = img
  const tol = tolerancePct * 2.55
  const sx = Math.floor(p.x), sy = Math.floor(p.y), s = (sy * w + sx) * 4
  const [r0, g0, b0, a0] = [data[s], data[s + 1], data[s + 2], data[s + 3]]
  const seen = new Uint8Array(w * h)
  const ok = (i: number) => {
    if (seen[i]) return false
    const k = i * 4
    return Math.abs(data[k] - r0) <= tol && Math.abs(data[k + 1] - g0) <= tol
      && Math.abs(data[k + 2] - b0) <= tol && Math.abs(data[k + 3] - a0) <= tol
  }
  if (!contiguous) {
    for (let i = 0; i < seen.length; i++) if (ok(i)) seen[i] = 1
    return seen
  }
  const stack = [sy * w + sx]
  while (stack.length) {
    const i = stack.pop()!
    if (!ok(i)) continue
    const row = i - (i % w), end = row + w
    let a = i, b = i
    while (a > row && ok(a - 1)) a--
    while (b + 1 < end && ok(b + 1)) b++
    seen.fill(1, a, b + 1)
    for (const off of [-w, w]) {
      const from = a + off, to = b + off
      if (from < 0 || from >= w * h) continue
      let run = false
      for (let j = from; j <= to; j++) {
        const m = ok(j)
        if (m && !run) stack.push(j)
        run = m
      }
    }
  }
  return seen
}
/** Fills a connected area. Returns a canvas with the painted pixels. */
export function floodFill(img: ImageData, p: Pt, hex: string, tolerancePct: number): HTMLCanvasElement {
  const { width: w, height: h } = img
  const seen = similarMask(img, p, tolerancePct)
  const n = parseInt(hex.slice(1), 16)
  const out = new ImageData(w, h), o = out.data
  for (let i = 0; i < seen.length; i++) if (seen[i]) {
    const k = i * 4
    o[k] = n >> 16; o[k + 1] = (n >> 8) & 255; o[k + 2] = n & 255; o[k + 3] = 255
  }
  const c = makeCanvas(w, h)
  ctxOf(c).putImageData(out, 0, 0)
  return c
}

/** Makes layer pixels similar to the one under the canvas point transparent and slightly softens the edge */
export function eraseSimilar(l: BitmapLayer, p: Pt, tolerancePct: number, contiguous: boolean): BitmapLayer {
  const { width: w, height: h } = l.src, q = toLocal(l, p)
  const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v)))
  const at = { x: clamp((q.x / l.w + 0.5) * w, w), y: clamp((q.y / l.h + 0.5) * h, h) }
  const img = ctxOf(l.src).getImageData(0, 0, w, h), d = img.data
  const mask = similarMask(img, at, tolerancePct, contiguous)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (mask[i]) { d[i * 4 + 3] = 0; continue }
    const n = (x > 0 ? mask[i - 1] : 0) + (x < w - 1 ? mask[i + 1] : 0) + (y > 0 ? mask[i - w] : 0) + (y < h - 1 ? mask[i + w] : 0)
    if (n) d[i * 4 + 3] *= 1 - n / 5
  }
  const src = makeCanvas(w, h)
  ctxOf(src).putImageData(img, 0, 0)
  return { ...l, src }
}

// ---------- selection ----------
export type Fragment = Rect & { src: HTMLCanvasElement }
export function boundsOf(pts: Pt[]): Rect {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const p of pts) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y) }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}
function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.closePath()
}
export function overlaps(l: Layer, region: Pt[]) {
  const a = boundsOf(region)
  const b = boundsOf([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => fromLocal(l, { x: (x * l.w) / 2, y: (y * l.h) / 2 })))
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}
/** Copy of the selected area; k is how many times more detailed the fragment is than the canvas */
export function copyRegion(layers: Layer[], region: Pt[], k = 1): Fragment {
  const b = boundsOf(region), x = Math.floor(b.x), y = Math.floor(b.y)
  const w = Math.max(1, Math.ceil(b.x + b.w) - x), h = Math.max(1, Math.ceil(b.y + b.h) - y)
  const src = makeCanvas(w * k, h * k), ctx = ctxOf(src)
  ctx.save()
  ctx.scale(src.width / w, src.height / h); ctx.translate(-x, -y)
  tracePath(ctx, region); ctx.clip()
  drawLayers(ctx, layers)
  ctx.restore()
  return { src, x, y, w, h }
}

/** Blur made of three box passes with mirrored edges. Works in premultiplied alpha. */
function boxBlur(px: Float32Array<ArrayBuffer>, w: number, h: number, r: number) {
  let a = px, b = new Float32Array(px.length)
  const pass = (n: number, lines: number, step: number, stride: number) => {
    const at = (line: number, i: number) => {
      const m = ((i % (2 * n)) + 2 * n) % (2 * n)
      return line * stride + (m < n ? m : 2 * n - 1 - m) * step
    }
    for (let line = 0; line < lines; line++) for (let c = 0; c < 4; c++) {
      let sum = 0
      for (let i = -r; i <= r; i++) sum += a[at(line, i) + c]
      for (let i = 0; i < n; i++) {
        b[at(line, i) + c] = sum / (2 * r + 1)
        sum += a[at(line, i + r + 1) + c] - a[at(line, i - r) + c]
      }
    }
    [a, b] = [b, a]
  }
  for (let k = 0; k < 3; k++) { pass(w, h, 4, w * 4); pass(h, w, w * 4, 4) }
  return a
}
export type Effect = 'blur' | 'pixel'
/** The hidden area as a separate image that goes on top of the original */
export function hideRegion(layers: Layer[], region: Pt[], effect: Effect, strength: number): Fragment {
  const b = boundsOf(region)
  const box = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]
  const f = copyRegion(layers, box), { w, h } = f
  const cell = Math.max(4, Math.round(Math.min(w, h) * (0.03 + strength * 0.002)))
  const img = ctxOf(f.src).getImageData(0, 0, w, h), d = img.data
  // Average by cells: for pixelation this is the result, for blur it is a reduced copy
  const step = effect === 'pixel' ? cell : Math.max(1, Math.floor(cell / 6))
  // A whole number of cells in width and height, so no thin strips are left at the edge
  const sw = Math.max(1, Math.round(w / step)), sh = Math.max(1, Math.round(h / step))
  let small = new Float32Array(sw * sh * 4)
  const count = new Uint32Array(sw * sh)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, n = Math.floor((y * sh) / h) * sw + Math.floor((x * sw) / w), al = d[i + 3] / 255
    small[n * 4] += d[i] * al; small[n * 4 + 1] += d[i + 1] * al; small[n * 4 + 2] += d[i + 2] * al; small[n * 4 + 3] += al
    count[n]++
  }
  for (let n = 0; n < count.length; n++) for (let c = 0; c < 4; c++) small[n * 4 + c] /= count[n]
  if (effect === 'blur') small = boxBlur(small, sw, sh, Math.max(1, Math.round((cell * 0.6) / step)))
  const v = [0, 0, 0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (effect === 'pixel') {
      const n = (Math.floor((y * sh) / h) * sw + Math.floor((x * sw) / w)) * 4
      for (let c = 0; c < 4; c++) v[c] = small[n + c]
    } else {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5)), fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5))
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), tx = fx - x0, ty = fy - y0
      for (let c = 0; c < 4; c++) {
        v[c] = (small[(y0 * sw + x0) * 4 + c] * (1 - tx) + small[(y0 * sw + x1) * 4 + c] * tx) * (1 - ty)
          + (small[(y1 * sw + x0) * 4 + c] * (1 - tx) + small[(y1 * sw + x1) * 4 + c] * tx) * ty
      }
    }
    const i = (y * w + x) * 4, al = v[3]
    if (al > 0) { d[i] = v[0] / al; d[i + 1] = v[1] / al; d[i + 2] = v[2] / al }
    // Never more transparent than the original, or the hidden content would show through the blur
    d[i + 3] = Math.max(d[i + 3], al * 255)
  }
  ctxOf(f.src).putImageData(img, 0, 0)
  const src = makeCanvas(w, h), ctx = ctxOf(src)
  ctx.translate(-f.x, -f.y)
  tracePath(ctx, region); ctx.clip()
  ctx.drawImage(f.src, f.x, f.y)
  return { ...f, src }
}
/** Erases the selected area of a layer, or with keep, everything outside it */
export function eraseRegion(l: BitmapLayer, region: Pt[], keep = false): BitmapLayer {
  const src = cloneCanvas(l.src), ctx = ctxOf(src)
  ctx.scale(src.width / l.w, src.height / l.h)
  ctx.translate(l.w / 2, l.h / 2); ctx.rotate(-l.rot); ctx.translate(-l.x, -l.y)
  ctx.globalCompositeOperation = keep ? 'destination-in' : 'destination-out'
  tracePath(ctx, region); ctx.fill()
  return { ...l, src }
}

// ---------- cutting out objects ----------
/** Which part of the outlined area is the object. The mask covers the fragment that copyRegion returns. */
export type ObjectMask = Rect & { src: HTMLCanvasElement; box: Rect }
const MASK_SIDE = 700, BACKDROPS = 12

/** Main colors of the pixels in a list (k-means) */
function palette(d: Uint8ClampedArray, list: number[]): number[][] {
  const step = Math.max(1, Math.floor(list.length / 3000)), px: number[] = []
  for (let i = 0; i < list.length; i += step) px.push(list[i] * 4)
  const n = Math.min(BACKDROPS, px.length)
  let mid = Array.from({ length: n }, (_, i) => { const k = px[Math.floor((i * px.length) / n)]; return [d[k], d[k + 1], d[k + 2]] })
  for (let round = 0; round < 6; round++) {
    const sum = mid.map(() => [0, 0, 0, 0])
    for (const k of px) {
      let best = 0, min = Infinity
      mid.forEach((c, i) => { const e = (d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2; if (e < min) { min = e; best = i } })
      const s = sum[best]
      s[0] += d[k]; s[1] += d[k + 1]; s[2] += d[k + 2]; s[3]++
    }
    mid = mid.map((c, i) => (sum[i][3] ? [0, 1, 2].map(j => sum[i][j] / sum[i][3]) : c))
  }
  return mid
}
/**
 * Finds the object inside a rough outline: the colors along the outline are the background,
 * and everything similar that is connected to the outline is removed. Returns null if nothing is left.
 */
export function findObject(doc: Doc, layers: Layer[], region: Pt[], tolerancePct: number): ObjectMask | null {
  const b = boundsOf(region), f = copyRegion(layers, region, Math.min(1, MASK_SIDE / Math.max(b.w, b.h, 1)))
  const w = f.src.width, h = f.src.height, img = ctxOf(f.src).getImageData(0, 0, w, h), d = img.data
  const inside = (i: number) => d[i * 4 + 3] >= 128
  const around = (i: number, visit: (j: number) => void) => {
    const x = i % w
    if (x > 0) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  // Where the outline runs along the edge of the photo, the object may simply continue beyond it
  const cut = (i: number) => (i % w === 0 && f.x > 0) || (i % w === w - 1 && f.x + f.w < doc.w) || (i < w && f.y > 0) || (i >= w * (h - 1) && f.y + f.h < doc.h)
  const keep = new Uint8Array(w * h), edge: number[] = [], sides: number[] = []
  for (let i = 0; i < keep.length; i++) if (inside(i)) {
    keep[i] = 1
    let near = 0, open = 0
    around(i, j => { near++; if (!inside(j)) open++ })
    if (open || cut(i)) edge.push(i)
    else if (near < 4) sides.push(i)
  }
  if (!edge.length) edge.push(...sides) // the whole photo is outlined
  if (!edge.length) return null
  const tol = (tolerancePct * 2) ** 2
  if (tol) {
    const back = palette(d, edge)
    const similar = (i: number) => { const k = i * 4; return back.some(c => (d[k] - c[0]) ** 2 + (d[k + 1] - c[1]) ** 2 + (d[k + 2] - c[2]) ** 2 <= tol) }
    const stack: number[] = []
    const remove = (i: number) => { if (keep[i] && similar(i)) { keep[i] = 0; stack.push(i) } }
    edge.forEach(remove)
    while (stack.length) around(stack.pop()!, remove)
  }
  // Drop the specks: keep only pieces comparable to the largest one
  const piece = new Int32Array(w * h), sizes = [0]
  for (let s = 0; s < keep.length; s++) if (keep[s] && !piece[s]) {
    const id = sizes.length, stack = [s]
    piece[s] = id; sizes.push(0)
    while (stack.length) { const i = stack.pop()!; sizes[id]++; around(i, j => { if (keep[j] && !piece[j]) { piece[j] = id; stack.push(j) } }) }
  }
  const largest = sizes.reduce((a, v) => Math.max(a, v), 0)
  if (largest < Math.max(4, w * h * 0.002)) return null
  for (let i = 0; i < keep.length; i++) if (keep[i] && sizes[piece[i]] < largest * 0.03) keep[i] = 0
  // Soften the edge inward, so that no background fringe is left
  const out = new ImageData(w, h)
  let x1 = w, y1 = h, x2 = 0, y2 = 0
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (keep[i]) {
    let n = 0
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const X = x + u, Y = y + v
      // The fragment border is where the outline ends, not where the background starts
      n += X < 0 || Y < 0 || X >= w || Y >= h ? 1 : keep[Y * w + X]
    }
    out.data[i * 4 + 3] = Math.max(0, Math.min(1, (n / 9 - 0.4) * 2.5)) * 255
    x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + 1); y2 = Math.max(y2, y + 1)
  }
  const src = makeCanvas(w, h)
  ctxOf(src).putImageData(out, 0, 0)
  const kx = f.w / w, ky = f.h / h
  return { x: f.x, y: f.y, w: f.w, h: f.h, src, box: { x: f.x + x1 * kx, y: f.y + y1 * ky, w: (x2 - x1) * kx, h: (y2 - y1) * ky } }
}
/** The object itself, in the original resolution and trimmed to its edges */
export function cutObject(layers: Layer[], region: Pt[], k: number, m: ObjectMask): Fragment {
  const f = copyRegion(layers, region, k), ctx = ctxOf(f.src)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(m.src, 0, 0, f.src.width, f.src.height)
  const kx = f.src.width / f.w, ky = f.src.height / f.h
  const x = Math.floor((m.box.x - f.x) * kx), y = Math.floor((m.box.y - f.y) * ky)
  const src = makeCanvas(Math.min(f.src.width - x, Math.ceil(m.box.w * kx) + 1), Math.min(f.src.height - y, Math.ceil(m.box.h * ky) + 1))
  ctxOf(src).drawImage(f.src, -x, -y)
  return { src, x: f.x + x / kx, y: f.y + y / ky, w: src.width / kx, h: src.height / ky }
}

// ---------- resize ----------
/** Resizes the image proportionally together with all layers */
export function resizeDoc(doc: Doc, w: number): Doc {
  const k = w / doc.w, h = Math.max(1, Math.round(doc.h * k)), ky = h / doc.h
  return {
    w, h, layers: doc.layers.map((l): Layer => {
      const n = { ...l, x: l.x * k, y: l.y * ky, w: l.w * k, h: l.h * (l.rot === 0 ? ky : k) }
      if (n.type === 'text') return fitText({ ...n, fontSize: n.fontSize * k })
      if (n.type === 'shape') return { ...n, strokeWidth: n.strokeWidth * k }
      return n
    }),
  }
}

// ---------- crop ----------
export function cropDoc(doc: Doc, r: Rect): Doc {
  return { w: r.w, h: r.h, layers: doc.layers.map(l => ({ ...l, x: l.x - r.x, y: l.y - r.y })) }
}
export function inPolygon(pts: Pt[], p: Pt) {
  let on = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on
  }
  return on
}
/** Removes everything outside the outline. Text and shapes stay editable unless the outline cuts through them. */
export function keepInside(doc: Doc, region: Pt[]): Doc {
  return {
    ...doc, layers: doc.layers.map((l): Layer => {
      if (isBitmap(l)) return eraseRegion(l, region, true)
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => fromLocal(l, { x: (x * l.w) / 2, y: (y * l.h) / 2 }))
      if (corners.every(p => inPolygon(region, p)) && !region.some(p => inBox(l, p))) return l
      const f = copyRegion([{ ...l, opacity: 1, visible: true }], region)
      const { id, name, opacity, visible, locked } = l
      return { id, name, opacity, visible, locked, type: 'image', src: f.src, x: f.x + f.w / 2, y: f.y + f.h / 2, w: f.w, h: f.h, rot: 0 }
    }),
  }
}
/** Crops a single bitmap layer, keeping its original resolution */
export function cropLayer(l: BitmapLayer, r: Rect): BitmapLayer {
  const k = l.src.width / l.w
  const c = makeCanvas(r.w * k, r.h * k), ctx = ctxOf(c)
  ctx.scale(c.width / r.w, c.height / r.h); ctx.translate(-r.x, -r.y)
  drawLayer(ctx, { ...l, opacity: 1, visible: true })
  return { ...l, src: c, x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, rot: 0 }
}

// ---------- files ----------
export async function loadImage(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = makeCanvas(img.naturalWidth || 1000, img.naturalHeight || 1000)
    ctxOf(c).drawImage(img, 0, 0, c.width, c.height)
    return c
  } finally { URL.revokeObjectURL(url) }
}
export type Format = 'png' | 'jpeg' | 'webp'
export function exportDoc(doc: Doc, format: Format, quality: number): Promise<Blob> {
  const c = flatten(doc, doc.layers, format === 'jpeg' ? '#ffffff' : undefined)
  return new Promise((res, rej) => c.toBlob(b => {
    if (!b) rej(new Error('Не удалось сохранить: картинка слишком большая'))
    else if (b.type !== `image/${format}`) rej(new Error(`Этот браузер не умеет сохранять ${format.toUpperCase()}. Выберите PNG или JPG`))
    else res(b)
  }, `image/${format}`, quality))
}
