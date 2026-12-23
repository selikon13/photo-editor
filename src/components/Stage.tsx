import { useEffect, useRef } from 'react'
import { ed, setTool, useEditor } from '../lib/editor'
import {
  boundsOf, ctxOf, drawLayers, fitText, fromLocal, hitLayer, inBox, isBitmap, isLine, Layer, Pt, Rect, rotate, sampleHex,
  ShapeKind, ShapeLayer, TextLayer, toLocal, uid,
} from '../lib/model'
import { isTouch } from '../lib/touch'

type View = { z: number; x: number; y: number }
type Handle = { hx: number; hy: number; rot?: boolean }
type Gesture = { move(p: Pt, e: PointerEvent): void; up?(): void }
type Saved = Pick<typeof ed, 'sel' | 'crop' | 'region' | 'tool'>
/** One finger on the canvas. The tool starts only once the finger moves or lifts, so a pinch leaves no marks. */
type Press = { id: number; x: number; y: number; far: number; p: Pt; last: Pt; started: boolean; saved: Saved }
type Pinch = { c: Pt; d: number; v: View } | null

/** The last pointer was a finger: larger handles and hit areas */
let finger = isTouch()
const TAP_TOOLS = ['fill', 'magic', 'text', 'pick']

const ACCENT = '#e8a33d'
const SHAPE_NAMES: Record<ShapeKind, string> = { line: 'Линия', arrow: 'Стрелка', rect: 'Прямоугольник', ellipse: 'Круг' }
const CORNERS: Handle[] = [{ hx: -1, hy: -1 }, { hx: 1, hy: -1 }, { hx: 1, hy: 1 }, { hx: -1, hy: 1 }]
const SIDES: Handle[] = [{ hx: 0, hy: -1 }, { hx: 1, hy: 0 }, { hx: 0, hy: 1 }, { hx: -1, hy: 0 }]
const rectLayer = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, rot: 0 }) as Layer

function handlesOf(l: Layer): Handle[] {
  if (isLine(l)) return [SIDES[1], SIDES[3]]
  const rot = { hx: 0, hy: -1, rot: true }
  return l.type === 'text' ? [...CORNERS, rot] : [...CORNERS, ...SIDES, rot]
}
function handlePos(l: Layer, h: Handle, z: number): Pt {
  return fromLocal(l, { x: (h.hx * l.w) / 2, y: (h.hy * l.h) / 2 - (h.rot ? (finger ? 40 : 28) / z : 0) })
}

export const view: { current: View; zoomBy(k: number): void; fit(): void } = {
  current: { z: 1, x: 0, y: 0 }, zoomBy() {}, fit() {},
}

