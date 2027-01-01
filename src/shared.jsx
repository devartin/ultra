import { machine } from './system'
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import {
  House,
  Ear,
  Ellipsis,
  Activity,
  Boxes,
  Image,
  MessageSquare,
  Clapperboard,
  Box,
  AudioLines,
  Download,
  Layers3,
  Settings2,
  LibraryBig,
  X,
  LoaderCircle,
  ExternalLink,
} from 'lucide-react'
import { packs, installed, key } from '../backend/catalog.mjs'
export { key }
import { fit, fitLabel, loaded, quant } from '../backend/tasks.mjs'
export const ctx = createContext()
export const useApp = () => useContext(ctx)
export const modes = [
  ['chat', 'Chat', MessageSquare, 'Talk it through'],
  ['image', 'Image', Image, 'Picture it'],
  ['video', 'Video', Clapperboard, 'Set it moving'],
  ['3d', '3D', Box, 'Give it depth'],
  ['voice', 'Voice', AudioLines, 'Say it aloud'],
  ['listen', 'Listen', Ear, 'Write it down'],
]
export const pages = [
  ['home', 'Home', House],
  ['hub', 'Models', Boxes],
  ['library', 'Library', LibraryBig],
  ['tools', 'Tools', Layers3],
  ...modes,
  ['queue', 'Activity', Activity],
  ['settings', 'Settings', Settings2],
]

const kept = new Map()
export const lastUsed = (name) => kept.get(name)
export function useKept(name, given, fallback) {
  const [value, set] = useState(() =>
    given !== undefined ? given : kept.has(name) ? kept.get(name) : fallback,
  )
  useEffect(() => {
    kept.set(name, value)
  }, [name, value])
  return [value, set]
}
export const call = (name, args) => window.ultra.call(name, args)
export const clean = (e) =>
  String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
export const bytes = (n) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2).replace(/0$/, '').replace(/\.$/, '') + ' GB'
    : n >= 1e6
      ? Math.round(n / 1e6) + ' MB'
      : n >= 1e3
        ? Math.round(n / 1e3) + ' KB'
        : (n ?? 0) + ' B'
export const active = (j) => j?.status === 'running' || j?.status === 'queued'

export const finished = (j) =>
  j.status === 'done' || (j.mode === 'chat' && j.status === 'cancelled' && !!j.text)

export function progressNote(job, jobs) {
  if (job.status !== 'queued') return job.message
  const carrier = job.waits && jobs.find((j) => j.id === job.waits)
  if (active(carrier)) return 'Getting ' + carrier.title + ' first'

  const lane = (j) => (j.mode === 'setup' ? j.lane || 'setup' : 'generation')
  const ahead = jobs.find((j) => j.status === 'running' && lane(j) === lane(job))
  return ahead ? 'Waiting for “' + ahead.title.slice(0, 48) + '” to finish' : job.message
}
export function remaining(job) {
  if (job.status !== 'running' || !(job.progress > 0.12 && job.progress < 0.97)) return ''
  const left = ((Date.now() - job.started) / job.progress) * (1 - job.progress)
  return left < 50000 ? 'Under a minute left' : 'About ' + Math.ceil(left / 60000) + ' min left'
}
export function weigh(packs, library) {
  const files = new Map()
  let other = 0
  for (const p of packs) {
    if (!p.files) other += p.bytes
    for (const f of p.files || [])
      if (!library.some((l) => l.repo === f.repo && l.path === f.path))
        files.set(f.repo + '/' + f.path, f.size)
  }
  return [...files.values()].reduce((a, b) => a + b, other)
}
export const chosenChat = () => {
  try {
    const kept = JSON.parse(localStorage.getItem('chat')) || {}
    return kept.chosen ? kept : { ...kept, model: '' }
  } catch {
    return {}
  }
}
export const fetching = (job, jobs) =>
  job?.status === 'queued' && !!job.waits && active(jobs.find((j) => j.id === job.waits))
export function useEars() {
  const { state, download, flash } = useApp()
  return () => {
    if (state.listen.ready) return true
    const job = state.jobs.find((j) => j.setupKey === 'listen' && active(j))
    if (job)
      flash(
        'Ultra is still getting ready to listen, ' +
          Math.floor((job.progress || 0) * 100) +
          '%. Try again soon.',
      )
    else download(packList(state).find((p) => p.id === 'listen'))
    return false
  }
}
export const studio = (id) => pages.find((m) => m[0] === id)
export const media = (job, name = job.files?.[0]) =>
  'ultra-media://local/' + job.id + '/' + encodeURIComponent(name)
