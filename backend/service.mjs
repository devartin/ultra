import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { statfs, writeFile, readFile, lstat } from 'node:fs/promises'
import os from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Queue, active } from './queue.mjs'
import { createHub } from './hub.mjs'
import {
  chat,
  diffusion,
  stopAll,
  releaseChat,
  share,
  sharing,
  stopSharing,
  documentRoom,
} from './native.mjs'
import { filesKey } from './tasks.mjs'
import { speak, systemVoices } from './voices.mjs'
import { createDocuments, excerpt } from './documents.mjs'
import { packs, key, isChat } from './catalog.mjs'
import { inspectZonos, runZonos, setupZonos } from './zonos.mjs'
import { runComfy, inspectComfy } from './comfy.mjs'
import { runTrellis, inspectTrellis } from './trellis.mjs'

function number(value, min, max, name, integer = true) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
    throw new Error(name + ' must be between ' + min + ' and ' + max + '.')
  return value
}
export const port = (n) => number(n, 1024, 65535, 'Local port')
const url = (n) => 'http://127.0.0.1:' + port(n)
function validate(d) {
  const presets = {
    chat: ['chat'],
    image: ['sd', 'image', 'minimax', 'cutout', 'custom'],
    video: ['wan', 'video', 'pan2', 'custom', '4d'],
    '3d': ['mesh', '3d', 'trellis', 'custom'],
    voice: ['system', 'zonos'],
  }
  if (!Object.hasOwn(presets, d.mode) || !presets[d.mode].includes(d.preset))
    throw new Error('Choose a studio and model.')
  const prompt = String(d.prompt || '').trim()
  if (!prompt && !['mesh', '3d', 'video', 'trellis', 'custom', '4d', 'cutout'].includes(d.preset))
    throw new Error('Enter a prompt first.')
  if (prompt.includes('\0') || prompt.length > 16000)
    throw new Error('Please shorten your text to 16,000 characters.')
  if (
    (d.preset === 'mesh' ||
      d.preset === 'cutout' ||
      d.preset === 'trellis' ||
      d.preset === '3d' ||
      d.preset === 'video') &&
    !d.input
  )
    throw new Error('Choose a source image.')
  if (
    d.preset === 'custom' &&
    (!d.workflow || typeof d.workflow !== 'object' || JSON.stringify(d.workflow).length > 4e6)
  )
    throw new Error('Choose a ComfyUI API JSON workflow under 4 MB.')
  const out = {
    mode: d.mode,
    preset: d.preset,
    prompt,
    negative: String(d.negative || '').slice(0, 4000),
    model: String(d.model || '').slice(0, 1500),
    voice: String(d.voice || '').slice(0, 120),
    seed: d.seed == null || d.seed === -1 ? randomInt(0x7fffffff) : number(d.seed, 0, 2147483647, 'Seed'),
    rate: number(d.rate ?? 165, 80, 350, 'Speed'),
    maxTokens: number(d.maxTokens ?? 768, 10, 3072, 'Response limit'),
    temperature: number(d.temperature ?? 0.7, 0, 2, 'Temperature', false),
  }
  for (const [param, max] of [
    ['steps', 200],
    ['width', 8192],
    ['height', 8192],
    ['guidance', 100],
    ['fps', 120],
    ['frames', 481],
  ]) {
    if (d[param] != null)
      out[param] = number(d[param], param === 'guidance' ? 0 : 1, max, param, param !== 'guidance')
  }
  if (['sd', 'wan'].includes(d.preset)) {
    const video = d.preset === 'wan'
    out.width ??= video ? 480 : 512
    out.height ??= video ? 272 : 512
    out.steps ??= video ? 18 : 24
    out.guidance ??= video ? 5 : 7
    out.frames ??= 17
    out.fps ??= 8
    if (out.frames > 81 || (out.frames - 1) % 4 !== 0 || out.frames < 5)
      throw new Error(
        'Choose a video frame count of 5, 9, 13, 17 or another multiple of four plus one up to 81.',
      )
    if ([out.width, out.height].some((n) => n < 128 || n > 2048 || n % 16 !== 0))
      throw new Error('Choose dimensions between 128 and 2048 in steps of 16.')
  }
  if (d.preset === 'minimax') {
    out.ostris = d.ostris === true
    out.lcm = d.lcm === true
  }
  if (d.preset === '4d') {
    if (![6, 24].includes(d.views)) throw new Error('Choose 6 or 24 views.')
    out.views = d.views
  }
  if (d.mode === 'chat') {
    out.inspectTokens = d.inspectTokens === true
    out.think = d.think === true
    if (d.compare === true) out.compare = true
    if (d.assistant) out.assistant = String(d.assistant).slice(0, 60)
    if (d.documents?.length)
      out.documents = d.documents
        .slice(0, 12)
        .map(({ id, name }) => ({ id: String(id), name: String(name).slice(0, 200) }))

    out.system = String(d.system || '')
      .trim()
      .slice(0, 4000)
  }
  return out
}