export function Stage() {
  useEditor()
  const ref = useRef<HTMLCanvasElement>(null)
  const st = useRef({ hover: null as Pt | null, gesture: null as Gesture | null, space: false, raf: 0,
    owner: -1, press: null as Press | null, touches: new Map<number, Pt>(), pinching: false, pinch: null as Pinch, drawing: false, fitted: null as View | null })
  const toDoc = (sx: number, sy: number): Pt => ({ x: (sx - view.current.x) / view.current.z, y: (sy - view.current.y) / view.current.z })
  const posOf = (e: { clientX: number; clientY: number }): Pt => {
    const b = ref.current!.getBoundingClientRect()
    return toDoc(e.clientX - b.left, e.clientY - b.top)
  }

  const draw = () => {
    st.current.raf = 0
    const c = ref.current, doc = ed.doc
    if (!c || !doc) return
    const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
    const ctx = ctxOf(c), { z, x, y } = view.current
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.beginPath(); ctx.rect(x, y, doc.w * z, doc.h * z); ctx.clip()
    ctx.fillStyle = checker(ctx); ctx.fillRect(0, 0, W, H)
    ctx.translate(x, y); ctx.scale(z, z)
    ctx.imageSmoothingEnabled = z < 4
    drawLayers(ctx, doc.layers)
    ctx.restore()

    const S = (p: Pt) => ({ x: p.x * z + x, y: p.y * z + y })
    const knob = (p: Pt, round = false) => {
      ctx.beginPath()
      const r = finger ? 7.5 : 4.5
      if (round) ctx.arc(p.x, p.y, r + 1, 0, 7); else ctx.rect(p.x - r, p.y - r, r * 2, r * 2)
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#1d1e20'; ctx.lineWidth = 1; ctx.stroke()
    }
    const outline = (l: Layer) => {
      ctx.beginPath()
      CORNERS.forEach((h, i) => { const p = S(handlePos(l, h, z)); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y) })
      ctx.closePath()
      ctx.strokeStyle = '#1d1e20'; ctx.lineWidth = 3; ctx.stroke()
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.stroke()
    }
    const s = ed.selected
    if (ed.tool === 'select' && s && s.visible) {
      outline(s)
      if (!s.locked) for (const h of handlesOf(s)) knob(S(handlePos(s, h, z)), h.rot)
    }
    if (ed.tool === 'crop' && ed.crop && !ed.outlines) {
      const r = ed.crop, a = S(r)
      ctx.beginPath(); ctx.rect(x, y, doc.w * z, doc.h * z); ctx.rect(a.x, a.y, r.w * z, r.h * z)
      ctx.fillStyle = 'rgba(15,16,18,.62)'; ctx.fill('evenodd')
      const l = rectLayer(r)
      outline(l)
      for (const h of [...CORNERS, ...SIDES]) knob(S(handlePos(l, h, z)))
    }
    if (ed.outlines && ed.region) {
      const trace = () => { ed.region!.forEach((q, i) => { const p = S(q); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y) }); ctx.closePath() }
      const dark = 'rgba(15,16,18,.62)'
      if (ed.tool === 'crop') {
        ctx.beginPath(); ctx.rect(x, y, doc.w * z, doc.h * z); trace()
        ctx.fillStyle = dark; ctx.fill('evenodd')
      }
      // The search takes a moment, so it waits until the outline is let go
      const m = ed.tool === 'cutout' && !st.current.gesture ? ed.objectMask() : null
      if (m) {
        // Whole screen pixels, or a seam shows between the two dark parts
        const px = (v: number) => Math.round(v * dpr) / dpr, a = S(m), b = S({ x: m.x + m.w, y: m.y + m.h })
        const X = px(a.x), Y = px(a.y), w = px(b.x) - X, h = px(b.y) - Y
        ctx.beginPath(); ctx.rect(x, y, doc.w * z, doc.h * z); ctx.rect(X, Y, w, h)
        ctx.fillStyle = dark; ctx.fill('evenodd')
        ctx.drawImage(shade(m.src, dark), X, Y, w, h)
      }
      ctx.beginPath(); trace()
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#1d1e20'; ctx.stroke()
      ctx.setLineDash([5, 5]); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([])
      if (!st.current.drawing) { const l = rectLayer(boundsOf(ed.region)); for (const h of [...CORNERS, ...SIDES]) knob(S(handlePos(l, h, z))) }
    }
    const hv = st.current.hover
    if (hv && !st.current.space && (ed.tool === 'brush' || ed.tool === 'eraser')) {
      const p = S(hv), rad = ((ed.tool === 'brush' ? ed.brushSize : ed.eraserSize) * z) / 2
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, rad), 0, 7)
      ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 3; ctx.stroke()
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.25; ctx.stroke()
    }
    if (hv && ed.tool === 'pick') {
      const hex = sampleHex(doc, hv), p = S(hv)
      if (hex) {
        ctx.beginPath(); ctx.arc(p.x + 30, p.y - 30, 18, 0, 7)
        ctx.fillStyle = hex; ctx.fill(); ctx.strokeStyle = '#1d1e20'; ctx.lineWidth = 5; ctx.stroke()
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke()
      }
    }
  }
  const redraw = () => { if (!st.current.raf) st.current.raf = requestAnimationFrame(draw) }
  useEffect(redraw)

  const zoomAt = (k: number, sx: number, sy: number) => {
    const v = view.current, z = Math.min(32, Math.max(0.02, v.z * k)), q = z / v.z
    view.current = { z, x: sx - (sx - v.x) * q, y: sy - (sy - v.y) * q }
    ed.bump()
  }
  const fit = () => {
    const c = ref.current, d = ed.doc
    if (!c || !d) return
    const small = c.clientWidth < 600 || c.clientHeight < 400
    const z = Math.max(0.02, Math.min((c.clientWidth - (small ? 24 : 64)) / d.w, (c.clientHeight - (small ? 24 : 80)) / d.h, 1))
    st.current.fitted = view.current = { z, x: (c.clientWidth - d.w * z) / 2, y: (c.clientHeight - d.h * z) / 2 }
    ed.bump()
  }
  useEffect(fit, [ed.fitRequest])

  useEffect(() => {
    const c = ref.current!
    view.fit = fit
    view.zoomBy = k => zoomAt(k, c.clientWidth / 2, c.clientHeight / 2)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const b = c.getBoundingClientRect()
        zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), e.clientX - b.left, e.clientY - b.top)
      } else {
        view.current = { ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY }
        redraw()
      }
    }
    const space = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).matches('input,textarea,select,button')) return
      e.preventDefault()
      st.current.space = e.type === 'keydown'
      cursor(st.current.hover)
      redraw()
    }
    const blur = () => { st.current.space = false }
    let W = c.clientWidth, H = c.clientHeight
    const ro = new ResizeObserver(() => {
      const dx = (c.clientWidth - W) / 2, dy = (c.clientHeight - H) / 2
      W = c.clientWidth; H = c.clientHeight
      if (!dx && !dy) return redraw()
      // A panel opened or the phone turned: keep the photo fitted, or keep the same spot in the center
      if (view.current === st.current.fitted) fit()
      else { view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy }; redraw() }
    })
    ro.observe(c)
    c.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', space); window.addEventListener('keyup', space); window.addEventListener('blur', blur)
    return () => {
      ro.disconnect(); c.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', space); window.removeEventListener('keyup', space); window.removeEventListener('blur', blur)
    }
  }, [])

  const near = (l: Layer, hs: Handle[], p: Pt) => {
    const z = view.current.z
    // Fingers get a wider area, but on a small layer it must leave room to grab the layer itself
    const side = (isLine(l) ? l.w : Math.min(l.w, l.h)) * z
    let best: Handle | undefined, min = finger ? Math.min(24, Math.max(11, side / 3)) : 11
    for (const h of hs) {
      const q = handlePos(l, h, z), d = Math.hypot(q.x - p.x, q.y - p.y) * z
      if (d <= min) { best = h; min = d }
    }
    return best
  }
  const cursor = (p: Pt | null) => {
    const c = ref.current
    if (!c || st.current.gesture) return
    let cur = 'crosshair'
    const boxCursor = (l: Layer, h: Handle) => {
      if (h.rot || isLine(l)) return 'grab'
      const a = ((Math.atan2(h.hy, h.hx) + l.rot) * 180) / Math.PI
      return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(a / 45) % 4) + 4) % 4]
    }
    if (st.current.space) cur = 'grab'
    else if (ed.tool === 'brush' || ed.tool === 'eraser') cur = 'none'
    else if (ed.tool === 'text') cur = 'text'
    else if (p && ed.doc && ed.tool === 'select') {
      const s = ed.selected, h = s && !s.locked && s.visible ? near(s, handlesOf(s), p) : undefined
      cur = h ? boxCursor(s!, h) : hitLayer(ed.doc, p, (finger ? 14 : 6) / view.current.z) ? 'move' : 'default'
    } else if (p && ((ed.outlines && ed.region) || (ed.tool === 'crop' && ed.crop && !ed.outlines))) {
      const l = rectLayer(ed.outlines ? boundsOf(ed.region!) : ed.crop!), h = near(l, [...CORNERS, ...SIDES], p)
      cur = h ? boxCursor(l, h) : !ed.outlines && cropIsFull() ? 'crosshair' : inBox(l, p) ? 'move' : 'grab'
    }
    c.style.cursor = cur
  }

  // ---------- gestures ----------
  const panGesture = (e: PointerEvent): Gesture => {
    const v = view.current, x0 = e.clientX, y0 = e.clientY
    ref.current!.style.cursor = 'grabbing'
    return { move: (_p, ev) => { view.current = { ...v, x: v.x + ev.clientX - x0, y: v.y + ev.clientY - y0 }; redraw() } }
  }
  const strokeGesture = (p: Pt, erase: boolean): Gesture | null => {
    ed.begin()
    const l = erase ? ed.eraseTarget() : ed.paintTarget()
    if (!l) { ed.cancel(); ed.say('Ластик стирает только нарисованное, а здесь пока ничего не нарисовано'); return null }
    const ctx = ctxOf(l.src), size = erase ? ed.eraserSize : ed.brushSize
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = size; ctx.strokeStyle = ctx.fillStyle = ed.color
    if (erase) ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath(); ctx.arc(p.x, p.y, size / 2, 0, 7); ctx.fill()
    let last = p, mid = p
    ed.bump()
    return {
      move(q) {
        // Smoothing: a curve through the segment midpoints
        const m = { x: (last.x + q.x) / 2, y: (last.y + q.y) / 2 }
        ctx.beginPath(); ctx.moveTo(mid.x, mid.y); ctx.quadraticCurveTo(last.x, last.y, m.x, m.y); ctx.stroke()
        last = q; mid = m; redraw()
      },
      up() { ctx.beginPath(); ctx.moveTo(mid.x, mid.y); ctx.lineTo(last.x, last.y); ctx.stroke(); ctx.restore(); ed.commit() },
    }
  }
  const lineBetween = (l: ShapeLayer, a: Pt, b: Pt): ShapeLayer => ({
    ...l, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), rot: Math.atan2(b.y - a.y, b.x - a.x),
  })
  /** Shift: the angle snaps to 45° */
  const snap = (a: Pt, b: Pt, on: boolean): Pt => {
    if (!on) return b
    const step = Math.PI / 4, t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / step) * step, d = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: a.x + Math.cos(t) * d, y: a.y + Math.sin(t) * d }
  }
  const shapeGesture = (a: Pt, kind: ShapeKind): Gesture => {
    const line = kind === 'line' || kind === 'arrow', base = ed.doc!
    const l: ShapeLayer = {
      id: uid(), type: 'shape', kind, name: SHAPE_NAMES[kind], stroke: ed.color, strokeWidth: ed.strokeWidth, fill: !line && ed.shapeFill ? ed.color : null,
      x: a.x, y: a.y, w: 1, h: ed.strokeWidth, rot: 0, opacity: 1, visible: true, locked: false,
    }
    let made = false
    ed.begin()
    return {
      move(b, e) {
        if (!made && Math.hypot(b.x - a.x, b.y - a.y) * view.current.z < 4) return
        made = true
        let n: ShapeLayer
        if (line) n = lineBetween(l, a, snap(a, b, e.shiftKey))
        else {
          let dx = b.x - a.x, dy = b.y - a.y
          if (e.shiftKey) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = m * (Math.sign(dx) || 1); dy = m * (Math.sign(dy) || 1) }
          n = { ...l, x: a.x + dx / 2, y: a.y + dy / 2, w: Math.max(1, Math.abs(dx)), h: Math.max(1, Math.abs(dy)) }
        }
        ed.live({ ...base, layers: [...base.layers, n] })
      },
      up() {
        if (made) { ed.sel = l.id; ed.tool = 'select' }
        ed.commit()
      },
    }
  }
  const moveGesture = (l: Layer, p: Pt): Gesture => {
    ed.begin()
    let on = false
    return {
      move(q, e) {
        let dx = q.x - p.x, dy = q.y - p.y
        if (!on && Math.hypot(dx, dy) * view.current.z < 3) return
        on = true
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
        ed.live(ed.replace(l.id, () => ({ ...l, x: l.x + dx, y: l.y + dy })))
      },
      up: () => ed.commit(),
    }
  }
  const handleGesture = (l: Layer, h: Handle): Gesture => {
    ed.begin()
    const put = (n: Layer) => ed.live(ed.replace(l.id, () => n))
    const up = () => ed.commit()
    if (h.rot) return {
      up, move(q, e) {
        let a = Math.atan2(q.y - l.y, q.x - l.x) + Math.PI / 2
        const step = e.shiftKey ? Math.PI / 12 : Math.PI / 2, near90 = Math.round(a / step) * step
        if (e.shiftKey || Math.abs(a - near90) < 0.035) a = near90
        put({ ...l, rot: Math.atan2(Math.sin(a), Math.cos(a)) })
      },
    }
    if (isLine(l)) {
      const fixed = fromLocal(l, { x: (-h.hx * l.w) / 2, y: 0 })
      return { up, move(q, e) { const b = snap(fixed, q, e.shiftKey); put(h.hx > 0 ? lineBetween(l as ShapeLayer, fixed, b) : lineBetween(l as ShapeLayer, b, fixed)) } }
    }
    const min = Math.min(8 / view.current.z, l.w, l.h)
    return {
      up, move(q, e) {
        const p = toLocal(l, q)
        let w = h.hx ? Math.max(min, p.x * h.hx + l.w / 2) : l.w
        let hh = h.hy ? Math.max(min, p.y * h.hy + l.h / 2) : l.h
        if (h.hx && h.hy && (l.type === 'text' || (l.type === 'shape') === e.shiftKey)) {
          const k = Math.max(w / l.w, hh / l.h)
          w = l.w * k; hh = l.h * k
        }
        let n: Layer = { ...l, w, h: hh }
        if (n.type === 'text') { n = fitText({ ...(l as TextLayer), fontSize: Math.max(4, (l as TextLayer).fontSize * (w / l.w)) }); w = n.w; hh = n.h }
        const d = rotate({ x: (h.hx * (w - l.w)) / 2, y: (h.hy * (hh - l.h)) / 2 }, l.rot)
        put({ ...n, x: l.x + d.x, y: l.y + d.y })
      },
    }
  }
  const cropIsFull = () => { const r = ed.crop!, d = ed.doc!; return r.w >= d.w && r.h >= d.h }
  const cropGesture = (p: Pt, e: PointerEvent): Gesture => {
    const d = ed.doc!, r = ed.crop!, l = rectLayer(r), h = near(l, [...CORNERS, ...SIDES], p)
    const cx = (v: number) => Math.min(d.w, Math.max(0, v)), cy = (v: number) => Math.min(d.h, Math.max(0, v))
    const span = (x1: number, y1: number, x2: number, y2: number) =>
      ed.set({ crop: { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(1, Math.abs(x2 - x1)), h: Math.max(1, Math.abs(y2 - y1)) } })
    if (h) return {
      move(q) {
        const [x1, x2] = h.hx < 0 ? [r.x + r.w, cx(q.x)] : [r.x, h.hx ? cx(q.x) : r.x + r.w]
        const [y1, y2] = h.hy < 0 ? [r.y + r.h, cy(q.y)] : [r.y, h.hy ? cy(q.y) : r.y + r.h]
        span(x1, y1, x2, y2)
      },
    }
    // Once set, the frame stays: outside it the view moves instead of a new frame being drawn
    if (!cropIsFull() && !inBox(l, p)) return panGesture(e)
    if (!cropIsFull()) return {
      move(q) {
        ed.set({ crop: { ...r, x: Math.min(d.w - r.w, Math.max(0, r.x + q.x - p.x)), y: Math.min(d.h - r.h, Math.max(0, r.y + q.y - p.y)) } })
      },
    }
    return {
      move(q) { if (Math.hypot(q.x - p.x, q.y - p.y) * view.current.z > 4) span(cx(p.x), cy(p.y), cx(q.x), cy(q.y)) },
      // An accidental tiny frame is not worth keeping
      up() { const c = ed.crop; if (c && Math.max(c.w, c.h) * view.current.z < 12) ed.set({ crop: r }) },
    }
  }

  /** Moves or stretches the finished outline. It stays until it is reset with a button or Esc. */
  const outlineGesture = (region: Pt[], p: Pt, e: PointerEvent): Gesture => {
    const d = ed.doc!, b = boundsOf(region), l = rectLayer(b), h = near(l, [...CORNERS, ...SIDES], p)
    const put = (x: number, y: number, w: number, hh: number) =>
      ed.set({ region: region.map(q => ({ x: x + ((q.x - b.x) / b.w) * w, y: y + ((q.y - b.y) / b.h) * hh })) })
    if (h) return {
      move(q) {
        const min = 8 / view.current.z, qx = Math.min(d.w, Math.max(0, q.x)), qy = Math.min(d.h, Math.max(0, q.y))
        const w = h.hx ? Math.max(min, h.hx > 0 ? qx - b.x : b.x + b.w - qx) : b.w
        const hh = h.hy ? Math.max(min, h.hy > 0 ? qy - b.y : b.y + b.h - qy) : b.h
        put(h.hx < 0 ? b.x + b.w - w : b.x, h.hy < 0 ? b.y + b.h - hh : b.y, w, hh)
      },
    }
    if (!inBox(l, p)) return panGesture(e)
    return {
      move(q) { put(Math.min(d.w - b.w, Math.max(0, b.x + q.x - p.x)), Math.min(d.h - b.h, Math.max(0, b.y + q.y - p.y)), b.w, b.h) },
    }
  }
  const regionGesture = (p: Pt, e: PointerEvent): Gesture => {
    if (ed.region) return outlineGesture(ed.region, p, e)
    const d = ed.doc!, shape = ed.tool === 'region' ? ed.regionShape : 'lasso'
    st.current.drawing = true
    const inside = (q: Pt): Pt => ({ x: Math.min(d.w, Math.max(0, q.x)), y: Math.min(d.h, Math.max(0, q.y)) })
    const pts = [inside(p)], a = pts[0]
    return {
      move(q, e) {
        let b = inside(q)
        if (shape === 'lasso') {
          const last = pts[pts.length - 1]
          if (Math.hypot(b.x - last.x, b.y - last.y) * view.current.z < 2) return
          pts.push(b); ed.set({ region: [...pts] }); return
        }
        if (e.shiftKey) {
          const sx = Math.sign(b.x - a.x) || 1, sy = Math.sign(b.y - a.y) || 1
          const m = Math.min(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)), sx > 0 ? d.w - a.x : a.x, sy > 0 ? d.h - a.y : a.y)
          b = { x: a.x + sx * m, y: a.y + sy * m }
        }
        const [x1, y1, x2, y2] = [a.x, a.y, b.x, b.y].map(Math.round)
        if (shape === 'ellipse') {
          const N = 180, at = (v: number) => Math.round(v * 1000) / 1000
          ed.set({ region: Array.from({ length: N }, (_, i) => {
            const t = (i / N) * Math.PI * 2
            return { x: at((x1 + x2 + (x2 - x1) * Math.cos(t)) / 2), y: at((y1 + y2 + (y2 - y1) * Math.sin(t)) / 2) }
          }) })
          return
        }
        ed.set({ region: [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }] })
      },
      up() {
        st.current.drawing = false
        const b = ed.region && boundsOf(ed.region)
        if (!b || b.w < 1 || b.h < 1 || (b.w + b.h) * view.current.z < 12) ed.set({ region: null })
        else redraw()
      },
    }
  }

  /** Starts the current tool at a point */
  const start = (p: Pt, e: PointerEvent) => {
    const doc = ed.doc!, t = ed.tool
    let g: Gesture | null = null
    const paints = t === 'brush' || t === 'fill'
    if (e.button === 1 || st.current.space) g = panGesture(e)
    else if (t === 'pick' || (paints && e.altKey)) {
      const hex = sampleHex(doc, p)
      if (hex) { ed.set({ color: hex }); if (t === 'pick') setTool('brush') }
    } else if (t === 'brush' || t === 'eraser') g = strokeGesture(p, t === 'eraser')
    else if (t === 'fill') ed.fillAt(p)
    else if (t === 'magic') ed.magicErase(p)
    else if (ed.outlines) g = regionGesture(p, e)
    else if (t === 'text') ed.addText(p)
    else if (t === 'crop') g = cropGesture(p, e)
    else if (t === 'select') {
      const s = ed.selected, h = s && !s.locked && s.visible ? near(s, handlesOf(s), p) : undefined
      if (s && h) g = handleGesture(s, h)
      else {
        const hit = hitLayer(doc, p, (finger ? 14 : 6) / view.current.z) ?? (s && !s.locked && s.visible && inBox(s, p) ? s : null)
        ed.set({ sel: hit?.id ?? null })
        if (hit) g = moveGesture(hit, p)
      }
    } else g = shapeGesture(p, t as ShapeKind)
    st.current.gesture = g
  }
  /** Position and spread of the fingers: the base that a pinch is measured from */
  const spread = () => {
    const [a, b] = [...st.current.touches.values()], r = ref.current!.getBoundingClientRect()
    return { c: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
  }
  const rebase = () => { st.current.pinch = st.current.touches.size > 1 ? { ...spread(), v: view.current } : null }
  const pinchMove = () => {
    const s = st.current.pinch
    if (!s) return
    const { c, d } = spread(), z = Math.min(32, Math.max(0.02, (s.v.z * d) / s.d)), q = z / s.v.z
    view.current = { z, x: c.x - (s.c.x - s.v.x) * q, y: c.y - (s.c.y - s.v.y) * q }
    ed.bump()
  }
  const touchDown = (e: React.PointerEvent) => {
    const s = st.current
    // A primary touch means no other fingers are down: forget any that were lost
    if (e.isPrimary) { s.touches.clear(); s.pinching = false; s.pinch = null }
    s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (s.touches.size === 1) {
      const p = posOf(e), { sel, crop, region, tool } = ed
      s.press = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, p, last: p, started: false, saved: { sel, crop, region, tool } }
      s.hover = p
      redraw()
      return
    }
    if (!s.pinching) {
      // A palm or a stray finger must not ruin an edit that is well under way
      if (s.press?.started && s.press.far > 24) return
      if (s.press?.started) { s.gesture = null; s.drawing = false; ed.cancel(); ed.set(s.press.saved) }
      s.press = null; s.hover = null; s.pinching = true
    }
    rebase()
  }

  const down = (e: React.PointerEvent) => {
    const s = st.current
    if (!ed.doc || (e.button !== 0 && e.button !== 1)) return
    const touch = e.pointerType === 'touch'
    if (s.gesture && !(touch && s.press)) return
    finger = touch
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    e.preventDefault()
    ref.current!.setPointerCapture(e.pointerId)
    if (touch) return touchDown(e)
    if (s.pinching || s.press) return
    s.owner = e.pointerId
    start(posOf(e), e.nativeEvent)
  }
  const move = (e: React.PointerEvent) => {
    const s = st.current, n = e.nativeEvent, press = s.press
    if (e.pointerType === 'touch') {
      if (!s.touches.has(e.pointerId)) return
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (s.pinching) return pinchMove()
      if (press?.id !== e.pointerId) return
      press.last = posOf(e)
      press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y))
      if (!press.started && press.far > 6 && !TAP_TOOLS.includes(ed.tool)) { press.started = true; s.owner = e.pointerId; start(press.p, n) }
    } else if (s.press || s.pinching) return
    const g = s.gesture
    if (g && e.pointerId === s.owner) for (const ev of n.getCoalescedEvents?.().length ? n.getCoalescedEvents() : [n]) g.move(posOf(ev), n)
    s.hover = posOf(e)
    cursor(s.hover)
    redraw()
  }
  const finish = () => {
    const g = st.current.gesture
    st.current.gesture = null
    g?.up?.()
    if (g) redraw()
    cursor(st.current.hover)
  }
  const end = (e: React.PointerEvent) => {
    const s = st.current, press = s.press
    if (e.pointerType !== 'touch') { if (e.pointerId === s.owner) finish(); return }
    s.touches.delete(e.pointerId)
    if (s.pinching) {
      rebase()
      if (!s.touches.size) s.pinching = false
      return
    }
    if (press?.id !== e.pointerId) return
    s.press = null
    if (!press.started) {
      if (e.type === 'pointercancel' || !ed.doc) return
      // The eyedropper takes the color where the finger lifts; other tools need a tap in place
      if (ed.tool === 'pick') start(press.last, e.nativeEvent)
      else if (press.far <= 16) start(press.p, e.nativeEvent)
    }
    finish()
  }

  return (
    <canvas
      ref={ref} className="stage" aria-label="Холст"
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onPointerLeave={() => { st.current.hover = null; redraw() }}
      onDoubleClick={e => {
        const l = ed.tool === 'select' && ed.doc && hitLayer(ed.doc, posOf(e), (finger ? 14 : 6) / view.current.z)
        if (l && !isBitmap(l) && l.type === 'text') ed.set({ sel: l.id, focusText: ed.focusText + 1, panel: 'tool' })
      }}
    />
  )
}

let shaded: { mask: HTMLCanvasElement; c: HTMLCanvasElement } | null = null
/** Darkens everything the mask leaves out */
function shade(mask: HTMLCanvasElement, color: string) {
  if (shaded?.mask === mask) return shaded.c
  const c = document.createElement('canvas')
  c.width = mask.width; c.height = mask.height
  const x = ctxOf(c)
  x.fillStyle = color; x.fillRect(0, 0, c.width, c.height)
  x.globalCompositeOperation = 'destination-out'
  x.drawImage(mask, 0, 0)
  shaded = { mask, c }
  return c
}

let pattern: CanvasPattern | null = null
function checker(ctx: CanvasRenderingContext2D) {
  if (pattern) return pattern
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const x = ctxOf(c)
  x.fillStyle = '#fff'; x.fillRect(0, 0, 16, 16)
  x.fillStyle = '#d5d7da'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8)
  return (pattern = ctx.createPattern(c, 'repeat')!)
}