export const packList = (s) =>
  [
    ...packs.slice(0, 3),
    {
      id: 'mesh',
      name: 'TripoSR',
      mode: '3d',
      description: 'Reconstruct a 3D object',
      bytes: 520000000,
      ready: s.mesh.ready,
      repo: 'fernandotonon/QtMeshEditor-triposr-onnx',
    },
    {
      id: 'zonos',
      name: 'ZONOS3-Mini',
      mode: 'voice',
      description: 'Natural speech and voice matching',
      bytes: s.zonos.bytes,
      ready: s.zonos.ready,
      repo: 'Zyphra/ZONOS3-Mini',
    },
    {
      id: 'listen',
      name: 'Whisper',
      mode: 'listen',
      description: 'Turns speech into text',
      bytes: s.listen.bytes,
      ready: s.listen.ready,
      repo: 'Systran/faster-whisper-small',
    },
    ...packs.slice(3),
  ].map((p) => ({ ...p, ready: p.ready ?? installed(s.library, p) }))

export const launchOptions = (p) => ({
  fresh: p.mode === 'chat',
  preset: ['minimax', 'pan2', 'zonos', 'enlarge', 'wan22', 'song'].includes(p.id)
    ? p.id
    : p.id === 'kokoro'
      ? 'speech'
      : undefined,
  model:
    p.files?.length === 1 || ['gemma', 'omni', 'zimage', 'flux2', 'wan22', 'kokoro', 'song'].includes(p.id)
      ? p.id === 'enlarge'
        ? undefined
        : key(p.files[0])
      : undefined,
})
const plainName = (path) =>
  (path?.split('/').at(-1) || '')
    .replace(/\.(gguf|safetensors|sft)$/i, '')
    .replace(/-\d{5}-of-\d{5}$/, '')
    .replace(/[-_.](?:UD[-_])?(?:I?Q\d(?:_[A-Z\d]+)*|BF16|FP?16|F32|FP8|INT8)(?=[-_.]|$)/gi, '')
    .replace(/[-_]+/g, ' ')
    .trim()
export const modelName = (path) =>
  packs.find((p) => key(p.files[0]) === path)?.name || plainName(path) || path?.split('/').at(-1)
export const labelled = (path, all) => {
  const name = modelName(path)
  const twins = all.filter((other) => modelName(other) === name).length > 1
  return twins ? name + ', ' + (quant(path) || path.split('/').at(-1)) : name
}
export function Mark() {
  return (
    <svg viewBox="0 0 44 40" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <g strokeWidth="6.3">
        <path d="M10 5 4.8 21A11 11 0 0 0 15 35c7 0 12-4 14-10l7-20" />
        <path d="m22.8 5-6.6 19.5" />
      </g>
    </svg>
  )
}

export function Memory({ size }) {
  const { state } = useApp()
  const total = state.system.memory
  const level = fit(size, total)
  if (!level) return null
  return (
    <span className={'memory ' + level} title="Estimated from the model’s size">
      <div className="meter fill">
        <i style={{ width: Math.min(100, (loaded(size) / total) * 100) + '%' }} />
      </div>
      <span className="row">
        <b>{fitLabel[level]}</b>
        <span>
          {(loaded(size) / 1e9).toFixed(1)} GB<span className="unit"> memory</span>
        </span>
      </span>
    </span>
  )
}
export const when = (time) => {
  const date = new Date(time)
  const today = new Date().toDateString() === date.toDateString()
  return date.toLocaleString(
    undefined,
    today ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' },
  )
}

