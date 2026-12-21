

export function Slider(p: { label: string; value: number; min: number; max: number; unit?: string; onChange(v: number): void }) {
  return (
    <label className="slider">
      <span>{p.label}</span><b>{Math.round(p.value)}{p.unit}</b>
      <input type="range" aria-label={p.label} min={p.min} max={p.max} value={p.value} onChange={e => p.onChange(+e.target.value)} />
    </label>
  )
}
export function Color(p: { label: string; value: string; onChange(v: string): void }) {
  return (
    <label className="color">
      <span>{p.label}</span><code>{p.value}</code>
      <input type="color" value={p.value} onChange={e => p.onChange(e.target.value)} />
    </label>
  )
}
export const Check = (p: { label: string; value: boolean; onChange(v: boolean): void }) => (
  <label className="check"><input type="checkbox" checked={p.value} onChange={e => p.onChange(e.target.checked)} />{p.label}</label>
)
