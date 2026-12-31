import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { IconBtn, active, call, clean, fetching, useApp } from './shared'
import { Fetching } from './Steps'
import { bytesOf, loudness, useRecorder } from './sound'
import { hush, plain, play, utter as speak } from './attach'
import { reader } from '../backend/catalog.mjs'
import { split } from '../backend/sound.mjs'

const words = { listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', paused: 'Paused' }

export default function Talk({ ask, halt, job, close }) {
  const { state } = useApp()
  const voice = reader(useApp().state.library)
  const [phase, setPhase] = useState('listening'),
    [said, hear] = useState(''),
    [line, show] = useState({ text: '', at: 0 }),
    [problem, warn] = useState('')
  const letters = useRef(null),
    trail = useRef([])
  const talk = useRef({
    alive: true,
    phase: 'listening',
    floor: 0.01,
    heard: 0,
    quiet: 0,
    since: 0,
    spoken: 0,
    open: 0,
    turn: 0,
    line: Promise.resolve(),
    id: '',
  })
  const enter = (next) => {
    talk.current.phase = next
    setPhase(next)
  }
  const recorder = useRecorder((level) => {
    const t = talk.current,
      now = performance.now()
    trail.current = [loudness(level), ...trail.current].slice(0, 90)
    letters.current?.childNodes.forEach((letter, i) => {
      const v = trail.current[i * 4] || 0
      letter.style.fontWeight = 330 + v * 570
      letter.style.fontStretch = 72 + v * 53 + '%'
    })
    if (t.phase !== 'listening') return
    t.floor += (level - t.floor) * (level < t.floor ? 0.08 : 0.002)
    if (level > Math.max(0.012, t.floor * 2.4)) {
      t.heard ||= now
      t.quiet = 0
    } else if (t.heard) {
      t.quiet ||= now
      if (now - t.quiet > 950) finish()
    } else if (now - t.since > 20000) listen()
  })
  async function listen() {
    const t = talk.current
    if (!t.alive) return
    Object.assign(t, { heard: 0, quiet: 0, since: performance.now(), spoken: 0, open: 0, id: '' })
    await recorder.stop()
    if (!t.alive) return
    try {
      await recorder.start()
      enter('listening')
    } catch (e) {
      warn(e.message)
      enter('paused')
    }
  }
  async function finish() {
    const t = talk.current
    const long = t.quiet - t.heard > 220
    if (!long) return Object.assign(t, { heard: 0, quiet: 0 })
    enter('thinking')
    show({ text: '', at: 0 })
    try {
      const blob = await recorder.stop()
      const text = await call('dictate', { data: await bytesOf(blob) })
      if (!t.alive) return
      if (!text) return listen()
      hear(text)
      t.id = await ask(text)
      if (!t.id) listen()
    } catch (e) {
      warn(clean(e))
      enter('paused')
    }
  }
  function utter(text) {
    const t = talk.current,
      sentence = plain(text).trim()
    if (!sentence) return
    const turn = t.turn
    t.open++
    const done = () => {
      if (turn !== t.turn) return
      t.open--
      if (t.alive && !t.open && t.over) listen()
    }
    if (voice) {
      const made = speak(sentence, voice)
      t.line = t.line.then(async () => {
        const url = await made
        if (turn !== t.turn || !t.alive) return url && URL.revokeObjectURL(url)
        enter('speaking')
        show({ text: sentence, at: 0 })
        if (url) await play(url, (part) => show({ text: sentence, at: Math.ceil(part * sentence.length) }))
        if (turn === t.turn) done()
      })
      return
    }
    const silent = () => {
      enter('speaking')
      show({ text: sentence, at: sentence.length })
      setTimeout(done, 700 + sentence.length * 45)
    }
    if (t.mute || !speechSynthesis.getVoices().length) return silent()
    const speech = new SpeechSynthesisUtterance(sentence)

    let begun = false
    speech.onstart = () => {
      begun = true
      enter('speaking')
      show({ text: sentence, at: 0 })
    }
    speech.onboundary = (e) => show({ text: sentence, at: e.charIndex + (e.charLength || 4) })
    speech.onend = speech.onerror = done
    speechSynthesis.speak(speech)
    if (t.open === 1)
      setTimeout(() => {
        if (begun || !t.alive || turn !== t.turn) return
        t.mute = true
        speech.onend = speech.onerror = null
        speechSynthesis.cancel()
        silent()
      }, 3000)
  }
  useEffect(() => {
    const t = talk.current
    if (!t.id || job?.id !== t.id) return
    const text = job.text || '',
      over = !active(job)
    t.over = over
    const fresh = text.slice(t.spoken)
    const ready = over ? fresh : fresh.match(/^[\s\S]*(?:[.!?](?=\s)|[。！？\n])/)?.[0] || ''
    if (ready.trim()) {
      t.spoken += ready.length
      for (const line of ready.split('\n')) for (const sentence of split(line)) utter(sentence)
    } else if (over && !t.open) {
      if (job.status === 'failed') {
        warn(job.message)
        enter('paused')
      } else listen()
    }
  }, [job?.id, job?.text, job?.status])
  function interrupt() {
    warn('')
    talk.current.over = false
    talk.current.turn++
    hush()
    if (job && active(job)) halt()
    listen()
  }
  const acts = useRef({})
  acts.current = { interrupt, close }
  useEffect(() => {
    speechSynthesis.getVoices()
    listen()
    const keys = (e) => {
      if (e.key === 'Escape') acts.current.close()
      if (e.key === ' ') {
        e.preventDefault()
        acts.current.interrupt()
      }
    }
    window.addEventListener('keydown', keys)
    return () => {
      talk.current.alive = false
      hush()
      window.removeEventListener('keydown', keys)
    }
  }, [])
  return (
    <div
      className={'conversation slab is-' + phase}
      data-gel={phase === 'speaking' ? 'chat' : 'listen'}
      role="dialog"
      aria-label="Talk"
    >
      <IconBtn label="End conversation" onClick={close}>
        <X />
      </IconBtn>
      <button className="speaker" aria-live="polite" onClick={interrupt}>
        <span className="word" ref={letters} key={words[phase]} aria-label={words[phase]}>
          {[...words[phase]].map((letter, i) => (
            <span key={i} aria-hidden="true" style={{ '--i': i }}>
              {letter}
            </span>
          ))}
        </span>
      </button>
      <div className="caption">
        {fetching(job, state.jobs) ? (
          <Fetching job={job} line="Then Ultra answers." />
        ) : problem ? (
          <p>{problem}</p>
        ) : phase === 'speaking' && line.text ? (
          <p>
            <b>{line.text.slice(0, line.at)}</b>
            <span>{line.text.slice(line.at)}</span>
          </p>
        ) : (
          <p>{phase === 'thinking' ? said : phase === 'listening' ? 'Say something, then pause.' : ''}</p>
        )}
      </div>
      <span className="sub">
        Press space to interrupt, and escape to finish.
        {state.settings.web
          ? ' Only Wikipedia searches and links you paste go online.'
          : ' Everything stays on your computer.'}
      </span>
    </div>
  )
}
