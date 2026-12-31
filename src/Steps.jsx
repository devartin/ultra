import React, { useState } from 'react'
import {
  ArrowUpRight,
  BookOpenText,
  Calculator,
  CalendarDays,
  ChevronDown,
  Globe,
  Image as Picture,
  Table2,
} from 'lucide-react'
import { bytes, packList, useApp } from './shared'
import { Wave, reduced } from './motion'

const kinds = {
  run_code: { Icon: Calculator, gel: '3d', doing: () => 'Working it out', done: () => 'Worked it out' },
  ask_table: {
    Icon: Table2,
    gel: '3d',
    doing: () => 'Reading the numbers',
    done: (s) => s.input || 'Worked it out',
  },
  count_days: {
    Icon: CalendarDays,
    gel: '3d',
    doing: () => 'Counting the days',
    done: (s) => s.input || 'Counted the days',
  },
  look_up: {
    Icon: BookOpenText,
    gel: 'voice',
    doing: (s) => 'Looking up ' + s.input,
    done: () => 'Looked up',
  },
  read_page: { Icon: Globe, gel: 'listen', doing: () => 'Reading the page', done: () => 'Read' },
  make_picture: {
    Icon: Picture,
    gel: 'image',
    doing: () => 'Setting up a picture',
    done: () => 'Started a picture',
  },
}
const digits = '0123456789'
export function Roll({ text, still }) {
  if (still || reduced()) return <span className="roll">{text}</span>
  return (
    <span className="roll" role="text" aria-label={text}>
      {[...text].map((c, i) =>
        digits.includes(c) ? (
          <span className="digit" key={i} aria-hidden="true" style={{ '--n': c, '--i': i }}>
            <i>
              {[...digits].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </i>
          </span>
        ) : (
          <span key={i} aria-hidden="true">
            {c}
          </span>
        ),
      )}
    </span>
  )
}
const brief = (text) => (/^[^\n]{1,34}$/.test(text || '') ? text : '')
function Step({ step: s, still, live }) {
  const { request } = useApp()
  const { Icon, gel, doing, done } = kinds[s.tool] || kinds.run_code
  const running = live && s.state === 'running'
  const cut = !live && s.state === 'running'
  const links = s.links || []
  const works = ['run_code', 'ask_table', 'count_days'].includes(s.tool)
  const result = works && s.state === 'done' && brief(s.output)
  const head = (
    <>
      <i className="knot">
        <Icon />
      </i>
      {running ? (
        <Wave text={doing(s).slice(0, 60)} />
      ) : (
        <span className="what">
          {cut ? 'Stopped' : s.state === 'failed' ? 'Tried, and moved on' : done(s)}
        </span>
      )}
      {result && (
        <strong>
          <Roll text={result} still={still} />
        </strong>
      )}
    </>
  )
  return (
    <li className={'step ' + (cut ? 'failed' : s.state) + (still ? ' still' : '')} data-gel={gel}>
      {works && !running && !(s.tool !== 'run_code' && result) ? (
        <details>
          <summary>
            {head}
            <ChevronDown className="turn" />
          </summary>
          {s.tool === 'run_code' && <pre className="selectable">{s.input}</pre>}
          {!result && s.output && <pre className="selectable answer">{s.output}</pre>}
        </details>
      ) : (
        <div className="line">
          {head}
          {links.length > 0 && (
            <span className="links">
              {links.map((link) => (
                <button key={link.url} className="page" onClick={() => request('read', { url: link.url })}>
                  <span className="ellipsis">{link.title}</span> <ArrowUpRight />
                </button>
              ))}
            </span>
          )}
          {!running && !links.length && !works && s.tool !== 'make_picture' && s.output && (
            <span className="sub">{s.output}</span>
          )}
        </div>
      )}
    </li>
  )
}
export function Steps({ list, live }) {
  const [still] = useState(!live)
  if (!list?.length) return null
  return (
    <ol className="steps" aria-label="What Ultra did">
      {list.map((step, i) => (
        <Step key={i} step={step} still={still} live={live} />
      ))}
    </ol>
  )
}
export function Fetching({ job, line = 'Then this starts by itself.' }) {
  const { state, request } = useApp()
  const carrier = state.jobs.find((j) => j.id === job.waits)
  if (!carrier) return null
  const pack = packList(state).find((p) => p.id === carrier.setupKey)
  const speed = / · (.+)$/.exec(carrier.message || '')?.[1]?.replace(' · ', ', ')
  return (
    <div className="fetching" data-gel={job.mode} style={{ '--done': carrier.progress || 0 }}>
      <i aria-hidden="true" />
      <div>
        <b>Getting {pack?.name || carrier.title}</b>
        <span>
          {carrier.status === 'queued'
            ? 'Waiting its turn'
            : speed || (pack ? bytes(pack.bytes) : 'Downloading')}
          . {line}
        </span>
      </div>
      <strong className="percent">{Math.floor((carrier.progress || 0) * 100)}%</strong>
      <button className="btn" onClick={() => request('cancel', { id: job.id })}>
        Cancel
      </button>
    </div>
  )
}
