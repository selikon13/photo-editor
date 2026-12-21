import { useEffect, useRef, useState } from 'react'
import { ed } from '../lib/editor'

const MAX_SIDE = 12000, MAX_AREA = 80e6
export function ResizeDialog({ close }: { close(): void }) {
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
