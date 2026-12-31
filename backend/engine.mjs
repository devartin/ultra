import { createHash } from 'node:crypto'
import { access, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { launch, vendor, waitReady } from './native.mjs'
import { createHub } from './hub.mjs'

const core = {
  repo: 'Comfy-Org/ComfyUI',
  version: 'refs/tags/v0.50.0',
  hash: 'c191c43fdf60f40005f546c9a7c4e140a576fc6e655269049ab58264eaba80cb',
}
const extensions = {
  h3designer: {
    repo: 'ukr8b3g-cmyk/H3-Character-Sheet-Designer',
    version: '3be40ad73b94af0ce203e5e969cd9108b473a146',
    hash: '825a837dc59d2113e2a41ce02e27d934b1fb9d52e945c0f4db432aa01527d726',
  },
  panorama: {
    repo: 'nomadoor/ComfyUI-Panorama-Stickers',
    version: '86d46c8c6debd0ae33aad5cdfe73b35d4c9b34ea',
    hash: '4047745fde71bc6a16d774c45f1230475e098359742f3060d727482fc2957ca5',
  },
}
const uv = join(vendor, 'uv/uv')
const requirements = join(import.meta.dirname, 'comfy-requirements.txt')
const directory = (root) => resolve(root, 'engines/ComfyUI')
const python = (dir) => join(dir, '.venv/bin/python')
const packageName = (spec) => spec.repo.split('/')[1]
const customDir = (dir, spec) => join(dir, 'custom_nodes', packageName(spec))
const marker = (dir) => join(dir, '.ultra-source')
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  )
const matches = (file, value) =>
  readFile(file, 'utf8').then(
    (s) => s === value,
    () => false,
  )
let managed,
  busy = false

async function exclusive(action) {
  if (busy) throw new Error('Another ComfyUI operation is in progress.')
  busy = true
  try {
    return await action()
  } finally {
    busy = false
  }
}

function environment(root) {
  const base = resolve(root, 'engines')

  return {
    HOME: base,
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
    LANG: 'en_US.UTF-8',
    UV_CACHE_DIR: join(base, 'uv-cache'),
    UV_PYTHON_INSTALL_DIR: join(base, 'python'),
    UV_PYTHON_BIN_DIR: join(base, 'bin'),
    UV_NO_CONFIG: '1',
    XDG_DATA_HOME: join(base, 'data'),
    XDG_CACHE_HOME: join(base, 'cache'),
    HF_HOME: join(base, 'huggingface'),
    HF_HUB_OFFLINE: '1',
    HF_HUB_DISABLE_TELEMETRY: '1',
    PYTHONNOUSERSITE: '1',
    PYTORCH_ENABLE_MPS_FALLBACK: '1',
    DO_NOT_TRACK: '1',
  }
}

export async function inspectEngine(root) {
  const dir = directory(root)
  const installed =
    (await matches(marker(dir), core.hash)) &&
    (await exists(python(dir))) &&
    (await exists(join(dir, 'main.py'))) &&
    (await matches(join(dir, '.ultra-ready'), core.hash))
  const packs = []
  if (installed) {
    for (const [slug, spec] of Object.entries(extensions)) {
      const node = customDir(dir, spec)
      if ((await matches(marker(node), spec.hash)) && (await exists(join(node, '__init__.py'))))
        packs.push(slug)
    }
  }
  const running = managed?.dir === dir && managed.ready
  const supported = process.platform === 'darwin' && process.arch === 'arm64'
  return { supported, installed, running, port: running ? managed.port : null, extensions: packs }
}

