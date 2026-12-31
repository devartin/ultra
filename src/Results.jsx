import { folders, machine } from './system'
import React, { useMemo, useState, Suspense, lazy } from 'react'
import {
  Box,
  Download,
  Maximize2,
  FolderOpen,
  Paintbrush,
  RotateCw,
  Scissors,
  Shuffle,
  TextCursorInput,
  Trash2,
} from 'lucide-react'
import {
  Header,
  useApp,
  Status,
  Sheet,
  media,
  IconBtn,
  active,
  modes,
  More,
  packList,
  ModelMark,
  creations,
  finished,
  progressNote,
  remaining,
  when,
  fetching,
} from './shared'
import { Developing, Glider, Percent, Player, Reveal, Wave } from './motion'
import { Fetching } from './Steps'
const Mesh = lazy(() => import('./Mesh'))
function Remove({ job }) {
  const { confirm, request } = useApp()
  return (
    <IconBtn
      label="Delete"
      onClick={() =>
        confirm(
          'Delete this item?',
          job.mode === 'setup'
            ? `This clears the queue entry. Installed files remain on this ${machine}.`
            : 'This deletes the saved prompt and its local output from Ultra.',
          () => request('removeJob', { id: job.id }),
        )
      }
    >
      <Trash2 />
    </IconBtn>
  )
}
export function Result({ job, showPrompt = false, reusePrompt, change }) {
  const { request, go, flash, state, confirm, download } = useApp()
  const [index, select] = useState(0)
  const files = job.files || [],
    name = files[index] || files[0]
  const p = { id: job.id, name }
  const picture = job.mode === 'image' && /\.(png|jpe?g|webp)$/i.test(name)
  async function reuse(mode, extra) {
    try {
      const r = await fetch(media(job, name))
      if (!r.ok) throw Error('The source image is missing.')
      const blob = await r.blob()
      if (blob.size > 20 * 1024 ** 2) throw Error('Select an image smaller than 20 MB.')
      go(mode, {
        input: new File(
          [blob],
          ['cutout', 'enlarge'].includes(extra?.preset) ? job.title.slice(0, 60) + '.png' : name,
          {
            type: blob.type,
          },
        ),
        initial: '',
        ...extra,
      })
    } catch (e) {
      flash(e.message, true)
    }
  }
  return (
    <div className={'result stack ' + (job.preset === 'cutout' ? 'clear' : '')} data-gel={job.mode}>
      {showPrompt && <p className="selectable">{job.prompt || job.title}</p>}
      {fetching(job, state.jobs) ? (
        <div className="developing">
          <Developing mode={job.mode} progress={0} width={job.width} height={job.height} />
          <Fetching job={job} />
        </div>
      ) : active(job) ? (
        <div className="developing">
          <Developing
            mode={job.mode}
            progress={job.progress}
            width={job.width}
            height={job.height}
            preview={
              job.preview
                ? media(job, job.mode === 'video' ? 'preview.webp' : 'preview.png') + '?' + job.preview
                : undefined
            }
          />
          <div className="row">
            {job.progress > 0 && <Percent value={job.progress} />}

            <div className="flex1">
              {job.progress > 0 || job.status === 'queued' ? (
                <b className="ellipsis">{progressNote(job, state.jobs)}</b>
              ) : (
                <Wave text={job.message.split(/…| · /)[0]} />
              )}
              {remaining(job) && <span className="sub">{remaining(job)}</span>}
            </div>
            <button className="btn" onClick={() => request('cancel', { id: job.id })}>
              Cancel
            </button>
          </div>
        </div>
      ) : job.status !== 'done' ? (
        <Status job={job} />
      ) : (
        <>
          {name &&
            (/\.glb$/i.test(name) ? (
              <Suspense fallback={<p>Loading mesh…</p>}>
                <Mesh src={media(job, name)} />
              </Suspense>
            ) : job.mode === 'voice' ? (
              <Player src={media(job, name)} key={name} />
            ) : /\.(mp4|webm|mov|mkv)$/i.test(name) ? (
              <video controls loop src={media(job, name)} />
            ) : (
              <Reveal
                src={media(job, name)}
                alt={job.title}
                key={name}
                fresh={Date.now() - job.ended < 4000}
              />
            ))}
          {files.length > 1 && (
            <div className="row wrap">
              {files.map((file, i) => (
                <button
                  key={file}
                  className={'btn ' + (i === index ? 'primary' : '')}
                  onClick={() => select(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="row wrap">
            <button className="btn" onClick={() => request('save', p)}>
              <Download />
              Export {name?.split('.').at(-1).toUpperCase()}
            </button>{' '}
            {change && (
              <button className="btn" onClick={change}>
                <Paintbrush />
                Change part
              </button>
            )}
            {picture && (
              <button className="btn" onClick={() => reuse('image', { preset: 'sd', initial: job.prompt })}>
                <Shuffle />
                Remix
              </button>
            )}
            <More>
              {picture && job.preset !== 'cutout' && (
                <button onClick={() => reuse('image', { preset: 'cutout', run: true })}>
                  <Scissors /> Cut out
                </button>
              )}
              {picture && job.preset !== 'enlarge' && (
                <button
                  onClick={() => {
                    const pack = packList(state).find((p) => p.id === 'enlarge')
                    return pack.ready ? reuse('image', { preset: 'enlarge', run: true }) : download(pack)
                  }}
                >
                  <Maximize2 /> Enlarge four times
                </button>
              )}
              {picture && (
                <button onClick={() => reuse('3d')}>
                  <Box /> Make 3D
                </button>
              )}
              {reusePrompt && (
                <button onClick={reusePrompt}>
                  <TextCursorInput /> Reuse prompt
                </button>
              )}
              <button onClick={() => request('reveal', p)}>
                <FolderOpen /> Show in {folders}
              </button>
              <button
                className="error"
                onClick={() =>
                  confirm(
                    'Delete this item?',
                    'This deletes the saved prompt and its local output from Ultra.',
                    () => request('removeJob', { id: job.id }),
                  )
                }
              >
                <Trash2 /> Delete
              </button>
            </More>
            <span className="sub push">
              {when(job.created)}, took {Math.max(1, Math.round((job.ended - job.started) / 1000))}s
              {!['mesh', 'system', '4d', 'cutout', 'enlarge'].includes(job.preset) && ', seed ' + job.seed}
            </span>
          </div>
        </>
      )}
    </div>
  )
}
export function Library() {
  const { state, go, request } = useApp()
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState('all')
  const all = useMemo(() => creations(state.jobs), [state.jobs])
  const list = all.filter(
    (j) => (filter === 'all' || j.mode === filter) && j.search.toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <>
      <Header title="Library">
        <input
          className="input compact"
          type="search"
          aria-label="Search library"
          value={q}
          placeholder="Search your work"
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="btn" onClick={() => request('reveal', { folder: 'outputs' })}>
          <FolderOpen />
          Open folder
        </button>
      </Header>
      <div className="tabs">
        <Glider target=".current" watch={filter} />

        {[['all', 'All'], ...modes].map(([id, title]) => (
          <button key={id} className={filter === id ? 'current' : ''} onClick={() => setFilter(id)}>
            {title}
          </button>
        ))}
      </div>
      {!list.length ? (
        <div className="empty">
          <h2>{q ? 'Nothing matches “' + q + '”' : 'Nothing here yet'}</h2>
          <p>
            {q
              ? 'Try a word from the prompt or the answer.'
              : 'Everything you make is saved here automatically.'}
          </p>
          {!q && (
            <button className="btn primary" onClick={() => go(filter === 'all' ? 'home' : filter)}>
              Make something
            </button>
          )}
        </div>
      ) : (
        <div className="spaced">
          <Sheet list={list} />
        </div>
      )}
    </>
  )
}
export function Queue() {
  const { state, go, request, confirm } = useApp()

  const now = state.jobs.filter(active)
  const past = state.jobs.filter((j) => !active(j) && (j.mode === 'setup' || (!finished(j) && !j.compare)))
  const cleared = past.filter((j) => j.mode === 'setup')
  const retry = (j) =>
    j.mode === 'setup'
      ? request('setup', { id: j.idType, repo: j.repo, path: j.path, paths: j.paths, extension: j.extension })
      : j.mode === 'listen'
        ? go('listen', { job: j.id })
        : j.mode === 'chat'
          ? go('chat', { thread: j.thread })
          : go(j.mode, { ...j, input: undefined, initial: j.prompt })
  const row = (j) => (
    <div className="modelrow" key={j.id}>
      {j.mode === 'setup' ? (
        <div className="modelmark">
          <Download />
        </div>
      ) : (
        <ModelMark mode={j.mode} />
      )}
      <div className="flex1">
        <b className="ellipsis">{j.title}</b>
        {active(j) || j.status === 'failed' ? (
          <Status job={j} />
        ) : (
          <span className="sub">
            {j.status === 'done' ? 'Installed' : 'Cancelled'}, {when(j.created)}
          </span>
        )}
      </div>
      {!active(j) && (
        <>
          {j.status !== 'done' && (
            <button className="btn" onClick={() => retry(j)}>
              <RotateCw />
              Retry
            </button>
          )}
          <Remove job={j} />
        </>
      )}
    </div>
  )
  return (
    <>
      <Header title="Activity">
        {cleared.length > 0 && (
          <button
            className="btn"
            onClick={() =>
              confirm(
                'Clear download history?',
                'This removes ' +
                  cleared.length +
                  ` finished entries from the list. Installed models stay on this ${machine}.`,
                () => request('removeJobs', { ids: cleared.map((j) => j.id) }),
                'Clear',
              )
            }
          >
            Clear downloads
          </button>
        )}
      </Header>
      {now.length ? (
        <div className="rows">{now.map(row)}</div>
      ) : (
        <div className={past.length ? 'panel' : 'empty'}>
          <h2>Nothing is running</h2>
          <p>Ultra makes one thing at a time and downloads two models at once. Extra jobs wait here.</p>
        </div>
      )}
      {past.length > 0 && (
        <>
          <div className="section">
            <h2>Earlier</h2>
          </div>
          <div className="rows">{past.map(row)}</div>
        </>
      )}
    </>
  )
}
