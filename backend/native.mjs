import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { totalmem } from 'node:os'
import { randomBytes } from 'node:crypto'
import { stat, writeFile, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { key, fileFor, packs, isChat, isImage, eyes, senses } from './catalog.mjs'
import { familyOf, framesFor, lacking, partsOf } from './recipes.mjs'
import { joinSound, split } from './sound.mjs'
import { exe, mac, machine } from './platform.mjs'

export const vendor = fileURLToPath(new URL('../vendor/', import.meta.url))
const children = new Set()
export function stopAll() {
  for (const c of children) terminate(c)
}
export function terminate(child) {
  if (child.exitCode !== null || child.signalCode) return
  child.kill()
  const timeout = setTimeout(() => {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
  }, 3000)
  timeout.unref()
  child.once('close', () => clearTimeout(timeout))
}

export function explain(log, code) {
  if (
    /failed to allocate|out of memory|insufficient memory|kIOGPUCommandBufferCallbackErrorOutOfMemory/i.test(
      log,
    )
  )
    return (
      'This ' +
      machine +
      ' ran out of memory. Close other apps, choose a smaller size, or use a smaller model.'
    )
  if (/address already in use|couldn't bind|failed to bind/i.test(log))
    return 'Another app is using this port. Choose a different one in Settings.'
  if (/unknown (model )?architecture|unsupported model architecture/i.test(log))
    return 'Ultra’s engine does not support this model yet. Choose another one in Models.'
  if (/invalid magic|failed to load model|error loading model|tensor .* not found/i.test(log))
    return 'This model file could not be opened. It may be damaged or meant for another app. Try downloading it again.'
  return (
    'Local engine stopped (' +
    (code > 0xffff ? '0x' + code.toString(16) : code) +
    '). ' +
    log.trim().slice(-480)
  )
}

export function launch(program, args, { signal, cwd, env, onLog } = {}) {
  signal?.throwIfAborted()
  const child = spawn(program, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  let tail = '',
    failure
  const stop = () => terminate(child)
  signal?.addEventListener('abort', stop, { once: true })
  function log(chunk) {
    const text = chunk.toString()
    tail = (tail + text).slice(-4096)
    onLog?.(text)
  }
  child.stdout.on('data', log)
  child.stderr.on('data', log)
  child.on('error', (e) => {
    failure = e
  })
  const done = new Promise((resolve, reject) => {
    child.once('close', (code, sig) => {
      children.delete(child)
      signal?.removeEventListener('abort', stop)
      if (signal?.aborted) reject(signal.reason)
      else if (failure) reject(failure)
      else if (code !== 0) reject(new Error(explain(tail, sig || code)))
      else resolve()
    })
  })
  done.catch(() => {})
  return { child, done, stop }
}
async function privatePort() {
  const server = createServer()
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}
export async function waitReady(url, process, signal, max = 180000) {
  const start = Date.now()
  while (Date.now() - start < max) {
    signal?.throwIfAborted()
    if (process.child.exitCode !== null || process.child.signalCode) {
      await process.done
      throw new Error('The engine exited before it was ready.')
    }
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1300), redirect: 'error' })
      await r.body?.cancel()
      if (r.ok) return
    } catch {}
    await delay(220, undefined, { signal })
  }
  throw new Error('The local engine took too long to start. Check memory and the selected model.')
}

const idle = 5 * 60_000
let warm, loading
export function contextFor(file, memory = totalmem()) {
  const best =
    memory >= 30e9 && file.size < 9e9
      ? 32768
      : memory >= 15e9 && file.size < 3.5e9
        ? 16384
        : memory >= 12e9
          ? 8192
          : 4096
  return Math.min(best, file.context || best)
}
export const roomFor = (file, limit, system = '') =>
  Math.max(2000, (contextFor(file) - limit - 256) * 3 - system.length)
