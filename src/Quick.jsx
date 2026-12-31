import React, { useEffect, useRef, useState } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { active, call, finished, key } from './shared'
import { Reply } from './Studio'
import { Steps } from './Steps'
import { Wave } from './motion'
import { isChat } from '../backend/catalog.mjs'
import { route } from '../backend/intent.mjs'

export default function Quick() {
  const [models, setModels] = useState([]),
    [text, type] = useState(''),
    [thread, setThread] = useState(''),
    [job, setJob] = useState(null),
    [problem, warn] = useState('')
  const box = useRef(null),
    id = useRef('')
  const saved = JSON.parse(localStorage.getItem('chat') || '{}')
  const model = models.includes(saved.model) ? saved.model : models[0]
  const plan = route(text)
  useEffect(() => {
    const load = () => call('inspect').then((s) => setModels(s.library.filter(isChat).map(key)))
    load()
    const off = window.ultra.subscribe((jobs) => {
      const mine = jobs.find((j) => j.id === id.current)
      if (mine) {
        setJob(mine)
        setThread(mine.thread)
      }
    })
    const shown = () => {
      load()
      document.querySelector('textarea')?.select()
    }
    window.addEventListener('focus', shown)
    const size = new ResizeObserver(() => call('quickSize', { height: box.current.offsetHeight + 32 }))
    size.observe(box.current)
    return () => {
      off()
      size.disconnect()
      window.removeEventListener('focus', shown)
    }
  }, [])
  useEffect(() => {
    if (model) call('prepare', { model })
  }, [model])
  async function send() {
    const ask = text.trim()
    if (!ask) return
    warn('')
    if (plan.mode !== 'chat') {
      type('')
      return call('quickOpen', { page: plan.mode, opts: { initial: plan.subject, run: true } })
    }
    try {
      setJob({ status: 'queued', prompt: ask })
      type('')
      id.current = await call('generate', {
        mode: 'chat',
        preset: 'chat',
        prompt: ask,
        model,
        thread,
        maxTokens: 1024,
      })
    } catch (e) {
      setJob(null)
      warn(String(e.message).replace(/^.*Error: /, ''))
    }
  }
  return (
    <div className="quick" ref={box}>
      <div className="slab" data-gel={plan.mode}>
        <textarea
          autoFocus
          aria-label="Ask Ultra"
          value={text}
          placeholder={
            models.length ? 'Ask, or describe something to make' : 'Download a chat model in Ultra first'
          }
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') call('quickHide')
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        {active(job) ? (
          <button className="send stop" aria-label="Stop" onClick={() => call('cancel', { id: id.current })}>
            <Square className="pop" />
          </button>
        ) : (
          <button className="send" aria-label="Send" disabled={!text.trim()} onClick={send}>
            <ArrowUp />
          </button>
        )}
      </div>
      {(job || problem) && (
        <div className="answer">
          {problem && <p className="error">{problem}</p>}
          {job && <b className="ellipsis">{job.prompt}</b>}
          {job && <Steps key={job.id + 'steps'} list={job.steps} live={active(job)} />}
          {job && !job.text && active(job) && job.steps?.at(-1)?.state !== 'running' && (
            <Wave text={(job.message || 'Thinking').replace('…', '')} />
          )}
          {job?.text && (
            <div className="prose selectable">
              <Reply key={job.id} text={job.text} live={active(job)} />
            </div>
          )}
          {job?.status === 'failed' && <p className="error">{job.message}</p>}
          {job && finished(job) && (
            <button className="inline" onClick={() => call('quickOpen', { page: 'chat', opts: { thread } })}>
              Continue in Ultra
            </button>
          )}
        </div>
      )}
    </div>
  )
}
