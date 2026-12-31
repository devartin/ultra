import React, { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { IconBtn } from './shared'

export default function Paint({ src, ref, onChange, close }) {
  const image = useRef(null),
    canvas = useRef(null),
    ring = useRef(null)
  const strokes = useRef([])
  const [size, setSize] = useState(56),
    [count, setCount] = useState(0),
    [box, setBox] = useState(null)
  const measure = () => {
    const img = image.current
    if (!img?.naturalWidth) return
    const scale = Math.min(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight)
    setBox({
      scale,
      width: img.naturalWidth,
      height: img.naturalHeight,
      left: img.offsetLeft,
      top: img.offsetTop,
    })
  }
  useEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(image.current)
    return () => observer.disconnect()
  }, [])
  const trace = (g, stroke) => {
    g.lineWidth = stroke.size
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(...stroke.points[0])
    for (const point of stroke.points) g.lineTo(...point)
    g.lineTo(stroke.points.at(-1)[0] + 0.01, stroke.points.at(-1)[1])
    g.stroke()
  }
  const draw = () => {
    const c = canvas.current
    if (!c) return
    const g = c.getContext('2d')
    g.clearRect(0, 0, c.width, c.height)
    g.strokeStyle = '#ff9d42'
    for (const stroke of strokes.current) trace(g, stroke)
  }
  useEffect(draw, [box])
  const changed = () => {
    setCount(strokes.current.length)
    onChange(strokes.current.length)
    draw()
  }
  const at = (e) => {
    const area = canvas.current.getBoundingClientRect()
    return [
      ((e.clientX - area.left) / area.width) * box.width,
      ((e.clientY - area.top) / area.height) * box.height,
    ]
  }
  useImperativeHandle(ref, () => ({
    async read() {
      const c = new OffscreenCanvas(box.width, box.height),
        g = c.getContext('2d')
      g.fillStyle = '#000'
      g.fillRect(0, 0, c.width, c.height)
      g.strokeStyle = '#fff'
      for (const stroke of strokes.current) trace(g, stroke)
      const mask = await c.convertToBlob({ type: 'image/png' })
      const source = await (await fetch(src)).blob()
      return {
        width: box.width,
        height: box.height,
        mask: { name: 'mask.png', data: new Uint8Array(await mask.arrayBuffer()) },
        input: { name: 'source.png', data: new Uint8Array(await source.arrayBuffer()) },
      }
    },
  }))
  return (
    <div className="paint">
      <div className="easel">
        <img ref={image} src={src} alt="" onLoad={measure} draggable="false" />
        {box && (
          <canvas
            ref={canvas}
            width={box.width}
            height={box.height}
            aria-label="Paint over the part to change"
            style={{
              width: box.width * box.scale,
              height: box.height * box.scale,
              left: box.left,
              top: box.top,
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              strokes.current.push({ size: size / box.scale, points: [at(e)] })
              changed()
            }}
            onPointerMove={(e) => {
              const area = canvas.current.getBoundingClientRect()
              Object.assign(ring.current.style, {
                opacity: 1,
                translate: `${e.clientX - area.left + box.left - size / 2}px ${e.clientY - area.top + box.top - size / 2}px`,
              })
              if (!e.buttons) return
              strokes.current.at(-1)?.points.push(at(e))
              draw()
            }}
            onPointerLeave={() => (ring.current.style.opacity = 0)}
          />
        )}
        <i className="ring" ref={ring} style={{ width: size, height: size }} />
      </div>
      <div className="row">
        <b>Paint over what should change</b>
        <label className="row push">
          Brush
          <input type="range" min="16" max="140" value={size} onChange={(e) => setSize(+e.target.value)} />
        </label>
        <IconBtn
          label="Undo last stroke"
          disabled={!count}
          onClick={() => {
            strokes.current.pop()
            changed()
          }}
        >
          <Undo2 />
        </IconBtn>
        <button className="btn" onClick={close}>
          Cancel
        </button>
      </div>
    </div>
  )
}
