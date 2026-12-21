// Autosave: open photos with their layers are kept in the browser's IndexedDB and come back after a reload.
// Undo history is not saved.
import { ed, isDirty, Photo } from './editor'
import { isBitmap, Layer, loadImage, uid } from './model'

type StoredLayer = Omit<Layer, 'src'> & { src?: string } // an image key instead of the canvas
type StoredPhoto = { id: string; name: string; sel: string | null; dirty: boolean; w: number; h: number; layers: StoredLayer[] }
type Stored = { photos: StoredPhoto[]; current: string | null; color: string }

const done = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
let db: IDBDatabase
async function connect() {
  const r = indexedDB.open('photo-editor', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('images'); r.result.createObjectStore('sessions') }
  db = await done(r)
}

/** Only one tab writes the session, otherwise two would overwrite each other's work. The lock lives as long as the page is open. */
function lock(): Promise<boolean> {
  const w = window as { __sessionLock?: Promise<boolean> }
  return (w.__sessionLock ??= new Promise(ok => {
    // Wait a little: on reload the previous page does not release the lock instantly
    navigator.locks.request('photo-editor', { signal: AbortSignal.timeout(1500) }, () => { ok(true); return new Promise(() => {}) })
      .catch(() => ok(false))
  }))
}

// ---------- writing ----------
// Finished canvases never change (each edit creates a new one), so each is written only once
const keys = new WeakMap<HTMLCanvasElement, string>()
const slowEncode = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('toBlob')))))
let worker: Worker | null = null, jobs = 0
/** The browser delays regular toBlob for seconds, so compress in a background thread and keep toBlob as a fallback */
async function encode(c: HTMLCanvasElement): Promise<Blob> {
  try {
    const w = (worker ??= new Worker(new URL('./encoder.ts', import.meta.url), { type: 'module' }))
    const bitmap = await createImageBitmap(c), id = ++jobs
    const blob = await new Promise<Blob | undefined>((ok, no) => {
      const end = (f: () => void) => { w.removeEventListener('message', got); w.removeEventListener('error', bad); f() }
      const got = (e: MessageEvent) => { if (e.data.id === id) end(() => ok(e.data.blob)) }
      const bad = () => end(() => no(new Error('worker')))
      w.addEventListener('message', got); w.addEventListener('error', bad)
      w.postMessage({ id, bitmap }, [bitmap])
    })
    if (blob) return blob
  } catch (e) { console.warn(e) }
  return slowEncode(c)
}
const snapshot = () => [ed.photo, ed.color, ...ed.photos.flatMap(p => [p, p.doc, p.saved, p.name, p.sel])]
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i])
let written: unknown[] = [], seen: unknown[] = []
// After a hot code update the previous copy of this module must stop writing, or it would delete the new one's images
const me = {}, page = window as { __sessionWriter?: object }
page.__sessionWriter = me
const replaced = () => page.__sessionWriter !== me
let timer = 0, writing = false, failed = false

async function write() {
  if (writing || replaced()) return // checked again after the current write
  if (ed.busy) return schedule()
  const now = snapshot()
  if (same(now, written)) return
  writing = true
  try {
    const fresh = new Map<string, HTMLCanvasElement>(), used = new Set<string>()
    const data: Stored = {
      current: ed.photo?.id ?? null, color: ed.color,
      photos: ed.photos.map(p => ({
        id: p.id, name: p.name, sel: p.sel, dirty: isDirty(p), w: p.doc.w, h: p.doc.h,
        layers: p.doc.layers.map((l): StoredLayer => {
          if (!isBitmap(l)) return l
          let key = keys.get(l.src)
          if (!key) { key = [...fresh].find(([, c]) => c === l.src)?.[0] ?? uid() + uid(); fresh.set(key, l.src) }
          used.add(key)
          return { ...l, src: key }
        }),
      })),
    }
    const blobs: [string, Blob][] = []
    for (const [key, c] of fresh) blobs.push([key, await encode(c)])
    if (replaced()) { writing = false; return }
    const t = db.transaction(['images', 'sessions'], 'readwrite'), images = t.objectStore('images')
    const finished = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error) })
    for (const [key, b] of blobs) images.put(b, key)
    t.objectStore('sessions').put(data, 'main')
    const all = images.getAllKeys()
    all.onsuccess = () => { for (const k of all.result) if (!used.has(k as string)) images.delete(k) }
    await finished
    for (const [key, c] of fresh) keys.set(c, key)
    written = now; failed = false
  } catch (e) {
    console.error(e)
    if (!failed) ed.say('Не получается запомнить работу в браузере: возможно, мало места. Сохраните фото в файл')
    failed = true
  }
  writing = false
  if (!failed && !same(snapshot(), written)) schedule()
}
function schedule() { clearTimeout(timer); timer = window.setTimeout(write, 400) }
function watch() {
  const check = () => {
    const now = snapshot()
    if (!ed.busy && !same(now, seen)) { seen = now; schedule() }
  }
  ed.subscribe(check); check()
  document.addEventListener('visibilitychange', () => { if (document.hidden) write() })
  navigator.storage?.persist?.().catch(() => {})
}
/** Whether the page can be closed without losing anything */
export const isSafeToLeave = () => (ed.autosave ? same(snapshot(), written) : !ed.dirty)

// ---------- reading ----------
async function restore() {
  const data: Stored | undefined = await done(db.transaction('sessions').objectStore('sessions').get('main'))
  if (!data) return
  const images = new Map<string, HTMLCanvasElement>()
  let lost = false
  const photos: Photo[] = []
  for (const { w, h, layers: stored, dirty, ...p } of data.photos) {
    const layers: Layer[] = []
    for (const l of stored) {
      if (!l.src) { layers.push(l as Layer); continue }
      try {
        let c = images.get(l.src)
        if (!c) {
          c = await loadImage(await done(db.transaction('images').objectStore('images').get(l.src)))
          images.set(l.src, c); keys.set(c, l.src)
        }
        layers.push({ ...l, src: c } as Layer)
      } catch (e) { console.error(e); lost = true }
    }
    if (!layers.length) continue
    const doc = { w, h, layers }
    photos.push({ ...p, doc, saved: dirty ? null : doc, past: [], future: [] })
  }
  ed.photos = photos
  ed.photo = photos.find(p => p.id === data.current) ?? photos[0] ?? null
  ed.color = data.color
  ed.fitRequest++
  if (lost) ed.say('Часть слоёв не удалось восстановить')
}

async function start() {
  try {
    if (await lock()) {
      await connect()
      if (!ed.photos.length) await restore()
      ed.autosave = true
      watch()
    }
  } catch (e) { console.error(e) }
  ed.set({ ready: true })
}
start()
