import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants, readFileSync } from 'node:fs'
import { access, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { createHub } from './hub.mjs'
import { exe, inherited, windows } from './platform.mjs'

export const uv = join(import.meta.dirname, '../vendor/uv', exe('uv'))
const requirements = join(import.meta.dirname, 'mesh/requirements.txt')
const version = createHash('sha256').update(readFileSync(requirements)).digest('hex')
const reconstruct = join(import.meta.dirname, 'mesh/reconstruct.py')
const triposr = {
  repo: 'fernandotonon/QtMeshEditor-triposr-onnx',
  revision: '01b2f1add36601f964a89fd8a3159919ced4aa40',
}
const files = [
  { ...triposr, path: 'triposr_encoder_int8.onnx', size: 436065556 },
  { ...triposr, path: 'triposr_decoder.onnx', size: 180692 },
  {
    repo: 'BritishWerewolf/U-2-Netp',
    revision: '7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8',
    path: 'onnx/model.onnx',
    size: 4574861,
  },
]
const bytes = files.reduce((sum, file) => sum + file.size, 0)

function paths(root) {
  const base = resolve(root, 'runtimes/triposr')
  const venv = join(base, 'venv')
  return {
    base,
    venv,
    marker: join(base, 'installed'),
    python: join(venv, windows ? 'Scripts/python.exe' : 'bin/python'),
    weights: files.map((file) => resolve(root, 'models', file.repo, file.path)),
  }
}

export async function inspectMesh(root) {
  const { python, marker, weights } = paths(root)
  const ready =
    (await readFile(marker, 'utf8').catch(() => '')) === version &&
    (await access(python, constants.X_OK).then(
      () => true,
      () => false,
    )) &&
    (
      await Promise.all(
        weights.map(async (file, i) => {
          const stat = await lstat(file).catch(() => null)
          return stat?.isFile() && stat.size === files[i].size
        }),
      )
    ).every(Boolean)
  return { ready, bytes }
}

export function execute(command, args, { base, signal, input, onProgress }) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const env = {
      ...inherited,
      UV_NO_CONFIG: '1',
      UV_NO_PROGRESS: '1',
      UV_CACHE_DIR: join(base, 'cache'),
      UV_PYTHON_INSTALL_DIR: join(base, 'python'),
      UV_PYTHON_BIN_DIR: join(base, 'bin'),
      UV_HTTP_TIMEOUT: '120',
    }
    const child = spawn(command, args, { env, cwd: base, signal, windowsHide: true, stdio: 'pipe' })
    let failure,
      stderr = ''
    child.on('error', (error) => {
      failure = error
    })
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') failure = error
    })
    child.stdin.end(input)
    child.stderr.on('data', (data) => {
      stderr = (stderr + data).slice(-2048)
    })
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (!onProgress || !line.startsWith('{')) return
      let update
      try {
        update = JSON.parse(line)
      } catch {
        return
      }
      if (Number.isFinite(update.progress) && typeof update.message === 'string') onProgress(update)
    })
    child.on('close', (code) => {
      if (signal?.aborted) return reject(signal.reason)
      if (failure) return reject(failure)
      if (code !== 0) {
        const detail = stderr.trim().split('\n').at(-1)?.slice(-400)
        return reject(
          new Error('The image could not be processed. ' + (detail || 'Check memory and run setup again.')),
        )
      }
      resolve()
    })
  })
}

export async function setupMesh({ root, signal, onProgress, hub = createHub(root) }) {
  signal?.throwIfAborted()
  const { base, venv, python, marker } = paths(root)
  await mkdir(base, { mode: 0o700, recursive: true })
  const options = { base, signal }
  onProgress?.({ message: 'Preparing private Python for TripoSR', progress: 0.01 })
  await execute(
    uv,
    ['venv', '--allow-existing', '--no-project', '--managed-python', '--python', '3.12', venv],
    options,
  )
  onProgress?.({ message: 'Installing the TripoSR CPU runtime', progress: 0.06 })
  await execute(
    uv,
    ['pip', 'install', '--python', python, '--require-hashes', '--only-binary', ':all:', '-r', requirements],
    options,
  )
  await execute(python, ['-IB', '-c', 'import onnxruntime, PIL, numpy, mcubes, trimesh'], options)
  let completed = 0
  for (const file of files) {
    signal?.throwIfAborted()
    const message = file.repo === triposr.repo ? 'Downloading TripoSR' : 'Downloading U²-Net'
    const report = ({ received }) =>
      onProgress?.({
        message,
        progress: 0.16 + (0.83 * (completed + received)) / bytes,
      })
    report({ received: 0 })
    await hub.download({ ...file, signal, onProgress: report })
    completed += file.size
  }
  signal?.throwIfAborted()
  await writeFile(marker, version, { mode: 0o600 })
  const state = await inspectMesh(root)
  if (!state.ready) throw new Error('Incomplete TripoSR installation. Run setup again.')
  onProgress?.({ message: 'TripoSR ready', progress: 1 })
  return state
}

const cutout = fileURLToPath(new URL('./mesh/cutout.py', import.meta.url))
export async function runCutout({ root, input, signal, outputDir, onProgress }) {
  if (!(await inspectMesh(root)).ready)
    throw new Error('Download TripoSR first. It includes the subject finder.')
  const { base, python, weights } = paths(root)
  await execute(python, ['-IB', cutout, weights.at(-1), join(outputDir, 'cutout.png')], {
    base,
    signal,
    input: input.data,
    onProgress,
  })
  return ['cutout.png']
}

export async function runMesh({ root, input, signal, outputDir, onProgress }) {
  signal?.throwIfAborted()
  if (!Buffer.isBuffer(input?.data) || !input.data.length || input.data.length > 32 * 1024 ** 2) {
    throw new Error('Choose a PNG, JPEG or WebP image up to 32 MB.')
  }
  if (!(await inspectMesh(root)).ready) throw new Error('Install TripoSR to reconstruct a 3D model.')
  const { base, python, weights } = paths(root)
  await mkdir(outputDir, { recursive: true })
  const name = 'TripoSR-' + randomUUID() + '.glb'
  const result = resolve(outputDir, name)
  const staging = result + '.part'
  try {
    onProgress?.({ message: 'Starting TripoSR', progress: 0.01 })
    await execute(python, ['-IB', reconstruct, ...weights, staging], {
      base,
      signal,
      input: input.data,
      onProgress,
    })
    signal?.throwIfAborted()
    await rename(staging, result)
    onProgress?.({ message: '3D model ready', progress: 1 })
    return [name]
  } finally {
    await unlink(staging).catch(() => {})
  }
}
