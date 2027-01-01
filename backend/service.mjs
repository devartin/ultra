import { constants } from 'node:fs'
import { totalmem } from 'node:os'
import { bestChat, packKey, painters, painting } from './auto.mjs'
import { looks, withLook } from './looks.mjs'
import { asksPicture, firstTool, kitFor, linksIn, withResult } from './tools.mjs'
import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { statfs, writeFile, readFile, lstat, cp, mkdir, readdir, rename, rm } from 'node:fs/promises'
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
  complete,
  enlarge,
  prepare,
  roomFor,
  say,
  stopSpeaking,
  timeTrial,
  useQuick,
  freeVoice,
  bulk,
  voicesOf,
} from './native.mjs'
import { filesKey, fit } from './tasks.mjs'
import { unlessStopped } from './signals.mjs'
import { familyOf, partsOf } from './recipes.mjs'
import { worthKeeping } from './intent.mjs'
import { createMemory } from './memory.mjs'
import { inspectListen, paragraphs, setupListen, stopListening, subtitles, transcribe } from './listen.mjs'
import { speak, systemVoices } from './voices.mjs'
import { createDocuments, excerpt } from './documents.mjs'
import { packs, key, isChat, isSong, quickener, senses, speakers } from './catalog.mjs'
import { borrow, neighbours } from './neighbours.mjs'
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
    image: ['sd', 'image', 'minimax', 'cutout', 'enlarge', 'custom'],
    video: ['wan', 'wan22', 'video', 'pan2', 'custom', '4d'],
    '3d': ['mesh', '3d', 'trellis', 'custom'],
    voice: ['system', 'zonos', 'speech', 'song'],
    listen: ['whisper'],
  }
  if (!Object.hasOwn(presets, d.mode) || !presets[d.mode].includes(d.preset))
    throw new Error('Choose a studio and model.')
  const prompt = String(d.prompt || '').trim()
  if (
    !prompt &&
    !['mesh', '3d', 'video', 'trellis', 'custom', '4d', 'cutout', 'enlarge', 'whisper'].includes(d.preset)
  )
    throw new Error('Enter a prompt first.')
  if (prompt.includes('\0') || prompt.length > 16000)
    throw new Error('Please shorten your text to 16,000 characters.')
  if (
    (d.preset === 'mesh' ||
      d.preset === 'cutout' ||
      d.preset === 'enlarge' ||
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
  if (['sd', 'wan', 'wan22'].includes(d.preset)) {
    const video = d.preset !== 'sd'
    out.width ??= video ? 480 : 512
    out.height ??= video ? 272 : 512
    out.steps ??= video ? 18 : 24
    out.guidance ??= video ? 5 : 7
    out.frames ??= 17
    out.fps ??= 8
    if (d.preset === 'wan22') number(out.frames, 5, 241, 'Frames')
    else if (out.frames > 81 || (out.frames - 1) % 4 !== 0 || out.frames < 5)
      throw new Error(
        'Choose a video frame count of 5, 9, 13, 17 or another multiple of four plus one up to 81.',
      )
    if ([out.width, out.height].some((n) => n < 128 || n > 2048 || n % 16 !== 0))
      throw new Error('Choose dimensions between 128 and 2048 in steps of 16.')
  }
  if (['sd', 'wan', 'wan22'].includes(d.preset)) {
    if (looks.some((l) => l.id === d.look)) out.look = d.look
    if (d.styleFile) {
      out.styleFile = String(d.styleFile).slice(0, 1500)
      out.strength = number(d.strength ?? 0.9, 0.1, 1.5, 'Style strength', false)
    }
  }
  if (d.preset === 'song') {
    out.style = String(d.style || '')
      .trim()
      .slice(0, 600)
    if (d.limit) out.limit = number(d.limit, 100, 13000, 'Length')
  }
  if (d.preset === 'speech') out.speed = number(d.speed ?? 1, 0.5, 2, 'Speed', false)
  if (d.mode === 'listen') out.language = /^[a-z]{2,3}$/.test(d.language || '') ? d.language : ''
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
    if (d.tools === false) out.tools = false
    if (d.web === true) out.web = true
    if (d.compare === true) out.compare = true
    if (d.film === true) out.film = true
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

export function createService(root, notify, { compute, memory: memorySize = totalmem() } = {}) {
  const queue = new Queue(root, notify)
  const hub = createHub(root)
  const documents = createDocuments(root)
  const memory = createMemory(root)
  const inUse = () => new Set(queue.jobs.flatMap((j) => j.documents?.map((f) => f.id) || []))
  readdir(root)
    .then((names) => {
      if (!names.some((name) => name.startsWith('history-damaged-'))) return documents.prune(inUse())
    })
    .catch(() => {})
  const prefsFile = join(root, 'settings.json')
  let settings = { comfy: 8188, trellis: 7860, inside: 8642, '4d': 7861, api: 8765 }
  const readPrefs = readFile(prefsFile, 'utf8')
    .then((data) => {
      settings = { ...settings, ...JSON.parse(data) }
    })
    .catch(() => {})
  const speedsFile = join(root, 'speeds.json')
  let speeds = {}
  const applySpeeds = async () => {
    const library = await hub.list()
    const faster = library.filter((f) => speeds[key(f)]?.boosted > speeds[key(f)]?.plain * 1.08)
    useQuick(
      Object.fromEntries(
        faster.flatMap((f) => {
          const draft = quickener(library, f)
          return draft ? [[key(f), draft.absolutePath]] : []
        }),
      ),
    )
  }
  readFile(speedsFile, 'utf8')
    .then((data) => {
      speeds = JSON.parse(data) || {}
      return applySpeeds()
    })
    .catch(() => {})
  const noted = async (model, result) => {
    speeds = { ...speeds, [model]: result }
    await writeFile(speedsFile, JSON.stringify(speeds), { mode: 0o600 })
    await applySpeeds()
  }
  let trial
  async function tune(now) {
    if (trial || queue.closed || sharing() || queue.jobs.some(active)) return
    if (!now && Date.now() - Math.max(0, ...queue.jobs.slice(0, 5).map((j) => j.ended || 0)) < 40_000) return
    const library = await hub.list()
    const next = library.find((f) => isChat(f) && !speeds[key(f)] && quickener(library, f))
    if (!next || fit(next.size, memorySize) === 'heavy') return
    trial = new AbortController()
    try {
      const result = await timeTrial(next, quickener(library, next), trial.signal)

      await noted(key(next), result)
    } catch (error) {
      if (!trial.signal.aborted) {
        console.error('The speed test stopped: ' + error.message)
        await noted(key(next), { plain: 0, boosted: 0 })
      }
    } finally {
      trial = undefined
    }
  }
  const tuning = setInterval(() => tune().catch(() => {}), 20_000)
  tuning.unref()
  const savePrefs = async (next) => {
    await writeFile(prefsFile + '.tmp', JSON.stringify(next), { mode: 0o600 })
    await rename(prefsFile + '.tmp', prefsFile)
  }
  const voices = systemVoices().catch(() => [])
  let token = '',
    workerToken = ''
  const engine = () => import('./engine.mjs')
  const rgb = () => import('./rgb.mjs')
  const mesh = () => import('./mesh.mjs')
  const inspect = async () => {
    await readPrefs
    const [library, zonos, meshState, engineState, disk, listen] = await Promise.all([
      hub.list(),
      inspectZonos(root),
      mesh().then((m) => m.inspectMesh(root)),
      engine().then((m) => m.inspectEngine(root)),
      statfs(root),
      inspectListen(root),
    ])
    return {
      partial: await hub.partials(),
      rgb: await (await rgb()).inspectRGB(root),
      worker: !!workerToken,
      library: library.map(({ absolutePath, ...f }) => f),
      jobs: queue.jobs,
      zonos,
      listen,
      mesh: meshState,
      engine: engineState,
      settings,
      facts: memory.list(),
      speeds,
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
  async function setup({ id, repo, path, paths, extension }, forRequest = false) {
    const family = id === 'files' && paths?.length === 1 ? familyOf({ repo, path: paths[0] }) : undefined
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
        listen: 'Whisper',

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
    if (pending) {
      if (!forRequest) pending.forRequest = false
      return pending.id
    }
    return queue.add(
      { mode: 'setup', forRequest, lane, title, setupKey, idType: id, repo, paths, extension },
      async (ctx) => {
        const args = { ...ctx, root, hub, port: settings.comfy, extension }
        if (id === 'mesh') await (await mesh()).setupMesh(args)
        else if (id === 'zonos') await setupZonos(args)
        else if (id === 'listen') await setupListen(args)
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
            if (family)
              for (const part of partsOf(family, { repo, path: paths[0] })) {
                const size = part.size || entries.find((f) => f.path === part.path)?.size
                if (!size) throw new Error('This repository is missing ' + basename(part.path) + '.')
                wanted.push({ repo: part.repo, path: part.path, size })
              }
          }
          await downloadFiles(ctx, wanted)
        }
      },
    )
  }
  const heard = /^\.(wav|mp3|m4a|flac|aiff?|ogg|opus|webm|mp4|mov|mkv|m4v|aac|wma|avi)$/
  async function recording({ input, path, again }) {
    const before = again && queue.jobs.find((j) => j.id === again && j.mode === 'listen' && !active(j))
    if (before) {
      const kept = before.source ? join(root, 'outputs', before.id, before.source) : before.origin
      if (!(await lstat(kept).catch(() => null))?.isFile())
        throw new Error('That recording is no longer here. Choose it again.')
      return { name: before.title, ext: extname(kept).toLowerCase(), path: kept, before }
    }

    const name = basename(String(input?.name || path || ''))
    const ext = extname(name).toLowerCase()
    if (!heard.test(ext)) throw new Error('Choose an audio or video file, such as MP3, WAV, M4A or MP4.')
    if (input?.data?.byteLength) return { name, ext, data: Buffer.from(input.data) }
    if (typeof path !== 'string' || !(await lstat(path).catch(() => null))?.isFile())
      throw new Error('That recording could not be found.')
    return { name, ext, path }
  }
  const talk = (jobs) =>
    jobs
      .map(
        (j) =>
          'Person: ' +
          (j.asked || j.prompt) +
          '\nAssistant: ' +
          (j.text || 'Here is a picture of ' + j.prompt),
      )
      .join('\n\n')
  async function condense(all, file, opts, ctx) {
    const last = all.findLast((j) => j.digest)?.digest
    const recent = last ? all.slice(all.findIndex((j) => j.id === last.after) + 1) : all
    const room = file ? roomFor(file, opts.maxTokens, opts.system) : 0
    if (!file || recent.length < 5 || bulk(talk(recent)) + bulk(opts.prompt) < room * 0.7)
      return { digest: last, earlier: recent }
    const older = recent.slice(0, -3)
    ctx.onProgress({ message: 'Looking back over the conversation…' })
    try {
      const text = await complete({
        file,
        signal: ctx.signal,
        maxTokens: 420,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You keep notes on a conversation. Write short factual notes covering names, preferences, decisions, numbers and open questions. Keep every specific detail. Do not add anything new.',
          },
          {
            role: 'user',
            content:
              (last ? 'Notes so far:\n' + last.text + '\n\n' : '') +
              talk(older).slice(-Math.max(1500, room - (last?.text.length || 0))) +
              '\n\nWrite the updated notes.',
          },
        ],
      })
      return { digest: { text, after: older.at(-1).id, fresh: true }, earlier: recent.slice(-3) }
    } catch (error) {
      if (ctx.signal.aborted) throw error
      return { digest: last, earlier: recent }
    }
  }
  const sentence = {
    type: 'object',
    properties: { prompt: { type: 'string', minLength: 12, maxLength: 420 } },
    required: ['prompt'],
    additionalProperties: false,
  }
  const lyrics = {
    ...sentence,
    properties: { prompt: { type: 'string', minLength: 60, maxLength: 1600 } },
  }
  async function describe(file, jobs, asked, ctx) {
    const { prompt } = await complete({
      file,
      signal: ctx.signal,
      schema: sentence,
      maxTokens: 160,
      messages: [
        {
          role: 'system',
          content:
            'Turn the last request into one description for an image generator. Name the subject, setting, light and style using details from the conversation. Never use words like it or this.',
        },
        { role: 'user', content: talk(jobs).slice(-5000) + '\n\nRequest: ' + asked },
      ],
    })
    return prompt
  }
  async function inspectOne(id) {
    if (id === 'mesh') return (await (await mesh()).inspectMesh(root)).ready
    if (id === 'zonos') return (await inspectZonos(root)).ready
    if (id === 'listen') return (await inspectListen(root)).ready
    throw new Error('Unknown setup.')
  }
  async function chatFile(model) {
    const library = await hub.list()
    const best = bestChat(library, memorySize, {}, model)
    return library.find((f) => key(f) === best)
  }
  const busy = () => queue.jobs.some((j) => j.mode !== 'setup' && j.status === 'running')
  async function generate(d) {
    const opts = validate(d)
    trial?.abort()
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
    } else if (mode === 'listen') input = await recording(d)
    else input = attachment(d.input, mode === 'voice')
    if (mode === 'voice' && input && !d.authorized) throw new Error('Confirm permission to use this voice.')
    const inChat = mode === 'image' && preset === 'sd' && d.inChat === true
    if (inChat && d.drawn === true) opts.drawn = true
    const thread =
      mode === 'chat' || inChat
        ? (d.replace && queue.jobs.find((j) => j.id === d.replace)?.thread) ||
          queue.jobs.find((j) => d.thread && j.thread === d.thread)?.thread ||
          randomUUID()
        : undefined
    if (inChat) opts.asked = String(d.asked || prompt).slice(0, 2000)
    const mask = preset === 'sd' && d.mask ? attachment(d.mask) : undefined
    if (mask && !input) throw new Error('Choose the picture to change first.')
    if (mask) opts.changed = true
    const fact = mode === 'chat' && !d.compare ? worthKeeping(prompt) : ''
    if (fact)
      try {
        memory.add(fact)
        opts.remembered = fact
      } catch (error) {
        console.error('A note was not kept: ' + error.message)
      }
    const origin = d.replace || d.from
    const prior =
      mode === 'chat' && origin ? queue.jobs.find((j) => j.id === origin && j.mode === 'chat') : undefined
    const replaced = d.replace ? prior : undefined
    if (replaced && active(replaced)) throw new Error('Stop this job first.')
    const first =
      replaced &&
      (queue.jobs.find((j) => j.id === replaced.replaces && j.thread === replaced.thread) || replaced)
    const attempts = () =>
      first
        ? queue.jobs.filter(
            (j) => j.thread === first.thread && (j.id === first.id || j.replaces === first.id),
          )
        : []
    const repeat = attempts().find(active)
    if (repeat) return repeat.id
    if (first) opts.replaces = first.id
    if (prior?.documents) opts.documents = prior.documents
    if (prior?.film) opts.film = true
    const pictures = prior?.images
      ? await Promise.all(
          prior.images.map(async (name) => ({
            name,
            data: await readFile(join(root, 'outputs', prior.id, name)),
          })),
        )
      : mode === 'chat'
        ? (d.images || []).slice(0, 8).map((p) => attachment(p))
        : []
    const noises = prior?.sounds
      ? await Promise.all(
          prior.sounds.map(async (name) => ({
            name,
            data: await readFile(join(root, 'outputs', prior.id, name)),
          })),
        )
      : mode === 'chat'
        ? (d.sounds || []).slice(0, 2).map((s) => {
            if (!s?.data?.byteLength || s.data.byteLength > 24 * 1024 ** 2)
              throw new Error('That sound is too long to attach.')
            return { data: Buffer.from(s.data) }
          })
        : []
    if (noises.length) opts.sounds = noises.map((_, i) => 'sound-' + (i + 1) + '.wav')
    if (pictures.length) opts.images = pictures.map((p, i) => 'picture-' + (i + 1) + extname(p.name))
    const title = (opts.asked || prompt).slice(0, 100) || basename(d.input?.name || input?.name || 'Untitled')
    if (mode === 'chat' && !d.compare) {
      const need = { see: pictures.length > 0, hear: noises.length > 0 && !opts.film }
      opts.model = bestChat(await hub.list(), memorySize, need, opts.model) || opts.model
    }
    if (d.get) {
      const found = packs.find((p) => p.id === d.get)
      if (found && ['chat', 'image', 'video', 'voice'].includes(mode) && !opts.model)
        opts.model = packKey(d.get)
      const library = await hub.list()
      const ready = found
        ? found.files.every((f) => library.some((a) => key(a) === key(f) && a.size === f.size))
        : await inspectOne(d.get)
      if (!ready) opts.waits = await setup({ id: d.get }, true)
    }
    const id = randomUUID()
    const folder = join(root, 'outputs', id)
    if (pictures.length || noises.length) {
      await mkdir(folder, { recursive: true, mode: 0o700 })
      for (const [i, name] of (opts.images || []).entries())
        await writeFile(join(folder, name), pictures[i].data)
      for (const [i, name] of (opts.sounds || []).entries())
        await writeFile(join(folder, name), noises[i].data)
    }
    if (mode === 'listen') {
      if (input.data || input.before?.source) {
        opts.source = 'source' + input.ext
        await mkdir(folder, { recursive: true, mode: 0o700 })
        const place = join(folder, opts.source)
        if (input.data) await writeFile(place, input.data)
        else await cp(input.path, place, { mode: constants.COPYFILE_FICLONE })
        input = { name: input.name, ext: input.ext, before: input.before }
      } else opts.origin = input.path
    }
    const task = async (ctx) => {
      const args = { ...opts, ...ctx, root, input, mask, library: await hub.list() }
      const turns = (skip = []) => {
        const answered = new Set()
        return queue.jobs
          .filter((j) => {
            if (j.thread !== thread || skip.includes(j.id)) return false
            if (j.status !== 'done' && !(j.status === 'cancelled' && j.text)) return false
            const question = j.replaces || j.id
            return !answered.has(question) && answered.add(question)
          })
          .reverse()
      }
      let rewritten
      if (inChat && d.refers) {
        const file = args.library.find((f) => key(f) === d.chatModel && isChat(f))
        const said = turns().slice(-4)
        if (file && said.length) {
          ctx.onProgress({ message: 'Picturing it…' })
          rewritten = await describe(file, said, opts.asked, ctx).catch(() => '')
          if (rewritten) args.prompt = rewritten
        }
        const painter = args.library.find((f) => key(f) === opts.model)
        const last = queue.jobs.find(
          (j) => j.thread === thread && j.mode === 'image' && j.status === 'done' && j.files?.[0],
        )
        if (last && painter && familyOf(painter)?.edits) {
          args.input = {
            name: 'input.png',
            data: await readFile(join(root, 'outputs', last.id, last.files[0])),
          }
          args.prompt = opts.asked
          rewritten = ''
        }
      }

      if (!['chat', 'listen'].includes(mode) && !['system', 'speech'].includes(preset)) {
        await unlessStopped(ctx.signal, Promise.all([releaseChat(), preset !== 'song' && freeVoice()]))
      }
      if (mode === 'chat') {
        const insights = []
        const stats = {}
        const url = (name, data) =>
          'data:image/' + extname(name).slice(1).replace('jpg', 'jpeg') + ';base64,' + data.toString('base64')
        const images = []
        for (const [i, name] of (opts.images || []).entries()) {
          images.push(url(name, pictures[i].data))
        }

        const file = args.library.find((f) => key(f) === opts.model && isChat(f))
        const known = [opts.system, memory.brief()].filter(Boolean).join('\n\n')
        const { digest, earlier } = await condense(turns(attempts().map((j) => j.id)), file, opts, ctx)
        args.system = [known, digest && 'Notes from earlier in this conversation:\n' + digest.text]
          .filter(Boolean)
          .join('\n\n')

        const sounds = []
        if (!opts.film || senses(args.library, opts.model).hear)
          for (const { data } of noises) sounds.push(data.toString('base64'))
        if (opts.film) args.prompt = 'The pictures are frames from one video, in order.\n\n' + prompt
        const seen = earlier.findLast((j) => j.images?.length || j.sounds?.length)
        const messages = []
        for (const j of earlier) {
          const turn = { role: 'user', content: j.asked || j.prompt }
          if (j === seen && !images.length && !sounds.length) {
            turn.sounds = await Promise.all(
              (j.sounds || []).map(async (n) =>
                (await readFile(join(root, 'outputs', j.id, n))).toString('base64'),
              ),
            ).catch(() => undefined)
            turn.images = await Promise.all(
              (j.images || []).map(async (n) => url(n, await readFile(join(root, 'outputs', j.id, n)))),
            ).catch(() => undefined)
          }
          messages.push(turn, { role: 'assistant', content: j.text || 'Here is a picture of ' + j.prompt })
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
        const wanted = []
        const painter = d.compare ? undefined : painters(args.library)[0]
        const files = opts.documents ? await documents.texts(opts.documents.map((f) => f.id)) : {}
        const useful = opts.tools !== false && !opts.inspectTokens && !d.compare && file?.size > 9e8
        const offer = useful
          ? kitFor({
              prompt,
              compute,
              web: settings.web === true || opts.web === true,
              links: linksIn(
                messages.map((m) => (m.role === 'user' ? m.content : '')).join(' ') + ' ' + prompt,
              ),
              files,
              paint: painter && ((words) => wanted.length < 3 && wanted.push(words)),
            })
          : {}
        const first = firstTool(prompt, offer, files)
        const kit = first || file?.size > 2e9 ? offer : {}
        const links = linksIn(
          messages.map((m) => (m.role === 'user' ? m.content : '')).join(' ') + ' ' + prompt,
        )
        const steps = []
        const onCall = async (name, given) => {
          const step = { tool: name, input: kit[name].show(given).slice(0, 4000), state: 'running' }
          steps.push(step)
          const tell = (message) =>
            ctx.onProgress({ message, steps: steps.map((s) => ({ ...s })), moved: Date.now() })
          tell(kit[name].doing)
          try {
            const {
              text,
              shown,
              title: named,
              links: found,
            } = await kit[name].run(given, { signal: ctx.signal, prompt, links })
            Object.assign(step, {
              state: 'done',
              output: shown,
              ...(named ? { input: named } : {}),
              ...(found ? { links: found } : {}),
            })
            return { text }
          } catch (error) {
            ctx.signal.throwIfAborted()
            Object.assign(step, { state: 'failed', output: error.message })
            return {
              failed: true,
              text:
                'That did not work: ' + error.message + ' Write simpler code and call ' + name + ' again.',
            }
          } finally {
            tell('Thinking…')
          }
        }
        const today = new Date().toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
        args.system = ['Today is ' + today + '.', args.system].filter(Boolean).join('\n\n')
        const answer = await chat({
          ...args,
          messages,
          insights,
          stats,
          passages,
          images,
          sounds,
          kit,
          onCall,
          first,
        })
        const text = withResult(answer, steps)
        if (painter && useful && !wanted.length && asksPicture(prompt)) {
          ctx.onProgress({ message: 'Picturing it…' })
          const words = await describe(
            file,
            [{ prompt, text }],
            'Make one picture that goes with this.',
            ctx,
          ).catch(() => '')
          ctx.signal.throwIfAborted()
          if (words) {
            wanted.push(words)
            steps.push({ tool: 'make_picture', input: words, state: 'done', output: 'On its way' })
          }
        }
        await writeFile(join(ctx.outputDir, 'response.md'), text)
        ctx.signal.throwIfAborted()
        const old = attempts().filter((j) => j.id !== id)
        if (old.length) await removeJobs(old.map((j) => j.id)).catch(() => {})
        const sources = passages.map((p) => ({ name: p.name, page: p.page, text: excerpt(p.text, prompt) }))
        for (const words of wanted)
          await generate({
            mode: 'image',
            preset: 'sd',
            inChat: true,
            drawn: true,
            prompt: words,
            model: key(painter),
            chatModel: opts.model,
            thread,
            ...painting(painter, memorySize),
          })
        return {
          text,
          ...(steps.length ? { steps } : {}),
          ...(useful && !kit.look_up && firstTool(prompt, { look_up: true }, files)
            ? { checkable: true }
            : {}),
          insights,
          ...(sources.length ? { sources } : {}),
          speed: stats.speed,
          thinking: stats.thinking || undefined,
          ...(digest?.fresh ? { digest: { text: digest.text, after: digest.after } } : {}),

          files: ['response.md'],
        }
      }
      if (mode === 'listen') {
        const name = 'source' + input.ext
        const place = join(ctx.outputDir, name)
        if (!opts.source) await cp(opts.origin, place, { mode: constants.COPYFILE_FICLONE })
        const result = await transcribe({ root, path: place, language: opts.language, ...ctx })
        if (!result.text) throw new Error('No speech was found in this recording.')
        await writeFile(join(ctx.outputDir, 'transcript.txt'), paragraphs(result.parts))
        await writeFile(join(ctx.outputDir, 'subtitles.srt'), subtitles(result.parts))
        return { ...result, files: [name, 'transcript.txt', 'subtitles.srt'] }
      }
      let files
      if (preset === 'enlarge') files = await enlarge(args)
      else if (['sd', 'wan', 'wan22'].includes(preset))
        files = await diffusion({ ...args, prompt: withLook(args.prompt, opts.look) })
      else if (preset === 'speech' || preset === 'song') {
        const file = speakers(args.library).find((f) => key(f) === opts.model)
        if (!file) throw new Error('Choose a downloaded voice model.')
        const song = preset === 'song'
        const sound = await say({
          ...args,
          file,
          song,
          text: song
            ? '[Tags]\n' + (opts.style || 'warm acoustic pop, gentle vocals') + '\n[Lyrics]\n' + prompt
            : prompt,
          reference: input?.data,
        })
        const name = song ? 'song.wav' : 'speech.wav'
        await writeFile(join(ctx.outputDir, name), sound)
        files = [name]
      } else if (preset === 'system') files = await speak(args)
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
      return { files, ...(rewritten ? { prompt: rewritten } : {}) }
    }
    try {
      queue.add({ ...opts, id, title, thread, hasInput: !!input }, task)
      if (input?.before) await removeJobs([input.before.id])
      return id
    } catch (error) {
      await rm(folder, { recursive: true, force: true })
      throw error
    }
  }
  const sketches = ['preview.png', 'preview.webp']
  async function output(id, name) {
    const job = queue.jobs.find(
      (j) =>
        j.id === id &&
        (j.files?.includes(name) ||
          j.images?.includes(name) ||
          j.sounds?.includes(name) ||
          (j.status === 'running' && sketches.includes(name))),
    )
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
    for (const id of ids) {
      const at = queue.jobs.findIndex((j) => j.id === id)
      const { thread } = queue.jobs[at]
      const before = thread && queue.jobs.slice(at + 1).find((j) => j.thread === thread)
      for (const j of queue.jobs)
        if (j.digest?.after === id) j.digest = before ? { ...j.digest, after: before.id } : undefined
      await queue.remove(id)
    }

    const used = inUse()

    for (const f of jobs.flatMap((j) => j.documents || [])) if (!used.has(f.id)) await documents.remove(f.id)
  }
  const handlers = {
    inspect,
    setup: (d) => setup(d),

    generate,
    search: ({ query, task, sort }) => hub.search({ query, task, sort, token }),
    repo: ({ repo }) => hub.details({ repo, token }),
    cancel({ id }) {
      const job = queue.jobs.find((j) => j.id === id)
      queue.cancel(id)
      const carrier = job?.status === 'cancelled' && queue.jobs.find((j) => j.id === job.waits)
      if (carrier?.forRequest && !queue.jobs.some((j) => j.waits === carrier.id && active(j)))
        queue.cancel(carrier.id)
    },
    removeJob: ({ id }) => removeJobs([id]),
    removeJobs: ({ ids }) => removeJobs(ids),
    addDocument: (file) => documents.add(file),
    addFact: ({ text }) => memory.add(text),
    async neighbours() {
      return (await neighbours(await hub.list())).map(({ app, repo, path, size, helper }) => ({
        app,
        repo,
        path,
        size,
        helper,
      }))
    },
    async borrow({ app }) {
      const found = (await neighbours(await hub.list())).filter((f) => !app || f.app === app)
      await borrow(root, found)
      return found.length
    },
    tune: () => tune(true),
    async voices({ model }) {
      if (busy()) return []
      const library = await hub.list()
      const file = speakers(library).find((f) => key(f) === model)
      return file && !isSong(model) ? voicesOf(file, library) : []
    },
    async utter({ text, model, voice }) {
      const library = await hub.list()
      const file = speakers(library).find((f) => key(f) === model)
      if (!file) throw new Error('Choose a downloaded voice model.')
      if (queue.jobs.some((j) => j.mode === 'voice' && j.status === 'running'))
        throw new Error('Wait for the current voice job to finish first.')
      return say({
        file,
        library,
        text: String(text).slice(0, 1200),
        voice,
        signal: AbortSignal.timeout(90_000),
      })
    },
    async dictate({ data }) {
      if (!data?.byteLength || data.byteLength > 60 * 1024 ** 2)
        throw new Error('That recording is too long. Use Listen instead.')
      if (queue.jobs.some((j) => j.mode === 'listen' && j.status === 'running'))
        throw new Error('Ultra is writing down a recording. Dictation is free again when it finishes.')
      const place = join(root, 'outputs', 'dictation-' + randomUUID() + '.webm')
      try {
        await writeFile(place, Buffer.from(data), { mode: 0o600 })
        return (await transcribe({ root, path: place, quick: true })).text
      } finally {
        await rm(place, { force: true })
      }
    },
    removeFact: ({ id }) => memory.remove(id),
    async prepare({ model }) {
      if (busy()) return false
      trial?.abort()

      const file = await chatFile(model)
      if (file) await prepare(file).catch(() => {})
      return !!file
    },
    async polish({ prompt, kind, model }) {
      const text = String(prompt || '')
        .trim()
        .slice(0, 1200)
      if (!text) throw new Error('Write a few words first.')
      if (busy()) throw new Error('Wait for the current job to finish first.')
      trial?.abort()
      const file = await chatFile(model)
      if (!file) throw new Error('Download a chat model first. It writes the details for you.')
      const { prompt: better } = await complete({
        file,
        schema: kind === 'song' ? lyrics : sentence,
        maxTokens: kind === 'song' ? 420 : 170,
        temperature: 0.8,
        signal: AbortSignal.timeout(90_000),
        messages: [
          {
            role: 'system',
            content:
              kind === 'song'
                ? 'Write original song lyrics from the idea. Two verses and a chorus, four short lines each. Put [Verse] or [Chorus] on its own line before each part, with a blank line between parts.'
                : 'Rewrite the idea as one vivid description for a ' +
                  (kind === 'video'
                    ? 'short video, including how the camera and subject move'
                    : 'photo or artwork') +
                  '. Keep the subject exactly. Add setting, light, colour and lens or medium. Use under 45 words.',
          },
          { role: 'user', content: text },
        ],
      })
      return better
    },
    async fork({ id }) {
      const job = queue.jobs.find((j) => j.id === id && j.thread)
      if (!job) throw new Error('Unknown item.')
      const at = queue.jobs.indexOf(job)
      const question = job.replaces || job.id
      const before = queue.jobs
        .slice(at + 1)
        .filter((j) => j.thread === job.thread && !active(j) && (j.replaces || j.id) !== question)
      if (!before.length) return ''
      const thread = randomUUID()
      const ids = new Map(before.map((j) => [j.id, randomUUID()]))
      for (const [from, to] of ids)
        await cp(join(root, 'outputs', from), join(root, 'outputs', to), {
          recursive: true,
          mode: constants.COPYFILE_FICLONE,
        }).catch(() => {})
      queue.adopt(
        before.map((j) => ({
          ...j,
          id: ids.get(j.id),
          thread,
          replaces: ids.get(j.replaces),
          ...(j.digest ? { digest: { ...j.digest, after: ids.get(j.digest.after) || j.digest.after } } : {}),
        })),
      )
      return thread
    },
    async share({ model }) {
      await readPrefs
      const file = (await hub.list()).find((f) => key(f) === model && isChat(f))
      if (!file) throw new Error('Choose an installed chat model.')
      if (busy()) throw new Error('Wait for the current job to finish first.')
      if (!settings.apiKey) {
        settings = { ...settings, apiKey: 'ultra-' + randomBytes(18).toString('hex') }
        await savePrefs(settings)
      }
      await share(file, port(settings.api), settings.apiKey, AbortSignal.timeout(180_000))
    },
    async stopSharing() {
      if (queue.jobs.some((j) => j.status === 'running' && j.thread))
        throw new Error('Wait for the current answer to finish first.')
      await stopSharing()
    },
    async clearPartial() {
      if (queue.jobs.some(active)) throw new Error('Wait for the queue to finish.')
      await hub.partials(true)
    },
    async removeModel({ repo, path }) {
      if (queue.jobs.some(active))
        throw new Error('Wait for the queue to finish before deleting model files.')
      if (sharing()?.model === repo + '/' + path)
        throw new Error('Stop sharing this model with other apps before deleting it.')
      await Promise.all([releaseChat(), stopSpeaking()])
      await hub.remove({ repo, path })
    },
    async settings(data) {
      await readPrefs
      const next = { ...settings }
      for (const name of Object.keys(next))
        if (!['apiKey', 'quick', 'web'].includes(name) && data[name] != null) next[name] = port(data[name])
      if (typeof data.quick === 'boolean') next.quick = data.quick
      if (typeof data.web === 'boolean') next.web = data.web
      if (data.token !== undefined) token = String(data.token).trim()
      await savePrefs(next)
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
      clearInterval(tuning)
      trial?.abort()
      queue.close()
      stopAll()
      stopListening()
    },
  }
}
