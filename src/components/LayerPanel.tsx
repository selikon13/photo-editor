import { useEffect, useRef } from 'react'
import { ed } from '../lib/editor'
import { isLine, Layer, TextLayer } from '../lib/model'
import { Check, Color, Slider } from './Controls'

const FONTS = [['Arial, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['Impact, sans-serif', 'Impact'], ['"Courier New", monospace', 'Courier New'], ['"Comic Sans MS", cursive', 'Comic Sans']]

function TextField({ l }: { l: TextLayer }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (ed.focusText) { ref.current?.focus(); ref.current?.select() } }, [ed.focusText])
  useEffect(() => () => { ed.focusText = 0 }, [])
  return <textarea ref={ref} aria-label="Текст" rows={3} value={l.text} onChange={e => ed.patchText(l.id, { text: e.target.value }, 'text')} />
}

export function LayerPanel({ l }: { l: Layer }) {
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
