import { mac, machine } from './system'
import React, { useCallback, useLayoutEffect, useMemo, memo, useRef, useState, useEffect } from 'react'
import Markdown from 'react-markdown'
import {
  ArrowUp,
  Plus,
  Copy,
  Trash2,
  Paperclip,
  ArrowDown,
  Pencil,
  WandSparkles,
  Volume2,
  FileText,
  Check,
  Download,
  UploadCloud,
  RefreshCw,
  ChevronDown,
  X,
  SlidersHorizontal,
  Square,
  AudioLines,
  BookOpenText,
  RotateCcw,
} from 'lucide-react'
import guide from '../docs/4D.md?raw'
import {
  bytes,
  Modal,
  studio,
  Header,
  useApp,
  packList,
  active,
  IconBtn,
  Status,
  modelName,
  labelled,
  talks,
  finished,
  progressNote,
  useKept,
  lastUsed,
  media,
  assistants,
  ownAssistants,
  when,
  Thumb,
  clean,
  call,
  ModelMark,
  chosenChat,
  fetching,
  useEars,
  weigh,
} from './shared'
import { Player, Glider, Wave, blocks, morph, reduced, rehypeWords, useFlow, useFollow } from './motion'
import { useRich } from './rich'
import Paint from './Paint'
import Run, { runnable } from './Run'
import Talk from './Talk'
import { Dictate } from './Listen'
import { route } from '../backend/intent.mjs'
import { key, isChat, isImage, isSong, reader, senses, speakers } from '../backend/catalog.mjs'
import { familyOf, makers, sizesFor } from '../backend/recipes.mjs'
import {
  bestChat,
  packKey,
  painters as paintersIn,
  painting as paintingFor,
  starter,
} from '../backend/auto.mjs'
import { Fetching, Steps } from './Steps'
import Looks from './Looks'
import { aloud, hearing, hush, sample, seeing, voiceName, watching } from './attach'
import { EngineButton } from './Manage'
import { Result } from './Results'

