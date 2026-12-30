import { useEffect, useRef, useState } from 'react'
import { BAI } from '../constants/bailio-tokens'

/** Signature au doigt, au stylet ou à la souris. Rend une image PNG transparente. */
export function SignaturePad({ value, onChange, label = 'Signature' }: { value: string | null; onChange: (png: string | null) => void; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const own = useRef<string | null>(null)
  const [empty, setEmpty] = useState(!value)
  useEffect(() => {
    if (value === own.current) return
    const c = ref.current!
    const g = c.getContext('2d')!
    g.clearRect(0, 0, c.width, c.height)
    setEmpty(!value)
    if (!value) return
    const img = new Image()
    img.onload = () => g.drawImage(img, 0, 0, c.width, c.height)
    img.src = value
  }, [value])
  const at = (e: React.PointerEvent) => {
    const c = ref.current!
    const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height }
  }
  const end = () => {
    if (!last.current) return
    last.current = null
    own.current = ref.current!.toDataURL('image/png')
    onChange(own.current)
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <canvas
        ref={ref}
        width={720}
        height={240}
        role="img"
        aria-label={`${label} : ${empty ? 'à tracer ici' : 'tracée'}`}
        style={{ width: '100%', aspectRatio: '3 / 1', border: `1px dashed ${BAI.borderStrong}`, borderRadius: 11, background: BAI.surface, touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          last.current = at(e)
          setEmpty(false)
        }}
        onPointerMove={(e) => {
          if (!last.current) return
          const p = at(e)
          const g = ref.current!.getContext('2d')!
          Object.assign(g, { lineWidth: 4, lineCap: 'round', lineJoin: 'round', strokeStyle: BAI.ink })
          g.beginPath()
          g.moveTo(last.current.x, last.current.y)
          g.lineTo(p.x, p.y)
          g.stroke()
          last.current = p
        }}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small muted">Signez dans le cadre, au doigt ou à la souris.</span>
        {!empty ? (
          <button
            type="button"
            className="b b--ghost b--sm"
            onClick={() => {
              const c = ref.current!
              c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
              own.current = null
              setEmpty(true)
              onChange(null)
            }}
          >
            Effacer
          </button>
        ) : null}
      </div>
    </div>
  )
}
