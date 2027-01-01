import { request } from 'node:http'
import { Readable } from 'node:stream'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { totalmem } from 'node:os'
import { randomBytes } from 'node:crypto'
import { copyFile, link, mkdir, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { draftKind, key, fileFor, packs, isChat, isImage, eyes, senses } from './catalog.mjs'
import { familyOf, framesFor, lacking, partsOf } from './recipes.mjs'
import { joinSound, split } from './sound.mjs'
import { exe, mac, machine } from './platform.mjs'

export const vendor = fileURLToPath(new URL('../vendor/', import.meta.url))
const children = new Set()
export function stopAll() {
  for (const c of children) if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL')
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
  if (code === 'SIGKILL')
    return 'Your system stopped the engine, most likely to free up memory. Close other apps, or use a smaller model or size.'
  const lines = log
    .split('\n')
    .filter((line) => line.trim() && !/\b0x[\da-f]{6,}|^\s*\[|\bframe #/i.test(line))
  const reason = lines.findLast(
    (line) => /assert|error|abort|fail|unsupported|invalid|cannot/i.test(line) && !/^\s*WARNING/.test(line),
  )
  return (
    'Local engine stopped (' +
    (code > 0xffff ? '0x' + code.toString(16) : code) +
    '). ' +
    (reason || lines.slice(-4).join('\n')).trim().slice(-480)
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
    tail = (tail + text).slice(-16384)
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
async function freePort(port) {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', () =>
      reject(new Error('Another app is using port ' + port + '. Choose a different one in Settings.')),
    )
    probe.listen(port, '127.0.0.1', () => probe.close(resolve))
  })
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
let warm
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
const turns = () => {
  let last = Promise.resolve()
  return (work) => {
    const turn = last.then(work)
    last = turn.catch(() => {})
    return turn
  }
}
const chatTurn = turns(),
  voiceTurn = turns()
const hold = (server) => {
  clearTimeout(server.timer)
  server.uses = (server.uses || 0) + 1
  return server
}
async function retire(server) {
  if (!server) return
  clearTimeout(server.timer)
  for (let waited = 0; server.uses > 0 && alive(server) && waited < 45_000; waited += 50) await delay(50)
  server.runtime.stop()
  await server.runtime.done.catch(() => {})
}
function dropChat() {
  const current = warm
  warm = undefined
  return retire(current)
}
export const releaseChat = () => chatTurn(dropChat)
function post(url, { token, signal, body }) {
  const data = JSON.stringify(body)
  return new Promise((resolve, reject) => {
    const headers = {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(data),
    }
    request(url, { method: 'POST', signal, headers }, (res) =>
      resolve(new Response(Readable.toWeb(res), { status: res.statusCode })),
    )
      .once('error', reject)
      .end(data)
  })
}
async function reasonFor(error, server, signal) {
  signal?.throwIfAborted()
  await Promise.race([server.runtime.done, delay(400, undefined, { ref: false })])
  return error
}
async function llama(file, { projector, port, token, cors, whole, draft }, signal) {
  const origin = 'http://127.0.0.1:' + port
  const runtime = launch(
    join(vendor, 'llama', exe('llama-server')),
    [
      ...['--model', file.absolutePath, '--parallel', '1'],
      ...(whole ? [] : ['--ctx-size', String(contextFor(file))]),
      ...['--host', '127.0.0.1', '--port', String(port), '--offline', '--no-webui'],
      ...['--alias', cors ? file.path.split('/').at(-1) : 'ultra', '--no-warmup'],
      ...(projector ? ['--mmproj', projector.absolutePath] : []),
      ...(draft ? ['--model-draft', draft, '--spec-type', draftKind(draft)] : []),
      ...(cors ? ['--cors-origins', cors] : ['--sleep-idle-seconds', '900']),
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
  await freePort(port)
  await releaseChat()

  const server = await llama(file, { port, token, cors: 'http://localhost,http://127.0.0.1' }, signal)
  shared = { ...server, model: key(file) }
}
let quick = {}
export const useQuick = (files) => (quick = files)
export const timeTrial = (file, draft, signal) =>
  chatTurn(async () => {
    await dropChat()
    const pace = async (extra) => {
      const token = randomBytes(32).toString('hex')
      const server = await llama(file, { port: await privatePort(), token, draft: extra }, signal)
      try {
        const rates = []
        for (const content of [
          'Explain in one paragraph how a rainbow forms.',
          'Write a short JavaScript function that reverses the words in a sentence, with an example.',
        ]) {
          const body = { messages: [{ role: 'user', content }], max_tokens: 110, temperature: 0.2 }
          const data = await (
            await post(server.origin + '/v1/chat/completions', { token, signal, body })
          ).json()
          rates.push(data.timings?.predicted_per_second || 0)
        }
        return rates.reduce((a, b) => a + b, 0) / rates.length
      } finally {
        server.runtime.stop()
        await server.runtime.done.catch(() => {})
      }
    }
    const plain = await pace()
    let trouble
    const boosted = await pace(draft.absolutePath).catch((error) => {
      signal?.throwIfAborted()
      trouble = String(error.message).slice(0, 300)
      return 0
    })
    return { plain, boosted, ...(trouble ? { trouble } : {}) }
  })
async function chatServer(file, projector, signal, onProgress) {
  const fits = (s) =>
    alive(s) && s.path === file.absolutePath && (!projector || s.projector === projector.absolutePath)
  if (fits(shared)) return hold(shared)
  if (fits(warm)) return hold(warm)
  onProgress({ message: 'Loading the model…' })
  return chatTurn(async () => {
    signal?.throwIfAborted()
    if (!fits(warm)) {
      await dropChat()
      const start = async (draft) =>
        llama(
          file,
          { projector, port: await privatePort(), token: randomBytes(32).toString('hex'), draft },
          signal,
        )
      const draft = projector ? undefined : quick[key(file)]
      warm = await (draft
        ? start(draft).catch((error) => {
            signal?.throwIfAborted()
            console.error('The speed file was skipped: ' + error.message)
            return start()
          })
        : start())
    }
    return hold(warm)
  })
}
function rest(server) {
  server.uses--
  if (warm !== server || server.uses > 0) return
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
    const response = await post(server.origin + '/v1/chat/completions', {
      token: server.token,
      signal,
      body: {
        model: 'ultra',
        messages,
        temperature,
        max_tokens: maxTokens,
        chat_template_kwargs: { enable_thinking: false },
        ...(schema
          ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } } }
          : {}),
      },
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error?.message || 'The chat model could not help with that.')
    const text = data.choices?.[0]?.message?.content?.trim() || ''
    if (!text) throw new Error('This chat model gave an empty answer. Try another one in Models.')
    return schema ? JSON.parse(text) : text
  } catch (error) {
    throw await reasonFor(error, server, signal)
  } finally {
    rest(server)
  }
}

const dense = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g
export const bulk = (text) => text.length + 2 * (text.match(dense)?.length || 0)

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
  const list = messages.map((m) => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.content || '',
    images: m.images,
    sounds: m.sounds,
  }))
  list.push({ role: 'user', content: asked, images, sounds })
  const size = () => list.reduce((n, m) => n + bulk(m.content) + loud(m), 0)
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
  const reply = { text: '', thinking: '', speed: undefined, calls: [] }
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
      const { content, reasoning_content: reasoning, tool_calls: calls } = choice?.delta || {}
      for (const part of calls || []) {
        const call = (reply.calls[part.index || 0] ||= { id: '', name: '', input: '' })
        call.id += part.id || ''
        call.name += part.function?.name || ''
        call.input += part.function?.arguments || ''
      }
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
  kit = {},
  onCall,
  first,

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

    const past = messages.map((m) => ({
      ...m,
      images: projector && can.see ? m.images : undefined,
      sounds: projector && can.hear ? m.sounds : undefined,
    }))
    const tools = Object.values(kit).map((tool) => tool.spec)
    if (tools.length) {
      server.caps ??= await fetch(origin + '/props', {
        headers: { Authorization: 'Bearer ' + token },
        signal,
      })
        .then((r) => r.json())
        .then((props) => props.chat_template_caps || {})
        .catch(() => ({}))
      if (!server.caps.supports_tool_calls) tools.length = 0
    }
    const extra = []
    let retry,
      retried = 0

    const said = { text: '', thinking: '' }
    for (let round = 1; ; round++) {
      const must = round === 1 ? first : retry
      const forced = must && tools.length ? [kit[must].spec] : undefined
      retry = undefined
      const offered = forced || (tools.length && round <= 6 ? tools : undefined)
      let res
      const shorten = (most) => {
        const results = extra.filter((m) => m.role === 'tool')
        const total = () => extra.reduce((n, m) => n + bulk(m.content || '') + 200, 0)
        while (total() > most) {
          const longest = results.reduce((a, b) => (b.content.length > a.content.length ? b : a), results[0])
          if (!longest || longest.content.length < 500) break
          longest.content =
            longest.content.slice(0, Math.floor(longest.content.length * 0.6)) + '\n… (shortened)'
        }
      }
      for (
        let room = roomFor(file, limit, system) - (offered ? 1800 : 0), attempt = 1;
        ;
        room /= 2, attempt++
      ) {
        shorten(room * 0.6)
        const spent = extra.reduce((n, m) => n + bulk(m.content || '') + 200, 0)
        res = await post(origin + '/v1/chat/completions', {
          token,
          signal,
          body: {
            model: 'ultra',
            messages: [
              ...compose({
                messages: past,
                prompt,
                system,
                passages,
                images,
                sounds,
                room: Math.max(500, room - spent),
              }),
              ...extra,
            ],
            stream: true,
            ...(offered ? { tools: offered } : {}),
            ...(forced ? { tool_choice: { type: 'function', function: { name: must } } } : {}),
            ...(inspectTokens ? { logprobs: true, top_logprobs: 4 } : {}),
            temperature,
            max_tokens: forced ? Math.max(limit, 1024) : limit,
            chat_template_kwargs: { enable_thinking: think },
          },
        })
        if (res.ok) break
        const problem = (await res.json().catch(() => ({}))).error?.message || 'Could not start generation.'
        if (!/context size|context length|exceeds.*context/i.test(problem)) throw new Error(problem)
        if (attempt === 4)
          throw new Error('This message is too long for this model. Shorten it, or choose a larger model.')
      }
      const reply = await readReply(res.body, {
        insights: inspectTokens ? insights : undefined,
        onUpdate: ({ text, thinking }) =>
          onProgress({
            message: text ? 'Writing…' : 'Thinking…',
            text: said.text + text,
            ...(said.thinking + thinking ? { thinking: said.thinking + thinking } : {}),
          }),
      })
      said.text += reply.text
      said.thinking += reply.thinking
      stats.speed = reply.speed
      const calls = offered ? reply.calls.filter((call) => call?.name) : []
      const written =
        !calls.length &&
        must === 'run_code' &&
        /```(?:js|javascript)?\s*\n([\s\S]+?)```/i.exec(reply.text)?.[1]
      if (written) {
        calls.push({ id: '', name: 'run_code', input: JSON.stringify({ code: written }) })
        said.text = said.text.slice(0, -reply.text.length)
        reply.text = ''
      }
      if (!calls.length) break
      for (const call of calls)
        try {
          call.given = JSON.parse(call.input || '{}') || {}
        } catch {
          call.given = kit[call.name]?.fallback || {}
          call.cut = !kit[call.name]?.fallback
        }
      extra.push({
        role: 'assistant',
        content: reply.text,
        tool_calls: calls.map((call, i) => ({
          id: call.id || 'call-' + round + '-' + i,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.given) },
        })),
      })
      for (const [i, call] of calls.entries()) {
        const { text: content, failed } = call.cut
          ? {
              failed: true,
              text:
                'That call was cut off before the end. Call ' +
                call.name +
                ' again with something much shorter.',
            }
          : kit[call.name]
            ? await onCall(call.name, call.given)
            : { text: 'There is no tool called ' + call.name + '. Answer without it.' }
        if (failed && ['run_code', 'ask_table', 'count_days'].includes(call.name) && retried < 2) {
          retry = call.name
          retried++
        }
        extra.push({ role: 'tool', tool_call_id: call.id || 'call-' + round + '-' + i, content })
      }
      if (said.text.trim()) said.text = said.text.trimEnd() + '\n\n'
      onProgress({ message: 'Thinking…' })
    }
    stats.thinking = said.thinking
    const { text } = said
    if (!text.trim())
      throw new Error(
        said.thinking
          ? 'The model used its whole reply to think. Raise the longest reply in chat settings, or turn thinking off.'
          : 'The model returned an empty response. Increase the response limit or try another chat model.',
      )
    return text
  } catch (error) {
    throw await reasonFor(error, server, signal)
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
  styleFile,
  strength,
  outputDir,
  signal,
  onProgress,
}) {
  const video = mode === 'video'
  const style = styleFile && library.find((f) => f.style && key(f) === styleFile)
  if (styleFile && !style) throw new Error('That style file is no longer here. Choose another one.')

  const out = video ? 'video.webm' : 'image.png'
  const args = [
    '-M',
    video ? 'vid_gen' : 'img_gen',
    '-o',
    join(outputDir, out),
    '-p',
    style ? prompt + ' <lora:style:' + strength + '>' : prompt,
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
  let ref, veil, shelf
  if (style) {
    shelf = join(outputDir, 'style')
    await mkdir(shelf, { recursive: true })
    const place = join(shelf, 'style.safetensors')
    await link(style.absolutePath, place).catch(() => copyFile(style.absolutePath, place))
    args.push('--lora-model-dir', shelf)
  }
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
      const graphics = mac
        ? /cannot run the operation|unsupported op|not supported by/i
        : /vulkan|vk::|device lost|0xc0000|cannot run the operation/i
      if (signal.aborted || folder !== 'sd' || !graphics.test(error.message)) throw error
      onProgress({ message: 'Switching to the processor…', progress: 0 })
      if (!mac) chosen = 'sd-cpu'
      const again = mac ? [...args, '--backend', 'cpu'] : args
      await launch(join(vendor, chosen, exe('sd-cli')), again, options).done
    }
    if (!(await stat(join(outputDir, out))).size) throw new Error('The engine did not create a file.')
    return [out]
  } finally {
    for (const file of [ref, veil, sketch]) if (file) await unlink(file).catch(() => {})
    if (shelf) await rm(shelf, { recursive: true, force: true })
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
function dropVoice() {
  const current = speaker
  speaker = undefined
  return retire(current)
}
export const stopSpeaking = () => voiceTurn(dropVoice)
export const freeVoice = () => (speaker?.size > 1e9 ? stopSpeaking() : undefined)
async function speechServer(file, library, song, signal, onProgress) {
  const fits = () => alive(speaker) && speaker.path === file.absolutePath
  if (fits()) return hold(speaker)
  onProgress({ message: 'Loading the voice…' })
  return voiceTurn(async () => {
    signal?.throwIfAborted()
    if (fits()) return hold(speaker)
    await dropVoice()
    const token = randomBytes(32).toString('hex')
    const options = { projector: eyes(library, key(file)), port: await privatePort(), token, whole: song }
    const server = await llama(file, options, signal)
    const props = await fetch(server.origin + '/props', { headers: { Authorization: 'Bearer ' + token } })
      .then((r) => r.json())
      .catch(() => ({}))
    server.size = file.size
    server.voices = (props.voices || [])
      .map((v) => (typeof v === 'string' ? v : v.name || v.id))
      .filter(Boolean)
    return hold((speaker = server))
  })
}
export async function voicesOf(file, library) {
  const server = await speechServer(file, library, false, undefined, () => {})
  restVoice(server)
  return server.voices
}
function restVoice(server) {
  server.uses--
  if (speaker !== server || server.uses > 0) return
  clearTimeout(server.timer)
  server.timer = setTimeout(stopSpeaking, idle)
  server.timer.unref()
}
const silent = /finalize TTS output/i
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
      const sing = (turn) =>
        post(server.origin + '/tts', {
          token: server.token,
          signal,
          body: {
            input: part,
            seed: seed >= 0 ? (seed + turn * 7919) % 2147483647 : -1,
            ...(voice && !reference && !song ? { voice } : {}),
            ...(song && limit ? { n_predict: limit } : {}),
            ...(speed && speed !== 1 ? { speed } : {}),
            ...(reference ? { speaker_ref_b64: reference.toString('base64') } : {}),
          },
        })
      let response, problem
      for (let turn = 0; turn < 4; turn++) {
        response = await sing(turn)
        if (response.ok) break
        problem = (await response.json().catch(() => ({}))).error?.message || ''
        if (!silent.test(problem)) break
        onProgress({ message: song ? 'That try was silent. Singing it again…' : 'Trying that again…' })
      }
      if (!response.ok)
        throw new Error(
          silent.test(problem)
            ? 'The model ended before making a sound. Try again, or write a few more lines.'
            : problem || 'This voice model could not speak that text.',
        )
      sounds.push(Buffer.from(await response.arrayBuffer()))
    }
    return joinSound(sounds)
  } catch (error) {
    throw await reasonFor(error, server, signal)
  } finally {
    restVoice(server)
  }
}
