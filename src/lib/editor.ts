import { useSyncExternalStore } from 'react'
import {
  alignedCopy, boundsOf, copyRegion, cropDoc, cropLayer, ctxOf, cutObject, Doc, Effect, eraseRegion, eraseSimilar, findObject, fitText, Fragment, flatten, floodFill, hideRegion, isBitmap, keepInside, Layer, loadImage, ObjectMask,
  makeCanvas, newPaintLayer, overlaps, Pt, Rect, resizeDoc, samplePixel, TextLayer, uid, BitmapLayer,
} from './model'
import { isTouch } from './touch'

export type Tool = 'select' | 'brush' | 'eraser' | 'fill' | 'pick' | 'text' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'crop' | 'region' | 'magic' | 'cutout'
export type RegionShape = 'rect' | 'ellipse' | 'lasso'
/** An open photo: each has its own layers, selection and history */
export type Photo = { id: string; name: string; doc: Doc; saved: Doc | null; sel: string | null; past: Doc[]; future: Doc[] }
const HISTORY_BYTES = 700e6, HISTORY_STEPS = 100

class Editor {
  photos: Photo[] = []
  photo: Photo | null = null // what is on the canvas now
  ready = false // the previous work has been loaded
  autosave = false // work is remembered in the browser
  tool: Tool = 'select'
  color = '#e5383b'
  brushSize = 24
  eraserSize = 48
  tolerance = 12
  strokeWidth = 8
  shapeFill = false
  crop: Rect | null = null
  cropShape: 'rect' | 'free' = 'rect'
  layerOnly = false
  region: Pt[] | null = null // selected area in canvas coordinates
  regionShape: RegionShape = 'rect'
  hideStrength = 40
  cutTolerance = 18
  magicTolerance = 15
  magicContiguous = true
  clip: (Fragment & { cut: boolean; from: string }) | null = null
  /** The copy is also in the system clipboard, so check against it when pasting */
  clipShared = false
  toast = ''
  /** Which panel is open on a narrow screen; a wide one always shows everything */
  panel: 'tool' | 'layers' | null = null
  fitRequest = 0
  focusText = 0
  version = 0

