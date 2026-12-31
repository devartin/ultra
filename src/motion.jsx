import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Pause, Play } from 'lucide-react'
import { keepDrawing } from './shared'

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function morph(update) {
  if (!document.startViewTransition || document.hidden || reduced()) return update()
  const change = document.startViewTransition(() => flushSync(update))

  for (const step of [change.ready, change.finished, change.updateCallbackDone]) step.catch(() => {})
}

export function Glider({ target, watch }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current,
      box = el.parentElement
    const place = () => {
      const item = box.querySelector(target)
      el.style.opacity = item ? 1 : 0
      if (!item) return
      const a = item.getBoundingClientRect(),
        b = box.getBoundingClientRect()
      Object.assign(el.style, {
        translate: a.left - b.left + 'px ' + (a.top - b.top) + 'px',
        width: a.width + 'px',
        height: a.height + 'px',
        background: item.closest('[data-gel]') && box.tagName === 'ASIDE' ? 'var(--gel)' : '',
      })
      const gel = box.tagName === 'ASIDE' && item.closest('[data-gel]')?.dataset.gel
      if (gel) el.dataset.gel = gel
      else delete el.dataset.gel
    }
    place()
    const frame = requestAnimationFrame(() => el.classList.add('ready'))
    const observer = new ResizeObserver(place)
    observer.observe(box)
    box.addEventListener('animationend', place)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      box.removeEventListener('animationend', place)
    }
  }, [target, watch])
  return <b className="glider" ref={ref} aria-hidden="true" />
}

export const Wave = memo(({ text }) => (
  <span className="wave" role="status" aria-label={text}>
    {[...text].map((letter, i) => (
      <span key={i} aria-hidden="true" style={{ '--i': i }}>
        {letter === ' ' ? '\u00a0' : letter}
      </span>
    ))}
  </span>
))

