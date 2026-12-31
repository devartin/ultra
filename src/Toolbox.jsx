import { machine } from './system'
import React, { useEffect, useState } from 'react'
import { ArrowLeft, Check, Copy, Eye, EyeOff } from 'lucide-react'
import { IconBtn, active, key, modelName, useApp, useKept } from './shared'
import { Glider, Wave } from './motion'
import { Reply } from './Studio'
import { isChat } from '../backend/catalog.mjs'

export function Toolbox() {
  const { go, state } = useApp()
  const chats = state.library.filter(isChat).length
  const tiles = [
    {
      title: 'Compare models',
      about: 'Ask several models the same thing and see how each one answers, and how fast.',
      note: chats > 1 ? chats + ' chat models ready' : 'Needs two chat models',
      gel: 'chat',
      open: () => go(chats > 1 ? 'compare' : 'hub', chats > 1 ? {} : { task: 'chat' }),
    },
    {
      title: 'Remove a background',
      about: 'Lift the subject out of any photo and save it as a transparent PNG.',
      note: state.mesh.ready ? 'Ready' : 'Comes with the TripoSR download',
      gel: 'image',
      open: () => go('image', { preset: 'cutout' }),
    },
    {
      title: 'Use in other apps',
      about: `Let editors, scripts and other tools on this ${machine} use your models.`,
      note: state.api ? 'Sharing ' + modelName(state.api.model) : 'Off',
      gel: 'ink',
      open: () => go('server'),
    },
    {
      title: 'Ask your documents',
      about: 'Add PDFs, Word files or notes to a chat and get answers with their sources.',
      note: chats ? 'Ready' : 'Needs a chat model',
      gel: 'chat',
      open: () => go('chat', { fresh: true, documents: true }),
    },
  ]
  return (
    <div className="toolbox">
      {tiles.map((t, i) => (
        <button key={t.title} className="tool" data-gel={t.gel} style={{ '--i': i }} onClick={t.open}>
          <h2>{t.title}</h2>
          <p>{t.about}</p>
          <span>{t.note}</span>
        </button>
      ))}
    </div>
  )
}
function Title({ children, about }) {
  const { go } = useApp()
  return (
    <header>
      <div className="row">
        <IconBtn label="Back to Tools" onClick={() => go('tools')}>
          <ArrowLeft />
        </IconBtn>
        <div>
          <h1>{children}</h1>
          <p>{about}</p>
        </div>
      </div>
    </header>
  )
}

