import Neighbours from './Neighbours'
import { mac, machine, folders } from './system'
import React, { useState } from 'react'
import {
  Download,
  ExternalLink,
  Plus,
  HardDrive,
  FolderOpen,
  Trash2,
  Cpu,
  Play,
  Square,
  Video,
  PackageOpen,
} from 'lucide-react'
import { Header, IconBtn, PackRow, Status, useApp, packList, active, bytes, studio } from './shared'
import { key, isChat, isImage, isSong, speakers } from '../backend/catalog.mjs'
import { companions, familyOf } from '../backend/recipes.mjs'
import { projects } from '../backend/projects.mjs'
import Discover from './Discover'
import { Glider } from './motion'
import { Toolbox } from './Toolbox'
import { version } from '../package.json'

const parts = Object.values(companions).map(([repo, path]) => repo + '/' + path)
const partial = (f) => parts.includes(key(f))
const opens = (f, library) => {
  if (f.style) return undefined
  const model = key(f),
    family = familyOf(f)

  if (family) return [family.mode, { model, preset: family.mode === 'video' ? 'wan22' : 'sd' }]
  if (speakers(library).includes(f)) return ['voice', { model, preset: isSong(model) ? 'song' : 'speech' }]
  if (isChat(f)) return ['chat', { model, fresh: true }]
  return isImage(f) ? ['image', { model, preset: 'sd' }] : undefined
}
const kinds = [
  ['voice', 'Voice', (f) => /zonos|kokoro|yue|music|[-_]tts/i.test(key(f))],
  ['chat', 'Chat', (f) => isChat(f) || /mmproj/i.test(f.path)],
  ['image', 'Image', (f) => isImage(f) || f.style || /esrgan/i.test(f.path) || familyOf(f)?.mode === 'image'],
  ['video', 'Video', (f) => /wan|umt5/i.test(key(f))],
  ['shared', 'Shared parts', (f) => partial(f)],
  ['3d', '3D', (f) => /triposr|u-?2-?net/i.test(key(f))],
  ['listen', 'Listen', (f) => /whisper/i.test(key(f))],
  ['other', 'Other', () => true],
]

function Storage() {
  const { state } = useApp()
  const sizes = {}
  for (const f of state.library) {
    const kind = kinds.find((k) => k[2](f))[0]
    sizes[kind] = (sizes[kind] || 0) + f.size
  }
  const total = Object.values(sizes).reduce((a, b) => a + b, 0)
  const shown = kinds.filter(([id]) => sizes[id])
  return (
    <div className="storage">
      <div className="row apart">
        <h2>{bytes(total)} of models</h2>
        <span className="sub">
          {bytes(state.system.disk)} free on this {machine}
        </span>
      </div>
      <div
        className="stripe"
        role="img"
        aria-label={shown.map(([id, l]) => l + ' ' + bytes(sizes[id])).join(', ')}
      >
        {shown.map(([id], i) => (
          <i key={id} data-gel={id} style={{ flexGrow: Math.max(sizes[id] / total, 0.012), '--i': i }} />
        ))}
      </div>
      <div className="row wrap">
        {shown.map(([id, label]) => (
          <span className="legend" key={id} data-gel={id}>
            <i />
            {label} {bytes(sizes[id])}
          </span>
        ))}
      </div>
    </div>
  )
}

