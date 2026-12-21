import { ed } from '../lib/editor'
import { Icon } from './Icon'

export function LayerList() {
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
