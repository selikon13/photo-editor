import { useEffect, useState } from 'react'
import { Icon } from './components/Icon'
import { LayerList } from './components/LayerList'
import { LayerPanel } from './components/LayerPanel'
import { PhotoTabs } from './components/PhotoTabs'
import { ResizeDialog } from './components/ResizeDialog'
import { SaveDialog } from './components/SaveDialog'
import { Stage, view } from './components/Stage'
import { ToolPanel } from './components/ToolPanel'
import { ed, setTool, useEditor } from './lib/editor'
import { chooseFiles } from './lib/files'
import { isSafeToLeave } from './lib/session'
import { TOOLS } from './lib/tools'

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
      // Detect keys by position (code) so shortcuts work in the Russian layout too
      if (mod && e.code === 'KeyS') { e.preventDefault(); setSaving(true); return }
      if (typing) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
      if (mod) {
        if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? ed.redo() : ed.undo() }
        else if (e.code === 'KeyY') { e.preventDefault(); ed.redo() }
        else if (e.code === 'KeyD' && ed.sel) { e.preventDefault(); ed.duplicate(ed.sel) }
        else if ((e.code === 'KeyC' || e.code === 'KeyX') && ed.region) { e.preventDefault(); ed.tool === 'cutout' && e.code === 'KeyC' ? ed.cutout('clip') : ed.copy(e.code === 'KeyX') }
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
      if (e.key === 'Enter' && ed.tool === 'cutout' && ed.region && !(e.target as HTMLElement).matches('button')) { ed.cutout('layer'); return }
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
        // The system clipboard may hold a newer image from another app: recognize our own by its size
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
        <p><span className="wide">Перетащите сюда одно или несколько фото или выберите их на компьютере.</span><span className="narrow">Выберите одно или несколько фото.</span> Они остаются у вас и никуда не отправляются.</p>
        {!ed.autosave && <p>Здесь работа не восстановится после перезагрузки: скорее всего, редактор уже открыт в другой вкладке.</p>}
        <button className="primary big" onClick={() => chooseFiles(true)}>Открыть фото</button>
      </div>
      {toast}
    </main>
  )
  return (
    <div className="app" {...dnd}>
      <header>
        <button className="wide" onClick={() => chooseFiles(true)}>Открыть</button>
        <button className="compact" title="Добавить фото поверх" aria-label="Добавить фото поверх" onClick={() => chooseFiles(false)}><span className="wide">Добавить фото поверх</span><span className="narrow"><Icon n="addPhoto" /></span></button>
        <span className="gap" />
        <button className="icon" title="Отменить (⌘Z)" aria-label="Отменить" disabled={!ed.canUndo} onClick={() => ed.undo()}><Icon n="undo" /></button>
        <button className="icon" title="Повторить (⇧⌘Z)" aria-label="Повторить" disabled={!ed.canRedo} onClick={() => ed.redo()}><Icon n="redo" /></button>
        <span className="grow"><button className="compact" title="Изменить размер картинки" aria-label={`Изменить размер картинки, сейчас ${ed.doc!.w} × ${ed.doc!.h} px`} onClick={() => setResizing(true)}><span className="wide">Размер: {ed.doc!.w} × {ed.doc!.h} px</span><span className="narrow"><Icon n="resize" /></span></button></span>
        <button className="icon wide" aria-label="Уменьшить масштаб" title="Уменьшить" onClick={() => view.zoomBy(0.8)}><Icon n="minus" /></button>
        <button className="zoom" title="Показать целиком (⌘0)" onClick={() => view.fit()}>{Math.round(view.current.z * 100)}%</button>
        <button className="icon wide" aria-label="Увеличить масштаб" title="Увеличить" onClick={() => view.zoomBy(1.25)}><Icon n="plus" /></button>
        <span className="gap" />
        <button className="primary" onClick={() => setSaving(true)}>Сохранить</button>
      </header>
      <PhotoTabs />
      <nav aria-label="Инструменты">
        {TOOLS.map(t => <button key={t.id} title={`${t.name} (${t.key})`} aria-label={t.name} aria-pressed={ed.tool === t.id} onClick={() => setTool(t.id)}><Icon n={t.id} /><span>{t.name}</span><kbd>{t.key}</kbd></button>)}
      </nav>
      <div className={'work' + (drag ? ' drag' : '')}><Stage />{toast}</div>
      <aside data-panel={ed.panel ?? 'none'}>
        <ToolPanel />
        {ed.tool === 'select' && ed.selected && <LayerPanel l={ed.selected} />}
        <LayerList />
      </aside>
      <div className="panels narrow" role="group" aria-label="Панели">
        {([['tool', 'sliders', 'Настройки'], ['layers', 'layers', 'Слои']] as const).map(([id, icon, name]) =>
          <button key={id} aria-expanded={ed.panel === id} onClick={() => ed.set({ panel: ed.panel === id ? null : id })}><Icon n={icon} /><span>{name}</span></button>)}
      </div>
      {resizing && <ResizeDialog close={() => setResizing(false)} />}
      {saving && <SaveDialog close={() => setSaving(false)} />}
    </div>
  )
}