export function creations(jobs) {
  const threads = new Map()
  const list = []
  for (const j of jobs) {
    if (j.mode === 'setup' || j.compare || !finished(j)) continue
    const text = [j.title, j.asked, j.prompt, j.text].join(' ')
    if (j.thread && j.mode !== 'chat') {
      list.push({ ...j, title: j.prompt.slice(0, 100), search: text })
      continue
    }
    const open = j.thread && threads.get(j.thread)
    if (open) {
      open.title = j.title
      open.search += ' ' + text
      continue
    }
    const entry = { ...j, search: text }
    if (j.thread) threads.set(j.thread, entry)
    list.push(entry)
  }
  return list
}
export function talks(jobs) {
  const threads = new Map()
  for (const j of jobs) {
    if (!j.thread || j.compare || j.mode === 'setup') continue
    const open = threads.get(j.thread)
    if (open) Object.assign(open, { title: j.title, model: open.model || (j.mode === 'chat' ? j.model : '') })
    else
      threads.set(j.thread, {
        thread: j.thread,
        title: j.title,
        created: j.created,
        model: j.mode === 'chat' ? j.model : '',
      })
  }
  return [...threads.values()]
}
export function Thumb({ job: j }) {
  const Icon = studio(j.mode)[2]
  const file = j.files?.[0] || ''
  return (
    <div className="thumb" data-gel={j.mode}>
      {/\.(png|jpe?g|webp|gif)$/i.test(file) ? (
        <img src={media(j)} alt="" loading="lazy" decoding="async" />
      ) : j.mode === 'video' && file ? (
        <video preload="metadata" muted src={media(j)} />
      ) : drawing('thumb:' + media(j)) ? (
        <img className="solid" src={drawing('thumb:' + media(j))} alt="" />
      ) : drawing('peaks:' + media(j)) ? (
        <div className="peaks">
          {drawing('peaks:' + media(j))
            .split(',')
            .map((v, i) => (
              <i key={i} style={{ height: v + '%' }} />
            ))}
        </div>
      ) : ['chat', 'voice', 'listen'].includes(j.mode) ? (
        <p>
          {(j.text || j.prompt || '')
            .replace(/[#*_`>|]/g, '')
            .trim()
            .slice(0, 150)}
        </p>
      ) : (
        <Icon size={42} />
      )}
    </div>
  )
}
export function Sheet({ list }) {
  const { showJob } = useApp()
  return (
    <div className="sheet">
      {list.map((j) => (
        <button className="piece" key={j.id} onClick={(e) => showJob(j, e.currentTarget)}>
          <Thumb job={j} />
          <b className="ellipsis">{j.title}</b>
          <span className="sub">
            {studio(j.mode)[1]}, {when(j.created)}
          </span>
        </button>
      ))}
    </div>
  )
}
export function IconBtn({ label, children, ...props }) {
  return (
    <button className="iconbtn" title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function More({ children }) {
  const id = useId()
  const anchor = '--' + id.replace(/\W/g, '')
  return (
    <>
      <button
        className="iconbtn"
        aria-label="More"
        title="More"
        popoverTarget={id}
        style={{ anchorName: anchor }}
      >
        <Ellipsis />
      </button>
      <div
        className="menu"
        id={id}
        popover="auto"
        style={{ positionAnchor: anchor }}
        onClick={(e) => e.target.closest('button') && e.currentTarget.hidePopover()}
      >
        {children}
      </div>
    </>
  )
}
export function Modal({ title, close, children, className = '' }) {
  const box = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const handler = (e) => {
      if ([...document.querySelectorAll('.shade')].at(-1) !== box.current?.parentElement) return
      if (e.key === 'Escape') close()

      if (e.key === 'Tab') {
        const items = [...box.current.querySelectorAll('button:enabled, input, select, textarea, [tabindex]')]
        const edge = e.shiftKey ? items[0] : items.at(-1)
        if (document.activeElement === edge || !box.current.contains(document.activeElement)) {
          e.preventDefault()
          ;(e.shiftKey ? items.at(-1) : items[0])?.focus()
        }
      }
    }
    document.addEventListener('keydown', handler)
    return () => {
      document.removeEventListener('keydown', handler)
      previous?.focus()
    }
  }, [])
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={'modal ' + className}>
        <div className="row apart">
          <h2>{title}</h2>
          <IconBtn label="Close" onClick={close}>
            <X />
          </IconBtn>
        </div>
        {children}
      </div>
    </div>
  )
}
export function Status({ job, compact = false }) {
  const { request, state } = useApp()
  return (
    <div className="status">
      <div className="row">
        {active(job) && <LoaderCircle className="spin" />}
        <span className={job.status === 'failed' ? 'error' : 'muted ellipsis'}>
          {progressNote(job, state.jobs)}
        </span>
        {active(job) && (
          <>
            <span className="push small">{job.progress ? Math.floor(job.progress * 100) + '%' : ''}</span>
            <IconBtn label="Cancel" onClick={() => request('cancel', { id: job.id })}>
              <X />
            </IconBtn>
          </>
        )}
      </div>
      {active(job) && !compact && (
        <div className={'meter ' + (job.status === 'running' ? 'running' : '')}>
          <i style={{ width: 100 * job.progress + '%' }} />
        </div>
      )}
    </div>
  )
}

export const assistants = [
  {
    id: 'writer',
    name: 'Writer',
    text: 'You are a careful editor. Improve clarity, rhythm and tone while keeping the author’s voice. Return the finished text first, then list up to three changes that mattered most.',
  },
  {
    id: 'coder',
    name: 'Coder',
    text: 'You are a senior programmer. Give working code first in a fenced block, then a short explanation. State any assumption you make. Prefer simple, readable solutions.',
  },
  {
    id: 'tutor',
    name: 'Tutor',
    text: 'You are a patient tutor. Explain one idea at a time with an everyday example. Check understanding with one short question at the end.',
  },
  {
    id: 'translator',
    name: 'Translator',
    text: 'You are a translator. If no language is given, translate into English, or into Spanish when the text is already English. Return only the translation, keeping formatting and names.',
  },
  {
    id: 'summarizer',
    name: 'Summarizer',
    text: 'Summarize what you are given. Start with one sentence that states the main point. Follow with three to five bullets of the most useful facts, figures and decisions. Add nothing that is not in the text.',
  },
  {
    id: 'planner',
    name: 'Planner',
    text: 'You turn goals into plans. Give numbered steps in order, each with a clear finish line. Point out the riskiest step and how to test it early.',
  },
]
export function ownAssistants() {
  try {
    return JSON.parse(localStorage.getItem('assistants')) || []
  } catch {
    return []
  }
}
export function keepDrawing(name, value) {
  try {
    localStorage.setItem(name, value)
  } catch {
    for (const old of Object.keys(localStorage)) if (/^(thumb|peaks):/.test(old)) localStorage.removeItem(old)
  }
}
const drawing = (name) => {
  try {
    return localStorage.getItem(name)
  } catch {
    return null
  }
}
export function ModelMark({ mode }) {
  const Icon = studio(mode)[2]
  return (
    <div className="modelmark" data-gel={mode}>
      <Icon size={21} />
    </div>
  )
}
export function PackRow({ pack: p, details = false }) {
  const { go, state, download } = useApp()
  const job = state.jobs.find((j) => j.setupKey === p.id && active(j))
  const launch = () => go(p.mode, launchOptions(p))
  return (
    <div className="modelrow">
      <ModelMark mode={p.mode} />
      <div className="flex1">
        <button className="plain modelname" onClick={() => (p.ready ? launch() : download(p))}>
          {p.name}
        </button>
        <div className="sub">{p.description}</div>
      </div>
      <Memory size={p.bytes} />
      <span className="amount" title="Download size">
        {p.id === 'mesh' ? '≈ ' : ''}
        {bytes(p.bytes)}
      </span>
      {job ? (
        <button className="btn action filling" style={{ '--done': job.progress }} onClick={() => go('queue')}>
          {Math.round(job.progress * 100)}%
        </button>
      ) : p.ready ? (
        <button className="btn action installed" onClick={launch}>
          Open
        </button>
      ) : (
        <button className="btn action" onClick={() => download(p)}>
          <Download />
          Download
        </button>
      )}
    </div>
  )
}
export function Header({ title, subtitle, children }) {
  return (
    <header>
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="row">{children}</div>
    </header>
  )
}
export function DownloadDialog({ pack: p, close }) {
  const { state, request, go } = useApp()
  const large = p.bytes > state.system.memory * 0.9
  const files = p.files || []
  const repos = [...new Set(files.length ? files.map((f) => f.repo) : [p.repo])]
  return (
    <Modal title={'Download ' + p.name} close={close}>
      <p>
        {p.description}. Files stay on this {machine} and can be used offline after setup.
      </p>
      {large && (
        <div className="warning">
          This pack exceeds your {machine}’s {Math.round(state.system.memory / 2 ** 30)} GB of memory. It may
          fail to run here. Use a higher-memory workstation for this model.
        </div>
      )}
      {p.id === 'minimax' && (
        <p>
          Review the H3 community license, including regional authorization and commercial use terms, before
          downloading.
        </p>
      )}
      {p.id === 'mesh' && (
        <p>
          Includes a private Python environment, background removal and mesh reconstruction. Total size is
          approximate.
        </p>
      )}
      <div className="filelist">
        {files.map((f) => (
          <div className="row apart" key={key(f)}>
            <span className="ellipsis" title={f.path}>
              {f.path.split('/').at(-1)}
            </span>
            <span className="amount">{bytes(f.size)}</span>
          </div>
        ))}
      </div>
      <div className="row apart">
        <b>{bytes(p.bytes)} total</b>
        <span className="sub">{bytes(state.system.disk)} available</span>
      </div>
      <div className="links">
        {repos.map((repo) => (
          <button className="inline" key={repo} onClick={() => request('link', { kind: 'hub', repo })}>
            {repo} <ExternalLink />
          </button>
        ))}
      </div>
      <div className="row end">
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={p.bytes > state.system.disk}
          onClick={async () => {
            if (await request('setup', { id: p.id })) {
              close()
            }
          }}
        >
          <Download />
          Download
        </button>
      </div>
    </Modal>
  )
}