async function extract(root, spec, destination, signal) {
  signal?.throwIfAborted()
  const engines = resolve(root, 'engines')
  await mkdir(engines, { recursive: true, mode: 0o700 })
  const previous = await lstat(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (previous) {
    if (previous.isDirectory() && (await matches(marker(destination), spec.hash))) return
    throw new Error(
      packageName(spec) + ' already exists outside Ultra’s management. Its files were left unchanged.',
    )
  }
  const work = await mkdtemp(join(engines, '.install-'))
  try {
    const path = join(work, 'source.tar.gz')
    const source = join(work, 'source')
    const deadline = AbortSignal.timeout(180_000)
    const res = await fetch('https://codeload.github.com/' + spec.repo + '/tar.gz/' + spec.version, {
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    })
    if (!res.ok) throw new Error('Could not fetch ' + spec.repo + ' from GitHub (HTTP ' + res.status + ').')
    const chunks = []
    let size = 0
    const hash = createHash('sha256')
    for await (const chunk of res.body) {
      size += chunk.length
      if (size > 32 * 1024 * 1024) throw new Error('Unexpected source archive size.')
      hash.update(chunk)
      chunks.push(chunk)
    }
    if (hash.digest('hex') !== spec.hash)
      throw new Error('The ' + spec.repo + ' archive failed SHA-256 verification.')
    await writeFile(path, Buffer.concat(chunks))
    await mkdir(source)
    await launch('/usr/bin/tar', ['-xzf', path, '--strip-components', '1', '-C', source], {
      signal,
      env: environment(root),
    }).done
    await writeFile(marker(source), spec.hash, { flag: 'wx' })
    signal?.throwIfAborted()
    await rename(source, destination)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export async function setupEngine({ root, signal, onProgress }) {
  return exclusive(async () => {
    signal?.throwIfAborted()
    if (managed) throw new Error('Stop Ultra’s ComfyUI instance before installing.')
    const dir = directory(root)
    const env = environment(root)
    onProgress?.({ message: 'Verifying ComfyUI 0.50.0…', progress: 0.04 })
    await extract(root, core, dir, signal)
    onProgress?.({ message: 'Preparing private Python 3.12…', progress: 0.2 })
    await launch(uv, ['venv', '--python', '3.12', '--managed-python', '--allow-existing', '.venv'], {
      signal,
      cwd: dir,
      env,
    }).done
    onProgress?.({ message: 'Installing PyTorch and ComfyUI packages…', progress: 0.32 })
    let downloads = 0
    await launch(
      uv,
      [
        'pip',
        'install',
        '--python',
        python(dir),
        '--only-binary',
        ':all:',
        '--require-hashes',
        '-r',
        requirements,
      ],
      {
        signal,
        cwd: dir,
        env,
        onLog(log) {
          for (const match of log.matchAll(/Downloaded ([-\w.]+)/g)) {
            onProgress?.({
              message: 'Downloaded ' + match[1],
              progress: Math.min(0.88, 0.32 + ++downloads * 0.02),
            })
          }
        },
      },
    ).done
    signal?.throwIfAborted()
    onProgress?.({ message: 'Checking the local runtime…', progress: 0.92 })
    await launch(
      python(dir),
      ['-s', '-c', 'import torch, comfy, aiohttp, safetensors, av, comfyui_frontend_package'],
      { signal, cwd: dir, env },
    ).done
    await writePaths(root)
    await writeFile(join(dir, '.ultra-ready'), core.hash, { mode: 0o600 })
    onProgress?.({ message: 'ComfyUI installed', progress: 1 })
    return inspectEngine(root)
  })
}

async function writePaths(root) {
  const paths = {
    checkpoints: ['.'],
    diffusion_models: ['Comfy-Org/PAN2/diffusion_models', 'Comfy-Org/MiniMax-H3-Image/diffusion_models'],
    text_encoders: ['Comfy-Org/PAN2/text_encoders', 'Comfy-Org/MiniMax-H3-Image/text_encoders'],
    vae: ['Comfy-Org/PAN2/vae', 'Comfy-Org/MiniMax-H3-Image/vae', 'ostris/ostris_h3_image_vae'],
    loras: ['nomadoor/flux-2-klein-9B-360-erp-outpaint-lora'],
    controlnet: [],
    clip_vision: [],
    upscale_models: [],
    embeddings: [],
  }
  for (const { repo, path } of await createHub(root).list()) {
    const parts = path.split('/').slice(0, -1)
    const i = parts.findIndex((name) => Object.hasOwn(paths, name))
    if (i !== -1) paths[parts[i]].push([repo, ...parts.slice(0, i + 1)].join('/'))
  }
  const ultra = { base_path: resolve(root, 'models') }
  for (const [type, dirs] of Object.entries(paths))
    if (dirs.length) ultra[type] = [...new Set(dirs)].join('\n')
  const dir = directory(root)
  const target = join(dir, 'extra_model_paths.yaml')
  await writeFile(target + '.new', JSON.stringify({ ultra }, null, 2), { mode: 0o600 })
  await rename(target + '.new', target)
}

async function checkPort(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Choose a ComfyUI port from 1024 to 65535.')
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', () =>
      reject(new Error('Port ' + port + ' is busy. Connect to that server or choose another port.')),
    )
    probe.listen(port, '127.0.0.1', () => probe.close(resolve))
  })
}

