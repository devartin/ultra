import { command, platform, machine, shortcut } from './system'
import React, { useMemo, useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import { Search, Check, X, Activity, Box, Wrench } from 'lucide-react'
import {
  ctx,
  useApp,
  call,
  clean,
  bytes,
  key,
  modes,
  pages,
  studio,
  active,
  packList,
  launchOptions,
  creations,
  DownloadDialog,
  IconBtn,
  Mark,
  Modal,
  Sheet,
  useKept,
} from './shared'
import { Glider, morph } from './motion'
import Studio from './Studio'
import { Compare, Server } from './Toolbox'
import Quick from './Quick'
import Listen from './Listen'
import { route } from '../backend/intent.mjs'
import { Hub, Settings, Tools } from './Manage'
import { Library, Queue, Result } from './Results'
import { tasks } from '../backend/tasks.mjs'
import { isChat, isImage } from '../backend/catalog.mjs'
import { makers } from '../backend/recipes.mjs'
import './style.css'

document.documentElement.dataset.os = platform
document.documentElement.style.colorScheme = localStorage.getItem('theme') || ''

const engineFor = (mode, state) =>
  state.system.memory >= 15e9 && larger[mode] ? larger[mode] : engines[mode]
const larger = { chat: 'qwen3-4b', image: 'flux2' }
const engines = { chat: 'qwen', image: 'sd', video: 'wan', '3d': 'mesh', voice: 'zonos', listen: 'listen' }
const hints = {
  chat: 'Ask a question, or paste something to work on',
  image: 'Describe a scene, its light and its mood',
  video: 'Describe one shot and how it moves',
  voice: 'Write what you want to hear',
}
function weigh(packs, library) {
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
function Welcome() {
  const { state, request, go } = useApp()
  const packs = modes.map(([id, title, Icon]) => {
    const pack = packList(state).find((p) => p.id === engineFor(id, state))
    const job = state.jobs.find((j) => j.setupKey === pack.id && active(j))
    return { id, title, Icon, pack, job }
  })
  const [chosen, choose] = useState(['chat', 'image'])
  const wanted = packs.filter((p) => chosen.includes(p.id) && !p.pack.ready && !p.job)
  const total = weigh(
    wanted.map((p) => p.pack),
    state.library,
  )
  const going = packs.filter((p) => p.job)
  return (
    <section className="welcome">
      <h2>Set up what you want to make</h2>
      <p>Each studio downloads once and then works offline. You can add the others at any time.</p>
      <div className="kits">
        {packs.map(({ id, title, Icon, pack, job }) => {
          const on = chosen.includes(id) || pack.ready || !!job
          return (
            <button
              key={id}
              className={'kit ' + (job ? 'loading' : '')}
              data-gel={id}
              aria-pressed={on}
              disabled={pack.ready || !!job}
              style={{ '--done': pack.ready ? 1 : job?.progress || 0 }}
              onClick={() => choose(on ? chosen.filter((x) => x !== id) : [...chosen, id])}
            >
              <Icon />
              <b>{title}</b>
              <span>
                {pack.ready ? 'Ready' : job ? Math.floor(job.progress * 100) + '%' : bytes(pack.bytes)}
              </span>
              {(on || pack.ready) && !job && <Check className="pop tick" />}
            </button>
          )
        })}
      </div>
      <div className="row apart">
        <span className="sub">
          {going.length
            ? going[0].job.message
            : 'Chosen to suit the ' +
              Math.round(state.system.memory / 2 ** 30) +
              ' GB of memory in this ' +
              machine +
              '.'}
        </span>
        {wanted.length > 0 ? (
          <button
            className="btn primary big"
            disabled={total > state.system.disk}
            onClick={async () => {
              for (const { pack } of wanted) await request('setup', { id: pack.id })
            }}
          >
            Get {wanted.length === 1 ? wanted[0].title : wanted.length + ' studios'}, {bytes(total)}
          </button>
        ) : (
          going.length > 0 && (
            <button className="btn big" onClick={() => go('queue')}>
              See progress
            </button>
          )
        )}
      </div>
    </section>
  )
}
function Home() {
  const { go, state, download } = useApp()
  const [mode, choose] = useState(localStorage.getItem('mode') || 'chat'),
    [text, type] = useKept('home', undefined, '')
  const wash = useRef({ from: mode, x: 0 })
  const pack = packList(state).find((p) => p.id === engineFor(mode, state))
  const job = state.jobs.find((j) => j.setupKey === pack.id && active(j))
  const ready =
    mode === 'voice' ||
    pack.ready ||
    (mode === 'chat' && state.library.some(isChat)) ||
    (mode === 'image' && state.library.some(isImage)) ||
    makers(state.library, mode).length > 0
  const recent = useMemo(() => creations(state.jobs).slice(0, 10), [state.jobs])
  const [starting] = useState(() => !state.library.length)
  const fresh = starting && !recent.length
  const pinned = useRef(false),
    led = useRef(false)

  const plan = useMemo(() => route(text), [text])
  useEffect(() => {
    if (!text) pinned.current = false
    else if (
      !pinned.current &&
      plan.mode !== mode &&
      (plan.mode !== 'chat' || (led.current && text.length > 12))
    ) {
      led.current = plan.mode !== 'chat'
      pick(plan.mode)
    }
  }, [plan.mode, !text, text.length > 12])
  useEffect(() => {
    const chat = state.library.find(isChat)
    if (mode === 'chat' && chat)
      call('prepare', { model: JSON.parse(localStorage.getItem('chat') || '{}').model || key(chat) })
  }, [mode])
  const choice = (id) => {
    pinned.current = !!text
    led.current = false
    localStorage.setItem('mode', id)
    pick(id)
  }
  const pick = (id) => {
    if (id === mode) return
    const tab = document.querySelector('.gels [data-gel="' + id + '"]')
    wash.current = { from: mode, x: tab.offsetLeft + tab.offsetWidth / 2 - tab.parentElement.offsetLeft }
    choose(id)
  }
  const start = (extra) => {
    const preset = mode === 'voice' && text.length > 1000 ? 'system' : undefined
    type('')
    go(mode, { initial: plan.mode === mode ? plan.subject : text, run: true, preset, ...extra })
  }
  const turn = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = modes[(modes.findIndex((m) => m[0] === mode) + step + modes.length) % modes.length][0]
    choice(next)
    e.currentTarget.querySelector('[data-gel="' + next + '"]').focus()
  }
  const enter = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (ready && text.trim()) start()
  }
  return (
    <>
      <div className="gels" role="tablist" aria-label="What to make" onKeyDown={turn}>
        {modes.map(([id, title, Icon]) => (
          <button
            role="tab"
            key={id}
            data-gel={id}
            aria-selected={id === mode}
            tabIndex={id === mode ? 0 : -1}
            onClick={() => choice(id)}
          >
            <Icon />
            {title}
          </button>
        ))}
      </div>
      <section className="slab hero" data-gel={mode}>
        <i className="under" data-gel={wash.current.from} />
        <i className="wash" key={mode} data-gel={mode} style={{ '--x': wash.current.x + 'px' }} />
        <h1 key={mode + 'title'}>{studio(mode)[3]}</h1>
        {mode === 'listen' ? (
          <p>
            Turn a recording, meeting or video into text with timestamps and subtitles, or record something
            now.
          </p>
        ) : mode === '3d' ? (
          <p>
            Choose one clear photo of a single object. Ultra builds a mesh you can turn around and export.
          </p>
        ) : (
          <textarea
            autoFocus
            aria-label="What do you want to make?"
            placeholder={hints[mode]}
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={enter}
          />
        )}
        <div className="row apart">
          <span className="sub">
            {ready
              ? `Runs on this ${machine}. Nothing you type leaves it.`
              : pack.name + ' is needed first. It downloads once and then works offline.'}
            {!ready && (
              <>
                {' '}
                <button
                  className="inline"
                  onClick={() =>
                    go('hub', ['chat', 'image'].includes(mode) ? { task: mode } : { tab: 'Recommended' })
                  }
                >
                  Choose a different model
                </button>
              </>
            )}
          </span>
          {!ready ? (
            <button className="btn primary big" onClick={() => (job ? go('queue') : download(pack))}>
              {job
                ? 'Downloading, ' + Math.floor(job.progress * 100) + '%'
                : 'Get ' + pack.name + ', ' + bytes(pack.bytes)}
            </button>
          ) : mode === 'listen' ? (
            <div className="row">
              <label className="btn big pickfile">
                Choose a recording
                <input
                  type="file"
                  accept="audio/*,video/*,.mkv,.opus"
                  onChange={(e) => e.target.files[0] && go('listen', { file: e.target.files[0] })}
                />
              </label>
              <button className="btn primary big" onClick={() => go('listen', { record: true })}>
                Record
              </button>
            </div>
          ) : mode === '3d' ? (
            <label className="btn primary big pickfile">
              Choose a photo
              <input
                type="file"
                accept=".png,.jpeg,.jpg,.webp"
                onChange={(e) => e.target.files[0] && go('3d', { input: e.target.files[0], run: true })}
              />
            </label>
          ) : (
            <button className="btn primary big" disabled={!text.trim()} onClick={() => start()}>
              {
                { chat: 'Ask', image: 'Generate image', video: 'Generate video', voice: 'Generate speech' }[
                  mode
                ]
              }
            </button>
          )}
        </div>
      </section>
      {fresh && <Welcome />}
      {recent.length > 0 && (
        <>
          <div className="section">
            <h2>Recent</h2>
            <button className="inline" onClick={() => go('library')}>
              Open library
            </button>
          </div>
          <Sheet list={recent} />
        </>
      )}
      <div className="section">
        <h2>Add a model for</h2>
        <button className="inline" onClick={() => go('hub', { tab: 'Recommended' })}>
          See recommended models
        </button>
      </div>
      <div className="chips">
        {tasks.slice(0, -1).map((t) => (
          <button key={t.id} onClick={() => go('hub', { task: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
    </>
  )
}
function Finder({ close }) {
  const [q, type] = useState(''),
    [index, move] = useState(0)
  const set = (text) => {
    type(text)
    move(0)
  }
  const { go, state, showJob, download } = useApp()
  const work = useMemo(() => creations(state.jobs), [state.jobs])
  const all = [
    ...pages.map(([id, title, Icon]) => ({ title, Icon, select: () => go(id) })),
    { title: 'Compare models', Icon: Wrench, select: () => go('compare') },
    { title: 'Remove a background', Icon: Wrench, select: () => go('image', { preset: 'cutout' }) },
    { title: 'Use models in other apps', Icon: Wrench, select: () => go('server') },
    ...packList(state).map((p) => ({
      title: p.name,
      Icon: Box,
      select: () => (p.ready ? go(p.mode, launchOptions(p)) : download(p)),
    })),
    ...work.map((j) => ({
      title: j.title,
      text: j.search,
      Icon: studio(j.mode)[2],
      select: () => showJob(j),
    })),
  ]
  const words = q.trim().toLowerCase()
  const found = all.filter((x) => (x.text || x.title).toLowerCase().includes(words)).slice(0, words ? 12 : 11)
  const searchHub = () => {
    close()
    go('hub', { query: q })
  }
  const pick = (x) => {
    close()
    x.select()
  }
  return (
    <Modal title="Search Ultra" close={close}>
      <input
        autoFocus
        className="input"
        value={q}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (found[index]) pick(found[index])
            else searchHub()
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            move((index + step + found.length + 1) % (found.length + 1))
          }
        }}
        placeholder="Studios, models and recent work…"
      />
      <div className="stack">
        {found.map(({ title, Icon }, i) => (
          <button
            className={'pick ' + (i === index ? 'selected' : '')}
            key={i}
            onClick={() => pick(found[i])}
          >
            <Icon />
            <span className="ellipsis">{title}</span>
          </button>
        ))}
        <button className={'pick ' + (index === found.length ? 'selected' : '')} onClick={searchHub}>
          <Search />
          <span className="ellipsis">{q ? 'Find “' + q + '” in Models' : 'Browse models'}</span>
        </button>
      </div>
    </Modal>
  )
}
function App() {
  const [state, setState] = useState(null)
  const [nav, setNav] = useState({ page: 'home', opts: {}, serial: 0 })
  const { page, opts, serial } = nav
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState(null)
  const [problem, setProblem] = useState('')
  const [view, setView] = useState(null)
  const timer = useRef(),
    leaving = useRef(),
    scroll = useRef(),
    last = useRef(new Set())
  const flash = (message, error = false) => {
    clearTimeout(timer.current)
    clearTimeout(leaving.current)

    setToast({ message, error })
    timer.current = setTimeout(dismiss, error ? 8000 : 3500)
  }
  const facing = useRef(null)
  facing.current = dialog
  const close = () => {
    const was = facing.current
    morph(() => setDialog((now) => (now === was ? null : now)))
  }
  const dismiss = () => {
    setToast((t) => t && { ...t, leaving: true })
    leaving.current = setTimeout(() => setToast(null), 220)
  }
  const go = (page, opts = {}) => {
    clearTimeout(leaving.current)
    morph(() => {
      setNav((n) => ({ page, opts, serial: n.serial + 1 }))
      setDialog(null)
      setView(null)
      scroll.current?.scrollTo(0, 0)
    })
  }
  async function refresh() {
    try {
      setState(await call('inspect'))
      setProblem('')
    } catch (e) {
      setProblem(clean(e))
    }
  }
  async function request(method, data) {
    try {
      const result = await call(method, data)
      if (
        [
          'importModel',
          'removeModel',
          'removeJob',
          'removeJobs',

          'settings',
          'stopEngine',
          'worker',
          'clearPartial',
          'share',
          'addFact',
          'removeFact',

          'stopSharing',
        ].includes(method)
      )
        await refresh()
      if (method === 'setup')
        flash(
          data.id === 'files' || packList(state).some((p) => p.id === data.id)
            ? 'Download started'
            : 'Setup started',
        )
      if (['save', 'saveText'].includes(method) && result) flash('File saved')
      return result ?? true
    } catch (e) {
      flash(clean(e), true)
      return false
    }
  }
  useEffect(() => {
    refresh()
    const off = window.ultra.subscribe((jobs, changed) => {
      if (!changed) {
        const [next] = jobs
        setState((s) => s && { ...s, jobs: s.jobs.map((j) => (j.id === next.id ? next : j)) })
        return
      }
      setState((s) => s && { ...s, jobs })
      if (jobs.some((j) => last.current.has(j.id) && !active(j))) {
        const finished = jobs.find((j) => last.current.has(j.id) && !active(j))
        if (finished.status === 'failed') flash(finished.message, true)
        else if (finished.status === 'done' && finished.mode === 'setup') flash(finished.title + ' is ready')
        refresh()
      }
      last.current = new Set(jobs.filter(active).map((j) => j.id))
    })
    const keys = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setDialog({ kind: 'search' })
      } else if (command(e) && !e.shiftKey && !e.altKey) {
        if (e.key === 'n') go('chat', { fresh: true })
        else if (e.key === ',') go('settings')
        else if (modes[e.key - 1]) go(modes[e.key - 1][0])
        else return
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', keys)
    window.ultra.onNavigate(go)
    return () => {
      off()
      window.removeEventListener('keydown', keys)
    }
  }, [])
  if (!state)
    return (
      <div className="loading">
        {problem ? (
          <>
            <p>{problem}</p>
            <button className="btn" onClick={refresh}>
              Retry
            </button>
          </>
        ) : (
          <>
            <Mark />
            Starting Ultra…
          </>
        )}
      </div>
    )
  const pending = state.jobs.filter(active),
    job = pending.find((j) => j.status === 'running')

  const showJob = (j, from) => {
    if (j.mode === 'chat') return go('chat', { thread: j.thread, model: j.model })
    if (j.mode === 'listen') return go('listen', { job: j.id })
    const thumb = from?.querySelector('.thumb')
    if (thumb) thumb.style.viewTransitionName = 'piece'
    morph(() => {
      if (thumb) thumb.style.viewTransitionName = ''
      setView(j.id)
    })
  }
  const download = (pack) => setDialog({ kind: 'download', pack })
  const confirm = (title, message, action, label = 'Delete') =>
    setDialog({ kind: 'confirm', title, message, action, label })
  const value = { go, page, opts, state, request, flash, download, confirm, showJob, refresh }
  const section = ['compare', 'server'].includes(page) ? 'tools' : page
  const row = ([id, title, Icon]) => (
    <button
      key={id}
      className={'nav ' + (section === id ? 'selected' : '')}
      data-gel={modes.some((m) => m[0] === id) ? id : undefined}
      aria-current={section === id ? 'page' : undefined}
      onClick={() => go(id)}
    >
      <i>
        <Icon />
      </i>
      <span>{title}</span>
      {id === 'queue' && pending.length > 0 && (
        <em key={pending.length} aria-hidden="true">
          {pending.length}
        </em>
      )}
      {id === 'queue' && job && (
        <div className="meter">
          <i style={{ width: job.progress * 100 + '%' }} />
        </div>
      )}
    </button>
  )
  const Screen =
    {
      home: Home,
      hub: Hub,
      library: Library,
      tools: Tools,
      queue: Queue,
      settings: Settings,
      compare: Compare,
      server: Server,
      listen: Listen,
    }[page] || Studio
  const opened = state.jobs.find((j) => j.id === view)
  return (
    <ctx.Provider value={value}>
      <div className="app">
        <aside>
          <Glider target=".nav.selected > i" watch={section} />

          <div className="traffic" />
          <button className="brand" aria-label="Home" title="Home" onClick={() => go('home')}>
            <Mark />
          </button>
          <nav className="rail" aria-label="Studios">
            {modes.map(row)}
          </nav>
          <nav className="rail" aria-label="Library and models">
            {['library', 'hub', 'tools'].map((id) => row(studio(id)))}
          </nav>
          <div className="rail">
            <button
              className="nav"
              onClick={() => setDialog({ kind: 'search' })}
              title={`Search (${shortcut('K')})`}
            >
              <i>
                <Search />
              </i>
              <span>Search</span>
            </button>
            {['queue', 'settings'].map((id) => row(studio(id)))}
          </div>
        </aside>
        <main ref={scroll}>
          <div className={'content ' + page} data-gel={modes.some((m) => m[0] === page) ? page : undefined}>
            <Screen key={serial} />
          </div>
        </main>
        {opened && (
          <Modal title={studio(opened.mode)[1]} className="viewer" close={() => morph(() => setView(null))}>
            <Result job={opened} showPrompt />
          </Modal>
        )}
        {dialog?.kind === 'search' && <Finder close={close} />}
        {dialog?.kind === 'download' && <DownloadDialog pack={dialog.pack} close={close} />}
        {dialog?.kind === 'confirm' && (
          <Modal title={dialog.title} close={close}>
            <p>{dialog.message}</p>
            <div className="row end">
              <button className="btn" onClick={close}>
                Cancel
              </button>
              <button
                className={'btn ' + (dialog.label === 'Delete' ? 'danger' : 'primary')}
                onClick={() => {
                  close()
                  dialog.action()
                }}
              >
                {dialog.label}
              </button>
            </div>
          </Modal>
        )}
        {toast && (
          <div
            className={'toast ' + (toast.error ? 'error ' : '') + (toast.leaving ? 'leaving' : '')}
            role="status"
          >
            {toast.error ? <Activity /> : <Check />}
            <span>{toast.message}</span>
            <IconBtn label="Dismiss" onClick={dismiss}>
              <X />
            </IconBtn>
          </div>
        )}
      </div>
    </ctx.Provider>
  )
}
const quick = location.hash === '#quick'
if (quick) document.documentElement.classList.add('floating')
createRoot(document.getElementById('root')).render(
  quick ? (
    <ctx.Provider value={{ flash() {} }}>
      <Quick />
    </ctx.Provider>
  ) : (
    <App />
  ),
)
