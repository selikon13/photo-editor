import { useEffect, useRef, useState } from 'react'
import { ed, isDirty, Photo, RegionShape, setTool, Tool, useEditor } from './editor'
import { Icon } from './icons'
import { ctxOf, drawLayers, exportDoc, Format, isBitmap, isLine, Layer, TextLayer } from './model'
import { isSafeToLeave } from './session'
import { Stage, view } from './Stage'

const TOOLS: { id: Tool; name: string; code: string; key: string }[] = [
  { id: 'select', name: 'Выбор и перемещение', code: 'KeyV', key: 'V' },
  { id: 'region', name: 'Выделение области', code: 'KeyM', key: 'M' },
  { id: 'brush', name: 'Кисть', code: 'KeyB', key: 'B' },
  { id: 'eraser', name: 'Ластик', code: 'KeyE', key: 'E' },
  { id: 'magic', name: 'Волшебный ластик', code: 'KeyW', key: 'W' },
  { id: 'fill', name: 'Заливка', code: 'KeyG', key: 'G' },
  { id: 'pick', name: 'Пипетка', code: 'KeyI', key: 'I' },
  { id: 'line', name: 'Линия', code: 'KeyL', key: 'L' },
  { id: 'arrow', name: 'Стрелка', code: 'KeyA', key: 'A' },
  { id: 'rect', name: 'Прямоугольник', code: 'KeyR', key: 'R' },
  { id: 'ellipse', name: 'Круг', code: 'KeyO', key: 'O' },
  { id: 'text', name: 'Текст', code: 'KeyT', key: 'T' },
  { id: 'crop', name: 'Обрезка', code: 'KeyC', key: 'C' },
]
const HINTS: Partial<Record<Tool, string>> = {
  select: 'Нажмите на элемент, чтобы двигать его. Углы меняют размер, круглая ручка поворачивает.',
  region: 'Обведите нужный участок, скопируйте или вырежьте его. Потом откройте другое фото вверху и нажмите «Вставить». С Shift выйдет ровный круг или квадрат. Текст и фигуры при вырезании остаются на месте.',
  magic: 'Нажмите на фон, и он станет прозрачным. Стёрлось лишнее — отмените и уменьшите чувствительность.',
  brush: 'Alt + клик берёт цвет с фото.',
  eraser: 'Стирает только нарисованное кистью и заливкой. Само фото не трогает.',
  fill: 'Закрасилось мало — увеличьте чувствительность, слишком много — уменьшите.',
  pick: 'Нажмите на фото, чтобы взять цвет. Сразу включится кисть с этим цветом.',
  line: 'Потяните по фото. Shift держит угол ровным.',
  arrow: 'Потяните от начала к острию.',
  rect: 'Потяните по фото. С Shift получится квадрат.',
  ellipse: 'Потяните по фото. С Shift получится ровный круг.',
  text: 'Нажмите туда, где должен быть текст.',
  crop: 'Потяните рамку, затем нажмите «Обрезать».',
}
const SWATCHES = ['#ffffff', '#000000', '#e5383b', '#f48c06', '#ffd60a', '#2b9348', '#1d7fd6', '#7b2cbf']
const REGIONS: [RegionShape, string, string][] = [['rect', 'Рамка', 'Прямоугольник'], ['ellipse', 'Овал', 'Круг или овал'], ['lasso', 'Лассо', 'Обвести от руки']]
const FONTS = [['Arial, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['Impact, sans-serif', 'Impact'], ['"Courier New", monospace', 'Courier New'], ['"Comic Sans MS", cursive', 'Comic Sans']]

function chooseFiles(separate: boolean) {
  const i = document.createElement('input')
  i.type = 'file'; i.accept = 'image/*,.heic,.heif'; i.multiple = true
  i.onchange = () => ed.openFiles([...i.files!], separate)
  i.click()
}

function Slider(p: { label: string; value: number; min: number; max: number; unit?: string; onChange(v: number): void }) {
  return (
    <label className="slider">
      <span>{p.label}</span><b>{Math.round(p.value)}{p.unit}</b>
      <input type="range" aria-label={p.label} min={p.min} max={p.max} value={p.value} onChange={e => p.onChange(+e.target.value)} />
    </label>
  )
}
function Color(p: { label: string; value: string; onChange(v: string): void }) {
  return (
    <label className="color">
      <span>{p.label}</span><code>{p.value}</code>
      <input type="color" value={p.value} onChange={e => p.onChange(e.target.value)} />
    </label>
  )
}
const Check = (p: { label: string; value: boolean; onChange(v: boolean): void }) => (
  <label className="check"><input type="checkbox" checked={p.value} onChange={e => p.onChange(e.target.checked)} />{p.label}</label>
)

function ToolPanel() {
  const t = ed.tool, s = ed.selected
  const shape = t === 'line' || t === 'arrow' || t === 'rect' || t === 'ellipse'
  return (
    <section>
      <h2>{TOOLS.find(x => x.id === t)!.name}</h2>
      {(t === 'brush' || t === 'fill' || t === 'pick' || t === 'text' || shape) && <>
        <Color label="Цвет" value={ed.color} onChange={color => ed.set({ color })} />
        <div className="swatches">
          {SWATCHES.map(c => <button key={c} style={{ background: c }} aria-label={`Цвет ${c}`} aria-pressed={c === ed.color} onClick={() => ed.set({ color: c })} />)}
        </div>
      </>}
      {t === 'brush' && <Slider label="Толщина" value={ed.brushSize} min={1} max={300} unit=" px" onChange={brushSize => ed.set({ brushSize })} />}
      {t === 'eraser' && <Slider label="Толщина" value={ed.eraserSize} min={1} max={300} unit=" px" onChange={eraserSize => ed.set({ eraserSize })} />}
      {t === 'fill' && <Slider label="Чувствительность" value={ed.tolerance} min={0} max={100} unit="%" onChange={tolerance => ed.set({ tolerance })} />}
      {shape && <Slider label="Толщина линии" value={ed.strokeWidth} min={1} max={100} unit=" px" onChange={strokeWidth => ed.set({ strokeWidth })} />}
      {(t === 'rect' || t === 'ellipse') && <Check label="Закрасить внутри" value={ed.shapeFill} onChange={shapeFill => ed.set({ shapeFill })} />}
      {t === 'magic' && <>
        <Slider label="Чувствительность" value={ed.magicTolerance} min={0} max={100} unit="%" onChange={magicTolerance => ed.set({ magicTolerance })} />
        <Check label="Только сплошной участок" value={ed.magicContiguous} onChange={magicContiguous => ed.set({ magicContiguous })} />
      </>}
      {t === 'region' && <>
        <div className="row" role="group" aria-label="Способ выделения">
          {REGIONS.map(([v, n, about]) => <button key={v} title={about} aria-pressed={ed.regionShape === v} onClick={() => ed.set({ regionShape: v, region: null })}>{n}</button>)}
        </div>
        {s && isBitmap(s) && <Check label={`Только слой «${s.name}»`} value={ed.layerOnly} onChange={layerOnly => ed.set({ layerOnly })} />}
        <div className="pair">
          <button title="⌘C" disabled={!ed.region} onClick={() => ed.copy()}>Копировать</button>
          <button title="⌘X" disabled={!ed.region} onClick={() => ed.copy(true)}>Вырезать</button>
          <button title="⌘V" disabled={!ed.clip} onClick={() => ed.paste()}>Вставить</button>
          <button title="Delete" disabled={!ed.region} onClick={() => ed.eraseSelection()}>Удалить</button>
        </div>
        <Slider label="Сила размытия" value={ed.hideStrength} min={1} max={100} unit="%" onChange={hideStrength => ed.set({ hideStrength })} />
        <div className="pair">
          <button disabled={!ed.region} onClick={() => ed.hide('blur')}>Размыть</button>
          <button disabled={!ed.region} onClick={() => ed.hide('pixel')}>В пиксели</button>
        </div>
      </>}
      {t === 'crop' && ed.crop && <>
        <p className="size">{Math.round(ed.crop.w)} × {Math.round(ed.crop.h)} px</p>
        {s && isBitmap(s) && <Check label={`Только слой «${s.name}»`} value={ed.layerOnly} onChange={layerOnly => ed.set({ layerOnly })} />}
        <div className="row"><button className="primary" onClick={() => ed.applyCrop()}>Обрезать</button><button onClick={() => setTool('select')}>Отмена</button></div>
      </>}
      <p className="hint">{HINTS[t]}</p>
    </section>
  )
}

function TextField({ l }: { l: TextLayer }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (ed.focusText) { ref.current?.focus(); ref.current?.select() } }, [ed.focusText])
  useEffect(() => () => { ed.focusText = 0 }, [])
  return <textarea ref={ref} aria-label="Текст" rows={3} value={l.text} onChange={e => ed.patchText(l.id, { text: e.target.value }, 'text')} />
}