export function meter(now = Date.now) {
  let last, rate
  return (received, total) => {
    const time = now()
    if (!last) last = { time, received }
    else if (time - last.time >= 1000) {
      const next = Math.max(0, (received - last.received) / ((time - last.time) / 1000))
      rate = rate == null ? next : rate * 0.7 + next * 0.3
      last = { time, received }
    }
    if (!rate || rate < 1000) return ''
    const left = Math.max(0, total - received) / rate
    const speed = rate >= 1e6 ? (rate / 1e6).toFixed(1) + ' MB/s' : Math.round(rate / 1e3) + ' KB/s'
    const eta =
      left < 60
        ? 'under a minute'
        : left < 3600
          ? Math.round(left / 60) + ' min'
          : (left / 3600).toFixed(1) + ' hr'
    return speed + ' · ' + eta + ' left'
  }
}
const dropped = /Could not connect|terminated|stalled|Incomplete download|HTTP 5\d\d|network|socket/i

function attachment(input, voice) {
  if (!input) return undefined
  const ext = extname(input.name).toLowerCase()
  if (
    !input.data?.byteLength ||
    input.data.byteLength > 20 * 1024 ** 2 ||
    !(
      voice ? ['.wav', '.mp3', '.m4a', '.flac', '.aiff', '.aif'] : ['.jpg', '.jpeg', '.png', '.webp']
    ).includes(ext)
  )
    throw new Error('Choose a supported file up to 20 MB.')
  return { name: 'input' + ext, data: Buffer.from(input.data) }
}