const alive = (w) => w && w.runtime.child.exitCode === null && !w.runtime.child.signalCode
export async function releaseChat() {
  if (loading) await loading.catch(() => {})

  const current = warm
  warm = undefined
  if (!current) return
  clearTimeout(current.timer)
  current.runtime.stop()
  await current.runtime.done.catch(() => {})
}
async function llama(file, { projector, port, token, cors, whole }, signal) {
  const origin = 'http://127.0.0.1:' + port
  const runtime = launch(
    join(vendor, 'llama', exe('llama-server')),
    [
      ...['--model', file.absolutePath, '--parallel', '1'],
      ...(whole ? [] : ['--ctx-size', String(contextFor(file))]),
      ...['--host', '127.0.0.1', '--port', String(port), '--offline', '--no-webui'],
      ...['--alias', cors ? file.path.split('/').at(-1) : 'ultra', '--no-warmup'],
      ...(projector ? ['--mmproj', projector.absolutePath] : []),
      ...(cors ? ['--cors-origins', cors] : []),
    ],
    { env: { ...process.env, LLAMA_API_KEY: token } },
  )
  try {
    await waitReady(origin + '/health', runtime, signal)
  } catch (error) {
    runtime.stop()
    await runtime.done.catch(() => {})
    throw error
  }
  return { path: file.absolutePath, projector: projector?.absolutePath, runtime, origin, token }
}

let shared
export const sharing = () => (alive(shared) ? { model: shared.model } : null)
export async function stopSharing() {
  const current = shared
  shared = undefined
  current?.runtime.stop()
  await current?.runtime.done.catch(() => {})
}
export async function share(file, port, token, signal) {
  await stopSharing()
  await releaseChat()

  const server = await llama(file, { port, token, cors: 'http://localhost,http://127.0.0.1' }, signal)
  shared = { ...server, model: key(file) }
}
async function chatServer(file, projector, signal, onProgress) {
  const fits = (s) =>
    alive(s) && s.path === file.absolutePath && (!projector || s.projector === projector.absolutePath)
  if (fits(shared)) return shared
  if (loading) {
    onProgress({ message: 'Loading the model…' })
    await loading.catch(() => {})
  }
  if (fits(warm)) {
    clearTimeout(warm.timer)
    return warm
  }
  await releaseChat()
  onProgress({ message: 'Loading the model…' })
  const start = privatePort().then((port) =>
    llama(file, { projector, port, token: randomBytes(32).toString('hex') }, signal),
  )
  loading = start
  try {
    warm = await start
    return warm
  } finally {
    if (loading === start) loading = undefined
  }
}
function rest(server) {
  if (warm !== server) return
  clearTimeout(server.timer)
  server.timer = setTimeout(releaseChat, idle)
  server.timer.unref()
}
export async function prepare(file) {
  rest(await chatServer(file, undefined, undefined, () => {}))
}
export async function complete({
  file,
  messages,
  schema,
  maxTokens = 400,
  temperature = 0.3,
  signal,
  onProgress = () => {},
}) {
  const server = await chatServer(file, undefined, signal, onProgress)
  try {
    const response = await fetch(server.origin + '/v1/chat/completions', {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + server.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'ultra',
        messages,
        temperature,
        max_tokens: maxTokens,
        chat_template_kwargs: { enable_thinking: false },
        ...(schema
          ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } } }
          : {}),
      }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error?.message || 'The chat model could not help with that.')
    const text = data.choices?.[0]?.message?.content?.trim() || ''
    return schema ? JSON.parse(text) : text
  } finally {
    rest(server)
  }
}

export function compose({ messages, prompt, system, passages = [], images = [], sounds = [], room }) {
  const loud = (m) =>
    (m.images?.length || 0) * 2500 + (m.sounds || []).reduce((n, s) => n + s.length / 420, 0)
  const asked = passages.length
    ? 'Answer using these passages from my documents. If they do not contain the answer, say so.\n\n' +
      passages
        .map((p, i) => `[${i + 1}] ${p.name}${p.page ? ', page ' + p.page : ''}\n${p.text}`)
        .join('\n\n') +
      '\n\nQuestion: ' +
      prompt
    : prompt
  const list = messages.slice(-40).map((m) => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.content || '',
    images: m.images,
    sounds: m.sounds,
  }))
  list.push({ role: 'user', content: asked, images, sounds })
  const size = () => list.reduce((n, m) => n + m.content.length + loud(m), 0)
  while (list.length > 1 && size() > room) list.splice(0, 2)
  if (system) list.unshift({ role: 'system', content: system })
  return list.map(({ images, sounds, ...m }) =>
    images?.length || sounds?.length
      ? {
          ...m,
          content: [
            { type: 'text', text: m.content },
            ...(images || []).map((url) => ({ type: 'image_url', image_url: { url } })),
            ...(sounds || []).map((data) => ({ type: 'input_audio', input_audio: { data, format: 'wav' } })),
          ],
        }
      : m,
  )
}