function gain(speed) {
  if (!speed?.boosted) return ''
  const times = speed.boosted / speed.plain
  return times > 1.08 ? times.toFixed(1) + '× faster with its speed file' : ''
}
function pace(jobs, model) {
  const speeds = jobs
    .filter((j) => j.model === model && j.speed)
    .slice(0, 9)
    .map((j) => j.speed)
    .sort((a, b) => a - b)
  return speeds.length ? Math.round(speeds[speeds.length >> 1]) + ' tokens/s here' : ''
}
function Installed() {
  const { request, confirm, state, go } = useApp()
  const { library } = state
  const groups = Object.groupBy(library, (f) => f.repo)
  return (
    <>
      <Neighbours />
      {library.length > 0 && <Storage />}
      <div className="row apart spaced">
        <span className="muted">{library.length} files</span>
        <button className="inline" onClick={() => request('reveal', { folder: 'models' })}>
          <FolderOpen />
          Show in {folders}
        </button>
      </div>
      {state.partial > 0 && !state.jobs.some(active) && (
        <div className="panel spaced row apart">
          <div className="flex1">
            Unfinished downloads · {bytes(state.partial)}
            <div className="sub">
              Retry in Queue to resume. Clearing these files restarts those downloads from zero.
            </div>
          </div>
          <button
            className="btn"
            onClick={() =>
              confirm(
                'Clear incomplete downloads?',
                'This removes only partial files. Installed models will stay available.',
                () => request('clearPartial'),
                'Clear',
              )
            }
          >
            Clear
          </button>
        </div>
      )}
      {!library.length && (
        <div className="empty">
          <PackageOpen />
          <h2>No local downloads yet</h2>
          <p>Download a recommended model or import a GGUF or Safetensors file.</p>
          <button className="btn" onClick={() => go('hub', { tab: 'Recommended' })}>
            View recommendations
          </button>
        </div>
      )}
      {Object.entries(groups).map(([repo, files]) => (
        <div key={repo} className="group">
          <h3>{repo}</h3>
          <div className="rows">
            {files.map((f) => (
              <div className="filerow" key={f.path}>
                <span className="ellipsis flex1" title={f.path}>
                  {f.path}
                </span>
                <span className="sub">{gain(state.speeds?.[key(f)]) || pace(state.jobs, key(f))}</span>
                <span className="amount">{bytes(f.size)}</span>
                {opens(f, state.library) ? (
                  <button className="btn" onClick={() => go(...opens(f, state.library))}>
                    Open
                  </button>
                ) : null}
                <IconBtn label={`Show in ${folders}`} onClick={() => request('reveal', f)}>
                  <FolderOpen />
                </IconBtn>
                <IconBtn
                  label="Remove file"
                  onClick={() =>
                    confirm(
                      'Delete model file?',
                      f.path +
                        ' will be removed from Ultra. Any pack using it will need to be downloaded again.',
                      () => request('removeModel', f),
                    )
                  }
                >
                  <Trash2 />
                </IconBtn>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}
export function Hub() {
  const { opts, request, state } = useApp()
  const [tab, setTab] = useState(opts.tab || 'Discover')
  const all = packList(state)
  return (
    <>
      <Header title="Models">
        <button
          className="btn"
          onClick={async () => {
            if (await request('importModel')) setTab('Installed')
          }}
        >
          <Plus />
          Import model
        </button>
      </Header>
      <div className="tabs">
        <Glider target=".current" watch={tab} />
        {['Discover', 'Recommended', 'Installed'].map((t) => (
          <button key={t} className={tab === t ? 'current' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Recommended' ? (
        <>
          <div className="rows spaced">
            {all
              .filter((p) => !p.workflow)
              .map((p) => (
                <PackRow key={p.id} pack={p} />
              ))}
          </div>
          <div className="section">
            <h2>High-memory workflows</h2>
          </div>
          <p className="hint">
            These packs require the workflow engine and a compatible workstation. They may exceed this{' '}
            {machine}’s available memory.
          </p>
          <div className="rows">
            {all
              .filter((p) => p.workflow)
              .map((p) => (
                <PackRow key={p.id} pack={p} />
              ))}
          </div>
        </>
      ) : tab === 'Installed' ? (
        <Installed />
      ) : (
        <Discover />
      )}
    </>
  )
}

export function EngineButton() {
  const { state, request, confirm } = useApp()
  const e = state.engine
  const task = state.jobs.find((j) => ['engine', 'start', 'extension'].includes(j.idType) && active(j))
  if (task) return <Status job={task} />
  if (!e.supported) return <p className="sub">Start ComfyUI yourself, then connect to it here.</p>
  if (e.running)
    return (
      <div className="row wrap">
        <button className="btn" onClick={() => request('link', { kind: 'local', project: 'h3designer' })}>
          Open editor
        </button>
        <button className="btn" onClick={() => request('stopEngine')}>
          <Square />
          Stop engine
        </button>
      </div>
    )
  return e.installed ? (
    <button className="btn" onClick={() => request('setup', { id: 'start' })}>
      <Play />
      Start engine
    </button>
  ) : (
    <button
      className="btn"
      onClick={() =>
        confirm(
          'Set up the workflow engine?',
          'Ultra will install a private copy of ComfyUI, Python and PyTorch. Allow about 5 GB including cache. This is optional, and none of the studios need it.',
          () => request('setup', { id: 'engine' }),
          'Install',
        )
      }
    >
      <Download />
      Install engine
    </button>
  )
}
export function Tools() {
  const [tab, setTab] = useState('Toolbox')
  return (
    <>
      <Header title="Tools" />
      <div className="tabs">
        <Glider target=".current" watch={tab} />
        {['Toolbox', 'Community projects'].map((t) => (
          <button key={t} className={tab === t ? 'current' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Toolbox' ? <Toolbox /> : <Community />}
    </>
  )
}
function Community() {
  const { state, go, request, confirm } = useApp()
  return (
    <>
      <div className="row apart spaced">
        <p>Projects from Mickmumpitz’s Free & Local, episode one.</p>
        <button className="btn" onClick={() => request('link', { kind: 'episode' })}>
          <Video />
          Watch episode <ExternalLink />
        </button>
      </div>
      <div className="panel row apart">
        <div>
          <h3>Workflow engine</h3>
          <p>Optional ComfyUI support for extra models and extensions.</p>
        </div>
        <EngineButton />
      </div>
      <div className="toolgrid">
        {projects.map((p) => {
          const installable = ['h3designer', 'panorama'].includes(p.id)
          const installed = state.engine.extensions.includes(p.id)
          return (
            <div className="panel stack" key={p.id}>
              <div className="row apart">
                <span className="sub">{p.time}</span>
                <span className="badge">{p.limit}</span>
              </div>
              <h2>{p.name}</h2>
              <p className="flex1">{p.about}</p>
              <div className="row wrap">
                {p.mode && (
                  <button className="btn" onClick={() => go(p.mode, { preset: p.preset })}>
                    Open {studio(p.mode)[1]}
                  </button>
                )}
                {p.desktop &&
                  (state.rgb.installed ? (
                    <button
                      className="btn"
                      disabled={state.rgb.running}
                      onClick={() => request('setup', { id: 'startRGB' })}
                    >
                      {state.rgb.running ? 'Running' : 'Start RGB MoCap'}
                    </button>
                  ) : state.rgb.missing.length ? (
                    <span className="sub">Needed · {state.rgb.missing.join(', ')}</span>
                  ) : (
                    <button
                      className="btn"
                      onClick={() =>
                        confirm(
                          'Install RGB MoCap?',
                          'This runs the project’s experimental Mac installer in a private directory. Allow 9 GB before models and about 1.2 GB of downloads. Some components are restricted to research or noncommercial use. Model terms and separate SMPL-X or MANO registration may apply.',
                          () => request('setup', { id: 'rgb' }),
                          'Install',
                        )
                      }
                    >
                      Install RGB MoCap
                    </button>
                  ))}
                {p.desktop && (
                  <button className="inline" onClick={() => request('link', { kind: 'rgb' })}>
                    Choose app
                  </button>
                )}
                {installable &&
                  !installed &&
                  (state.engine.installed ? (
                    <button
                      className="btn"
                      onClick={() =>
                        confirm(
                          'Install ' + p.name + '?',
                          'This adds a third-party node to Ultra’s workflow engine. It runs locally when you start the engine. Stop the engine before installing.',
                          () => request('setup', { id: 'extension', extension: p.id }),
                          'Install',
                        )
                      }
                    >
                      Install node
                    </button>
                  ) : (
                    <button className="btn" onClick={() => go('settings')}>
                      Set up engine
                    </button>
                  ))}
                {p.path && (!installable || installed || !state.engine.installed) && (
                  <button className="btn" onClick={() => request('link', { kind: 'local', project: p.id })}>
                    Open local UI
                  </button>
                )}
                {p.id === 'minimax' && (
                  <button
                    className="inline"
                    onClick={() => go('hub', { repo: 'ostris/ostris_h3_image_vae' })}
                  >
                    Ostris VAE
                  </button>
                )}
                {p.hf && (
                  <button className="inline" onClick={() => go('hub', { repo: p.hf })}>
                    Weights
                  </button>
                )}
                <button className="inline" onClick={() => request('link', { kind: 'docs', project: p.id })}>
                  Guide <ExternalLink />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
function Remembered() {
  const { state, request } = useApp()
  const [text, type] = useState('')
  const add = async (e) => {
    e.preventDefault()
    if (text.trim() && (await request('addFact', { text })) !== false) type('')
  }
  return (
    <div className="panel stack">
      <h2>What Ultra remembers</h2>
      <p>Every chat can use these. Add one here, or start a message with “Remember that”.</p>
      <form className="row" onSubmit={add}>
        <input
          className="input flex1"
          aria-label="Something to remember"
          placeholder="I am vegetarian, and I cook for two"
          maxLength="300"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <button className="btn" disabled={!text.trim()}>
          Remember
        </button>
      </form>
      {state.facts.length > 0 && (
        <ul className="facts-list">
          {state.facts.map((f) => (
            <li key={f.id}>
              <span className="flex1 selectable">{f.text}</span>
              <IconBtn label={'Forget: ' + f.text} onClick={() => request('removeFact', { id: f.id })}>
                <Trash2 />
              </IconBtn>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
function QuickAsk() {
  const { state, request } = useApp()
  const keys = mac ? '⌥ Space' : 'Ctrl + Shift + Space'
  return (
    <div className="panel row apart">
      <div>
        <h2>Quick Ask</h2>
        <p>Press {keys} in any app to ask Ultra without leaving what you are doing.</p>
      </div>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          aria-label="Quick Ask"
          checked={!!state.settings.quick}
          onChange={(e) => request('settings', { quick: e.target.checked })}
        />
        <i />
      </label>
    </div>
  )
}
function About() {
  const { request } = useApp()
  const [found, set] = useState(null),
    [busy, wait] = useState(false)
  return (
    <div className="panel row apart">
      <div>
        <h2>Ultra {version}</h2>
        <p>
          {found
            ? found.newer
              ? 'Version ' + found.latest + ' is available.'
              : 'You have the latest version.'
            : 'Free and open source. Ultra only checks for updates when you ask.'}
        </p>
      </div>
      <div className="row">
        <button className="btn" onClick={() => request('link', { kind: 'source' })}>
          View source
        </button>
        {found?.newer ? (
          <button className="btn primary" onClick={() => request('link', { kind: 'release' })}>
            Get {found.latest}
          </button>
        ) : (
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              wait(true)
              set((await request('update')) || null)
              wait(false)
            }}
          >
            {busy ? 'Checking' : 'Check for updates'}
          </button>
        )}
      </div>
    </div>
  )
}
function Appearance() {
  const [theme, set] = useState(localStorage.getItem('theme') || '')
  return (
    <div className="panel row apart">
      <h2>Appearance</h2>
      <div className="tabs">
        <Glider target=".current" watch={theme} />
        {[
          ['', 'Match my system'],
          ['light', 'Light'],
          ['dark', 'Dark'],
        ].map(([id, label]) => (
          <button
            key={id}
            className={theme === id ? 'current' : ''}
            aria-pressed={theme === id}
            onClick={() => {
              localStorage.setItem('theme', id)
              document.documentElement.style.colorScheme = id
              set(id)
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
export function Settings() {
  const { state, request, flash } = useApp()
  const [ports, set] = useState(() => {
      return Object.fromEntries(
        Object.entries(state.settings).filter(([, value]) => typeof value === 'number'),
      )
    }),
    [token, change] = useState('')
  async function save(data) {
    if (await request('settings', data)) {
      change('')
      flash('Settings saved')
    }
  }
  return (
    <>
      <Header title="Settings" />
      <div className="stack wide">
        <Appearance />
        <About />
        <Remembered />
        <QuickAsk />
        <div className="panel stack">
          <h2>This {machine}</h2>
          <div className="row wrap">
            <Cpu />
            {state.system.cpu} · {Math.round(state.system.memory / 2 ** 30)} GB{' '}
            {mac ? 'unified memory' : 'memory'} <span className="push" />
            <HardDrive />
            {bytes(state.system.disk)} free
          </div>
          <p>
            Everything runs on this {machine}. Ultra uses the internet to search and download models, and to
            look things up on Wikipedia or open links you paste, if you switch that on. A workflow engine you
            connect receives what you send to it.
          </p>
          <div className="row">
            {['models', 'outputs'].map((folder) => (
              <button className="btn" key={folder} onClick={() => request('reveal', { folder })}>
                <FolderOpen />
                Open {folder}
              </button>
            ))}
          </div>
        </div>
        <div className="panel stack">
          <div className="row apart">
            <h2>Hugging Face</h2>
            {state.hasToken && <span className="good">Token active</span>}
          </div>
          <p>
            Public downloads work without a token. For gated repositories, accept their terms on Hugging Face
            and enter a read token for this session. It clears when you quit.
          </p>
          <div className="row">
            <input
              className="input flex1"
              type="password"
              autoComplete="off"
              placeholder="hf_…"
              value={token}
              onChange={(e) => change(e.target.value)}
            />
            <button className="btn" disabled={!token.trim()} onClick={() => save({ token })}>
              Use token
            </button>
            {state.hasToken && (
              <button className="btn" onClick={() => save({ token: '' })}>
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="panel stack">
          <div className="row apart">
            <h2>Workflow engine</h2>
            <EngineButton />
          </div>
          <p>
            Install ComfyUI for advanced presets, node packs or custom workflows. Start it after downloading
            the models. Ultra will load its model folders automatically.
          </p>
          {state.engine.running && <p className="good">Running on 127.0.0.1:{state.engine.port}</p>}
        </div>
        <div className="panel stack">
          <h2>Local connections</h2>
          <p>
            Optional tools connect through 127.0.0.1. Change these ports if you already run your own service,
            or use a local tunnel to your GPU workstation.
          </p>
          <div className="ports">
            {Object.entries(ports).map(([id, val]) => (
              <label key={id}>
                {
                  {
                    comfy: 'ComfyUI',
                    trellis: 'TRELLIS Studio',
                    inside: 'inside-llm',
                    '4d': '4DAnyone',
                    api: 'Use in other apps',
                  }[id]
                }
                <input
                  className="input"
                  value={val || ''}
                  disabled={(id === 'comfy' && state.engine.running) || (id === 'api' && !!state.api)}
                  type="number"
                  min="1024"
                  max="65535"
                  onChange={(e) => set({ ...ports, [id]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <button className="btn self" onClick={() => save(ports)}>
            Save ports
          </button>
        </div>
      </div>
    </>
  )
}
