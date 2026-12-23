import { ed, RegionShape, setTool } from '../lib/editor'
import { isBitmap } from '../lib/model'
import { HINTS, TOOLS, TOUCH_HINTS } from '../lib/tools'
import { isTouch } from '../lib/touch'
import { Check, Color, Slider } from './Controls'

const SWATCHES = ['#ffffff', '#000000', '#e5383b', '#f48c06', '#ffd60a', '#2b9348', '#1d7fd6', '#7b2cbf']
const REGIONS: [RegionShape, string, string][] = [['rect', 'Рамка', 'Прямоугольник'], ['ellipse', 'Овал', 'Круг или овал'], ['lasso', 'Лассо', 'Обвести от руки']]

export function ToolPanel() {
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
      <p className="hint">{(isTouch() && TOUCH_HINTS[t]) || HINTS[t]}</p>
    </section>
  )
}