export const documentRoom = totalmem() >= 12e9 ? 9000 : 3500

export async function readReply(body, { insights, onUpdate }) {
  const reply = { text: '', thinking: '', speed: undefined }
  let buffer = ''
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:') || line.slice(5).trim() === '[DONE]') continue
      const data = JSON.parse(line.slice(5))
      if (data.error) throw new Error(data.error.message)
      const choice = data.choices?.[0]
      if (insights && insights.length < 128)
        for (const entry of choice?.logprobs?.content || []) {
          const prob = (l) => Number(Math.min(100, Math.exp(l) * 100).toFixed(2))
          insights.push({
            t: entry.token,
            p: prob(entry.logprob),
            alts: (entry.top_logprobs || []).map((a) => [a.token, prob(a.logprob)]),
          })
        }
      if (data.timings?.predicted_per_second) reply.speed = data.timings.predicted_per_second
      const { content, reasoning_content: reasoning } = choice?.delta || {}
      if (!content && !reasoning) continue
      reply.text += content || ''
      reply.thinking += reasoning || ''
      onUpdate(reply)
    }
  }
  return reply
}
export async function chat({
  library,
  model,
  messages,
  inspectTokens,
  insights,
  stats = {},
  think = false,
  passages = [],
  images = [],
  sounds = [],

  system,
  prompt,
  temperature,
  maxTokens,
  signal,
  onProgress,
}) {
  const file = library.find((f) => key(f) === model && isChat(f))
  if (!file) throw new Error('Choose a downloaded GGUF chat model.')

  const limit = think ? Math.min(contextFor(file) / 2, maxTokens + 2048) : maxTokens
  const can = senses(library, model)
  const media = images.length || sounds.length || messages.some((m) => m.images?.length || m.sounds?.length)
  const projector = media ? eyes(library, model) : undefined
  if (images.length && !can.see)
    throw new Error('This model cannot see. Choose an omni or vision model in Models.')
  if (sounds.length && !can.hear) throw new Error('This model cannot hear. Choose an omni model in Models.')
  const server = await chatServer(file, projector, signal, onProgress)
  const { origin, token } = server
  try {
    onProgress({ message: 'Thinking…' })

    const history = compose({
      messages: messages.map((m) => ({
        ...m,
        images: projector && can.see ? m.images : undefined,
        sounds: projector && can.hear ? m.sounds : undefined,
      })),
      prompt,
      system,
      passages,
      images,
      sounds,
      room: roomFor(file, limit, system),
    })
    const res = await fetch(origin + '/v1/chat/completions', {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'ultra',
        messages: history,
        stream: true,
        ...(inspectTokens ? { logprobs: true, top_logprobs: 4 } : {}),
        temperature,
        max_tokens: limit,
        chat_template_kwargs: { enable_thinking: think },
      }),
    })
    if (!res.ok) throw new Error((await res.json()).error?.message || 'Could not start generation.')
    const reply = await readReply(res.body, {
      insights: inspectTokens ? insights : undefined,
      onUpdate: ({ text, thinking }) =>
        onProgress({ message: text ? 'Writing…' : 'Thinking…', text, ...(thinking ? { thinking } : {}) }),
    })
    Object.assign(stats, { speed: reply.speed, thinking: reply.thinking })
    const { text } = reply
    if (!text.trim())
      throw new Error(
        reply.thinking
          ? 'The model used its whole reply to think. Raise the longest reply in chat settings, or turn thinking off.'
          : 'The model returned an empty response. Increase the response limit or try another chat model.',
      )
    return text
  } finally {
    rest(server)
  }
}
let chosen = mac ? 'sd' : ''
async function imageEngine() {
  if (!chosen)
    chosen = await launch(join(vendor, 'sd', exe('sd-cli')), ['--help'], {
      signal: AbortSignal.timeout(20000),
    }).done.then(
      () => 'sd',
      () => 'sd-cpu',
    )
  return chosen
}
export async function diffusion({
  mode,
  library,
  prompt,
  negative,
  model,
  width,
  height,
  steps,
  seed,
  guidance,
  frames,
  fps,
  input,
  mask,
  outputDir,
  signal,
  onProgress,
}) {
  const video = mode === 'video'
  const out = video ? 'video.webm' : 'image.png'
  const args = [
    '-M',
    video ? 'vid_gen' : 'img_gen',
    '-o',
    join(outputDir, out),
    '-p',
    prompt,
    '-n',
    negative,
    '-W',
    String(width),
    '-H',
    String(height),
    '--steps',
    String(steps),
    '--cfg-scale',
    String(guidance),
    '--seed',
    String(seed),
    '--mmap',
    '--disable-image-metadata',
  ]
  const chosenFile = library.find((f) => key(f) === model)
  const family = chosenFile && familyOf(chosenFile)
  if (family) {
    const missing = lacking(library, family, chosenFile)
    if (missing.length)
      throw new Error('Download ' + family.name + ' again in Models. A companion file is missing.')
    if (family.starts && !input)
      throw new Error('Add a picture first. ' + family.name + ' brings one to life.')
    args.push('--diffusion-model', chosenFile.absolutePath, '--diffusion-fa', ...(family.args || []))
    for (const part of partsOf(family, chosenFile)) args.push(part.flag, fileFor(library, part).absolutePath)
    if (!mac || family.large) args.push('--offload-to-cpu')
    if (video) args.push('--video-frames', String(framesFor(family, frames)), '--fps', String(fps))
  } else if (video) {
    const files = packs.find((p) => p.id === 'wan').files.map((f) => fileFor(library, f))
    if (files.some((f) => !f)) throw new Error('Install the full Wan 2.1 video pack first.')
    args.push(
      '--diffusion-model',
      files[0].absolutePath,
      '--t5xxl',
      files[1].absolutePath,
      '--vae',
      files[2].absolutePath,
      '--video-frames',
      String(frames),
      '--fps',
      String(fps),
      '--sampling-method',
      'euler',
      '--flow-shift',
      '5',
      '--backend',
      'te=cpu',
      '--vae-tiling',
    )
  } else {
    const file = library.find((f) => key(f) === model && isImage(f))
    if (!file) throw new Error('Choose a complete Stable Diffusion checkpoint.')
    args.push('-m', file.absolutePath)
    if (file.repo === 'Comfy-Org/stable-diffusion-v1-5-archive')
      args.push('--sampling-method', 'dpm++2m', '--scheduler', 'karras')
  }
  let ref, veil
  const sketch = join(outputDir, video ? 'preview.webp' : 'preview.png')
  args.push('--preview', 'proj', '--preview-path', sketch, '--preview-interval', '1')

  if (input && family?.edits && !mask) {
    ref = join(outputDir, 'source' + extname(input.name))
    await writeFile(ref, input.data)
    args.push('-r', ref)
  } else if (input && video) {
    ref = join(outputDir, 'source' + extname(input.name))
    await writeFile(ref, input.data)
    args.push('-i', ref)
  } else if (input) {
    ref = join(outputDir, 'source' + extname(input.name))
    await writeFile(ref, input.data)
    args.push('-i', ref, '--strength', mask ? '0.92' : '0.65')
    if (mask) {
      veil = join(outputDir, 'mask.png')
      await writeFile(veil, mask.data)
      args.push('--mask', veil)
    }
  }
  onProgress({ message: 'Loading the model…' })
  try {
    const options = {
      signal,
      cwd: outputDir,
      onLog(line) {
        const step = [...line.matchAll(/(\d+)\s*\/\s*(\d+)\s*-\s*[\d.]+(?:it\/s|s\/it)/g)].at(-1)
        if (step)
          onProgress({
            message: 'Sampling · ' + step[1] + ' of ' + step[2],
            progress: (Number(step[1]) / Number(step[2])) * 0.95,
            preview: Number(step[1]),
          })
        else if (/sample completed in/i.test(line)) onProgress({ message: 'Decoding…' })
      },
    }
    const folder = await imageEngine()
    try {
      await launch(join(vendor, folder, exe('sd-cli')), args, options).done
    } catch (error) {
      if (signal.aborted || folder !== 'sd' || mac || !/vulkan|vk::|device lost|0xc0000/i.test(error.message))
        throw error
      chosen = 'sd-cpu'
      onProgress({ message: 'Switching to the processor…', progress: 0 })
      await launch(join(vendor, chosen, exe('sd-cli')), args, options).done
    }
    if (!(await stat(join(outputDir, out))).size) throw new Error('The engine did not create a file.')
    return [out]
  } finally {
    for (const file of [ref, veil, sketch]) if (file) await unlink(file).catch(() => {})
  }
}