function LayerPanel({ l }: { l: Layer }) {
  return (
    <section>
      <h2>Слой «{l.name}»</h2>
      {l.locked ? <p className="hint">Слой закреплён. Нажмите на замок в списке, чтобы его двигать.</p> : <>
        {l.type === 'text' && <>
          <TextField key={l.id} l={l} />
          <Color label="Цвет" value={l.color} onChange={color => ed.patchText(l.id, { color }, 'color')} />
          <Slider label="Размер" value={l.fontSize} min={8} max={Math.max(400, Math.ceil(l.fontSize))} unit=" px" onChange={fontSize => ed.patchText(l.id, { fontSize }, 'fs')} />
          <div className="row">
            <select aria-label="Шрифт" value={l.font} onChange={e => ed.patchText(l.id, { font: e.target.value })}>
              {FONTS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
            <Check label="Жирный" value={l.bold} onChange={bold => ed.patchText(l.id, { bold })} />
          </div>
        </>}
        {l.type === 'shape' && <>
          <Color label={isLine(l) ? 'Цвет' : 'Контур'} value={l.stroke} onChange={stroke => ed.patch(l.id, { stroke }, 'stroke')} />
          <Slider label="Толщина линии" value={l.strokeWidth} min={isLine(l) ? 1 : 0} max={100} unit=" px"
            onChange={v => ed.patch(l.id, isLine(l) ? { strokeWidth: v, h: v } : { strokeWidth: v }, 'sw')} />
          {!isLine(l) && <Check label="Закрасить внутри" value={!!l.fill} onChange={v => ed.patch(l.id, { fill: v ? l.stroke : null })} />}
          {l.fill && <Color label="Заливка" value={l.fill} onChange={fill => ed.patch(l.id, { fill }, 'fill')} />}
        </>}
        <Slider label="Непрозрачность" value={l.opacity * 100} min={0} max={100} unit="%" onChange={v => ed.patch(l.id, { opacity: v / 100 }, 'op')} />
      </>}
    </section>
  )
}

function LayerList() {
  const d = ed.doc!, s = ed.selected, i = s ? d.layers.indexOf(s) : -1
  const act = (icon: string, title: string, on: boolean, f: () => void) =>
    <button className="icon" title={title} aria-label={title} disabled={!on} onClick={f}><Icon n={icon} /></button>
  return (
    <section className="layers">
      <h2>Слои</h2>
      <ul>
        {d.layers.toReversed().map(l => (
          <li key={l.id} className={l.id === ed.sel ? 'on' : ''}>
            <button className="icon" aria-label={l.visible ? 'Скрыть слой' : 'Показать слой'} title={l.visible ? 'Скрыть' : 'Показать'} onClick={() => ed.patch(l.id, { visible: !l.visible })}><Icon n={l.visible ? 'eye' : 'eyeOff'} /></button>
            <button className="name" aria-pressed={l.id === ed.sel} onClick={() => ed.set({ sel: l.id })}>{l.type === 'text' ? l.text.trim() || 'Пустой текст' : l.name}</button>
            <button className={'icon' + (l.locked ? '' : ' dim')} aria-label={l.locked ? 'Открепить слой' : 'Закрепить слой'} title={l.locked ? 'Открепить' : 'Закрепить'} onClick={() => ed.patch(l.id, { locked: !l.locked })}><Icon n={l.locked ? 'lock' : 'unlock'} /></button>
          </li>
        ))}
      </ul>
      <div className="actions">
        {act('up', 'Поднять выше', !!s && i < d.layers.length - 1, () => ed.move(s!.id, 1))}
        {act('down', 'Опустить ниже', i > 0, () => ed.move(s!.id, -1))}
        {act('copy', 'Дублировать', !!s, () => ed.duplicate(s!.id))}
        {act('merge', 'Слить с нижним слоем', i > 0, () => ed.mergeDown(s!.id))}
        {act('trash', 'Удалить слой', !!s && !s.locked, () => ed.remove(s!.id))}
      </div>
      <button disabled={d.layers.length < 2} onClick={() => ed.mergeAll()}>Слить всё в одну картинку</button>
    </section>
  )
}

function Thumb({ p }: { p: Photo }) {
  const ref = useRef<HTMLCanvasElement>(null), busy = p === ed.photo && ed.busy
  useEffect(() => {
    if (busy) return
    const t = setTimeout(() => {
      const c = ref.current
      if (!c) return
      const { w, h, layers } = p.doc, k = Math.min(72 / w, 56 / h)
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
      const ctx = ctxOf(c)
      ctx.scale(k, k)
      drawLayers(ctx, layers)
    }, 120)
    return () => clearTimeout(t)
  }, [p.doc, busy])
  return <span className="thumb"><canvas ref={ref} aria-hidden="true" /></span>
}

function PhotoTabs() {
  const [editing, setEditing] = useState<string | null>(null)
  const close = (p: Photo) => {
    if (!isDirty(p) || confirm(`Закрыть «${p.name}»? Несохранённые изменения пропадут.`)) ed.close(p.id)
  }
  return (
    <div className="photos" role="group" aria-label="Открытые фото">
      {ed.photos.map((p, i) => (
        <div key={p.id} className={'photo' + (p === ed.photo ? ' on' : '')}>
          {editing === p.id
            ? <input autoFocus aria-label="Название фото" defaultValue={p.name} onFocus={e => e.target.select()}
                onBlur={e => { ed.rename(p.id, e.target.value); setEditing(null) }}
                onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.value = p.name; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
            : <button className="name" aria-pressed={p === ed.photo} title={p.name + (isDirty(p) ? ' (есть несохранённые изменения)' : '')} onClick={() => ed.open(p.id)} onDoubleClick={() => setEditing(p.id)}>
                <Thumb p={p} /><b>{i + 1}</b><span className="label">{p.name}</span>{isDirty(p) && <i aria-label="Не сохранено" />}
              </button>}
          {p === ed.photo && editing !== p.id && <button className="icon" title="Переименовать" aria-label={`Переименовать «${p.name}»`} onClick={() => setEditing(p.id)}><Icon n="edit" /></button>}
          <button className="icon" title="Закрыть" aria-label={`Закрыть «${p.name}»`} onClick={() => close(p)}><Icon n="close" /></button>
        </div>
      ))}
      <button className="icon" title="Открыть ещё фото" aria-label="Открыть ещё фото" onClick={() => chooseFiles(true)}><Icon n="plus" /></button>
      <button className="closeAll" title="Закрыть все фото и начать заново" onClick={() => {
        if (!ed.dirty || confirm('Закрыть все фото? Изменения, не сохранённые в файл, пропадут.')) ed.closeAll()
      }}>Закрыть всё</button>
    </div>
  )
}

function SaveDialog({ close }: { close(): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [photo, setPhoto] = useState(ed.photo!)
  const [name, setName] = useState(photo.name)
  const [format, setFormat] = useState<Format>('png')
  const [q, setQ] = useState(92)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  const save = async () => {
    const doc = photo.doc
    setBusy(true); setErr('')
    try {
      const blob = await exportDoc(doc, format, q / 100)
      const a = document.createElement('a'), url = URL.createObjectURL(blob)
      a.href = url; a.download = `${name.trim() || 'photo'}.${format === 'jpeg' ? 'jpg' : format}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      ed.rename(photo.id, name)
      ed.markSaved(photo, doc)
      ed.say(`Сохранено: ${a.download}, ${blob.size > 1e6 ? (blob.size / 1e6).toFixed(1) + ' МБ' : Math.ceil(blob.size / 1e3) + ' КБ'}`)
      close()
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <dialog ref={ref} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); save() }}>
        <h1>Сохранить картинку</h1>
        {ed.photos.length > 1 && <fieldset>
          <legend>Какое фото</legend>
          <div className="choose">
            {ed.photos.map((p, i) => (
              <label key={p.id}><input type="radio" name="p" checked={p === photo} onChange={() => { setPhoto(p); setName(p.name) }} /><Thumb p={p} /><b>{i + 1}</b><span className="label">{p.name}</span></label>
            ))}
          </div>
        </fieldset>}
        <label className="field">Имя файла<input value={name} onChange={e => setName(e.target.value)} /></label>
        <fieldset>
          <legend>Формат</legend>
          {([['png', 'PNG', 'Без потерь, с прозрачностью'], ['jpeg', 'JPG', 'Меньше файл, фон станет белым'], ['webp', 'WebP', 'Самый маленький файл']] as const).map(([v, n, about]) => (
            <label key={v} className="format"><input type="radio" name="f" checked={format === v} onChange={() => setFormat(v)} /><b>{n}</b><span>{about}</span></label>
          ))}
        </fieldset>
        {format !== 'png' && <Slider label="Качество" value={q} min={10} max={100} unit="%" onChange={setQ} />}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить'}</button><button type="button" onClick={close}>Отмена</button></div>
      </form>
    </dialog>
  )
}

const MAX_SIDE = 12000, MAX_AREA = 80e6
function ResizeDialog({ close }: { close(): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { w: w0, h: h0 } = ed.doc!
  const [size, setSize] = useState({ w: String(w0), h: String(h0) })
  useEffect(() => { ref.current!.showModal() }, [])
  const byW = (s: string) => setSize({ w: s, h: +s > 0 ? String(Math.max(1, Math.round((+s * h0) / w0))) : '' })
  const byH = (s: string) => setSize({ h: s, w: +s > 0 ? String(Math.max(1, Math.round((+s * w0) / h0))) : '' })
  const w = Math.round(+size.w), h = Math.round(+size.h)
  const big = w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_AREA
  return (
    <dialog ref={ref} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); if (w > 0 && h > 0 && !big) { ed.resize(w); close() } }}>
        <h1>Размер картинки</h1>
        <div className="row">
          <label className="field">Ширина, px<input type="number" min={1} value={size.w} onChange={e => byW(e.target.value)} /></label>
          <label className="field">Высота, px<input type="number" min={1} value={size.h} onChange={e => byH(e.target.value)} /></label>
        </div>
        <div className="row">
          {[25, 50, 200].map(k => <button key={k} type="button" onClick={() => byW(String(Math.max(1, Math.round((w0 * k) / 100))))}>{k}%</button>)}
        </div>
        <p className="hint">Пропорции сохраняются, все слои меняются вместе с картинкой.</p>
        {big && <p className="error" role="alert">Слишком большой размер: сторона до {MAX_SIDE} px, всего до 80 мегапикселей.</p>}
        <div className="row"><button className="primary" disabled={!(w > 0 && h > 0) || big}>Изменить</button><button type="button" onClick={close}>Отмена</button></div>
      </form>
    </dialog>
  )
}

export function App() {
  useEditor()
  const [saving, setSaving] = useState(false)
  const [resizing, setResizing] = useState(false)
  const [drag, setDrag] = useState(false)
  const has = !!ed.doc

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches?.('textarea,select,input:not([type=range]):not([type=checkbox])')
      if (!ed.doc || document.querySelector('dialog[open]')) return
      const mod = e.metaKey || e.ctrlKey
      // Клавиши определяем по положению (code), чтобы работала и русская раскладка
      if (mod && e.code === 'KeyS') { e.preventDefault(); setSaving(true); return }
      if (typing) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
      if (mod) {
        if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? ed.redo() : ed.undo() }
        else if (e.code === 'KeyY') { e.preventDefault(); ed.redo() }
        else if (e.code === 'KeyD' && ed.sel) { e.preventDefault(); ed.duplicate(ed.sel) }
        else if ((e.code === 'KeyC' || e.code === 'KeyX') && ed.region) { e.preventDefault(); ed.copy(e.code === 'KeyX') }
        else if (e.code === 'KeyA') {
          e.preventDefault()
          const { w, h } = ed.doc
          if (ed.tool !== 'region') setTool('region')
          ed.set({ region: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] })
        }
        else if (e.code === 'Digit0') { e.preventDefault(); view.fit() }
        else if (e.code === 'Equal' || e.code === 'Minus') { e.preventDefault(); view.zoomBy(e.code === 'Equal' ? 1.25 : 0.8) }
        return
      }
      if (ed.busy) return
      const s = ed.selected
      if (e.key === 'Escape') { if (ed.tool === 'crop') setTool('select'); else if (ed.region) ed.set({ region: null }); else ed.set({ sel: null }); return }
      if (e.key === 'Enter' && ed.tool === 'crop' && !(e.target as HTMLElement).matches('button')) { ed.applyCrop(); return }
      if ((e.key === 'Delete' || e.key === 'Backspace') && ed.tool === 'region') { ed.eraseSelection(); return }
      if ((e.key === 'Delete' || e.key === 'Backspace') && s) { s.locked ? ed.say('Слой закреплён. Сначала открепите его') : ed.remove(s.id); return }
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        const k = ed.tool === 'eraser' ? 'eraserSize' : 'brushSize', up = e.code === 'BracketRight', v = ed[k]
        ed.set({ [k]: Math.min(300, Math.max(1, up ? Math.max(v + 1, Math.round(v * 1.15)) : Math.min(v - 1, Math.round(v / 1.15)))) }); return
      }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const a = arrows[e.key]
      if (a && s && !s.locked && ed.tool === 'select' && !(e.target as HTMLElement).matches('input')) {
        e.preventDefault()
        const k = e.shiftKey ? 10 : 1
        ed.patch(s.id, { x: s.x + a[0] * k, y: s.y + a[1] * k }, 'nudge'); return
      }
      const n = /^Digit([1-9])$/.exec(e.code)
      if (n && !e.altKey && !e.shiftKey) { const p = ed.photos[+n[1] - 1]; if (p) ed.open(p.id); return }
      const t = TOOLS.find(x => x.code === e.code)
      if (t && !e.altKey) setTool(t.id)
    }
    const paste = async (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).matches?.('textarea,input:not([type=range]):not([type=checkbox])')) return
      const files = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'))
      if (document.querySelector('dialog[open]') || (!files.length && !ed.clip)) return
      e.preventDefault()
      const c = ed.clip
      if (c && ed.doc) {
        // В системном буфере может лежать более свежая картинка из другой программы: узнаём свою по размеру
        const bmp = files.length && ed.clipShared ? await createImageBitmap(files[0]).catch(() => null) : null
        const own = !bmp || (bmp.width === c.src.width && bmp.height === c.src.height)
        bmp?.close()
        if (own) { ed.paste(); return }
      }
      ed.openFiles(files, false)
    }
    const leave = (e: BeforeUnloadEvent) => { if (!isSafeToLeave()) e.preventDefault() }
    window.addEventListener('keydown', key); window.addEventListener('paste', paste); window.addEventListener('beforeunload', leave)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('paste', paste); window.removeEventListener('beforeunload', leave) }
  }, [])

  const dnd = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (!drag) setDrag(true) },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false) },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setDrag(false); ed.openFiles([...e.dataTransfer.files], false) },
  }
  const toast = ed.toast && <div className="toast" role="status">{ed.toast}</div>

  if (!has && !ed.ready) return <main className="start" aria-busy="true" />
  if (!has) return (
    <main className={'start' + (drag ? ' drag' : '')} {...dnd}>
      <div>
        <h1>Фоторедактор</h1>
        <p>Перетащите сюда одно или несколько фото или выберите их на компьютере. Они остаются у вас и никуда не отправляются.</p>
        {!ed.autosave && <p>Здесь работа не восстановится после перезагрузки: скорее всего, редактор уже открыт в другой вкладке.</p>}
        <button className="primary big" onClick={() => chooseFiles(true)}>Открыть фото</button>
      </div>
      {toast}
    </main>
  )
  return (
    <div className="app" {...dnd}>
      <header>
        <button onClick={() => chooseFiles(true)}>Открыть</button>
        <button onClick={() => chooseFiles(false)}>Добавить фото поверх</button>
        <span className="gap" />
        <button className="icon" title="Отменить (⌘Z)" aria-label="Отменить" disabled={!ed.canUndo} onClick={() => ed.undo()}><Icon n="undo" /></button>
        <button className="icon" title="Повторить (⇧⌘Z)" aria-label="Повторить" disabled={!ed.canRedo} onClick={() => ed.redo()}><Icon n="redo" /></button>
        <span className="grow"><button title="Изменить размер картинки" onClick={() => setResizing(true)}>Размер: {ed.doc!.w} × {ed.doc!.h} px</button></span>
        <button className="icon" aria-label="Уменьшить масштаб" title="Уменьшить" onClick={() => view.zoomBy(0.8)}><Icon n="minus" /></button>
        <button className="zoom" title="Показать целиком (⌘0)" onClick={() => view.fit()}>{Math.round(view.current.z * 100)}%</button>
        <button className="icon" aria-label="Увеличить масштаб" title="Увеличить" onClick={() => view.zoomBy(1.25)}><Icon n="plus" /></button>
        <span className="gap" />
        <button className="primary" onClick={() => setSaving(true)}>Сохранить</button>
      </header>
      <PhotoTabs />
      <nav aria-label="Инструменты">
        {TOOLS.map(t => <button key={t.id} title={`${t.name} (${t.key})`} aria-label={t.name} aria-pressed={ed.tool === t.id} onClick={() => setTool(t.id)}><Icon n={t.id} /><span>{t.name}</span><kbd>{t.key}</kbd></button>)}
      </nav>
      <div className={'work' + (drag ? ' drag' : '')}><Stage />{toast}</div>
      <aside>
        <ToolPanel />
        {ed.tool === 'select' && ed.selected && <LayerPanel l={ed.selected} />}
        <LayerList />
      </aside>
      {resizing && <ResizeDialog close={() => setResizing(false)} />}
      {saving && <SaveDialog close={() => setSaving(false)} />}
    </div>
  )
}
