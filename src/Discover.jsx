import { familyOf, lacking } from '../backend/recipes.mjs'
import { isSong, quickener } from '../backend/catalog.mjs'
import { machine } from './system'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Download, ExternalLink, Lock, Search } from 'lucide-react'
import { IconBtn, Memory, studio, useApp, call, clean, active, bytes } from './shared'
import {
  tasks,
  taskFor,
  sorts,
  fit,
  estimate,
  variants,
  recommend,
  quality,
  filesKey,
  parseHub,
} from '../backend/tasks.mjs'

const compact = (n) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
const featured = 7

const cache = new Map()
async function cached(method, args) {
  const id = method + JSON.stringify(args)
  if (!cache.has(id)) cache.set(id, await call(method, args))
  return cache.get(id)
}

const studios = ['chat', 'image', 'video', 'voice']
const powers = {
  'image-text-to-text': 'sees pictures',
  'any-to-any': 'sees and hears',
  'audio-text-to-text': 'hears sound',
}

function Get({ repo, item, primary }) {
  const { state, request, go } = useApp()
  const { paths, kind } = item
  const job = state.jobs.find((j) => j.setupKey === filesKey(repo, paths) && active(j))
  const ready = paths.every((p) => state.library.some((f) => f.repo === repo && f.path === p))
  if (ready)
    return studios.includes(kind) ? (
      <button
        className="btn action"
        onClick={() =>
          go(kind, {
            fresh: kind === 'chat',
            model: repo + '/' + item.path,
            preset: { video: 'wan22', voice: isSong(repo + '/' + item.path) ? 'song' : 'speech' }[kind],
          })
        }
      >
        Open
      </button>
    ) : (
      <span className="good row action center">
        <Check size={16} />
        Installed
      </span>
    )
  if (job)
    return (
      <button
        className="btn action filling"
        title={job.message}
        style={{ '--done': job.progress }}
        onClick={() => go('queue')}
      >
        {job.status === 'queued' ? 'Waiting' : Math.floor(job.progress * 100) + '%'}
      </button>
    )
  return (
    <button
      className={'btn action ' + (primary ? 'primary' : '')}
      disabled={item.size > state.system.disk}
      title={item.size > state.system.disk ? 'Not enough free disk space' : undefined}
      onClick={() => request('setup', { id: 'files', repo, paths })}
    >
      <Download />
      Download
    </button>
  )
}