export function createService(root, notify) {
  const queue = new Queue(root, notify)
  const hub = createHub(root)
  const documents = createDocuments(root)
  const inUse = () => new Set(queue.jobs.flatMap((j) => j.documents?.map((f) => f.id) || []))
  documents.prune(inUse()).catch(() => {})
  const prefsFile = join(root, 'settings.json')
  let settings = { comfy: 8188, trellis: 7860, inside: 8642, '4d': 7861, api: 8765 }
  const readPrefs = readFile(prefsFile, 'utf8')
    .then((data) => {
      settings = { ...settings, ...JSON.parse(data) }
    })
    .catch(() => {})
  const voices = systemVoices().catch(() => [])
  let token = '',
    workerToken = ''
  const engine = () => import('./engine.mjs')
  const rgb = () => import('./rgb.mjs')
  const mesh = () => import('./mesh.mjs')
  const inspect = async () => {
    await readPrefs
    const [library, zonos, meshState, engineState, disk] = await Promise.all([
      hub.list(),
      inspectZonos(root),
      mesh().then((m) => m.inspectMesh(root)),
      engine().then((m) => m.inspectEngine(root)),
      statfs(root),
    ])
    return {
      partial: await hub.partials(),
      rgb: await (await rgb()).inspectRGB(root),
      worker: !!workerToken,
      library: library.map(({ absolutePath, ...f }) => f),
      jobs: queue.jobs,
      zonos,
      mesh: meshState,
      engine: engineState,
      settings,
      api: sharing(),
      voices: await voices,
      hasToken: !!token,
      system: {
        cpu: os.cpus()[0]?.model,
        memory: os.totalmem(),
        disk: disk.bavail * disk.bsize,
        platform: process.platform,
      },
    }
  }

  async function fetchFile(options, onProgress) {
    let best = -1
    for (let attempt = 0; ; attempt++) {
      try {
        return await hub.download({
          ...options,
          token,
          onProgress(info) {
            if (info.received > best) {
              if (best >= 0) attempt = 0
              best = info.received
            }
            onProgress(info)
          },
        })
      } catch (error) {
        if (options.signal.aborted || attempt >= 4 || !dropped.test(error.message)) throw error
        await delay(1500 * 2 ** attempt, undefined, { signal: options.signal })
      }
    }
  }
  async function downloadFiles(ctx, wanted) {
    const library = await hub.list()
    const have = (f) => library.some((a) => key(a) === key(f) && a.size === f.size)
    const total = wanted.reduce((n, f) => n + (f.size || 0), 0)
    const missing = wanted.filter((f) => !have(f))
    const disk = await statfs(root)
    const need = missing.reduce((n, f) => n + (f.size || 0), 0) - (await hub.partials())
    if (need > disk.bavail * disk.bsize)
      throw new Error('Not enough free disk space for this download. Remove unused models and try again.')
    const rate = meter()
    let done = total - missing.reduce((n, f) => n + (f.size || 0), 0)
    for (const [i, file] of missing.entries()) {
      await fetchFile({ ...file, signal: ctx.signal }, ({ received }) => {
        const count = missing.length > 1 ? i + 1 + ' of ' + missing.length + ' · ' : ''
        ctx.onProgress({
          message: count + (rate(done + received, total) || basename(file.path)),
          received: done + received,
          total,
          progress: (done + received) / (total || 1),
        })
      })
      done += file.size || 0
    }
  }
  async function setup({ id, repo, path, paths, extension }) {
    if (id === 'file') [id, paths] = ['files', [path]]
    if (
      id === 'files' &&
      (!Array.isArray(paths) ||
        !paths.length ||
        paths.length > 2000 ||
        paths.some((p) => typeof p !== 'string'))
    )
      throw new Error('Choose at least one file to download.')
    const pack = packs.find((p) => p.id === id)
    const title =
      pack?.name ||
      {
        files: paths?.length === 1 ? basename(paths[0]) : String(repo).split('/').at(-1),
        mesh: 'TripoSR',
        zonos: 'ZONOS3-Mini',
        engine: 'Workflow engine',
        start: 'Start workflow engine',
        extension: 'Install ' + extension,
        rgb: 'RGB MoCap setup',
        startRGB: 'Open RGB MoCap',
      }[id]
    if (!title) throw new Error('Unknown setup.')
    const setupKey = id === 'files' ? filesKey(repo, paths) : id === 'extension' ? extension : id
    const lane = pack || id === 'files' ? 'download' : 'setup'
    const pending = queue.jobs.find((j) => j.setupKey === setupKey && active(j))
    if (pending) return pending.id
    return queue.add(
      { mode: 'setup', lane, title, setupKey, idType: id, repo, paths, extension },
      async (ctx) => {
        const args = { ...ctx, root, hub, port: settings.comfy, extension }
        if (id === 'mesh') await (await mesh()).setupMesh(args)
        else if (id === 'zonos') await setupZonos(args)
        else if (id === 'rgb') await (await rgb()).setupRGB(args)
        else if (id === 'startRGB') await (await rgb()).startRGB(args)
        else if (id === 'engine') await (await engine()).setupEngine(args)
        else if (id === 'start') await (await engine()).startEngine(args)
        else if (id === 'extension') await (await engine()).installExtension(args)
        else {
          let wanted = pack?.files
          if (!wanted) {
            ctx.onProgress({ message: 'Checking files…' })
            const entries = await hub.manifest({ repo, token, signal: ctx.signal })
            wanted = paths.map((path) => {
              const entry = entries.find((f) => f.path === path)
              if (!entry) throw new Error(basename(path) + ' is no longer in this repository.')
              return { repo, path, size: entry.size, entry }
            })
          }
          await downloadFiles(ctx, wanted)
        }
      },
    )
  }
  async function generate(d) {
    const opts = validate(d)
    const { mode, preset, prompt } = opts
    let input
    if (preset === '4d') {
      if (
        !d.input?.data?.byteLength ||
        d.input.data.byteLength > 100 * 1024 * 1024 ||
        extname(d.input.name).toLowerCase() !== '.mp4'
      )
        throw new Error('Choose a source MP4 up to 100 MB.')
      input = { name: 'source.mp4', data: Buffer.from(d.input.data) }
    } else input = attachment(d.input, mode === 'voice')
    if (mode === 'voice' && input && !d.authorized) throw new Error('Confirm permission to use this voice.')
    const thread =
      mode === 'chat'
        ? queue.jobs.find((j) => j.thread === d.thread && j.mode === 'chat')?.thread || randomUUID()
        : undefined
    const prior =
      mode === 'chat' && d.replace
        ? queue.jobs.find((j) => j.id === d.replace && j.mode === 'chat')
        : undefined
    if (prior && active(prior)) throw new Error('Stop this job first.')
    if (prior?.documents) opts.documents = prior.documents
    const pictures = prior?.images
      ? await Promise.all(
          prior.images.map(async (name) => ({
            name,
            data: await readFile(join(root, 'outputs', prior.id, name)),
          })),
        )
      : mode === 'chat'
        ? (d.images || []).slice(0, 4).map((p) => attachment(p))
        : []
    if (pictures.length) opts.images = pictures.map((p, i) => 'picture-' + (i + 1) + extname(p.name))
    const title = prompt.slice(0, 100) || basename(d.input?.name || 'Untitled')
    const id = queue.add({ ...opts, title, thread, hasInput: !!input }, async (ctx) => {
      const args = { ...opts, ...ctx, root, input, library: await hub.list() }

      if (mode !== 'chat' && preset !== 'system') await releaseChat()
      if (mode === 'chat') {
        const insights = []
        const stats = {}
        const url = (name, data) =>
          'data:image/' + extname(name).slice(1).replace('jpg', 'jpeg') + ';base64,' + data.toString('base64')
        const images = []
        for (const [i, name] of (opts.images || []).entries()) {
          await writeFile(join(ctx.outputDir, name), pictures[i].data)
          images.push(url(name, pictures[i].data))
        }

        const earlier = queue.jobs
          .filter(
            (j) =>
              j.thread === thread &&
              j.id !== prior?.id &&
              (j.status === 'done' || (j.status === 'cancelled' && j.text)),
          )
          .reverse()

        const seen = earlier.findLast((j) => j.images?.length)
        const messages = []
        for (const j of earlier) {
          const turn = { role: 'user', content: j.prompt }
          if (j === seen && !images.length)
            turn.images = await Promise.all(
              j.images.map(async (n) => url(n, await readFile(join(root, 'outputs', j.id, n)))),
            ).catch(() => undefined)
          messages.push(turn, { role: 'assistant', content: j.text })
        }
        let passages = []
        if (opts.documents) {
          ctx.onProgress({ message: 'Reading your documents…' })
          const ask = [messages.findLast((m) => m.role === 'user')?.content.slice(0, 200), prompt, prompt]
          passages = await documents.search(
            opts.documents.map((f) => f.id),
            ask.join(' '),
            documentRoom,
          )
        }
        const text = await chat({ ...args, messages, insights, stats, passages, images })
        await writeFile(join(ctx.outputDir, 'response.md'), text)
        const sources = passages.map((p) => ({ name: p.name, page: p.page, text: excerpt(p.text, prompt) }))
        return {
          text,
          insights,
          ...(sources.length ? { sources } : {}),
          speed: stats.speed,
          thinking: stats.thinking || undefined,
          files: ['response.md'],
        }
      }
      let files
      if (preset === 'sd' || preset === 'wan') files = await diffusion(args)
      else if (preset === 'system') files = await speak(args)
      else if (preset === 'zonos') files = await runZonos(args)
      else if (preset === '4d')
        files = await (
          await import('./fourd.mjs')
        ).run4D({ ...args, baseUrl: url(settings['4d']), token: workerToken })
      else if (preset === 'cutout') files = await (await mesh()).runCutout(args)
      else if (preset === 'mesh') files = await (await mesh()).runMesh(args)
      else if (preset === 'trellis') files = await runTrellis({ ...args, baseUrl: url(settings.trellis) })
      else
        files = await runComfy({
          ...args,
          workflow: preset === 'custom' ? d.workflow : undefined,
          baseUrl: url(settings.comfy),
        })
      return { files }
    })
    if (prior) await removeJobs([prior.id])
    return id
  }
  async function output(id, name) {
    const job = queue.jobs.find((j) => j.id === id && (j.files?.includes(name) || j.images?.includes(name)))
    if (!job || basename(name) !== name || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Unknown output.')
    const file = join(root, 'outputs', id, name)
    if (!(await lstat(file)).isFile()) throw new Error('Missing output file.')
    return file
  }
  async function removeJobs(ids) {
    if (!Array.isArray(ids)) throw new Error('Unknown items.')
    const jobs = queue.jobs.filter((j) => ids.includes(j.id))
    if (jobs.some(active)) throw new Error('Stop this job first.')
    if (jobs.length !== ids.length) throw new Error('Unknown item.')
    for (const id of ids) await queue.remove(id)

    const used = inUse()

    for (const f of jobs.flatMap((j) => j.documents || [])) if (!used.has(f.id)) await documents.remove(f.id)
  }
  const handlers = {
    inspect,
    setup,
    generate,
    search: ({ query, task, sort }) => hub.search({ query, task, sort, token }),
    repo: ({ repo }) => hub.details({ repo, token }),
    cancel: ({ id }) => queue.cancel(id),
    removeJob: ({ id }) => removeJobs([id]),
    removeJobs: ({ ids }) => removeJobs(ids),
    addDocument: (file) => documents.add(file),
    async share({ model }) {
      await readPrefs
      const file = (await hub.list()).find((f) => key(f) === model && isChat(f))
      if (!file) throw new Error('Choose an installed chat model.')
      if (!settings.apiKey) {
        settings = { ...settings, apiKey: 'ultra-' + randomBytes(18).toString('hex') }
        await writeFile(prefsFile, JSON.stringify(settings), { mode: 0o600 })
      }
      await share(file, port(settings.api), settings.apiKey, AbortSignal.timeout(180_000))
    },
    stopSharing,
    async clearPartial() {
      if (queue.jobs.some(active)) throw new Error('Wait for the queue to finish.')
      await hub.partials(true)
    },
    async removeModel({ repo, path }) {
      if (queue.jobs.some(active))
        throw new Error('Wait for the queue to finish before deleting model files.')
      if (sharing()?.model === repo + '/' + path)
        throw new Error('Stop sharing this model with other apps before deleting it.')
      await releaseChat()
      await hub.remove({ repo, path })
    },
    async settings(data) {
      await readPrefs
      const next = { ...settings }
      for (const name of Object.keys(next))
        if (name !== 'apiKey' && data[name] != null) next[name] = port(data[name])
      if (data.token !== undefined) token = String(data.token).trim()
      await writeFile(prefsFile, JSON.stringify(next), { mode: 0o600 })
      if (settings['4d'] !== next['4d']) workerToken = ''
      settings = next
    },
    async worker({ token }) {
      if (token === '') {
        workerToken = ''
        return
      }
      const status = await (await import('./fourd.mjs')).inspect4D({ token, baseUrl: url(settings['4d']) })
      workerToken = token
      return status
    },
    comfy: () => inspectComfy(url(settings.comfy)),
    trellis: () => inspectTrellis(url(settings.trellis)),
    async stopEngine() {
      await (await engine()).stopEngine()
    },
  }
  return {
    queue,
    hub,
    handlers,
    output,
    settings: () => settings,
    close() {
      queue.close()
      stopAll()
    },
  }
}