export async function enlarge({ library, input, outputDir, signal, onProgress }) {
  const model = fileFor(library, packs.find((p) => p.id === 'enlarge').files[0])
  if (!model) throw new Error('Download Real-ESRGAN first. It is a small download.')
  const source = join(outputDir, 'source' + extname(input.name))
  await writeFile(source, input.data)
  onProgress({ message: 'Adding detail…' })
  const args = [
    '-M',
    'upscale',
    '--upscale-model',
    model.absolutePath,
    '-i',
    source,
    '-o',
    join(outputDir, 'enlarged.png'),
  ]
  const options = {
    signal,
    cwd: outputDir,
    onLog(line) {
      const step = [...line.matchAll(/(\d+)\s*\/\s*(\d+)\s*-/g)].at(-1)
      if (step)
        onProgress({ message: 'Adding detail…', progress: (Number(step[1]) / Number(step[2])) * 0.97 })
    },
  }
  try {
    const folder = await imageEngine()
    await launch(join(vendor, folder, exe('sd-cli')), args, options).done.catch(async (error) => {
      if (signal.aborted || mac || folder !== 'sd') throw error
      chosen = 'sd-cpu'
      await launch(join(vendor, chosen, exe('sd-cli')), args, options).done
    })
    if (!(await stat(join(outputDir, 'enlarged.png'))).size)
      throw new Error('The engine did not create a file.')
    return ['enlarged.png']
  } finally {
    await unlink(source).catch(() => {})
  }
}

