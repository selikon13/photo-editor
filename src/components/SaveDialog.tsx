import { useEffect, useRef, useState } from 'react'
import { ed } from '../lib/editor'
import { exportDoc, Format } from '../lib/model'
import { Slider } from './Controls'
import { Thumb } from './Thumb'

export function SaveDialog({ close }: { close(): void }) {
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
