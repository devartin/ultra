import { spawn } from 'node:child_process'
import { randomInt, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { createHub } from './hub.mjs'
import { exe, windows } from './platform.mjs'

const cli = join(import.meta.dirname, 'zonos/bin', exe('zonos3-cli'))
const repo = 'Zyphra/ZONOS3-Mini'
const revision = '8843977b1f3340c2bd8d7082692809ad5189e33c'
const weights = {
  'backbone-ptq.gguf': 663150624,
  'zac-keep2.gguf': 452325440,
  'spk-encoder.gguf': 45385728,
}
const speakers = {
  Savannah: 'voices/English/Savannah_en-American_F_1.embedding.npy',
  Wyatt: 'voices/English/Wyatt_en-American_M_1.embedding.npy',
  Imogen: 'voices/English/Imogen_en-British_F_1.embedding.npy',
  Cillian: 'voices/English/Cillian_en-Irish_M_1.embedding.npy',
}
const files = [...Object.entries(weights), ...Object.values(speakers).map((path) => [path, 896])]
const bytes = files.reduce((total, [, size]) => total + size, 0)
const modelDir = (root) => join(root, 'models', repo, 'gguf')

export async function inspectZonos(root) {
  const available = await access(cli, windows ? constants.F_OK : constants.X_OK).then(
    () => true,
    () => false,
  )
  const checks = await Promise.all(
    files.map(async ([file, size]) => {
      const stat = await lstat(join(modelDir(root), file)).catch(() => null)
      return stat?.isFile() && stat.size === size
    }),
  )
  return { available, ready: available && checks.every(Boolean), bytes, voices: Object.keys(speakers) }
}

export async function setupZonos({ root, hub = createHub(root), signal, onProgress }) {
  signal?.throwIfAborted()
  if (!(await inspectZonos(root)).available)
    throw new Error('ZONOS3-Mini is not included in this build of Ultra.')
  let done = 0
  for (const [file, size] of files) {
    signal?.throwIfAborted()
    const report = ({ received }) =>
      onProgress?.({
        message: 'ZONOS3-Mini · ' + file.split('/').at(-1),
        received: done + received,
        total: bytes,
        progress: (done + received) / bytes,
      })
    report({ received: 0 })
    await hub.download({ repo, path: 'gguf/' + file, revision, signal, onProgress: report })
    done += size
  }
  const state = await inspectZonos(root)
  if (!state.ready) throw new Error('Incomplete ZONOS3-Mini installation. Run setup to repair missing files.')
  onProgress?.({ message: 'ZONOS3-Mini ready', progress: 1, received: bytes, total: bytes })
  return state
}

function passages(text) {
  const parts = []
  let current = ''
  for (const char of text) {
    if (Buffer.byteLength(current + char) > 300) {
      const split = [...current.matchAll(/[.!?。！？]\s*|\s+/gu)].filter(
        (match) => match.index > current.length / 3,
      )
      const best = split.findLast((match) => match[0].trim()) ?? split.at(-1)
      const end = best ? best.index + best[0].length : current.length
      parts.push(current.slice(0, end).trim())
      current = current.slice(end)
    }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function speak(args, text, signal) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const proc = spawn(cli, args, { signal, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let stderr = '',
      stdout = ''
    proc.stdout.on('data', (chunk) => {
      stdout = (stdout + chunk).slice(-2048)
    })
    proc.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-2048)
    })
    proc.on('error', reject)
    proc.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') reject(error)
    })
    proc.stdin.end(text)
    proc.on('close', (code) => {
      if (code !== 0) {
        const detail = /failed to decode/.test(stderr)
          ? 'Cannot read reference audio. Try a WAV file.'
          : stderr.trim().split('\n').at(-1)
        reject(new Error('ZONOS3-Mini failed. ' + (detail || 'Check the local model files.')))
      } else if (/eos_frame=-1\b/.test(stdout)) {
        reject(new Error('ZONOS3-Mini reached its speech limit. Try shorter sentences.'))
      } else resolve()
    })
  })
}

export async function runZonos({
  root,
  prompt,
  input,
  signal,
  onProgress,
  outputDir,
  voice = 'Savannah',
  seed,
}) {
  signal?.throwIfAborted()
  const text = typeof prompt === 'string' ? prompt.replace(/\s+/gu, ' ').trim() : ''
  if (!text || text.includes('\0') || text.length > 1000) {
    throw new Error('Enter between 1 and 1,000 characters of speech.')
  }
  if (voice === '') voice = 'Savannah'
  if (!input && (typeof voice !== 'string' || !Object.hasOwn(speakers, voice)))
    throw new Error('Choose a ZONOS3-Mini voice.')
  const ext = input && typeof input.name === 'string' ? extname(input.name).toLowerCase() : ''
  if (
    input &&
    (!['.mp3', '.wav', '.m4a', '.flac', '.aif', '.aiff'].includes(ext) ||
      !Buffer.isBuffer(input.data) ||
      !input.data.length ||
      input.data.length > 20 * 1024 * 1024)
  ) {
    throw new Error('Select a WAV, MP3, M4A, FLAC or AIFF reference up to 20 MB.')
  }
  if (!(await inspectZonos(root)).ready) throw new Error('Install ZONOS3-Mini before generating speech.')
  const dir = modelDir(root)
  const work = await mkdtemp(join(tmpdir(), 'ultra-speech-'))
  try {
    const wav = join(work, 'speech.wav')
    const reference = join(work, 'reference' + ext)
    if (input) await writeFile(reference, input.data, { mode: 0o600 })
    const args = [
      join(dir, 'backbone-ptq.gguf'),
      '--cpu',
      '--tts',
      '-',
      wav,
      '--max',
      '900',
      ...(input
        ? ['--clone', reference, '--spk-encoder', join(dir, 'spk-encoder.gguf')]
        : ['--speaker-embedding', join(dir, speakers[voice])]),
    ]
    const script = passages(text)
    const baseSeed = Number.isSafeInteger(seed) && seed >= 0 ? seed : randomInt(0x7fffffff)
    const chunks = []
    for (const [i, line] of script.entries()) {
      onProgress?.({
        message: 'Generating speech · ' + (i + 1) + ' / ' + script.length,
        progress: i / script.length,
      })
      await speak([...args, '--seed', String((baseSeed + i) % 0x80000000)], line, signal)
      const data = await readFile(wav)

      if (
        data.length <= 44 ||
        data.toString('ascii', 0, 4) !== 'RIFF' ||
        data.toString('ascii', 36, 40) !== 'data' ||
        data.readUInt32LE(40) !== data.length - 44
      ) {
        throw new Error('ZONOS3-Mini returned invalid audio.')
      }
      chunks.push(i ? data.subarray(44) : data)
    }
    const result = Buffer.concat(chunks)
    result.writeUInt32LE(result.length - 8, 4)
    result.writeUInt32LE(result.length - 44, 40)
    signal?.throwIfAborted()
    await mkdir(outputDir, { recursive: true })
    const file = 'Zonos-' + randomUUID() + '.wav'
    await writeFile(join(outputDir, file), result, { mode: 0o600, flag: 'wx' })
    onProgress?.({ message: 'Speech ready', progress: 1 })
    return [file]
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
