import React, { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Download,
  FileAudio,
  MessageSquare,
  Mic,
  RotateCcw,
  Square,
  Subtitles,
  Trash2,
} from 'lucide-react'
import {
  Header,
  IconBtn,
  More,
  Thumb,
  active,
  call,
  clean,
  media,
  progressNote,
  remaining,
  studio,
  useApp,
  fetching,
  useEars,
} from './shared'
import { Percent, Player, Wave, morph } from './motion'
import { Fetching } from './Steps'
import { bytesOf, loudness, useRecorder } from './sound'

const clock = (s) => {
  const two = (n) => String(Math.floor(n)).padStart(2, '0')
  return (
    (s >= 3600 ? Math.floor(s / 3600) + ':' + two((s / 60) % 60) : Math.floor(s / 60)) + ':' + two(s % 60)
  )
}
const languages = [
  ['', 'Detect the language'],
  ...[
    'en',
    'es',
    'fr',
    'de',
    'it',
    'pt',
    'nl',
    'pl',
    'sv',
    'tr',
    'ru',
    'uk',
    'ar',
    'hi',
    'ja',
    'ko',
    'zh',
  ].map((id) => [id, new Intl.DisplayNames(undefined, { type: 'language' }).of(id)]),
]

function Transcript({ job }) {
  const { request, go, flash, confirm } = useApp()
  const player = useRef(null),
    [time, setTime] = useState(0)
  const source = job.files.find((f) => f.startsWith('source'))
  const video = /\.(mp4|mov|m4v|mkv|webm)$/i.test(source) && !/recording/i.test(job.title)
  const seek = (to) => {
    player.current.currentTime = to
    player.current.play?.()
  }
  async function ask(question) {
    try {
      const text = job.parts.map((p) => p.text).join(' ')
      const doc = await call('addDocument', {
        name: job.title.replace(/\.\w+$/, '') + ' transcript.txt',
        data: new TextEncoder().encode(text),
      })
      go('chat', { fresh: true, docs: [doc], initial: question })
    } catch (e) {
      flash(clean(e), true)
    }
  }
  return (
    <div className="transcript">
      <div className="listening">
        {video ? (
          <video
            ref={player}
            controls
            src={media(job, source)}
            onTimeUpdate={(e) => setTime(e.target.currentTime)}
          />
        ) : (
          <Player
            ref={player}
            src={media(job, source)}
            plain={job.duration > 900}
            duration={job.duration}
            onTime={setTime}
          />
        )}
      </div>
      <div className="lines selectable">
        {job.parts.map((p) => (
          <p key={p.start} className={time >= p.start && time < p.end ? 'now' : ''}>
            <button aria-label={'Play from ' + clock(p.start)} onClick={() => seek(p.start)}>
              {clock(p.start)}
            </button>
            {p.text}
          </p>
        ))}
      </div>
      <div className="row wrap">
        <button className="btn" onClick={() => ask('Summarize this recording in five short points.')}>
          <MessageSquare />
          Ask about it
        </button>
        <button className="btn" onClick={() => request('save', { id: job.id, name: 'transcript.txt' })}>
          <Download />
          Save text
        </button>
        <button className="btn" onClick={() => request('save', { id: job.id, name: 'subtitles.srt' })}>
          <Subtitles />
          Save subtitles
        </button>
        <More>
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(job.text)
              flash('Transcript copied')
            }}
          >
            <Copy /> Copy text
          </button>
          <button
            className="error"
            onClick={() =>
              confirm(
                'Delete this transcript?',
                'The transcript and Ultra’s copy of the recording will be removed.',
                () => request('removeJob', { id: job.id }),
              )
            }
          >
            <Trash2 /> Delete
          </button>
        </More>
        <span className="sub push">
          {clock(job.duration)}
          {job.language && ', ' + new Intl.DisplayNames(undefined, { type: 'language' }).of(job.language)}
        </span>
      </div>
    </div>
  )
}