let speaker
export async function stopSpeaking() {
  const current = speaker
  speaker = undefined
  if (!current) return
  clearTimeout(current.timer)
  current.runtime.stop()
  await current.runtime.done.catch(() => {})
}
async function speechServer(file, library, song, signal, onProgress) {
  if (alive(speaker) && speaker.path === file.absolutePath) {
    clearTimeout(speaker.timer)
    return speaker
  }
  await stopSpeaking()
  onProgress({ message: 'Loading the voice…' })
  const server = await llama(
    file,
    {
      projector: eyes(library, key(file)),
      port: await privatePort(),
      token: randomBytes(32).toString('hex'),
      whole: song,
    },
    signal,
  )
  const props = await fetch(server.origin + '/props', {
    headers: { Authorization: 'Bearer ' + server.token },
  })
    .then((r) => r.json())
    .catch(() => ({}))
  server.voices = (props.voices || [])
    .map((v) => (typeof v === 'string' ? v : v.name || v.id))
    .filter(Boolean)
  return (speaker = server)
}
export async function voicesOf(file, library) {
  const server = await speechServer(file, library, false, undefined, () => {})
  restVoice(server)
  return server.voices
}
function restVoice(server) {
  clearTimeout(server.timer)
  server.timer = setTimeout(() => speaker === server && stopSpeaking(), idle)
  server.timer.unref()
}
export async function say({
  file,
  library,
  text,
  voice,
  reference,
  seed,
  speed,
  song,
  limit,
  signal,
  onProgress = () => {},
}) {
  const server = await speechServer(file, library, song, signal, onProgress)
  try {
    const parts = song ? [text] : split(text, 260)
    const sounds = []
    for (const [i, part] of parts.entries()) {
      onProgress({
        message: song ? 'Composing and singing…' : 'Speaking…',
        ...(parts.length > 1 ? { progress: i / parts.length } : {}),
      })
      const response = await fetch(server.origin + '/tts', {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + server.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: part,
          seed: seed ?? -1,
          ...(voice && !reference && !song ? { voice } : {}),
          ...(song && limit ? { n_predict: limit } : {}),
          ...(speed && speed !== 1 ? { speed } : {}),
          ...(reference ? { speaker_ref_b64: reference.toString('base64') } : {}),
        }),
      })
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}))
        throw new Error(problem.error?.message || 'This voice model could not speak that text.')
      }
      sounds.push(Buffer.from(await response.arrayBuffer()))
    }
    return joinSound(sounds)
  } finally {
    restVoice(server)
  }
}