const taskOf = {
  chat: 'chat',
  image: 'image',
  video: 'text-to-video',
  '3d': 'image-to-3d',
  voice: 'text-to-speech',
  listen: 'automatic-speech-recognition',
}
export function Setup({ id }) {
  const { state, download, go } = useApp()
  const p = packList(state).find((p) => p.id === id)
  const job = state.jobs.find((j) => j.setupKey === id && active(j))
  if (!p || p.ready) return null
  return (
    <div className="setup stack">
      <div className="row">
        <ModelMark mode={p.mode} />
        <div>
          <b>{p.name}</b>
          <div className="sub">One-time download, {bytes(weigh([p], state.library))}</div>
        </div>
      </div>
      {job ? (
        <Status job={job} />
      ) : (
        <>
          <p>{p.description}. Download it once, then use it offline.</p>
          <button className="btn primary" onClick={() => download(p)}>
            <Download />
            Get {p.name}
          </button>
          <button className="inline" onClick={() => go('hub', { task: taskOf[p.mode] })}>
            Explore other models
          </button>
        </>
      )}
    </div>
  )
}
function Tokens({ rows }) {
  const [index, choose] = useState(0)
  const current = rows[index]
  return (
    <details className="tokens">
      <summary>
        <SlidersHorizontal />
        Token probabilities · {rows.length} tokens
        <ChevronDown />
      </summary>
      <p>Choose a token to see which alternatives the model considered. Up to 128 tokens are shown.</p>
      <div className="pieces">
        {rows.map(({ t, p }, i) => (
          <button
            key={i}
            className={i === index ? 'chosen' : ''}
            onClick={() => choose(i)}
            style={{ background: 'rgba(127,178,255,' + (0.08 + p / 160) + ')' }}
            title={p + '%'}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="stack narrow">
        {current.alts.map(([text, p], i) => (
          <div className="row" key={i}>
            <code className="ellipsis">{text}</code>
            <div className="meter flex1">
              <i style={{ width: p + '%' }} />
            </div>
            <span className="sub">{p}%</span>
          </div>
        ))}
      </div>
    </details>
  )
}
function Code({ children }) {
  const { flash } = useApp()
  const box = useRef(null)
  const language = children?.props?.className?.match(/language-([\w+#-]+)/)?.[1]
  return (
    <div className="code">
      {language && <span className="language">{language}</span>}

      <IconBtn
        label="Copy code"
        onClick={async () => {
          await navigator.clipboard.writeText(box.current.innerText)
          flash('Code copied')
        }}
      >
        <Copy />
      </IconBtn>
      <pre ref={box}>{children}</pre>
      {runnable(language) && <Run language={language} read={() => box.current.innerText} />}
    </div>
  )
}
const markdown = { img: () => null, a: ({ children }) => <span>{children}</span>, pre: Code }

const Prose = memo(({ text }) => {
  const rich = useRich(text)
  return (
    <Markdown remarkPlugins={rich.remark} rehypePlugins={rich.rehype} components={markdown}>
      {rich.text}
    </Markdown>
  )
})
const Piece = memo(({ text }) => {
  const rich = useRich(text, rehypeWords)
  return (
    <Markdown remarkPlugins={rich.remark} rehypePlugins={rich.rehype} components={markdown}>
      {rich.text}
    </Markdown>
  )
})
export function Reply({ text, live }) {
  const flow = useFlow(text, live)
  if (flow.settled) return <Prose text={text} />
  return (
    <div className={'flow ' + (flow.text && flow.flowing ? 'writing' : '')}>
      {blocks(flow.text).map((part, i) => (
        <Piece key={i} text={part} />
      ))}
    </div>
  )
}
function CopyBtn({ text }) {
  const [done, set] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => set(false), 1400)
    return () => clearTimeout(timer)
  }, [done])
  return (
    <IconBtn
      label="Copy answer"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        set(true)
      }}
    >
      {done ? <Check key="done" className="pop good" /> : <Copy key="copy" className="pop" />}
    </IconBtn>
  )
}
const saved = chosenChat()
const remember = (values) => localStorage.setItem('chat', JSON.stringify(Object.assign(saved, values)))

function Speak({ text }) {
  const [on, set] = useState(false)
  const { state } = useApp()
  useEffect(() => hush, [])
  return (
    <IconBtn
      label={on ? 'Stop reading' : 'Read aloud'}
      onClick={() => {
        if (on) {
          hush()
          return set(false)
        }
        set(true)
        aloud(text, state.library).then(() => set(false))
      }}
    >
      {on ? <Square key="stop" className="pop" /> : <Volume2 key="read" className="pop" />}
    </IconBtn>
  )
}
function Revise({ text, save, close }) {
  const [value, set] = useState(text)
  return (
    <div className="revise slab" data-gel="chat">
      <textarea
        autoFocus
        aria-label="Edit message"
        value={value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          save(value)
        }}
      />
      <div className="row">
        <span className="sub">The original conversation stays as it is.</span>
        <button className="btn push" onClick={close}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!value.trim() || value.trim() === text}
          onClick={() => save(value)}
        >
          Send again
        </button>
      </div>
    </div>
  )
}
function RoleEditor({ role, save, close }) {
  const [name, setName] = useState(role.name),
    [text, setText] = useState(role.text)
  return (
    <Modal title={role.id ? 'Edit role' : 'New role'} close={close}>
      <label className="field">
        Name
        <input
          className="input"
          autoFocus
          maxLength="40"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="field">
        What should it always do?
        <textarea
          className="input"
          rows="6"
          maxLength="3000"
          placeholder="You are my cooking coach. Suggest meals from what I have, for two people, in under 30 minutes."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="row end">
        {role.id && (
          <button className="btn" onClick={() => save({ id: role.id })}>
            Delete role
          </button>
        )}
        <button
          className="btn primary"
          disabled={!name.trim() || !text.trim()}
          onClick={() => save({ id: role.id, name: name.trim(), text: text.trim() })}
        >
          Save role
        </button>
      </div>
    </Modal>
  )
}
const powers = ({ see, hear }) => (see && hear ? ' (sees, hears)' : see ? ' (sees)' : hear ? ' (hears)' : '')
const Threads = memo(function Threads({ list, thread, fresh }) {
  const { go } = useApp()
  return (
    <nav className="threads" aria-label="Conversations">
      <button className="btn" onClick={fresh}>
        <Plus />
        New chat
      </button>
      {list.map((j) => (
        <button
          className="thread"
          key={j.thread}
          aria-current={j.thread === thread ? 'true' : undefined}
          onClick={() => go('chat', { thread: j.thread })}
        >
          <b className="ellipsis">{j.title}</b>
          <span className="sub">{when(j.created)}</span>
        </button>
      ))}
    </nav>
  )
})
const Exchange = memo(function Exchange({ job: j, last, waiting, revising, note, getting, acts }) {
  const { state, go, request, confirm } = useApp()
  return (
    <div className={'exchange ' + (active(j) ? 'arriving' : '')}>
      {j.images?.length > 0 && (
        <div className={'shown ' + (j.film ? 'reel' : '')}>
          {j.images.map((name) => (
            <img key={name} src={media(j, name)} alt="" />
          ))}
        </div>
      )}
      {j.sounds?.map((name) => (
        <div className="heard" key={name}>
          <Player src={media(j, name)} />
        </div>
      ))}
      {revising ? (
        <Revise
          text={j.prompt}
          save={(text) => acts.current.resend(j, text)}
          close={() => acts.current.revise(null)}
        />
      ) : (
        !j.drawn && (
          <div className="said">
            {j.mode === 'chat' && !active(j) && !waiting && (
              <IconBtn label="Edit message" onClick={() => acts.current.revise(j.id)}>
                <Pencil />
              </IconBtn>
            )}
            <div className="bubble selectable">{j.asked || j.prompt}</div>
          </div>
        )
      )}
      {j.remembered && (
        <button className="kept" onClick={() => go('settings')}>
          <Check /> Remembered for next time
        </button>
      )}
      {j.mode !== 'chat' ? (
        <div className="made">
          <Result job={j} />
        </div>
      ) : (
        <>
          {getting ? (
            <Fetching job={j} line="Then Ultra answers." />
          ) : (
            <span className="sub">{modelName(j.model)}</span>
          )}
          <Steps list={j.steps} live={active(j)} />
          {j.thinking && (
            <details className="thinking selectable">
              <summary>
                {active(j) && !j.text ? 'Follow its thinking' : 'How it got there'} <ChevronDown />
              </summary>
              <p>{j.thinking}</p>
            </details>
          )}
          <div className="prose selectable">
            <Reply text={j.text || ''} live={active(j)} />
          </div>
          {j.sources?.length > 0 && !active(j) && (
            <details className="sources">
              <summary>
                {j.sources.length === 1 ? '1 passage used' : j.sources.length + ' passages used'}{' '}
                <ChevronDown />
              </summary>
              <ol>
                {j.sources.map((s, n) => (
                  <li key={n} className="selectable">
                    <b>
                      {s.name}
                      {s.page > 0 && ', page ' + s.page}
                    </b>
                    <p>{s.text}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {j.insights?.length > 0 && <Tokens rows={j.insights} />}
          {!finished(j) ? (
            <>
              {active(j) ? (
                !j.text && !getting && !(j.steps?.at(-1)?.state === 'running') && <Wave text={note} />
              ) : (
                <Status job={j} />
              )}
              {!active(j) && last && (
                <button className="btn" onClick={() => acts.current.again(j)}>
                  <RotateCcw />
                  Try again
                </button>
              )}
            </>
          ) : (
            <div className="row">
              {last && (
                <IconBtn label="Regenerate answer" onClick={() => acts.current.again(j)}>
                  <RotateCcw />
                </IconBtn>
              )}
              <CopyBtn text={j.text} />
              <Speak text={j.text} />
              <IconBtn
                label="Send to Voice"
                onClick={() =>
                  go('voice', {
                    initial: j.text,
                    preset:
                      state.zonos.ready && j.text.length <= 1000
                        ? 'zonos'
                        : reader(state.library)
                          ? 'speech'
                          : 'system',
                  })
                }
              >
                <AudioLines />
              </IconBtn>
              {j.files?.length > 0 && (
                <IconBtn
                  label="Export Markdown"
                  onClick={() => request('save', { id: j.id, name: j.files[0] })}
                >
                  <Download />
                </IconBtn>
              )}
              <IconBtn
                label="Delete exchange"
                onClick={() =>
                  confirm(
                    'Delete exchange?',
                    'The prompt and its answer will be removed from this conversation.',
                    () => request('removeJob', { id: j.id }),
                  )
                }
              >
                <Trash2 />
              </IconBtn>
              {last && j.checkable && (
                <button className="inline check" onClick={() => acts.current.again(j, { web: true })}>
                  <BookOpenText /> Check this on Wikipedia
                </button>
              )}
              {j.status === 'cancelled' ? (
                <span className="sub push">Stopped early</span>
              ) : (
                j.speed > 0 && <span className="sub push">{j.speed.toFixed(0)} tokens/s</span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
})
function Chat() {
  const { state, request, go, opts, flash, confirm } = useApp()
  const models = state.library.filter(isChat)
  const ears = useEars()
  const [pick, setModel] = useState(
      () =>
        opts.model ||
        (saved.chosen &&
          ((opts.thread && state.jobs.find((j) => j.thread === opts.thread && j.mode === 'chat')?.model) ||
            saved.model)) ||
        '',
    ),
    [thread, select] = useKept(
      'thread',
      opts.thread ?? (opts.fresh || opts.run || opts.initial != null ? '' : undefined),
      '',
    ),
    [submitted, update] = useState('')
  const memory = state.system.memory
  const automatic = !models.some((f) => key(f) === pick)
  const model = automatic ? bestChat(state.library, memory) : pick
  const [draft, set] = useKept('chat', opts.run ? '' : opts.initial, ''),
    [temperature, temp] = useState(saved.temperature ?? 0.7),
    [maxTokens, limit] = useState(saved.maxTokens ?? 1024),
    [system, instruct] = useState(saved.system || ''),
    [think, ponder] = useState(saved.think || false),
    [handy, setHandy] = useState(saved.handy !== false),
    [docs, setDocs] = useKept(
      'chat.docs',
      opts.docs ?? (opts.fresh || opts.run ? [] : opts.thread ? null : undefined),
      null,
    ),
    [pics, setPics] = useState([]),
    [reading, setReading] = useState(''),
    [assistant, cast] = useState(null),
    [own, setOwn] = useState(ownAssistants),
    [editing, edit] = useState(null),
    [advanced, toggle] = useState(opts.preset === 'tokens'),
    [inspectTokens, inspect] = useState(opts.preset === 'tokens')
  const turns = state.jobs.filter((j) => (thread && j.thread === thread) || j.id === submitted)
  const redoing = turns.find((j) => j.replaces && active(j))
  const jobs = turns
    .filter((j) => !redoing || j === redoing || ![j.id, j.replaces].includes(redoing.replaces))
    .reverse()
  const [shownTurns, showTurns] = useState(40)
  useEffect(() => showTurns(40), [thread])
  const acts = useRef({}),
    sending = useRef(false)
  const { view, log, stick, away, latest: jump } = useFollow()
  const [literal, answerInWords] = useState(false),
    [revising, revise] = useState(null),
    [talking, converse] = useState(false)
  const spoken = jobs.findLast((j) => j.mode === 'chat')
  const latest = jobs.at(-1),
    waiting = active(latest)
  useLayoutEffect(() => {
    if (latest?.thread) select(latest.thread)
  }, [latest?.id])
  useEffect(
    () => remember({ temperature, maxTokens, system, think, handy }),
    [temperature, maxTokens, system, think, handy],
  )
  const conversations = useMemo(() => talks(state.jobs), [state.jobs])
  useEffect(() => {
    if (opts.run && opts.initial) send(opts.initial)
    if (opts.files?.length) attach(opts.files)
    if (opts.talk && ears()) converse(true)
  }, [])
  const painters = paintersIn(state.library)
  const plan = useMemo(() => {
    const found = literal || pics.length || revising ? { mode: 'chat' } : route(draft)
    return found
  }, [draft, literal, pics.length, painters.length, revising])
  const gel = plan.mode
  useEffect(() => {
    if (!draft) answerInWords(false)
  }, [!draft])
  useEffect(() => {
    if (model && !waiting) call('prepare', { model })
  }, [model])
  const need = { see: pics.some((p) => p.kind !== 'sound'), hear: pics.some((p) => p.kind === 'sound') }
  const able = bestChat(state.library, memory, need, model)
  const suited = (job) => {
    const wants = { see: job?.images?.length > 0, hear: job?.sounds?.length > 0 && !job.film }
    const found = bestChat(state.library, memory, wants, pick)
    const get = found ? undefined : starter('chat', memory, wants)
    return { model: found || packKey(get), get }
  }

  const can = senses(state.library, able)
  const wanted = able ? null : packList(state).find((p) => p.id === starter('chat', memory, need))

  const needed = (mode) => packList(state).find((p) => p.id === starter(mode, memory))
  const coming = (pack) => {
    if (!pack) return ''
    const job = state.jobs.find((j) => j.setupKey === pack.id && active(j))
    return job
      ? pack.name + ' is on its way, ' + Math.floor((job.progress || 0) * 100) + '%'
      : 'Ultra gets ' + pack.name + ' first, ' + bytes(weigh([pack], state.library))
  }
  const film = pics.some((p) => p.kind === 'video')

  const defaults = film
    ? 'What happens in this video?'
    : pics.some((p) => p.kind === 'sound')
      ? 'What do you hear in this recording?'
      : pics.length
        ? 'What is in this picture?'
        : ''
  const attached = docs ?? spoken?.documents ?? []
  const roles = [...assistants, ...own]
  const role = roles.find((a) => a.id === (assistant ?? spoken?.assistant ?? ''))
  async function attach(files) {
    for (const file of files) {
      try {
        const kind = /^(image|audio|video)\//.exec(file.type)?.[1]
        if (kind) {
          setReading(file.name)
          const added = { id: crypto.randomUUID(), kind: kind === 'audio' ? 'sound' : kind, name: file.name }
          if (kind === 'image') {
            const shot = await seeing(file)
            Object.assign(added, { frames: [shot], url: shot.url })
          } else if (kind === 'audio') Object.assign(added, { frames: [], sound: await hearing(file) })
          else {
            const seen = await watching(file, true)
            Object.assign(added, seen, { url: seen.frames[0].url })
          }
          setPics((list) =>
            kind === 'video' ? [added] : [...list.filter((p) => p.kind !== 'video'), added].slice(-4),
          )
          continue
        }
        setReading(file.name)
        const data = new Uint8Array(await file.arrayBuffer())
        const added = await call('addDocument', { name: file.name, data })
        setDocs((list) => [...(list ?? spoken?.documents ?? []), added].slice(0, 12))
      } catch (e) {
        flash(clean(e), true)
      } finally {
        setReading('')
      }
    }
  }
  async function branch(job, text) {
    revise(null)
    if (!text.trim() || waiting) return
    const next = await request('fork', { id: job.id })
    if (next === false) return
    stick.current = true
    select(typeof next === 'string' ? next : '')
    const id = await request('generate', {
      ...options,
      ...suited(job),
      thread: typeof next === 'string' ? next : '',
      prompt: text.trim(),
      documents: job.documents,
      from: job.id,
    })
    if (id) update(id)
  }
  async function say(text) {
    const id = await request('generate', {
      ...options,
      ...suited(),
      think: false,
      maxTokens: 400,
      thread: latest?.thread || thread,
      documents: attached,
      system: [
        options.system,
        'You are speaking aloud. Reply in one to three short, natural sentences. No lists, symbols or code.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      prompt: text,
    })
    if (id) update(id)
    return id
  }
  const transcript = () =>
    jobs
      .map(
        (j) =>
          '**You**\n\n' +
          (j.asked || j.prompt) +
          '\n\n**' +
          (j.mode === 'chat' ? modelName(j.model) : 'Ultra') +
          '**\n\n' +
          (j.text || '_Made a picture: ' + j.prompt + '_'),
      )
      .join('\n\n---\n\n')
  async function once(work) {
    if (sending.current) return
    sending.current = true
    try {
      return await work()
    } finally {
      sending.current = false
    }
  }
  const again = (job, more) =>
    once(async () => {
      if (waiting) return

      stick.current = true
      const id = await request('generate', {
        ...options,
        ...suited(job),
        ...more,
        prompt: job.prompt,
        replace: job.id,
      })
      if (id) update(id)
    })
  const resend = (job, text) => once(() => branch(job, text))
  const send = (text) => once(() => deliver(text))
  acts.current = { again, resend, revise, pick }
  const fresh = useCallback(() => go('chat', { model: acts.current.pick, fresh: true }), [])
  const options = {
    mode: 'chat',
    preset: 'chat',
    system: [role?.text, system].filter(Boolean).join('\n\n'),
    assistant: role?.id,
    think,
    thread,
    model,
    temperature,
    maxTokens,
    inspectTokens,
    tools: handy,
  }
  async function deliver(text = draft || defaults) {
    if (!text.trim() || reading || waiting) return
    stick.current = true
    const last = jobs.findLast((j) => j.text)
    if (text === draft && ['video', '3d', 'voice'].includes(plan.mode)) {
      set('')
      if (plan.mode === 'voice' && plan.refers && last) {
        aloud(last.text, state.library)
        return
      }
      return go(plan.mode, { initial: plan.subject, run: true })
    }
    if (text === draft && gel === 'image') {
      const id = await request('generate', {
        mode: 'image',
        preset: 'sd',
        inChat: true,
        asked: text,
        prompt: plan.subject,
        refers: plan.refers,
        model: painters.length ? key(painters[0]) : packKey(starter('image', memory)),
        get: painters.length ? undefined : starter('image', memory),
        chatModel: model,
        thread,
        ...paintingFor(
          painters[0] || packList(state).find((p) => p.id === starter('image', memory)).files[0],
          memory,
        ),
      })
      if (id) {
        update(id)
        set('')
      }
      return
    }
    const id = await request('generate', {
      ...options,
      prompt: text,
      documents: attached,
      images: pics.flatMap((p) => p.frames.map(({ name, data }) => ({ name, data }))).slice(0, 8),
      sounds: pics.filter((p) => p.sound && (p.kind === 'sound' || can.hear || wanted)).map((p) => p.sound),
      film,
      model: able || packKey(wanted.id),
      get: wanted?.id,
    })
    if (id) {
      update(id)
      if (text === draft) set('')
      setPics([])
      setDocs(null)
    }
  }
  return (
    <div className="chatview">
      {talking && (
        <Talk
          ask={say}
          job={latest}
          halt={() => request('cancel', { id: latest.id })}
          close={() => converse(false)}
        />
      )}
      {editing && (
        <RoleEditor
          role={editing}
          close={() => edit(null)}
          save={(next) => {
            const list = next.name
              ? [...own.filter((a) => a.id !== next.id), { ...next, id: next.id || crypto.randomUUID() }]
              : own.filter((a) => a.id !== next.id)
            localStorage.setItem('assistants', JSON.stringify(list))
            setOwn(list)
            cast(next.name ? list.at(-1).id : '')
            edit(null)
          }}
        />
      )}
      <Threads list={conversations} thread={thread} fresh={fresh} />
      <div className="talk">
        <header>
          <h1 className="ellipsis">{jobs[0]?.title || 'New chat'}</h1>
          {role && jobs.length > 0 && <span className="badge">{role.name}</span>}
          <div className="row">
            {models.length > 0 && (
              <select
                value={automatic ? '' : model}
                aria-label="Chat model"
                onChange={(e) => {
                  setModel(e.target.value)
                  remember({ model: e.target.value, chosen: !!e.target.value })
                }}
              >
                <option value="">Automatic, {modelName(able || model)}</option>
                {models.map((f) => (
                  <option value={key(f)} key={key(f)}>
                    {labelled(key(f), models.map(key)) + powers(senses(state.library, key(f)))}
                  </option>
                ))}
              </select>
            )}
            {jobs.length > 0 && !waiting && (
              <IconBtn
                label="Save conversation"
                onClick={() =>
                  request('saveText', {
                    name: jobs[0].title.slice(0, 60),
                    text: '# ' + jobs[0].title + '\n\n' + transcript(),
                  })
                }
              >
                <Download />
              </IconBtn>
            )}
            {jobs.length > 0 && !waiting && (
              <IconBtn
                label="Delete conversation"
                onClick={() =>
                  confirm(
                    'Delete this conversation?',
                    'All ' +
                      jobs.length +
                      (jobs.length === 1 ? ' message' : ' messages') +
                      ` and their answers will be removed from this ${machine}.`,
                    async () => {
                      if ((await request('removeJobs', { ids: jobs.map((j) => j.id) })) !== false)
                        go('chat', { model: pick, fresh: true })
                    },
                  )
                }
              >
                <Trash2 />
              </IconBtn>
            )}
            {models.length > 0 && (
              <button
                className="btn"
                onClick={() => ears() && converse(true)}
                title="Have a spoken conversation"
              >
                <AudioLines />
                Talk
              </button>
            )}
            <IconBtn label="Chat settings" aria-expanded={advanced} onClick={() => toggle(!advanced)}>
              <SlidersHorizontal />
            </IconBtn>
          </div>
        </header>
        {advanced && (
          <div className="row panel wrap options">
            <label className="field flex1">
              Creativity, {temperature.toFixed(1)}
              <input
                type="range"
                min="0"
                max="1.5"
                step=".1"
                value={temperature}
                onChange={(e) => temp(+e.target.value)}
              />
            </label>
            <label className="field flex1">
              Longest reply, about {Math.round((maxTokens * 0.75) / 50) * 50} words
              <input
                type="range"
                min="256"
                max="3072"
                step="128"
                value={maxTokens}
                onChange={(e) => limit(+e.target.value)}
              />
            </label>
            <div className="stack narrow">
              <label className="row" title="Slower. Works with models that support it, such as Qwen3.">
                <input type="checkbox" checked={think} onChange={(e) => ponder(e.target.checked)} />
                Think before answering
              </label>
              <label
                className="row"
                title="Calculates, reads data files, looks things up and makes pictures by itself"
              >
                <input type="checkbox" checked={handy} onChange={(e) => setHandy(e.target.checked)} />
                Use tools when they help
              </label>
              <label className="row" title="Shows how likely each word was">
                <input type="checkbox" checked={inspectTokens} onChange={(e) => inspect(e.target.checked)} />
                Inspect tokens
              </label>
            </div>
            <label className="instructions">
              Instructions for every chat
              <textarea
                rows="2"
                maxLength="4000"
                className="input flex1"
                placeholder="For example: Be concise. Answer in British English."
                value={system}
                onChange={(e) => instruct(e.target.value)}
              />
            </label>
            <button className="inline push" onClick={() => go('hub', { task: 'chat' })}>
              Find a model
            </button>
          </div>
        )}
        <div className="messages" ref={view}>
          <div className="log" ref={log}>
            {!jobs.length ? (
              <div className="centerintro">
                <h2>{studio('chat')[3]}</h2>
                {
                  <>
                    <p>
                      {role
                        ? role.text
                        : models.length
                          ? `Ask, or drop in documents, data, pictures, sound or video. ${state.settings.web ? 'Only Wikipedia searches and links you paste go online.' : `Everything stays on this ${machine}.`}`
                          : `Ask anything. ${coming(wanted)}, then answers. After that it works offline.`}
                    </p>
                    <div className="chips" role="group" aria-label="Role">
                      {roles.map((a) => (
                        <button
                          key={a.id}
                          aria-pressed={role?.id === a.id}
                          onClick={() => cast(role?.id === a.id ? '' : a.id)}
                          onDoubleClick={() => own.includes(a) && edit(a)}
                        >
                          {a.name}
                        </button>
                      ))}
                      <button
                        onClick={() => edit(own.includes(role) ? role : { id: '', name: '', text: '' })}
                      >
                        {own.includes(role) ? 'Edit ' + role.name : 'New role'}
                      </button>
                    </div>
                  </>
                }
              </div>
            ) : (
              <>
                {jobs.length > shownTurns && (
                  <button className="btn earlier" onClick={() => showTurns(shownTurns + 80)}>
                    Show earlier messages
                  </button>
                )}
                {jobs.slice(-shownTurns).map((j) => (
                  <Exchange
                    key={j.id}
                    job={j}
                    last={j === latest}
                    waiting={waiting}
                    revising={revising === j.id}
                    getting={fetching(j, state.jobs)}
                    note={active(j) && !j.text ? progressNote(j, state.jobs).replace('…', '') : ''}
                    acts={acts}
                  />
                ))}
              </>
            )}
          </div>
        </div>
        <button
          className={'jump ' + (away ? 'shown' : '')}
          tabIndex={away ? 0 : -1}
          aria-hidden={!away}
          onClick={jump}
        >
          <ArrowDown /> {waiting ? 'Follow the answer' : 'Latest'}
        </button>
        <div
          className="composer slab"
          data-gel={gel}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            attach([...e.dataTransfer.files])
          }}
        >
          <label
            className="iconbtn pickfile"
            title={'Add documents' + (can.see ? ', pictures or video' : '') + (can.hear ? ' and sound' : '')}
          >
            <Paperclip />
            <input
              type="file"
              multiple
              aria-label="Add documents"
              onChange={(e) => {
                attach([...e.target.files])
                e.target.value = ''
              }}
            />
          </label>

          <IconBtn
            label={state.settings.web ? 'Stop looking things up' : 'Look things up on Wikipedia'}
            aria-pressed={state.settings.web === true}
            onClick={async () => {
              const web = !state.settings.web
              if ((await request('settings', { web })) === false) return
              if (web) setHandy(true)

              flash(
                web
                  ? 'Ultra can now check Wikipedia and open links you paste. Only those go online.'
                  : 'Ultra is back to answering from memory. Nothing leaves this ' + machine + '.',
              )
            }}
          >
            <BookOpenText />
          </IconBtn>
          <div className="flex1">
            {(attached.length > 0 || pics.length > 0 || reading) && (
              <div className="attached">
                {pics.map((p, i) => (
                  <span className={'clip ' + p.kind} key={p.id}>
                    {p.url ? <img src={p.url} alt="" /> : <AudioLines />}
                    {p.kind !== 'image' && <span className="ellipsis">{p.name}</span>}
                    <IconBtn
                      label={'Remove ' + p.name}
                      onClick={() => setPics(pics.filter((_, n) => n !== i))}
                    >
                      <X />
                    </IconBtn>
                  </span>
                ))}
                {attached.map((f) => (
                  <span className="clip" key={f.id}>
                    <FileText />
                    <span className="ellipsis">{f.name}</span>
                    <IconBtn
                      label={'Remove ' + f.name}
                      onClick={() => setDocs(attached.filter((x) => x.id !== f.id))}
                    >
                      <X />
                    </IconBtn>
                  </span>
                ))}
                {reading && <Wave text="Reading" />}
              </div>
            )}
            <textarea
              autoFocus
              aria-label="Message"
              value={draft}
              onChange={(e) => set(e.target.value)}
              placeholder={
                defaults ||
                (jobs.length ? 'Reply, or ask for a picture' : 'Ask anything, or describe a picture')
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            {wanted && plan.mode === 'chat' && (draft || pics.length > 0) && (
              <div className="plan">
                <b>{coming(wanted)}, then answers</b>
              </div>
            )}
            {plan.mode !== 'chat' && (
              <div className="plan">
                <b>
                  {
                    {
                      image: painters.length
                        ? 'Makes a picture'
                        : coming(needed('image')) + ', then makes a picture',
                      video: makers(state.library, 'video').length
                        ? 'Opens Video'
                        : 'Opens Video. ' + coming(needed('video')),
                      '3d': 'Opens 3D',
                      voice:
                        reader(state.library) || state.zonos.ready
                          ? 'Reads it aloud'
                          : coming(needed('voice')) + ', then reads it aloud',
                    }[plan.mode]
                  }
                </b>
                <button className="inline" onClick={() => answerInWords(true)}>
                  Answer in words instead
                </button>
              </div>
            )}
          </div>
          <Dictate onText={(text) => set((now) => (now ? now.trimEnd() + ' ' : '') + text)} />
          {waiting ? (
            <button
              className="send stop"
              aria-label="Stop"
              onClick={() => request('cancel', { id: latest.id })}
            >
              <Square key="stop" className="pop" />
            </button>
          ) : (
            <button
              className="send"
              aria-label="Send message"
              onClick={() => send()}
              disabled={!(draft.trim() || defaults) || !!reading}
            >
              <ArrowUp key={latest?.id} className="launch" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
const presets = {
  image: [
    ['sd', 'Make a picture'],
    ['cutout', 'Remove a background'],
    ['enlarge', 'Enlarge a picture'],
  ],
  video: [['wan22', 'Make a video']],
  '3d': [['mesh', 'Photo to 3D']],
  voice: [
    ['speech', 'Natural voices'],
    ['zonos', 'Match a voice'],
    ['song', 'Sing a song'],
    ['system', `${machine} voices`],
  ],
}
const expert = {
  image: [
    ['minimax', 'MiniMax H3 Image'],
    ['image', 'ComfyUI checkpoint'],
    ['custom', 'Custom workflow'],
  ],
  video: [
    ['wan', 'Wan 2.1, classic'],
    ['4d', '4DAnyone, GPU worker'],
    ['pan2', 'PAN 2'],
    ['video', 'Stable Video Diffusion'],
    ['custom', 'Custom workflow'],
  ],
  '3d': [
    ['trellis', 'TRELLIS Studio'],
    ['3d', 'Hunyuan3D 2.0'],
    ['custom', 'Custom workflow'],
  ],
}
const initial = {
  sd: { steps: 16, guidance: 7, width: 512, height: 512 },
  wan: { steps: 12, guidance: 5, width: 320, height: 192, frames: 9, fps: 8 },
  wan22: {},

  speech: { speed: 1 },
  minimax: { width: 2048, height: 2048, steps: 6, guidance: 1 },
  pan2: { width: 1248, height: 704, steps: 50, guidance: 2.5, frames: 49, fps: 24 },
  image: { width: 512, height: 512, steps: 24, guidance: 7 },
  video: { width: 1024, height: 576, steps: 20, guidance: 2.5, frames: 14, fps: 6 },
  '3d': { steps: 20, guidance: 8 },
  system: { rate: 165 },
}
const examples = {
  image: 'A red fox among ferns in soft morning light, close-up wildlife photograph',
  video: 'A small red sailboat glides across a calm blue lake, sunlight rippling over the water',
  voice: 'Welcome to Ultra, your local creative studio.',
  song: '[Verse]\nMorning light across the floor\nCoffee steam and an open door\n\n[Chorus]\nOh, take it slow, take it slow\nLet the quiet river go',
}
function Upload({ audio, video = false, input, change }) {
  const { flash } = useApp()
  const [source, preview] = useState('')
  useEffect(() => {
    if (!input) {
      preview('')
      return
    }
    const url = URL.createObjectURL(input)
    preview(url)
    return () => URL.revokeObjectURL(url)
  }, [input])
  function accept(file) {
    if (!file) return
    if (file.size > (video ? 100 : 20) * 1024 * 1024)
      return flash('Please choose a file up to ' + (video ? 100 : 20) + ' MB.', true)
    if (
      !(video ? /\.mp4$/i : audio ? /\.(wav|mp3|m4a|aiff?|flac)$/i : /\.(jpg|jpeg|png|webp)$/i).test(
        file.name,
      )
    )
      return flash('Unsupported file type.', true)
    change(file)
  }
  return (
    <div
      className="drop"
      onDrop={(e) => {
        e.preventDefault()
        accept(e.dataTransfer.files[0])
      }}
      onDragOver={(e) => e.preventDefault()}
    >
      {input ? (
        <>
          <div className="row apart">
            <span className="ellipsis">{input.name}</span>
            <IconBtn label="Remove reference" onClick={() => change(null)}>
              <X />
            </IconBtn>
          </div>
          {video ? (
            <video controls src={source} />
          ) : audio ? (
            <audio controls src={source} />
          ) : (
            <img src={source} />
          )}
        </>
      ) : (
        <label className="uploader">
          <UploadCloud />
          <b>{video ? 'Choose an MP4' : audio ? 'Choose a voice sample' : 'Choose an image'}</b>
          <span className="sub">
            {video
              ? 'MP4 · 100 MB max'
              : audio
                ? 'WAV, MP3, M4A, FLAC or AIFF · 20 MB max'
                : 'PNG, JPEG or WebP · 20 MB max'}
          </span>
          <input
            type="file"
            accept={video ? '.mp4' : audio ? '.wav,.mp3,.m4a,.flac,.aiff,.aif' : '.png,.jpeg,.jpg,.webp'}
            onChange={(e) => accept(e.target.files[0])}
          />
        </label>
      )}
    </div>
  )
}
function FourD() {
  const { state, request, go, flash } = useApp()
  const [help, show] = useState(false)
  const [token, set] = useState(''),
    [input, change] = useState(null),
    [views, count] = useState(6),
    [id, select] = useState('')
  const job = state.jobs.find((j) => j.id === id)
  async function submit() {
    const data = { name: input.name, data: new Uint8Array(await input.arrayBuffer()) }
    const jobId = await request('generate', { mode: 'video', preset: '4d', views, input: data })
    if (jobId) select(jobId)
  }
  return (
    <div className="workspace">
      <div className="stack">
        {help && (
          <Modal title="Set up 4DAnyone" close={() => show(false)} className="viewer">
            <div className="prose selectable">
              <Markdown
                components={{
                  a: ({ children, href }) => (
                    <span>
                      {children} <small>{href}</small>
                    </span>
                  ),
                }}
              >
                {guide}
              </Markdown>
            </div>
          </Modal>
        )}
        <div className="panel stack">
          <div className="row apart">
            <h3>4DAnyone worker</h3>
            <button className="inline" onClick={() => show(true)}>
              Setup guide
            </button>
          </div>
          <p>
            Requires a separate NVIDIA GPU with at least 22 GB of CUDA memory. Run the worker in your 4DAnyone
            environment and forward port {state.settings['4d']} to this {machine}.
          </p>
          <div className="row wrap">
            <button className="inline" onClick={() => request('saveWorker')}>
              <Download />
              Save worker
            </button>
            <button className="inline" onClick={() => go('settings')}>
              Change port
            </button>
          </div>
          {state.worker ? (
            <div className="row apart">
              <span className="good">Connected</span>
              <button className="inline" onClick={() => request('worker', { token: '' })}>
                Disconnect
              </button>
            </div>
          ) : (
            <>
              <input
                className="input"
                value={token}
                type="password"
                placeholder="Session token from worker"
                onChange={(e) => set(e.target.value)}
              />
              <button
                className="btn"
                disabled={!token}
                onClick={async () => {
                  if (await request('worker', { token: token.trim() })) set('')
                }}
              >
                Connect
              </button>
            </>
          )}
        </div>
        <p>
          Use a steady portrait clip with one person, at least 121 frames. Your clip goes to the connected
          worker for processing.
        </p>
        <Upload video input={input} change={change} />
        <label className="field">
          Camera views
          <select value={views} onChange={(e) => count(+e.target.value)}>
            <option value={6}>6 views</option>
            <option value={24}>24 views</option>
          </select>
        </label>
        <button
          className="btn primary big"
          disabled={!state.worker || !input || active(job)}
          onClick={submit}
        >
          Generate camera views
        </button>
      </div>
      <div className="canvas">
        {job ? <Result job={job} key={job.id} /> : <p>Generated camera views will appear here.</p>}
      </div>
    </div>
  )
}
async function readInput(file, voice, always) {
  if (voice && (always || !mac)) return sample(file)
  return { name: file.name, data: new Uint8Array(await file.arrayBuffer()) }
}
export function reference(opts, preset) {
  if (opts.input !== undefined && (!opts.preset || opts.preset === preset)) return opts.input
  return opts.run ? null : undefined
}
function Segments({ value, options, change }) {
  return (
    <div className="segments">
      <Glider target="[aria-pressed=true]" watch={value} />

      {options.map((name) => (
        <button key={name} aria-pressed={value === name} onClick={() => change(name)}>
          {name}
        </button>
      ))}
    </div>
  )
}
const sizes = {
  small: { Square: [512, 512], Tall: [512, 768], Wide: [768, 512] },
  large: { Square: [1024, 1024], Tall: [832, 1216], Wide: [1216, 832] },
}
function Create({ preset, prompt, type, setPreset, painting, paint }) {
  const { page, opts, state, go, request, flash } = useApp()
  const [negative, setNegative] = useKept(preset + '.negative', undefined, ''),
    [chosen, setConfig] = useKept(preset + '.config', undefined, initial[preset] || {})
  const [input, change] = useKept(preset + '.input', reference(opts, preset), null),
    [authorized, consent] = useState(false),
    [workflow, load] = useState(null)
  const [ostris, chooseVae] = useState(false),
    [lcm, chooseSampler] = useState(false)
  const [id, select] = useState(''),
    [choice, pick] = useKept(preset + '.model', opts.model, ''),
    [voice, setVoice] = useKept(preset + '.voice', undefined, ''),
    [seed, setSeed] = useKept(preset + '.seed', undefined, ''),
    [count, setCount] = useKept(preset + '.count', undefined, 1)
  const [remote, setRemote] = useState(null),
    [connecting, setBusy] = useState(false)
  const custom = preset === 'custom',
    trellis = preset === 'trellis',
    zonos = preset === 'zonos',
    system = preset === 'system',
    speech = preset === 'speech',
    song = preset === 'song',
    isVoice = page === 'voice'
  const external = custom || ['image', 'video', '3d', 'minimax', 'pan2', 'trellis'].includes(preset)
  const source = ['3d', 'trellis', 'mesh', 'video', 'cutout', 'enlarge'].includes(preset),
    attach = source || zonos || custom || page === 'image' || preset === 'pan2'
  const large = ['pan2', 'minimax'].includes(preset)
  const available = [
    ...makers(state.library).map((m) => key(m.file)),
    ...state.library.filter(isImage).map(key),
  ]
  const owned = {
    sd: available,
    wan22: makers(state.library, 'video')
      .filter((m) => !opts.alive || m.family.photo)
      .map((m) => key(m.file)),
    speech: speakers(state.library)
      .map(key)
      .filter((m) => !isSong(m)),
    song: speakers(state.library).map(key).filter(isSong),
  }[preset]
  const pack = packList(state).find(
    (p) =>
      p.id ===
      ({
        cutout: 'mesh',
        speech: 'kokoro',
        sd: starter('image', state.system.memory),
        wan22: opts.alive ? 'wan22' : starter('video', state.system.memory),
      }[preset] || preset),
  )
  const models =
    owned ||
    (large
      ? remote?.diffusionModels?.filter((name) =>
          name.toLowerCase().includes(preset === 'pan2' ? 'pan2' : 'minimax'),
        )
      : trellis
        ? remote?.profiles
        : remote?.checkpoints?.filter((name) =>
            preset === 'video'
              ? /svd|stable.video.diffusion/i.test(name)
              : preset === '3d'
                ? /hunyuan.?3d/i.test(name)
                : true,
          )) ||
    []
  const target = large
    ? models.find((s) => s.toLowerCase().includes(preset === 'pan2' ? 'pan2' : 'minimax'))
    : preset === '3d'
      ? models.find((s) => /hunyuan.?3d/i.test(s))
      : preset === 'video'
        ? models.find((s) => /svd|stable.video.diffusion/i.test(s))
        : models[0]
  const need = owned ? !models.length : large ? !target && !pack.ready : pack && !pack.ready
  const gets = !!need && !!pack && !large && !external && weigh([pack], state.library) <= state.system.disk
  const model = models.includes(choice) ? choice : target || (gets ? packKey(pack.id) : '')
  const family = ['sd', 'wan22'].includes(preset)
    ? familyOf(state.library.find((f) => key(f) === model) || pack?.files?.[0] || { repo: '', path: '' })
    : undefined
  const clones = speech && !/kokoro|soprano|tiny-voca/i.test(model)
  const matches = zonos || clones

  const job = state.jobs.find((j) => j.id === id)
  const enabled =
    (!need || gets) &&
    (!source ? (custom && workflow) || prompt.trim() : input) &&
    (!family?.starts || input) &&
    (!matches || !input || authorized) &&
    (!external || !!remote) &&
    (custom ? !!workflow : !external || !!model || large)
  const [cast, setCast] = useState([])
  useEffect(() => setCast([]), [model])

  const working = state.jobs.some((j) => j.status === 'running' && j.mode !== 'setup')
  useEffect(() => {
    if (!speech || !models.includes(model) || working) return
    let live = true
    call('voices', { model }).then(
      (list) => live && setCast(list.map((name) => ({ name, label: voiceName(name) }))),
      () => {},
    )
    return () => {
      live = false
    }
  }, [model, models.includes(model), working])
  const [style, setStyle] = useKept(preset + '.style', undefined, ''),
    [length, setLength] = useKept(preset + '.length', undefined, 'Short')
  const voices = song
    ? []
    : speech
      ? cast
      : zonos
        ? state.zonos.voices.map((name) => ({ name }))
        : state.voices
  const selectedVoice =
    (speech ? cast.find((v) => v.name === voice)?.name : voice) ||
    (zonos ? 'Savannah' : voices.find((v) => v.name.startsWith('Samantha'))?.name || voices[0]?.name || '')

  const xl = preset === 'sd' && /xl|illustrious|pony|noob/i.test(model)
  const shapes = sizesFor(family, state.system.memory) || sizes[xl ? 'large' : 'small']
  const same =
    (c) =>
    ([w, h]) =>
      w === c.width && h === c.height

  const carried = Object.entries(sizes[xl ? 'small' : 'large']).find(([, size]) => same(chosen)(size))?.[0]
  const made = family && {
    steps: family.steps,
    guidance: family.guidance,
    ...(family.video?.draft || { width: shapes.Square[0], height: shapes.Square[1] }),
  }
  const { by, ...held } = chosen
  const config = !['sd', 'wan22'].includes(preset)
    ? held
    : by !== family?.id
      ? made || { ...initial[preset], width: shapes.Square[0], height: shapes.Square[1] }
      : carried && !family
        ? { ...held, width: shapes[carried][0], height: shapes[carried][1] }
        : held
  const draft = family?.video?.draft || initial.wan,
    fine = family?.video?.full || { width: 480, frames: 33 }
  const level = [
    ['Quick draft', draft],
    ['Higher quality', fine],
  ].find(([, v]) => v.frames === config.frames && v.width === config.width)?.[0]
  const shape = Object.keys(shapes).find((name) => same(config)(shapes[name]))
  const adjust = (next) => setConfig(family ? { ...next, by: family.id } : next)
  async function connect(manual = false) {
    setBusy(true)
    try {
      setRemote(await call(trellis ? 'trellis' : 'comfy'))
    } catch (e) {
      setRemote(null)
      if (manual) flash(clean(e), true)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (external) connect()
  }, [state.engine.running])
  async function submit() {
    const first = await make(0)
    if (!first) return
    select(first)
    if (preset === 'sd') for (let n = 1; n < count; n++) await make(n)
  }
  async function make(n) {
    let data = null
    try {
      if (input && (attach || clones || family?.photo)) data = await readInput(input, isVoice, speech)
    } catch {
      flash('That recording could not be opened. Try a WAV, MP3, M4A or FLAC file.', true)
      return
    }
    return request('generate', {
      mode: page,
      preset,
      prompt: source ? '' : prompt,
      model,
      ostris,
      lcm,
      input: data,
      negative,
      ...config,
      style,
      look: looking ? look : undefined,
      styleFile: looking && styles.includes(styleFile) ? styleFile : undefined,
      strength,
      limit: song && length === 'Short' ? 2200 : undefined,
      voice: selectedVoice,
      authorized,
      seed: seed === '' ? -1 : Number(seed) + n,
      workflow,
      get: gets ? pack.id : undefined,
    })
  }

  const styles = state.library.filter((f) => f.style).map(key)
  const looking = ['sd', 'wan', 'wan22'].includes(preset)
  const [look, setLook] = useKept('look', undefined, ''),
    [styleFile, setStyleFile] = useKept(preset + '.styleFile', undefined, ''),
    [strength, setStrength] = useKept(preset + '.strength', undefined, 0.9)
  const [strokes, setStrokes] = useState(0),
    [polishing, setPolishing] = useState(false),
    [plainer, setPlainer] = useState('')
  const easel = useRef(null)
  const thinker = state.library.find(isChat)
  async function repaint() {
    const parts = await easel.current.read()
    const id = await request('generate', {
      mode: 'image',
      preset: 'sd',
      prompt,
      negative,
      model,
      steps: family ? config.steps : Math.max(20, config.steps),
      guidance: config.guidance,
      seed: -1,
      look,
      styleFile: styles.includes(styleFile) ? styleFile : undefined,
      strength,
      ...parts,
    })
    if (!id) return
    paint(null)
    setStrokes(0)
    select(id)
  }
  async function polish() {
    setPolishing(true)
    const better = await request('polish', { prompt, kind: song ? 'song' : page, model: saved.model })
    if (typeof better !== 'string') return setPolishing(false)
    setPlainer(prompt)
    const words = reduced() ? [better] : better.split(/(?<=\s)/)
    for (let n = 1; n <= words.length; n++) {
      type(words.slice(0, n).join(''))
      await new Promise((done) => setTimeout(done, 24))
    }
    setPolishing(false)
  }
  const past = state.jobs
    .filter((j) => j.mode === page && (active(j) || (j.status === 'done' && j.files?.length)))
    .slice(0, 30)
  const shown = job || (opts.input || opts.run ? undefined : past[0])
  const noun = song ? 'song' : { voice: 'speech', '3d': '3D model' }[page] || page
  const example = examples[song ? 'song' : page]
  useEffect(() => {
    if (!opts.run || opts.started || !enabled) return
    opts.started = true
    submit()
  }, [])
  const nums = {
    width: 'Width',
    height: 'Height',
    steps: 'Steps',
    guidance: 'Guidance',
    frames: 'Frames',
    fps: 'FPS',
    rate: 'Words per minute',
    speed: 'Speed',
  }
  return (
    <div className="workspace">
      <div className="canvas">
        {need && !active(shown) && !job ? (
          <Setup id={pack.id} />
        ) : painting ? (
          <Paint
            ref={easel}
            src={painting}
            onChange={setStrokes}
            close={() => {
              paint(null)
              setStrokes(0)
            }}
          />
        ) : shown ? (
          <Result
            change={
              page === 'image' &&
              available.length > 0 &&
              !['cutout', 'enlarge'].includes(shown.preset) &&
              shown.files?.length
                ? () => {
                    setPreset('sd')
                    type('')
                    paint(media(shown))
                  }
                : undefined
            }
            job={shown}
            key={shown.id}
            reusePrompt={!source && shown.prompt ? () => type(shown.prompt) : undefined}
          />
        ) : (
          <div className="centerintro blank">
            <h2>
              {preset === 'enlarge'
                ? 'Make it bigger'
                : preset === 'cutout'
                  ? 'Lift it out'
                  : studio(page)[3]}
            </h2>
            <p>
              {source
                ? 'Add an image below to begin.'
                : 'Describe it below. Your ' + noun + ' will appear here.'}
            </p>
          </div>
        )}
      </div>
      {past.length > 1 && (
        <div className="film" aria-label="Earlier results">
          {past.map((j) => (
            <button
              key={j.id}
              title={j.title}
              aria-label={j.title}
              aria-current={j.id === shown?.id ? 'true' : undefined}
              onClick={() => morph(() => select(j.id))}
            >
              <Thumb job={j} />
            </button>
          ))}
        </div>
      )}
      <div className={'composer slab ' + (source ? 'source' : '')} style={{ gridRow: 3 }}>
        {(attach || clones || family?.photo) && !painting && (
          <Upload
            audio={matches}
            input={input}
            change={(f) => {
              change(f)
              consent(false)
            }}
          />
        )}
        {(!source || ['mesh', 'cutout', 'enlarge'].includes(preset)) && (
          <div className="flex1">
            {source ? (
              <p>
                {preset === 'enlarge'
                  ? 'Adds detail and makes the picture four times as wide and tall.'
                  : preset === 'cutout'
                    ? 'Works best with one clear subject. You get a PNG with a transparent background.'
                    : 'Use one centered object on a plain background. Ultra removes the background for you.'}
              </p>
            ) : (
              <textarea
                autoFocus
                aria-label={song ? 'Lyrics' : isVoice ? 'Script' : 'Prompt'}
                value={prompt}
                readOnly={polishing}
                maxLength={zonos ? 1000 : 16000}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  if (isVoice ? !e.metaKey : e.shiftKey) return
                  e.preventDefault()
                  if (painting) strokes && prompt.trim() && repaint()
                  else if (enabled) submit()
                }}
                placeholder={
                  painting
                    ? 'What should be there instead?'
                    : song
                      ? 'Write the lyrics, or a few words about the song'
                      : isVoice
                        ? 'Enter the text to read aloud…'
                        : input && family?.edits
                          ? 'Say what to change, like “make it snow”'
                          : example || 'Describe the result…'
                }
              />
            )}
            {family?.starts && !input && <p>This model brings a picture to life. Add one to begin.</p>}
            {matches && input && (
              <label className="row sub">
                <input type="checkbox" checked={authorized} onChange={(e) => consent(e.target.checked)} />I
                have permission to use this voice.
              </label>
            )}
            {!source && (!isVoice || song) && !painting && prompt.trim() && thinker && (
              <div className="row">
                <button className="inline" disabled={polishing} onClick={polish}>
                  <WandSparkles className={polishing ? 'conjure' : ''} />
                  {song
                    ? polishing
                      ? 'Writing lyrics'
                      : 'Write lyrics from this'
                    : polishing
                      ? 'Adding detail'
                      : 'Add detail'}
                </button>
                {plainer && plainer !== prompt && !polishing && (
                  <button
                    className="inline"
                    onClick={() => {
                      type(plainer)
                      setPlainer('')
                    }}
                  >
                    Undo
                  </button>
                )}
              </div>
            )}
            {!source && !painting && !prompt && example && (
              <button className="inline self" onClick={() => type(example)}>
                Try an example
              </button>
            )}
          </div>
        )}
        {painting ? (
          <button className="btn primary big" disabled={!strokes || !prompt.trim()} onClick={repaint}>
            Change it
          </button>
        ) : (
          <button className="btn primary big" disabled={!enabled} onClick={submit}>
            {active(shown)
              ? 'Add to queue'
              : gets
                ? 'Get it and make this'
                : preset === 'cutout'
                  ? 'Remove background'
                  : preset === 'enlarge'
                    ? 'Enlarge picture'
                    : 'Generate ' + noun}
          </button>
        )}
      </div>
      <div className="controls stack">
        {external && (
          <div className="panel stack">
            <div className="row apart">
              <b>{trellis ? 'TRELLIS Studio' : 'Workflow engine'}</b>
              <button className="inline" disabled={connecting} onClick={() => connect(true)}>
                <RefreshCw className={connecting ? 'spin' : ''} />
                {remote ? 'Refresh' : 'Connect'}
              </button>
            </div>
            {remote ? (
              <span className="good">Connected locally</span>
            ) : trellis ? (
              <p>Start TRELLIS Studio on a compatible host, then check the port in Settings.</p>
            ) : (
              <EngineButton />
            )}
            <button className="inline self" onClick={() => go('settings')}>
              Connection settings
            </button>
          </div>
        )}
        {large && (
          <div className="warning">
            This preset uses {Math.ceil(pack.bytes / 1e9)} GB of weights. Use a compatible high-memory
            workstation.
          </div>
        )}
        {custom ? (
          <>
            <label className="field">
              ComfyUI API workflow
              <input
                className="input"
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const f = e.target.files[0]
                  load(null)
                  if (!f) return
                  try {
                    if (f.size > 4e6) throw Error()
                    load(JSON.parse(await f.text()))
                  } catch {
                    flash('Choose an API JSON workflow under 4 MB.', true)
                  }
                }}
              />
            </label>
            <p className="sub">
              Use a trusted API export. Ultra fills prompt, image and seed placeholders. Workflows run on your
              local engine.
            </p>
          </>
        ) : (
          models.length > 0 && (
            <div className="stack narrow">
              <label className="field">
                {trellis ? 'Generation profile' : 'Model'}
                <select value={model} onChange={(e) => pick(e.target.value)}>
                  {!model && <option value="">Choose a file…</option>}
                  {models.map((m) => (
                    <option key={m} value={m}>
                      {labelled(m, models)}
                    </option>
                  ))}
                </select>
              </label>
              {owned && (
                <button
                  className="inline self"
                  onClick={() =>
                    go('hub', {
                      task: { image: 'image', video: 'text-to-video', voice: 'text-to-speech' }[page],
                    })
                  }
                >
                  Find more models
                </button>
              )}
            </div>
          )
        )}
        {remote && !custom && !models.length && !large && (
          <p className="hint">No compatible files found. Add the checkpoint to your engine, then refresh.</p>
        )}
        {system && !voices.length && (
          <p className="hint">
            No system voices were found. Install eSpeak NG, or choose Natural voices above.
          </p>
        )}
        {song && (
          <label className="field">
            Style
            <textarea
              className="input"
              rows="3"
              placeholder="Dreamy indie pop, soft female vocals, 96 BPM"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            />
          </label>
        )}
        {song && (
          <div className="field">
            Length
            <Segments value={length} options={['Short', 'Full song']} change={setLength} />
            <span className="sub">
              {length === 'Short'
                ? 'Up to about a minute of music.'
                : 'Up to six minutes of music. This can take a long time to make.'}
            </span>
          </div>
        )}
        {isVoice && voices.length > 0 && (!input || !matches) && (
          <label className="field">
            Voice
            <select value={selectedVoice} onChange={(e) => setVoice(e.target.value)}>
              {voices.map((v, i) => (
                <option key={i} value={v.name}>
                  {v.label || v.name}
                  {v.language && !v.name.includes('(') ? ' (' + v.language.replace('_', '-') + ')' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {looking && (
          <div className="field">
            Look
            <Looks value={look} change={setLook} />
          </div>
        )}
        {preset === 'sd' && (
          <div className="field">
            Shape
            <Segments
              value={shape}
              options={Object.keys(shapes)}
              change={(name) => adjust({ ...config, width: shapes[name][0], height: shapes[name][1] })}
            />
          </div>
        )}
        {preset === 'sd' && (
          <div className="field">
            How many
            <Segments value={String(count)} options={['1', '2', '4']} change={(n) => setCount(Number(n))} />
          </div>
        )}
        {(preset === 'wan' || family?.video) && (
          <div className="field">
            Quality
            <Segments
              value={level}
              options={['Quick draft', 'Higher quality']}
              change={(name) =>
                adjust(
                  name === 'Quick draft'
                    ? made || initial.wan
                    : family
                      ? { ...made, ...family.video.full }
                      : { ...initial.wan, width: 480, height: 272, frames: 33, steps: 24, fps: 16 },
                )
              }
            />
            <span className="sub">
              {(config.frames / (config.fps || 1)).toFixed(1)} seconds of video. Rendering can take several
              minutes.
            </span>
          </div>
        )}
        {!isVoice && !source && preset !== 'minimax' && !(family && config.guidance <= 1) && (
          <label className="field">
            Leave out
            <textarea
              className="input"
              rows="2"
              placeholder="Blur, text, extra fingers"
              value={negative}
              onChange={(e) => setNegative(e.target.value)}
            />
          </label>
        )}
        {system ? (
          <label className="field">
            {config.rate} words per minute
            <input
              type="range"
              min="80"
              max="350"
              step="5"
              value={config.rate}
              onChange={(e) => adjust({ ...config, rate: +e.target.value })}
            />
          </label>
        ) : (
          !['mesh', 'cutout', 'enlarge'].includes(preset) && (
            <details>
              <summary>
                Exact settings <ChevronDown />
              </summary>
              {looking && (
                <div className="stack narrow stylefile">
                  {styles.length > 0 && (
                    <label className="field">
                      Style file
                      <select value={styleFile} onChange={(e) => setStyleFile(e.target.value)}>
                        <option value="">None</option>
                        {styles.map((m) => (
                          <option key={m} value={m}>
                            {labelled(m, styles)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {styles.includes(styleFile) && (
                    <label className="field">
                      Strength, {Math.round(strength * 100)}%
                      <input
                        type="range"
                        min="0.1"
                        max="1.5"
                        step="0.05"
                        value={strength}
                        onChange={(e) => setStrength(+e.target.value)}
                      />
                    </label>
                  )}
                  <button
                    className="inline self"
                    title="A LoRA made for the model above"
                    onClick={() => request('importModel')}
                  >
                    Add a style file
                  </button>
                </div>
              )}
              <div className="numbers">
                {Object.entries(config).map(([k, v]) => (
                  <label className="field" key={k}>
                    {nums[k]}
                    <input
                      className="input"
                      type="number"
                      value={v}
                      step={
                        k === 'guidance'
                          ? 0.5
                          : k === 'speed'
                            ? 0.1
                            : k === 'frames' && ['pan2', 'wan', 'wan22'].includes(preset)
                              ? 4
                              : 1
                      }
                      onChange={(e) => adjust({ ...config, [k]: +e.target.value })}
                    />
                  </label>
                ))}
                <label className="field">
                  Seed
                  <input
                    className="input"
                    placeholder="Random"
                    type="number"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                  />
                </label>
              </div>
              {preset === 'minimax' && (
                <div className="stack narrow">
                  <label className="row">
                    <input type="checkbox" checked={lcm} onChange={(e) => chooseSampler(e.target.checked)} />
                    Use LCM sampler
                  </label>
                  <label className="row">
                    <input type="checkbox" checked={ostris} onChange={(e) => chooseVae(e.target.checked)} />
                    Use Ostris H3 VAE
                  </label>
                  {ostris && (
                    <button
                      className="inline self"
                      onClick={() => go('hub', { repo: 'ostris/ostris_h3_image_vae' })}
                    >
                      Find the FP16 VAE
                    </button>
                  )}
                </div>
              )}
            </details>
          )
        )}
      </div>
    </div>
  )
}
export default function Studio() {
  const { page, opts, state } = useApp()
  const words = useKept(page + '.prompt', opts.initial, ''),
    lyrics = useKept(page + '.lyrics', undefined, '')
  const choices = presets[page]
  const usual = page === 'voice' && state.zonos.ready && !reader(state.library) ? 'zonos' : choices?.[0][0]
  const special = [
    'cutout',
    'enlarge',
    'song',
    'custom',
    'video',
    '4d',
    'minimax',
    'image',
    'pan2',
    'trellis',
    '3d',
  ]
  const [preset, setPreset] = useKept(
    page + '.engine',
    opts.preset ||
      (opts.model && page === 'image' ? 'sd' : undefined) ||
      (opts.run && !opts.input && special.includes(lastUsed(page + '.engine')) ? usual : undefined),
    usual,
  )
  const [painting, paint] = useState(null)
  if (page === 'chat') return <Chat />
  const [prompt, type] = preset === 'song' ? lyrics : words
  return (
    <>
      <Header title={studio(page)[1]}>
        <select
          aria-label="Engine"
          value={preset}
          onChange={(e) => {
            paint(null)
            setPreset(e.target.value)
          }}
        >
          {choices.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
          {expert[page] && (
            <optgroup label="For experts">
              {expert[page].map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Header>
      {preset === '4d' ? (
        <FourD />
      ) : (
        <Create
          key={preset}
          preset={preset}
          prompt={prompt}
          type={type}
          setPreset={setPreset}
          painting={painting}
          paint={paint}
        />
      )}
    </>
  )
}