export default function Listen() {
  const { state, request, flash, opts } = useApp()
  const [chosen, choose] = useState(opts.job || ''),
    [language, speak] = useState(''),
    [seconds, tick] = useState(0)
  const bars = useRef(null),
    levels = useRef(Array(64).fill(0)),
    began = useRef(0),
    beat = useRef(0)
  const recorder = useRecorder((level) => {
    const now = performance.now()
    if (now - beat.current < 45) return
    beat.current = now
    levels.current = [...levels.current.slice(1), loudness(level)]
    bars.current?.childNodes.forEach((bar, i) => (bar.style.scale = '1 ' + Math.max(0.04, levels.current[i])))
    tick(Math.floor((now - began.current) / 1000))
  }, keep)
  const past = state.jobs
    .filter((j) => j.mode === 'listen' && (active(j) || j.status === 'done' || j.source))
    .slice(0, 30)
  const job = state.jobs.find((j) => j.id === chosen) || past[0]
  const ready = state.listen.ready
  async function submit(file, data) {
    const id = await request('generate', {
      mode: 'listen',
      preset: 'whisper',
      language,
      input: { name: file.name, ...(data ? { data } : {}) },
      path: data ? undefined : window.ultra.pathFor(file),
      get: ready ? undefined : 'listen',
    })
    if (id) choose(id)
  }
  async function retry(job) {
    const id = await request('generate', {
      mode: 'listen',
      preset: 'whisper',
      language: job.language || '',
      again: job.id,
      get: ready ? undefined : 'listen',
    })
    if (id) choose(id)
  }
  async function keep(blob) {
    const at = new Date().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    return submit({ name: 'Recording ' + at.replace(/[:/\\]/g, '.') + '.webm' }, await bytesOf(blob))
  }
  async function record() {
    if (recorder.on) {
      const blob = await recorder.stop()
      return blob && keep(blob)
    }
    try {
      began.current = performance.now()
      tick(0)
      await recorder.start()
    } catch (e) {
      flash(e.message, true)
    }
  }
  useEffect(() => {
    if (opts.started) return
    opts.started = true
    if (opts.file) submit(opts.file)
    else if (opts.record) record()
  }, [])
  const drop = (e) => {
    e.preventDefault()
    if (e.dataTransfer.files[0]) submit(e.dataTransfer.files[0])
  }
  return (
    <>
      <Header title="Listen">
        <select aria-label="Language" value={language} onChange={(e) => speak(e.target.value)}>
          {languages.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </Header>
      <div className="workspace solo" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
        <div className="canvas">
          {recorder.on ? (
            <div className="recording">
              <div className="levels" ref={bars} aria-hidden="true">
                {levels.current.map((_, i) => (
                  <i key={i} />
                ))}
              </div>
              <strong className="percent">{clock(seconds)}</strong>
            </div>
          ) : fetching(job, state.jobs) ? (
            <div className="recording">
              <Fetching job={job} line="Then Ultra writes it down." />
            </div>
          ) : job && active(job) ? (
            <div className="recording">
              <div className="drafting selectable">
                {job.text || <Wave text={progressNote(job, state.jobs).replace('…', '')} />}
              </div>
              <div className="row">
                {job.progress > 0 && <Percent value={job.progress} />}
                <div className="flex1">
                  <b>{progressNote(job, state.jobs)}</b>
                  <div className="sub">{remaining(job)}</div>
                </div>
                <button className="btn" onClick={() => request('cancel', { id: job.id })}>
                  Cancel
                </button>
              </div>
            </div>
          ) : job?.status === 'failed' || job?.status === 'cancelled' ? (
            <div className="recording">
              <p className="error">{job.message}</p>
              {(job.source || job.origin) && (
                <div className="row">
                  <button className="btn primary" onClick={() => retry(job)}>
                    <RotateCcw />
                    Try again
                  </button>
                  {job.source && <span className="sub">Your recording is safe.</span>}
                </div>
              )}
            </div>
          ) : job ? (
            <Transcript key={job.id} job={job} />
          ) : (
            <div className="centerintro blank">
              <h2>{studio('listen')[3]}</h2>
              <p>Drop a recording or video anywhere here, or record something now.</p>
            </div>
          )}
        </div>
        {past.length > 1 && !recorder.on && (
          <div className="film" aria-label="Earlier recordings">
            {past.map((j) => (
              <button
                key={j.id}
                title={j.title}
                aria-label={j.title}
                aria-current={j.id === job?.id ? 'true' : undefined}
                onClick={() => morph(() => choose(j.id))}
              >
                <Thumb job={j} />
              </button>
            ))}
          </div>
        )}
        <div className="composer slab" style={{ gridRow: 3 }}>
          <div className="flex1">
            <p>
              {recorder.on
                ? 'Recording. Nothing leaves your computer.'
                : 'Audio or video, in almost any language. You get text, timestamps and subtitles.'}
            </p>
          </div>
          {!recorder.on && (
            <label className="btn big pickfile">
              <FileAudio />
              Choose a file
              <input
                type="file"
                aria-label="Choose a recording"
                accept="audio/*,video/*,.mkv,.opus"
                onChange={(e) => {
                  if (e.target.files[0]) submit(e.target.files[0])
                  e.target.value = ''
                }}
              />
            </label>
          )}
          <button className="btn primary big" onClick={record}>
            {recorder.on ? <Square key="stop" className="pop" /> : <Mic key="mic" className="pop" />}
            {recorder.on ? 'Finish' : 'Record'}
          </button>
        </div>
      </div>
    </>
  )
}

export function Dictate({ onText }) {
  const { flash } = useApp()
  const ears = useEars()
  const [busy, set] = useState(false)
  const ring = useRef(null)
  const recorder = useRecorder((level) => ring.current?.style.setProperty('--level', loudness(level)))
  async function toggle() {
    if (!recorder.on && !ears()) return

    try {
      if (!recorder.on) return await recorder.start()
      const blob = await recorder.stop()
      set(true)
      const text = await call('dictate', { data: await bytesOf(blob) })
      if (text) onText(text)
      else flash('Ultra did not hear any words. Try again, a little closer.')
    } catch (e) {
      flash(clean(e), true)
    } finally {
      set(false)
    }
  }
  return (
    <span className={'dictate ' + (recorder.on ? 'on' : busy ? 'busy' : '')} ref={ring}>
      <IconBtn label={recorder.on ? 'Finish dictating' : 'Dictate'} disabled={busy} onClick={toggle}>
        {recorder.on ? <Square key="stop" className="pop" /> : <Mic key="mic" className="pop" />}
      </IconBtn>
    </span>
  )
}