function useTween(value) {
  const [shown, set] = useState(value)
  const at = useRef(value)
  useEffect(() => {
    if (reduced()) return set(value)
    let frame
    const step = () => {
      at.current += (value - at.current) * 0.12
      if (Math.abs(value - at.current) < 0.002) at.current = value
      set(at.current)
      if (at.current !== value) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

export function Percent({ value }) {
  const shown = useTween(value)
  return (
    <strong className="percent" style={{ fontStretch: 75 + shown * 50 + '%' }}>
      {Math.floor(shown * 100)}%
    </strong>
  )
}

export function blocks(text) {
  const out = []
  let part = [],
    fence = false,
    gap = false
  for (const line of text.split('\n')) {
    if (gap && line.trim()) {
      if (!/^\s/.test(line)) {
        out.push(part.join('\n'))
        part = []
      }
      gap = false
    }
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    if (!fence && !line.trim() && part.length) gap = true
    part.push(line)
  }
  if (part.join('').trim()) out.push(part.join('\n'))
  return out
}

export function rehypeWords() {
  const walk = (node) => {
    if (['pre', 'code'].includes(node.tagName)) return
    node.children = node.children?.flatMap((child) => {
      if (child.type !== 'text') {
        walk(child)
        return [child]
      }
      return child.value
        .split(/(\s+)/)
        .filter(Boolean)
        .map((value) =>
          value.trim()
            ? {
                type: 'element',
                tagName: 'span',
                properties: { className: ['w'] },
                children: [{ type: 'text', value }],
              }
            : { type: 'text', value },
        )
    })
  }
  return walk
}

export function useFlow(text, live) {
  const [shown, set] = useState(text.length)
  const goal = useRef(text)
  goal.current = text
  const at = useRef(text.length)
  const [settled, settle] = useState(!live)
  const flowing = live || shown < text.length
  useEffect(() => {
    if (!flowing) {
      const timer = setTimeout(() => settle(true), 700)
      return () => clearTimeout(timer)
    }
    let frame,
      last = performance.now()
    const step = (now) => {
      frame = requestAnimationFrame(step)
      const passed = now - last
      if (passed < 30) return
      last = now
      const behind = goal.current.length - at.current
      if (behind <= 0) return
      at.current = Math.min(goal.current.length, at.current + Math.max(1.2, (behind * passed) / 260))
      set(Math.floor(at.current))
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [flowing])
  if (settled || reduced()) return { text, settled: settled || !live }

  const word = text.slice(0, shown).search(/\s\S*$/) + 1
  const cut = shown >= text.length && !live ? text.length : shown - word > 40 ? shown : word

  return { text: text.slice(0, cut), settled: false, flowing }
}

export function useFollow() {
  const view = useRef(null),
    log = useRef(null),
    stick = useRef(true)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const el = view.current
    let frame,
      top = el.scrollTop
    const glide = () => {
      cancelAnimationFrame(frame)
      if (!stick.current) return
      const left = el.scrollHeight - el.clientHeight - el.scrollTop
      if (left < 1) return
      el.scrollTop += reduced() || left > el.clientHeight * 1.5 ? left : Math.max(1, left * 0.18)
      frame = requestAnimationFrame(glide)
    }
    const track = () => {
      if (el.scrollTop < top - 2) stick.current = false
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 24) stick.current = true
      top = el.scrollTop
      setAway(!stick.current && el.scrollHeight - el.scrollTop - el.clientHeight > 160)
    }
    el.scrollTop = el.scrollHeight
    const observer = new ResizeObserver(glide)
    observer.observe(log.current)
    el.addEventListener('scroll', track, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      el.removeEventListener('scroll', track)
    }
  }, [])
  const latest = () => {
    stick.current = true
    view.current.scrollTo({ top: view.current.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' })
  }
  return { view, log, stick, away, latest }
}

const light = {
  image: [255, 157, 66],
  video: [255, 138, 184],
  '3d': [98, 207, 140],
  voice: [255, 213, 61],
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const hash = (x, y, z) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function paintBlocks(g, c, t, p, color) {
  const levels = [4, 7, 12, 20, 34, 64]
  const w = 64,
    h = Math.max(8, Math.round((64 * c.dataset.h) / c.dataset.w))
  if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h })
  const data = g.createImageData(w, h)
  const depth = Math.min(levels.length - 1.001, 0.4 + p * (levels.length - 1))
  const k = Math.floor(depth),
    blend = (depth - k) ** 2
  const dark = mix(color, [38, 38, 40], 0.78),
    white = mix(color, [255, 255, 255], 0.86)
  const field = (x, y) => {
    const spot = (cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / r)
    return (
      0.95 * spot(0.5 + 0.34 * Math.sin(t * 0.43), 0.5 + 0.3 * Math.cos(t * 0.37), 0.09) +
      0.6 * spot(0.5 + 0.42 * Math.cos(t * 0.29 + 2), 0.5 + 0.36 * Math.sin(t * 0.51 + 1), 0.05) +
      0.13 * Math.sin(x * 7 + t * 0.8) * Math.cos(y * 6 - t * 0.6) +
      0.16
    )
  }
  const grid = (n) => {
    const cell = w / n,
      seen = new Map()
    return (x, y) => {
      const cx = Math.floor(x / cell),
        cy = Math.floor(y / cell),
        id = cx * 999 + cy
      if (!seen.has(id)) {
        const beat = t * 1.6 + hash(cx, cy, 1)
        const grain =
          hash(cx, cy, Math.floor(beat)) * (1 - (beat % 1)) + hash(cx, cy, Math.floor(beat) + 1) * (beat % 1)
        seen.set(
          id,
          field(((cx + 0.5) * cell) / w, ((cy + 0.5) * cell) / h) + (grain - 0.5) * 0.5 * (1 - p * 0.8),
        )
      }
      return seen.get(id)
    }
  }
  const coarse = grid(levels[k]),
    fine = grid(levels[k + 1])
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = Math.max(0, Math.min(1, coarse(x, y) * (1 - blend) + fine(x, y) * blend))
      const rgb = v < 0.6 ? mix(dark, color, v / 0.6) : mix(color, white, (v - 0.6) / 0.4)
      data.data.set([...rgb, 255], (y * w + x) * 4)
    }
  g.putImageData(data, 0, 0)
}
function paintVoice(g, c, t, p, color, ink) {
  const n = 64,
    gap = c.width / n
  g.clearRect(0, 0, c.width, c.height)
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1)
    const body = Math.sin(x * Math.PI) ** 0.8
    const talk = Math.abs(
      Math.sin(x * 13 + t * 2.3) * Math.sin(x * 5 - t * 1.4) + 0.35 * Math.sin(x * 31 + t * 4),
    )
    const size = Math.max(gap * 0.5, body * talk * c.height * 0.72)
    g.fillStyle = x <= p ? 'rgb(' + color + ')' : ink + '40'
    g.beginPath()
    g.roundRect(i * gap + gap * 0.25, (c.height - size) / 2, gap * 0.5, size, gap)
    g.fill()
  }
}

const points = Array.from({ length: 780 }, (_, i) => {
  const face = i % 6,
    axis = face >> 1,
    a = hash(i, 1, 2) * 2 - 1,
    b = hash(i, 5, 3) * 2 - 1
  const solid = [a, b]
  solid.splice(axis, 0, face % 2 ? 1 : -1)
  const z = hash(i, 9, 1) * 2 - 1,
    angle = hash(i, 4, 8) * Math.PI * 2,
    r = Math.sqrt(1 - z * z) * (1.3 + hash(i, 2, 7) * 0.9)
  return { solid, loose: [Math.cos(angle) * r, Math.sin(angle) * r, z * 1.8] }
})
function paintSolid(g, c, t, p, color, ink) {
  g.clearRect(0, 0, c.width, c.height)
  const s = c.height * 0.26,
    [sa, ca, sb, cb] = [Math.sin(t * 0.55), Math.cos(t * 0.55), Math.sin(0.5), Math.cos(0.5)]
  points.forEach(({ solid, loose }, i) => {
    const late = Math.max(0, Math.min(1, (0.15 + p * 1.25 - hash(i, 3, 3) * 0.4) / 0.9))
    const e = late * late * (3 - 2 * late)
    const drift = (1 - e) * 0.12 * Math.sin(t * 1.3 + i)
    const [x, y, z] = loose.map((v, k) => v + (solid[k] - v) * e + drift)
    const rx = x * ca + z * sa,
      rz = z * ca - x * sa,
      ry = y * cb - rz * sb,
      depth = y * sb + rz * cb
    const near = (depth + 2) / 4
    const size = c.height * (0.004 + near * 0.009)
    g.globalAlpha = 0.25 + Math.max(0, near) * 0.75
    g.fillStyle = hash(i, 6, 6) < 0.72 ? 'rgb(' + color + ')' : ink
    g.fillRect(c.width / 2 + rx * s - size / 2, c.height / 2 + ry * s - size / 2, size, size)
  })
  g.globalAlpha = 1
}
const painters = { image: paintBlocks, video: paintBlocks, '3d': paintSolid, voice: paintVoice }

export function Developing({ mode, progress, width = 1, height = 1, preview }) {
  const ref = useRef(null),
    goal = useRef(progress)
  goal.current = progress
  const framed = mode === 'image' || mode === 'video'
  const seen = useRef({ now: null, before: null, at: 0 })
  useEffect(() => {
    if (!preview || !framed) return
    const image = new Image()
    image.onload = () => {
      seen.current = { now: image, before: seen.current.now, at: performance.now() }
    }
    image.src = preview
  }, [preview])

  useEffect(() => {
    const c = ref.current,
      g = c.getContext('2d'),
      paint = painters[mode] || paintBlocks
    if (!framed) Object.assign(c, { width: 1000, height: 520 })
    const ink = getComputedStyle(c)
      .color.match(/[\d.]+/g)
      .slice(0, 3)
    const hex = '#' + ink.map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('')
    let frame,
      last = 0,
      p = goal.current
    const field = framed ? document.createElement('canvas') : c
    if (framed) Object.assign(field.dataset, { w: width, h: height })
    const brush = framed ? field.getContext('2d') : g
    const grain = document.createElement('canvas'),
      dots = grain.getContext('2d')
    const cells = [12, 20, 34, 56, 92, 150, 256]
    const mosaic = (image, n, alpha) => {
      grain.width = n
      grain.height = Math.max(1, Math.round((n * height) / width))
      dots.drawImage(image, 0, 0, grain.width, grain.height)
      g.globalAlpha = alpha
      g.drawImage(grain, 0, 0, c.width, c.height)
      g.globalAlpha = 1
    }
    const draw = (now) => {
      p += (goal.current - p) * 0.07
      const { now: image, before, at } = seen.current
      const arrived = image ? Math.min(1, (performance.now() - at) / 480) : 0
      if (!image || (!before && arrived < 1))
        paint(brush, field, now / 1000, p, light[mode] || light.image, hex)
      if (!framed) return
      if (c.width !== 512) Object.assign(c, { width: 512, height: Math.round((512 * height) / width) })
      g.imageSmoothingEnabled = false
      if (!image || (!before && arrived < 1)) g.drawImage(field, 0, 0, c.width, c.height)
      if (!image) return
      const depth = Math.max(0, Math.min(cells.length - 1.001, (p - 0.06) * 1.1 * (cells.length - 1)))
      const level = Math.floor(depth)
      if (before) mosaic(before, cells[level], 1)
      mosaic(image, cells[level], arrived)
      mosaic(image, cells[level + 1], arrived * (depth - level) ** 2)
    }
    draw(2600)
    if (reduced()) return
    const loop = (now) => {
      frame = requestAnimationFrame(loop)
      if (now - last < 32) return
      last = now
      draw(now)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [mode])
  return (
    <div className="bay">
      <canvas
        ref={ref}
        aria-hidden="true"
        className={framed ? 'framed' : ''}
        data-w={width}
        data-h={height}
        style={
          framed
            ? {
                '--ratio': width / height,
                maxWidth: width > 64 ? width : 640,
                aspectRatio: width + ' / ' + height,
              }
            : undefined
        }
      />
    </div>
  )
}

export function Reveal({ src, alt, fresh }) {
  const image = useRef(null),
    cover = useRef(null)
  const [busy, set] = useState(fresh && !reduced())
  function run() {
    const img = image.current,
      c = cover.current
    if (!busy || !c) return
    const { naturalWidth: w, naturalHeight: h } = img
    const scale = Math.min(img.clientWidth / w, img.clientHeight / h)
    Object.assign(c.style, {
      width: w * scale + 'px',
      height: h * scale + 'px',
      left: img.offsetLeft + (img.clientWidth - w * scale) / 2 + 'px',
      top: img.offsetTop + (img.clientHeight - h * scale) / 2 + 'px',
    })
    const g = c.getContext('2d')
    const sizes = [10, 16, 26, 42, 68, 110, 180]
    sizes.forEach((n, i) =>
      setTimeout(() => {
        Object.assign(c, { width: n, height: Math.max(1, Math.round((n * h) / w)) })
        g.drawImage(img, 0, 0, c.width, c.height)
        if (i === sizes.length - 1) {
          c.classList.add('gone')
          setTimeout(() => set(false), 420)
        }
      }, i * 105),
    )
  }
  return (
    <>
      <img ref={image} className="preview" src={src} alt={alt} onLoad={run} />
      {busy && <canvas ref={cover} className="cover" aria-hidden="true" />}
    </>
  )
}

const clock = (s) => Math.floor((s || 0) / 60) + ':' + String(Math.floor((s || 0) % 60)).padStart(2, '0')
export function Player({ src, ref, plain, onTime, duration = 0 }) {
  const own = useRef(null),
    bars = useRef(null)
  const audio = ref || own
  const [peaks, setPeaks] = useState([]),
    [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [length, setLength] = useState(duration)
  useEffect(() => {
    let live = true
    if (plain)
      return setPeaks(Array.from({ length: 88 }, (_, i) => 0.22 + 0.16 * Math.abs(Math.sin(i * 1.7))))
    fetch(src)
      .then((r) => r.arrayBuffer())
      .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
      .then((sound) => {
        const samples = sound.getChannelData(0),
          n = 88,
          size = Math.floor(samples.length / n)
        const list = Array.from({ length: n }, (_, i) => {
          let sum = 0
          for (let k = i * size; k < (i + 1) * size; k += 4) sum += samples[k] ** 2
          return Math.sqrt(sum / (size / 4))
        })
        const top = Math.max(...list, 0.001)
        if (live) {
          setPeaks(list.map((v) => v / top))
          const small = list.filter((_, i) => i % 3 === 0).map((v) => Math.round((v / top) * 100))
          keepDrawing('peaks:' + src, small.join())
          setLength(sound.duration)
        }
      })

      .catch(() => live && setPeaks(Array(88).fill(0.3)))
    return () => {
      live = false
    }
  }, [src])
  const whole = () => (Number.isFinite(audio.current.duration) && audio.current.duration) || length || 1
  useEffect(() => {
    if (!playing) return
    let frame
    const step = () => {
      const a = audio.current
      bars.current.style.setProperty('--played', a.currentTime / whole())
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, length])
  const seek = (to) => {
    const a = audio.current
    a.currentTime = Math.max(0, Math.min(whole(), to))
    bars.current.style.setProperty('--played', a.currentTime / whole())
    setTime(a.currentTime)
  }
  const point = (e) => {
    const box = bars.current.getBoundingClientRect()
    seek(((e.clientX - box.left) / box.width) * length)
  }
  const drawing = peaks.map((v, i) => <i key={i} style={{ height: Math.max(4, v * 100) + '%', '--i': i }} />)
  return (
    <div className="player">
      <button
        className="send"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => (playing ? audio.current.pause() : audio.current.play())}
      >
        {playing ? <Pause key="pause" /> : <Play key="play" />}
      </button>
      <div
        className="bars"
        ref={bars}
        role="slider"
        tabIndex={0}
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={clock(time)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          point(e)
        }}
        onPointerMove={(e) => e.buttons && point(e)}
        onKeyDown={(e) => {
          const step = { ArrowRight: 2, ArrowLeft: -2 }[e.key]
          if (step) seek(time + step)
        }}
      >
        <div>{drawing}</div>
        <div className="played" aria-hidden="true">
          {drawing}
        </div>
      </div>
      <span className="sub">
        {clock(time)} of {clock(length)}
      </span>
      <audio
        ref={audio}
        src={src}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => seek(0)}
        onLoadedMetadata={(e) => Number.isFinite(e.target.duration) && setLength(e.target.duration)}
        onTimeUpdate={(e) => {
          setTime(e.target.currentTime)
          onTime?.(e.target.currentTime)
        }}
      />
    </div>
  )
}
