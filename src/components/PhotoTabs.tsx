import { useState } from 'react'
import { ed, isDirty, Photo } from '../lib/editor'
import { chooseFiles } from '../lib/files'
import { Icon } from './Icon'
import { Thumb } from './Thumb'

export function PhotoTabs() {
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