  private base: Doc | null = null // state before the current gesture started
  private lastKey = ''
  private lastTime = 0
  private toastTimer = 0
  private subs = new Set<() => void>()

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  bump() { this.version++; this.subs.forEach(f => f()) }
  set(patch: Partial<Editor>) { Object.assign(this, patch); this.bump() }
  say(msg: string) {
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.set({ toast: '' }), 5000)
    this.set({ toast: msg })
  }

  get doc(): Doc | null { return this.photo?.doc ?? null }
  set doc(d: Doc | null) { if (this.photo && d) this.photo.doc = d }
  get sel(): string | null { return this.photo?.sel ?? null }
  set sel(id: string | null) { if (this.photo) this.photo.sel = id }
  get dirty() { return this.photos.some(isDirty) }
  get canUndo() { return !!this.photo?.past.length }
  get canRedo() { return !!this.photo?.future.length }
  /** The tool works with an outline (region) that stays in place until it is reset */
  get outlines() { return this.tool === 'region' || this.tool === 'cutout' || (this.tool === 'crop' && this.cropShape === 'free') }
  get busy() { return !!this.base }
  get selected(): Layer | null { return this.doc?.layers.find(l => l.id === this.sel) ?? null }

  // ----- open photos -----
  private reset() {
    this.region = null; this.crop = null; this.layerOnly = false; this.lastKey = ''; this.fitRequest++
    if (this.tool === 'crop') this.tool = 'select'
  }
  open(id: string) {
    const p = this.photos.find(p => p.id === id)
    if (!p || p === this.photo || this.base) return
    this.photo = p; this.reset(); this.bump()
  }
  close(id: string) {
    const i = this.photos.findIndex(p => p.id === id)
    if (i < 0 || this.base) return
    const current = this.photos[i] === this.photo
    this.photos = this.photos.toSpliced(i, 1)
    if (current) { this.photo = this.photos[Math.min(i, this.photos.length - 1)] ?? null; this.reset() }
    this.bump()
  }
  closeAll() {
    if (this.base) return
    this.photos = []; this.photo = null; this.reset(); this.bump()
  }
  rename(id: string, name: string) {
    const p = this.photos.find(p => p.id === id)
    if (p && name.trim()) { p.name = name.trim(); this.bump() }
  }
  markSaved(p: Photo, doc: Doc) { p.saved = doc; this.bump() }

  // ----- history -----
  private push(d: Doc) {
    this.photo!.past.push(d); this.photo!.future = []
    this.photos.forEach(p => this.trim(p.past))
  }
  /** Limits memory: counts unique canvases starting from the newest steps. The budget is shared by all photos. */
  private trim(past: Doc[]) {
    const seen = new Set<HTMLCanvasElement>()
    let bytes = 0
    for (let i = past.length - 1; i >= 0; i--) {
      for (const l of past[i].layers) if (isBitmap(l) && !seen.has(l.src)) { seen.add(l.src); bytes += l.src.width * l.src.height * 4 }
      const steps = past.length - i
      if (steps > HISTORY_STEPS || (bytes > HISTORY_BYTES / this.photos.length && steps > 3)) { past.splice(0, i + 1); break }
    }
  }
  /** One edit, one step. Consecutive edits with the same key (slider, typing) are merged. */
  apply(doc: Doc, key = '') {
    if (!this.doc || this.base) return
    const now = Date.now()
    if (!(key && key === this.lastKey && now - this.lastTime < 900)) this.push(this.doc)
    this.lastKey = key; this.lastTime = now
    this.doc = doc
    this.bump()
  }
  begin() { this.base = this.doc; this.lastKey = '' }
  live(doc: Doc) { this.doc = doc; this.bump() }
  commit() {
    if (this.base && this.base !== this.doc) this.push(this.base)
    this.base = null; this.bump()
  }
  cancel() { if (this.base) { this.doc = this.base; this.base = null; this.bump() } }
  undo() { if (this.photo) this.travel(this.photo.past, this.photo.future) }
  redo() { if (this.photo) this.travel(this.photo.future, this.photo.past) }
  private travel(from: Doc[], to: Doc[]) {
    if (this.base || !this.doc || !from.length) return
    const prev = this.doc
    to.push(prev); this.doc = from.pop()!; this.lastKey = ''
    if (prev.w !== this.doc.w || prev.h !== this.doc.h) {
      this.fitRequest++; this.region = null
      this.crop = this.tool === 'crop' ? { x: 0, y: 0, w: this.doc.w, h: this.doc.h } : null
    }
    this.bump()
  }

  // ----- layers -----
  replace(id: string, f: (l: Layer) => Layer): Doc {
    const d = this.doc!
    return { ...d, layers: d.layers.map(l => (l.id === id ? f(l) : l)) }
  }
  patch(id: string, p: Partial<Layer>, key = '') {
    this.apply(this.replace(id, l => ({ ...l, ...p }) as Layer), key && key + id)
  }
  patchText(id: string, p: Partial<TextLayer>, key = '') {
    this.apply(this.replace(id, l => fitText({ ...(l as TextLayer), ...p })), key && key + id)
  }
  add(l: Layer) { this.sel = l.id; this.apply({ ...this.doc!, layers: [...this.doc!.layers, l] }) }
  remove(id: string) {
    const layers = this.doc!.layers.filter(l => l.id !== id)
    if (!layers.length) return this.say('Это последний слой, его нельзя удалить')
    this.sel = null
    this.apply({ ...this.doc!, layers })
  }
  duplicate(id: string) {
    const d = this.doc!, i = d.layers.findIndex(l => l.id === id), l = d.layers[i]
    const off = Math.round(Math.min(d.w, d.h) * 0.03)
    const copy = { ...l, id: uid(), name: l.name + ' копия', locked: false, x: l.x + off, y: l.y + off }
    this.sel = copy.id
    this.apply({ ...d, layers: d.layers.toSpliced(i + 1, 0, copy) })
  }
  move(id: string, dir: 1 | -1) {
    const d = this.doc!, i = d.layers.findIndex(l => l.id === id), j = i + dir
    if (j < 0 || j >= d.layers.length) return
    const layers = [...d.layers];
    [layers[i], layers[j]] = [layers[j], layers[i]]
    this.apply({ ...d, layers })
  }
  private raster(layers: Layer[], name: string, type: 'image' | 'paint', locked: boolean): BitmapLayer {
    const d = this.doc!
    return { id: uid(), type, name, src: flatten(d, layers), x: d.w / 2, y: d.h / 2, w: d.w, h: d.h, rot: 0, opacity: 1, visible: true, locked }
  }
  mergeDown(id: string) {
    const d = this.doc!, i = d.layers.findIndex(l => l.id === id)
    if (i < 1) return
    const a = d.layers[i - 1], b = d.layers[i]
    if (!a.visible || !b.visible) return this.say('Сначала включите видимость обоих слоёв')
    const m = this.raster([a, b], a.name, a.type === 'paint' && b.type === 'paint' ? 'paint' : 'image', a.locked)
    this.sel = m.id
    this.apply({ ...d, layers: d.layers.toSpliced(i - 1, 2, m) })
  }
  mergeAll() {
    const d = this.doc!
    const m = this.raster(d.layers, 'Фото', 'image', true)
    this.sel = m.id
    this.apply({ ...d, layers: [m] })
  }

  // ----- drawing -----
  private count(type: string) { return this.doc!.layers.filter(l => l.type === type).length + 1 }
  /** Prepares a paint layer for editing: the active one if suitable, otherwise a new one on top. */
  paintTarget(): BitmapLayer {
    const d = this.doc!, s = this.selected
    if (s?.type === 'paint' && s.visible && !s.locked) {
      const c = alignedCopy(d, s)
      this.doc = this.replace(s.id, () => c)
      return c
    }
    const l = newPaintLayer(d, `Рисунок ${this.count('paint')}`)
    this.doc = { ...d, layers: [...d.layers, l] }
    this.sel = l.id
    return l
  }
  eraseTarget(): BitmapLayer | null {
    const ok = (l: Layer | null | undefined): l is BitmapLayer => l?.type === 'paint' && l.visible && !l.locked
    const s = ok(this.selected) ? this.selected : this.doc!.layers.findLast(ok)
    if (!s) return null
    this.sel = s.id
    return this.paintTarget()
  }
  fillAt(p: Pt) {
    const d = this.doc!
    if (p.x < 0 || p.y < 0 || p.x >= d.w || p.y >= d.h) return
    const img = ctxOf(flatten(d)).getImageData(0, 0, d.w, d.h)
    const area = floodFill(img, p, this.color, this.tolerance)
    this.begin()
    ctxOf(this.paintTarget().src).drawImage(area, 0, 0)
    this.commit()
  }
  /** Magic eraser: removes a similar color from the topmost photo or drawing under the cursor */
  magicErase(p: Pt) {
    const d = this.doc!
    if (p.x < 0 || p.y < 0 || p.x >= d.w || p.y >= d.h) return
    const l = d.layers.findLast((l): l is BitmapLayer => isBitmap(l) && l.visible && samplePixel([{ ...l, opacity: 1 }], p)[3] >= 8)
    if (!l) return this.say('Здесь уже прозрачно, стирать нечего')
    this.sel = l.id
    this.apply(this.replace(l.id, () => eraseSimilar(l, p, this.magicTolerance, this.magicContiguous)))
  }

  // ----- selection -----
  /** Layers the selection works on: the one selected or all visible */
  private regionLayers() {
    const s = this.selected
    const from = this.layerOnly && s && isBitmap(s) ? [s] : this.doc!.layers
    return from.filter(l => l.visible && overlaps(l, this.region!))
  }
  copy(cut = false): boolean {
    if (!this.doc || !this.region || this.base) return false
    // Text and shapes cannot be cut into pieces, so they stay in place when cutting
    const layers = this.regionLayers().filter(l => !cut || isBitmap(l))
    if (!layers.length) { this.say('В выделении ничего нет'); return false }
    const one = layers.length === 1 && isBitmap(layers[0]) ? layers[0] : null
    this.putClip(copyRegion(layers, this.region, one ? Math.max(1, one.src.width / one.w) : 1), cut)
    if (cut) this.eraseSelection()
    this.sayCopied(cut)
    return true
  }
  private sayCopied(cut = false) {
    this.say(`${cut ? 'Вырезано' : 'Скопировано'}. ${isTouch() ? 'Нажмите «Вставить»' : 'Вставить: ⌘V'}, можно и в другое фото`)
  }
  private putClip(f: Fragment, cut: boolean) {
    const clip = { ...f, cut, from: this.photo!.id }
    this.clip = clip; this.clipShared = false
    try {
      const png = new Promise<Blob>((ok, no) => clip.src.toBlob(b => (b ? ok(b) : no(new Error('toBlob')))))
      png.catch(() => {})
      navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
        .then(() => { if (this.clip === clip) this.clipShared = true }, () => {})
    } catch { /* the system clipboard is unavailable; pasting inside the editor still works */ }
  }

  // ----- cutting out objects -----
  private found: { key: unknown[]; mask: ObjectMask | null } | null = null
  /** The object inside the outline; recalculated only when something it depends on changes */
  objectMask(): ObjectMask | null {
    if (!this.doc || !this.region) return null
    const key = [this.doc, this.region, this.cutTolerance, this.layerOnly, this.sel]
    if (!this.found || key.some((v, i) => v !== this.found!.key[i])) {
      const layers = this.regionLayers()
      this.found = { key, mask: layers.length ? findObject(this.doc, layers, this.region, this.cutTolerance) : null }
    }
    return this.found.mask
  }
  cutout(to: 'layer' | 'photo' | 'clip') {
    const d = this.doc, m = this.objectMask()
    if (!d || !this.region || this.base) return
    if (!m) return this.say('Предмет не нашёлся: уменьшите чувствительность или обведите его точнее')
    const layers = this.regionLayers(), one = layers.length === 1 && isBitmap(layers[0]) ? layers[0] : null
    const f = cutObject(layers, this.region, one ? Math.max(1, one.src.width / one.w) : 1, m)
    if (to === 'clip') { this.putClip(f, false); this.sayCopied(); return }
    const l: BitmapLayer = {
      id: uid(), type: 'image', name: 'Предмет', src: f.src, x: f.x + f.w / 2, y: f.y + f.h / 2, w: f.w, h: f.h,
      rot: 0, opacity: 1, visible: true, locked: false,
    }
    if (to === 'layer') {
      this.region = null; this.tool = 'select'
      this.add(l)
      return this.say('Предмет теперь на отдельном слое, его можно двигать')
    }
    const w = f.src.width, h = f.src.height
    const doc: Doc = { w, h, layers: [{ ...l, x: w / 2, y: h / 2, w, h, locked: true }] }
    const photo: Photo = { id: uid(), name: `${this.photo!.name}, предмет`, doc, saved: null, sel: null, past: [], future: [] }
    this.photos = [...this.photos, photo]; this.photo = photo
    this.reset(); this.tool = 'select'; this.bump()
  }
  eraseSelection() {
    if (!this.doc || !this.region || this.base) return
    const region = this.region, ids = new Set(this.regionLayers().filter(isBitmap).map(l => l.id))
    if (!ids.size) return this.say('В выделении нечего удалять')
    this.apply({ ...this.doc, layers: this.doc.layers.map(l => (ids.has(l.id) && isBitmap(l) ? eraseRegion(l, region) : l)) })
  }
  /** Blurs or pixelates the selection. The effect is a locked layer on top; the original stays intact. */
  hide(effect: Effect) {
    const d = this.doc
    if (!d || !this.region || this.base) return
    const layers = this.regionLayers()
    if (!layers.length) return this.say('В выделении ничего нет')
    const f = hideRegion(layers, this.region, effect, this.hideStrength)
    const l: BitmapLayer = {
      id: uid(), type: 'image', name: effect === 'blur' ? 'Размытие' : 'Пикселизация', src: f.src,
      x: f.x + f.w / 2, y: f.y + f.h / 2, w: f.w, h: f.h, rot: 0, opacity: 1, visible: true, locked: true,
    }
    const at = layers.length === 1 && this.layerOnly ? d.layers.indexOf(layers[0]) + 1 : d.layers.length
    this.region = null
    this.apply({ ...d, layers: d.layers.toSpliced(at, 0, l) })
  }
  resize(w: number) {
    const d = this.doc
    if (!d || this.base || w === d.w) return
    this.region = null; this.crop = null; this.fitRequest++
    if (this.tool === 'crop') this.tool = 'select'
    this.apply(resizeDoc(d, w))
  }
  paste() {
    const c = this.clip, d = this.doc
    if (!c || !d || this.base) return
    const off = c.cut ? 0 : Math.round(Math.min(d.w, d.h) * 0.03)
    let x = c.x + c.w / 2 + off, y = c.y + c.h / 2 + off
    let k = 1
    if (c.from !== this.photo!.id) {
      // In another photo, place it in the center and shrink it if it does not fit
      x = d.w / 2; y = d.h / 2; k = Math.min(1, (d.w * 0.8) / c.w, (d.h * 0.8) / c.h)
    } else if (x > d.w || y > d.h) { x = d.w / 2; y = d.h / 2 }
    this.tool = 'select'; this.region = null; this.crop = null
    this.add({
      id: uid(), type: 'image', name: 'Фрагмент', src: c.src, x, y, w: c.w * k, h: c.h * k,
      rot: 0, opacity: 1, visible: true, locked: false,
    })
  }

  addText(p: Pt) {
    const d = this.doc!, fontSize = Math.max(14, Math.round(Math.min(d.w, d.h) * 0.07))
    this.tool = 'select'; this.focusText++; this.panel = 'tool'
    this.add(fitText({
      id: uid(), type: 'text', name: 'Текст', text: 'Текст', color: this.color, fontSize, font: 'Arial, sans-serif', bold: false,
      x: p.x, y: p.y, w: 0, h: 0, rot: 0, opacity: 1, visible: true, locked: false,
    }))
  }

  // ----- crop -----
  applyCrop() {
    const free = this.cropShape === 'free' ? this.region : null
    const d = this.doc, c = this.cropShape === 'free' ? free && boundsOf(free) : this.crop
    if (!d || !c || this.base) return
    const x = Math.max(0, Math.round(c.x)), y = Math.max(0, Math.round(c.y))
    const r = { x, y, w: Math.min(d.w, Math.round(c.x + c.w)) - x, h: Math.min(d.h, Math.round(c.y + c.h)) - y }
    if (r.w < 1 || r.h < 1) return
    const s = this.selected
    this.crop = null; this.region = null; this.tool = 'select'
    if (this.layerOnly && s && isBitmap(s)) this.apply(this.replace(s.id, () => cropLayer(free ? eraseRegion(s, free, true) : s, r)))
    else { this.fitRequest++; this.apply(cropDoc(free ? keepInside(d, free) : d, r)) }
  }

  // ----- files -----
  /** Opens each file as a separate photo or adds them as layers on top of the current one */
  async openFiles(files: Iterable<File>, separate: boolean) {
    separate ||= !this.photo
    let first = true
    for (const f of files) {
      let src: HTMLCanvasElement
      try { src = await loadImage(f) } catch {
        this.say(/\.hei[cf]$/i.test(f.name)
          ? `Этот браузер не открывает HEIC (${f.name}). Попробуйте Safari или сохраните фото в JPG`
          : `Не удалось открыть «${f.name}»: это не картинка или файл повреждён`)
        continue
      }
      while (this.base) await new Promise(r => setTimeout(r, 50)) // do not interrupt a stroke in progress
      const name = f.name.replace(/\.[^.]+$/, '') || 'Фото'
      const common = { id: uid(), type: 'image' as const, name, src, rot: 0, opacity: 1, visible: true }
      if (separate || !this.doc) {
        const doc: Doc = { w: src.width, h: src.height, layers: [{ ...common, x: src.width / 2, y: src.height / 2, w: src.width, h: src.height, locked: true }] }
        const photo: Photo = { id: uid(), name, doc, saved: doc, sel: null, past: [], future: [] }
        this.photos = [...this.photos, photo]
        // When several files are chosen, show the first one
        if (!first) { this.bump(); continue }
        first = false
        this.photo = photo; this.reset(); this.tool = 'select'
        const m = Math.min(src.width, src.height)
        this.brushSize = Math.max(4, Math.min(300, Math.round(m * 0.02)))
        this.eraserSize = Math.min(300, this.brushSize * 2)
        this.strokeWidth = Math.max(2, Math.min(100, Math.round(m * 0.008)))
        this.bump()
      } else {
        const d = this.doc, k = Math.min(1, (d.w * 0.6) / src.width, (d.h * 0.6) / src.height)
        this.tool = 'select'; this.crop = null; this.region = null
        this.add({ ...common, x: d.w / 2, y: d.h / 2, w: src.width * k, h: src.height * k, locked: false })
      }
    }
  }
}

export const isDirty = (p: Photo) => p.doc !== p.saved
export const ed = new Editor()
if (import.meta.env.DEV) {
  // The code changed on the fly: take the open photos from the previous version so no work is lost
  const old = (window as any).__ed
  if (old?.photos) { ed.photos = old.photos; ed.photo = old.photo; ed.color = old.color }
}
export function useEditor() { useSyncExternalStore(ed.subscribe, () => ed.version); return ed }
export function setTool(t: Tool) {
  if (ed.busy) return
  const framed = t === 'crop' || t === 'region' || t === 'cutout'
  // Choosing the same tool again must not lose the frame
  if (framed && t === ed.tool) return ed.set({ panel: 'tool' })
  const s = ed.selected
  ed.set({
    tool: t, region: null, layerOnly: framed && !!s && s.type === 'image' && !s.locked,
    crop: t === 'crop' && ed.doc ? { x: 0, y: 0, w: ed.doc.w, h: ed.doc.h } : null,
    // These tools are finished with buttons in the panel, so it must be open
    panel: framed ? 'tool' : ed.panel,
  })
}
if (import.meta.env.DEV) Object.assign(window, { __ed: ed, __mk: makeCanvas })