export function Compare() {
  const { state, request, go } = useApp()
  const models = state.library.filter(isChat).map(key)
  const [picked, pick] = useKept('compare.models', undefined, models.slice(0, 3)),
    [prompt, type] = useKept('compare.prompt', undefined, '')
  const chosen = picked.filter((m) => models.includes(m))
  const runs = state.jobs.filter((j) => j.compare).reverse()
  const busy = runs.some(active)
  const done = runs.filter((j) => j.speed)
  const top = Math.max(...done.map((j) => j.speed), 1)
  const ready = chosen.length > 1 && prompt.trim() && !busy
  async function start() {
    if (!ready) return
    if (runs.length && (await request('removeJobs', { ids: runs.map((j) => j.id) })) === false) return
    for (const model of chosen)
      await request('generate', {
        mode: 'chat',
        preset: 'chat',
        compare: true,
        prompt,
        model,
        maxTokens: 1024,
      })
  }
  return (
    <>
      <Title about={`Models answer one at a time, so each has the whole ${machine} to itself.`}>
        Compare models
      </Title>
      <div className="chips" role="group" aria-label="Models to compare">
        {models.map((m) => (
          <button
            key={m}
            aria-pressed={chosen.includes(m)}
            disabled={!chosen.includes(m) && chosen.length > 3}
            onClick={() => pick(chosen.includes(m) ? chosen.filter((x) => x !== m) : [...chosen, m])}
          >
            {modelName(m)}
          </button>
        ))}
      </div>
      <div className="composer slab spaced" data-gel="chat">
        <textarea
          className="flex1"
          autoFocus
          aria-label="Question for every model"
          placeholder="Ask something you already know the answer to"
          value={prompt}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            start()
          }}
        />
        <button className="btn primary big" disabled={!ready} onClick={start}>
          {busy
            ? 'Comparing'
            : chosen.length > 1
              ? 'Compare ' + chosen.length + ' models'
              : 'Choose two or more'}
        </button>
      </div>
      {runs.length > 0 && (
        <div className="versus" style={{ '--n': runs.length }}>
          {runs.map((j) => (
            <article key={j.id}>
              <h3 className="ellipsis" title={j.model}>
                {modelName(j.model)}
              </h3>
              <div className="pace">
                {j.speed ? (
                  <>
                    <strong>{Math.round(j.speed)}</strong>
                    <span className="sub">
                      tokens a second{done.length > 1 && j.speed === top ? ', the fastest' : ''}
                    </span>
                  </>
                ) : j.status === 'failed' ? (
                  <span className="error">{j.message}</span>
                ) : j.status === 'running' ? (
                  <Wave text={j.text ? 'Writing' : j.message.replace('…', '')} />
                ) : (
                  <span className="sub">{j.status === 'queued' ? 'Waiting its turn' : 'Stopped'}</span>
                )}
              </div>
              <div className="meter">
                <i style={{ width: ((j.speed || 0) / top) * 100 + '%' }} />
              </div>
              <div className="prose selectable">
                <Reply text={j.text || ''} live={active(j)} />
              </div>
              {j.status === 'done' && (
                <div className="row apart">
                  <span className="sub">{((j.ended - j.started) / 1000).toFixed(1)}s in total</span>
                  <button className="btn" onClick={() => go('chat', { model: j.model, fresh: true })}>
                    Chat with this
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  )
}

function CopyText({ text, label }) {
  const [done, set] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => set(false), 1400)
    return () => clearTimeout(timer)
  }, [done])
  return (
    <IconBtn
      label={label}
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        set(true)
      }}
    >
      {done ? <Check key="done" className="pop good" /> : <Copy key="copy" className="pop" />}
    </IconBtn>
  )
}
export function Server() {
  const { state, request, go } = useApp()
  const models = state.library.filter(isChat).map(key)
  const [choice, choose] = useKept('server.model', undefined, models[0]),
    [busy, setBusy] = useState(false),
    [shown, show] = useState(false),
    [tab, setTab] = useState('Terminal')
  const on = state.api
  const model = on?.model || (models.includes(choice) ? choice : models[0]) || ''
  const address = 'http://127.0.0.1:' + state.settings.api + '/v1',
    secret = state.settings.apiKey || '',
    name = model.split('/').at(-1)
  const samples = {
    Terminal: `curl ${address}/chat/completions \\
  -H "Authorization: Bearer $ULTRA_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${name}", "messages": [{"role": "user", "content": "Hello"}]}'`,
    Python: `from openai import OpenAI

client = OpenAI(base_url="${address}", api_key="YOUR_KEY")
reply = client.chat.completions.create(
    model="${name}",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`,
    JavaScript: `const reply = await fetch("${address}/chat/completions", {
  method: "POST",
  headers: { Authorization: "Bearer YOUR_KEY", "Content-Type": "application/json" },
  body: JSON.stringify({ model: "${name}", messages: [{ role: "user", content: "Hello" }] }),
})
console.log((await reply.json()).choices[0].message.content)`,
  }
  const act = async (method, data) => {
    setBusy(true)
    await request(method, data)
    setBusy(false)
  }
  if (!models.length)
    return (
      <>
        <Title about={`Share a chat model with editors, scripts and other tools on this ${machine}.`}>
          Use in other apps
        </Title>
        <div className="empty">
          <h2>You need a chat model first</h2>
          <button className="btn primary" onClick={() => go('hub', { task: 'chat' })}>
            Find one
          </button>
        </div>
      </>
    )
  return (
    <>
      <Title about="Any app that can talk to OpenAI’s chat API can use your model instead.">
        Use in other apps
      </Title>
      <div className={'station ' + (on ? 'on' : '')}>
        <div className="flex1">
          <h2>{busy ? <Wave text={on ? 'Stopping' : 'Starting'} /> : on ? 'Sharing' : 'Not sharing'}</h2>
          <p>
            {on
              ? modelName(on.model) + ' stays in memory until you stop.'
              : `Only this ${machine} can connect, and only with your key.`}
          </p>
        </div>
        {!on && (
          <select aria-label="Model to share" value={model} onChange={(e) => choose(e.target.value)}>
            {models.map((m) => (
              <option key={m} value={m}>
                {modelName(m)}
              </option>
            ))}
          </select>
        )}
        <button
          className="btn big"
          disabled={busy}
          onClick={() => (on ? act('stopSharing') : act('share', { model }))}
        >
          {on ? 'Stop' : 'Start sharing'}
        </button>
      </div>
      {on && (
        <>
          <dl className="facts">
            <dt>Address</dt>
            <dd className="selectable">{address}</dd>
            <CopyText text={address} label="Copy address" />
            <dt>Key</dt>
            <dd className="selectable">{shown ? secret : secret.slice(0, 6) + '•'.repeat(18)}</dd>
            <div className="row">
              <IconBtn label={shown ? 'Hide key' : 'Show key'} onClick={() => show(!shown)}>
                {shown ? <EyeOff /> : <Eye />}
              </IconBtn>
              <CopyText text={secret} label="Copy key" />
            </div>
            <dt>Model</dt>
            <dd className="selectable">{name}</dd>
            <CopyText text={name} label="Copy model name" />
          </dl>
          <div className="section">
            <h2>Try it</h2>
            <div className="tabs">
              <Glider target=".current" watch={tab} />
              {Object.keys(samples).map((t) => (
                <button key={t} className={t === tab ? 'current' : ''} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="code sample">
            <CopyText text={samples[tab]} label="Copy example" />
            <pre className="selectable">{samples[tab]}</pre>
          </div>
        </>
      )}
    </>
  )
}
