import { useEffect, useRef } from 'react'
import { ed, Photo } from '../lib/editor'
import { ctxOf, drawLayers } from '../lib/model'

/** Small preview of a photo with all its layers */
export function Thumb({ p }: { p: Photo }) {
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
