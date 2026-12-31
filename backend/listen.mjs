import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { access, lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createHub } from './hub.mjs'
import { execute, uv } from './mesh.mjs'
import { inherited, windows } from './platform.mjs'

const repo = 'Systran/faster-whisper-small'
const revision = '536b0662742c02347bc0e980a01041f333bce120'
const files = {
  'config.json': 2370,
  'tokenizer.json': 2203239,
  'vocabulary.txt': 459861,
  'model.bin': 483546902,
}
const bytes = Object.values(files).reduce((a, b) => a + b, 0)
const requirements = fileURLToPath(new URL('./listen/requirements.txt', import.meta.url))
const program = fileURLToPath(new URL('./listen/listen.py', import.meta.url))
const version = createHash('sha256').update(readFileSync(requirements)).digest('hex')
const rest = 5 * 60_000

function paths(root) {
  const base = resolve(root, 'runtimes/listen')
  return {
    base,
    venv: join(base, 'venv'),
    marker: join(base, 'installed'),
    python: join(base, 'venv', windows ? 'Scripts/python.exe' : 'bin/python'),
    model: resolve(root, 'models', repo),
  }
}

export async function inspectListen(root) {
  const { marker, python, model } = paths(root)
  const checks = await Promise.all([
    readFile(marker, 'utf8').then(
      (text) => text === version,
      () => false,
    ),
    access(python).then(
      () => true,
      () => false,
    ),
    ...Object.entries(files).map(([name, size]) =>
      lstat(join(model, name)).then(
        (info) => info.size === size,
        () => false,
      ),
    ),
  ])
  return { ready: checks.every(Boolean), bytes: bytes + 210e6 }
}

const proof = [
  'import io, wave, faster_whisper',
  'sound = io.BytesIO()',
  'w = wave.open(sound, "wb")',
  'w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)',
  'w.writeframes(bytes(16000)), w.close(), sound.seek(0)',
  'assert len(faster_whisper.decode_audio(sound)) > 7000',
].join('\n')
export async function setupListen({ root, signal, onProgress, hub = createHub(root) }) {
  const { base, venv, python, marker } = paths(root)
  await mkdir(base, { recursive: true, mode: 0o700 })
  const options = { base, signal }
  onProgress({ message: 'Preparing the listening engine', progress: 0.01 })
  await execute(
    uv,
    ['venv', '--allow-existing', '--no-project', '--managed-python', '--python', '3.12', venv],
    options,
  )
  onProgress({ message: 'Installing the listening engine', progress: 0.06 })
  await execute(
    uv,
    ['pip', 'install', '--python', python, '--require-hashes', '--only-binary', ':all:', '-r', requirements],
    options,
  )
  await execute(python, ['-IB', '-c', proof], options)
  let done = 0
  for (const [path, size] of Object.entries(files)) {
    await hub.download({
      repo,
      path,
      revision,
      signal,
      onProgress: ({ received }) =>
        onProgress({ message: 'Downloading Whisper', progress: 0.2 + (0.79 * (done + received)) / bytes }),
    })
    done += size
  }
  await writeFile(marker, version, { mode: 0o600 })
  if (!(await inspectListen(root)).ready)
    throw new Error('The listening engine is incomplete. Run setup again.')
}

let worker
const waiting = new Map()
export function stopListening() {
  clearTimeout(worker?.timer)
  worker?.child.kill()
  worker = undefined
}
function wake(root) {
  if (worker) return worker
  const { base, python, model } = paths(root)
  const child = spawn(python, ['-IB', '-X', 'utf8', program, model], {
    cwd: base,
    env: { ...inherited, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', PYTHONIOENCODING: 'utf-8' },
    windowsHide: true,
    stdio: 'pipe',
  })
  const current = { child, log: '' }
  worker = current
  current.ready = new Promise((resolve, reject) => {
    current.settle = resolve
    current.fail = reject
  })
  current.ready.catch(() => {})
  child.stderr.on('data', (data) => (current.log = (current.log + data).slice(-600)))
  child.stdin.on('error', () => {})
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (message.ready) return current.settle()
    waiting.get(message.id)?.(message)
  })
  const over = () => {
    if (worker === current) worker = undefined
    const error = new Error(
      'The listening engine stopped. ' + current.log.trim().split('\n').at(-1).slice(0, 200),
    )
    current.fail(error)
    for (const [id, tell] of waiting) {
      waiting.delete(id)
      tell({ error: error.message })
    }
  }
  child.once('error', over)
  child.once('close', over)
  return current
}

export async function transcribe({ root, path, language, quick, signal, onProgress = () => {} }) {
  if (!(await inspectListen(root)).ready) throw new Error('Set up Listen first. It downloads once.')
  signal?.throwIfAborted()
  const current = wake(root)
  clearTimeout(current.timer)
  onProgress({ message: 'Loading the model…' })
  signal?.addEventListener('abort', stopListening, { once: true })
  try {
    await current.ready
    const id = randomUUID()
    const parts = []
    const result = await new Promise((resolve, reject) => {
      waiting.set(id, (message) => {
        if (message.part) {
          parts.push(message.part)
          onProgress({
            message: 'Writing it down…',
            progress: message.progress,
            text: parts.map((p) => p.text).join(' '),
          })
          return
        }
        waiting.delete(id)
        if (message.error) reject(new Error(friendly(message.error)))
        else resolve(message)
      })
      current.child.stdin.write(JSON.stringify({ id, path, language, quick }) + '\n')
    })
    return {
      parts,
      text: parts.map((p) => p.text).join(' '),
      language: result.language,
      duration: result.duration,
    }
  } catch (error) {
    signal?.throwIfAborted()
    throw error
  } finally {
    signal?.removeEventListener('abort', stopListening)
    clearTimeout(current.timer)
    if (worker === current && !waiting.size) {
      current.timer = setTimeout(stopListening, rest)
      current.timer.unref()
    }
  }
}
const friendly = (error) =>
  /Invalid data|could not open|no audio|tuple index|index out of range/i.test(error)
    ? 'No sound could be read from this file. Try another format, such as MP3, WAV or MP4.'
    : error

const stamp = (seconds, comma = ',') => {
  const ms = Math.round(seconds * 1000)
  const two = (n) => String(n).padStart(2, '0')
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${comma}${String(ms % 1000).padStart(3, '0')}`
}
export const subtitles = (parts) =>
  parts.map((p, i) => `${i + 1}\n${stamp(p.start)} --> ${stamp(p.end)}\n${p.text}\n`).join('\n')
export function paragraphs(parts, pause = 1.4, most = 520) {
  const out = []
  let last
  for (const part of parts) {
    if (last && part.start - last.end < pause && out.at(-1).length < most)
      out[out.length - 1] += ' ' + part.text
    else out.push(part.text)
    last = part
  }
  return out.join('\n\n')
}