export async function startEngine({ root, port = 8188, signal, onProgress }) {
  return exclusive(async () => {
    signal?.throwIfAborted()
    const state = await inspectEngine(root)
    if (state.running && state.port === port) return state
    if (managed) throw new Error('Stop Ultra’s current ComfyUI instance first.')
    if (!state.installed) throw new Error('Install ComfyUI in Ultra first.')
    await checkPort(port)
    const dir = directory(root)
    await writePaths(root)
    onProgress?.({ message: 'Starting ComfyUI…', progress: 0.1 })
    const allowed = state.extensions.map((id) => packageName(extensions[id]))
    const args = [
      '-s',
      'main.py',
      '--listen',
      '127.0.0.1',
      '--port',
      String(port),
      '--offline',
      '--disable-auto-launch',
      '--disable-metadata',
      '--disable-all-custom-nodes',
      ...(allowed.length ? ['--whitelist-custom-nodes', ...allowed] : []),
    ]
    signal?.throwIfAborted()
    const child = launch(python(dir), args, { cwd: dir, env: environment(root) })
    const session = (managed = { ...child, dir, port, ready: false })
    const clear = () => {
      if (managed === session) managed = undefined
    }
    child.done.then(clear, clear)
    signal?.addEventListener('abort', child.stop, { once: true })
    try {
      await waitReady('http://127.0.0.1:' + port + '/system_stats', child, signal)
      signal?.throwIfAborted()
      if (managed !== session) throw new Error('ComfyUI stopped while starting.')
      session.ready = true
      onProgress?.({ message: 'ComfyUI ready', progress: 1 })
      return inspectEngine(root)
    } catch (error) {
      child.stop()
      await child.done.catch(() => {})
      throw error
    } finally {
      signal?.removeEventListener('abort', child.stop)
    }
  })
}

export async function stopEngine() {
  const current = managed
  if (!current) return
  current.ready = false
  current.stop()
  await current.done.catch(() => {})
}

export async function installExtension({ root, extension, signal, onProgress }) {
  return exclusive(async () => {
    signal?.throwIfAborted()
    if (typeof extension !== 'string' || !Object.hasOwn(extensions, extension))
      throw new Error('This node pack is unavailable for the managed runtime.')
    if (managed) throw new Error('Stop Ultra’s ComfyUI instance before adding a node pack.')
    if (!(await inspectEngine(root)).installed) throw new Error('Install ComfyUI in Ultra first.')
    const spec = extensions[extension]
    onProgress?.({ message: 'Verifying ' + packageName(spec) + '…', progress: 0.1 })
    await extract(root, spec, customDir(directory(root), spec), signal)
    onProgress?.({ message: 'Node pack installed. Start ComfyUI to use it.', progress: 1 })
    return inspectEngine(root)
  })
}