function Repository({ id, path, back }) {
  const { request, state, go, confirm } = useApp()
  const [info, setInfo] = useState(null),
    [error, setError] = useState(''),
    [filter, setFilter] = useState(path || ''),
    [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    setError('')
    cached('repo', { repo: id }).then(
      (data) => live && setInfo(data),
      (e) => live && setError(clean(e)),
    )
    return () => {
      live = false
    }
  }, [id, attempt])
  const list = useMemo(() => {
    if (!info) return []
    const all = variants(id, info.files, info.task)
    return info.supported === false
      ? all.map((v) => (['chat', 'voice'].includes(v.kind) ? { ...v, kind: 'weights' } : v))
      : all
  }, [info, id])

  const sight = list
    .filter((v) => /mmproj/i.test(v.path))
    .sort((a, b) => /f16/i.test(b.path) - /f16/i.test(a.path) || a.size - b.size)[0]
  const pair = (v) => {
    const swift =
      v?.kind === 'chat' &&
      quickener(
        info.files.map((f) => ({ ...f, repo: id })),
        { repo: id, size: v.size },
      )
    if ((sight || swift) && ['chat', 'voice'].includes(v?.kind))
      return {
        ...v,
        paths: [...v.paths, ...(sight?.paths || []), ...(swift ? [swift.path] : [])],
        size: v.size + (sight?.size || 0) + (swift?.size || 0),
        power:
          v.kind === 'chat'
            ? [sight && (powers[info.task] || 'sees pictures'), swift && 'with a speed file']
                .filter(Boolean)
                .join(', ')
            : '',
      }
    const family = v?.family && familyOf({ repo: id, path: v.path })
    if (!family) return v
    const helpers = lacking(state.library, family, { repo: id, path: v.path }).map((f) => ({
      size: info.files.find((x) => x.path === f.path)?.size || 0,
      ...f,
    }))
    return {
      ...v,
      size: v.size + helpers.reduce((n, f) => n + f.size, 0),
      power: helpers.length ? 'includes ' + helpers.length + ' helper files' : '',
    }
  }
  const best = pair(recommend(list, state.system.memory))
  const match = (v) => v.name.toLowerCase().includes(filter.toLowerCase())
  const weights = list
    .map(pair)
    .filter((v) => v.kind !== 'support')
    .sort((a, b) => (a.kind === 'weights') - (b.kind === 'weights') || a.size - b.size)
  const support = list.filter((v) => v.kind === 'support')
  const total = list.reduce((n, v) => n + v.size, 0)
  const runnable = list.some((v) => studios.includes(v.kind))
  const row = (v) => (
    <div className="filerow" key={v.path}>
      <div className="flex1 ellipsis" title={v.paths.join('\n')}>
        {v.name}
        <div className="sub">
          {[
            quality(v.quant),
            v.power || (v.kind !== 'voice' && v.paths.length > 1 && v.paths.length + ' parts'),
          ]
            .filter(Boolean)
            .join(', ')}
        </div>
      </div>
      {studios.includes(v.kind) && <Memory size={v.size} />}
      <span className="amount">{bytes(v.size)}</span>
      <Get repo={id} item={v} />
    </div>
  )
  const everything = { paths: list.flatMap((v) => v.paths), size: total, kind: 'weights', path: '' }
  return (
    <>
      <div className="row">
        <IconBtn label="Back to results" onClick={back}>
          <ArrowLeft />
        </IconBtn>
        <h2 className="ellipsis">{id}</h2>
        <button className="inline push" onClick={() => request('link', { kind: 'hub', repo: id })}>
          Model card <ExternalLink />
        </button>
      </div>
      {error ? (
        <div className="warning">
          {error}{' '}
          <button className="inline" onClick={() => retry(attempt + 1)}>
            Retry
          </button>{' '}
          ·{' '}
          <button className="inline" onClick={() => go('settings')}>
            Settings
          </button>
        </div>
      ) : !info ? (
        <Skeleton rows={4} />
      ) : (
        <>
          <div className="row wrap">
            {info.task && (
              <span className="badge">
                {tasks.find((t) => t.pipelines.includes(info.task))?.label || info.task}
              </span>
            )}
            {info.params > 0 && <span className="badge">{compact(info.params)} parameters</span>}
            {info.context > 0 && <span className="badge">{compact(info.context)} context</span>}
            {info.license && <span className="badge">License: {info.license}</span>}
            {info.gated && (
              <span className="badge row">
                <Lock size={12} /> Approval required
              </span>
            )}
          </div>
          {info.gated && (
            <p className="hint">
              Accept the terms on the model card, then add a Hugging Face read token in{' '}
              <button className="inline" onClick={() => go('settings')}>
                Settings
              </button>
              .
            </p>
          )}
          {best ? (
            <div className="best row" data-gel={best.kind}>
              <div className="flex1">
                <b>Best match for this {machine}</b>
                <div className="sub ellipsis">
                  {[best.quant || best.name, quality(best.quant), bytes(best.size), best.power]
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </div>
              <Memory size={best.size} />
              <Get repo={id} item={best} primary />
            </div>
          ) : (
            <div className="warning">
              {info.supported === false
                ? 'Ultra’s engine does not support this architecture yet' +
                  (info.arch ? ' (' + info.arch + ')' : '') +
                  '.'
                : runnable
                  ? `Every version of this model is likely too large for this ${machine}’s memory.`
                  : 'No Ultra studio can open this model directly.'}{' '}
              You can still download it for the workflow engine or another app.
            </div>
          )}
          {weights.length > 8 && (
            <input
              className="input flex1"
              aria-label="Filter files"
              placeholder="Filter versions…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          {weights.length > 0 && (
            <div className="rows">
              {weights.filter(match).map(row)}
              {!weights.some(match) && <p className="pad">No version matches that filter.</p>}
            </div>
          )}
          {support.length > 0 && (
            <details className="support">
              <summary>Supporting files ({support.length})</summary>
              <div className="rows">{support.map(row)}</div>
            </details>
          )}
          {!list.length && <p className="pad">This repository has no downloadable model files.</p>}
          {everything.paths.length > 1 && (
            <div className="row apart">
              <span className="sub">
                Need the whole repository? {everything.paths.length} files, {bytes(total)}
              </span>
              <button
                className="btn"
                disabled={total > state.system.disk}
                onClick={() =>
                  confirm(
                    'Download every file?',
                    everything.paths.length +
                      ' files, ' +
                      bytes(total) +
                      ' in total. Most models need only one version.',
                    () => request('setup', { id: 'files', repo: id, paths: everything.paths }),
                    'Download',
                  )
                }
              >
                <Download />
                Download all
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
function Skeleton({ rows = 7 }) {
  return (
    <div className="rows" role="status" aria-label="Loading models">
      {Array.from({ length: rows }, (_, i) => (
        <div className="filerow" key={i}>
          <div className="flex1">
            <div className="bone" style={{ width: 34 + ((i * 13) % 30) + '%' }} />
            <div className="bone thin" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function Discover() {
  const { opts, state } = useApp()
  const [task, setTask] = useState(opts.task || (opts.query ? 'all' : 'chat')),
    [sort, setSort] = useState('downloads'),
    [q, setQ] = useState(opts.query || ''),
    [query, setQuery] = useState(opts.query || ''),
    [everything, showAll] = useState(false),
    [repo, open] = useState(opts.repo ? { repo: opts.repo } : null),
    [rows, setRows] = useState(null),
    [error, setError] = useState(''),
    [attempt, retry] = useState(0)
  const current = useRef(0)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(q.trim()), 350)
    return () => clearTimeout(timer)
  }, [q])
  useEffect(() => {
    const id = ++current.current
    setRows(null)
    setError('')
    cached('search', { query, task, sort }).then(
      (data) => id === current.current && setRows(data),
      (e) => id === current.current && setError(clean(e)),
    )
  }, [query, task, sort, attempt])
  const change = (text) => {
    setQ(text)

    if (/(huggingface\.co|hf\.co)\//i.test(text)) {
      const link = parseHub(text)
      if (link) {
        open(link)
        setQ('')
      }
    }
  }
  if (repo)
    return (
      <div className="stack spaced">
        <Repository key={repo.repo} id={repo.repo} path={repo.path} back={() => open(null)} />
      </div>
    )
  const chosen = taskFor(task)
  const blocked = (r) =>
    chosen.studio === 'chat' &&
    (r.supported === false || fit(estimate(r.params), state.system.memory) === 'heavy')
  const shown = rows?.filter((r) => everything || !blocked(r)) || []
  const hidden = rows?.filter(blocked).length || 0
  const exact = /^[\w.-]+\/[\w.-]+$/.test(q.trim())
  return (
    <div className="stack spaced">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (exact) open(parseHub(q))
          else setQuery(q.trim())
        }}
      >
        <label className="searchbox flex1">
          <Search />
          <input
            autoFocus
            className="input flex1"
            aria-label="Search models"
            placeholder="Search by name, or paste a Hugging Face link…"
            value={q}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
          {sorts.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </form>
      <div className="chips" role="group" aria-label="Task">
        {tasks.slice(0, featured).map((t) => (
          <button key={t.id} aria-pressed={task === t.id} onClick={() => setTask(t.id)}>
            {t.label}
          </button>
        ))}
        <select
          aria-label="More tasks"
          className={tasks.indexOf(chosen) >= featured ? 'chosen' : ''}
          value={tasks.indexOf(chosen) >= featured ? task : ''}
          onChange={(e) => setTask(e.target.value)}
        >
          <option value="" disabled>
            More tasks
          </option>
          {tasks.slice(featured).map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div className="row apart">
        <span className="sub">
          {chosen.studio
            ? 'Downloads open directly in the ' + studio(chosen.studio)[1] + ' studio.'
            : 'These download to your models folder for the workflow engine or other apps. For one-click studios, see Recommended.'}
        </span>
        {hidden > 0 && (
          <button className="inline" onClick={() => showAll(!everything)}>
            {everything ? 'Hide models that won’t run here' : 'Show ' + hidden + ' that won’t run here'}
          </button>
        )}
      </div>
      {error ? (
        <div className="warning">
          {error}{' '}
          <button className="inline" onClick={() => retry(attempt + 1)}>
            Retry
          </button>
        </div>
      ) : !rows ? (
        <Skeleton />
      ) : (
        <div className="rows">
          {!shown.length && (
            <p className="pad">
              {hidden
                ? `Every match is too large or unsupported on this ${machine}.`
                : 'No matches. Try fewer words or another task.'}
            </p>
          )}
          {shown.map((r, i) => {
            const [owner, name] = r.id.split('/')
            return (
              <button
                key={r.id}
                className="filerow clickable"
                style={{ '--i': Math.min(i, 12) }}
                onClick={() => open({ repo: r.id })}
              >
                <span className="flex1 left ellipsis">
                  <b>{name}</b>
                  <div className="sub ellipsis">
                    {owner}
                    {r.params > 0 && ', ' + compact(r.params) + ' parameters'}
                    {task === 'all' && r.tag && ', ' + r.tag}
                  </div>
                </span>
                {r.gated && <Lock size={14} aria-label="Approval required" />}
                {state.library.some((f) => f.repo === r.id) && <span className="good">Installed</span>}
                {r.supported === false && chosen.studio === 'chat' ? (
                  <span className="memory error">Not supported by Ultra’s chat engine</span>
                ) : (
                  chosen.studio === 'chat' && <Memory size={estimate(r.params)} />
                )}
                <span className="amount row" title={r.downloads.toLocaleString() + ' downloads'}>
                  <Download size={14} />
                  {compact(r.downloads)}
                </span>
                <ChevronRight size={16} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
