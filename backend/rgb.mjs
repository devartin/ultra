import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { release } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { launch } from './native.mjs'

const revision = 'ada9d9b88e113c6366fb555c829c80670b00f0b2'
const archiveHash = '09f3ac123ed9e86ed4786c5788a306e7cb39acac5fb06d16291c7845544a9ec5'
const archiveSize = 106200280
const source = 'https://codeload.github.com/toyxyz/toyxyz_RGBMocap/tar.gz/' + revision
const pins = {
  'install.sh': '0f3aada50303f3af339a09f04a5a4a29f8c3bafabe2b710e183a462d1b4ff408',
  'tools/git_bootstrap.sh': 'fdc44def38643b1b946fbac535d342eac9ae32381f83efb92330ee2cea6c102a',
  'tools/git_managed_install.py': 'e15561ad754e78b71254ab43a2d3cd7a968ffcbc975fdb729929cc438ce1ff51',
  'installer/runtime-lock-macos.json': 'f2cd846d2dd878d07c52167f101708ad0c4f33ccccef8ae84cd1aa7cb6932876',
  'launch_source.py': 'a563ab0c8f62365b8dea78cc6934138597edb54b6124c2ef6b2baee2a0c99c22',
}
const binDirs = ['/usr/bin', '/bin', '/usr/sbin', '/sbin', '/opt/homebrew/bin', '/usr/local/bin']
const directory = (root) => resolve(root, 'engines/RGBMoCap')
const python = (dir) => join(dir, 'runtime/bin/python3.10')
const matches = (path, value) =>
  readFile(path, 'utf8').then(
    (text) => text === value,
    () => false,
  )
const exists = (path, mode) =>
  access(path, mode).then(
    () => true,
    () => false,
  )
const stat = (path) =>
  lstat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
const running = new Map()
const busy = new Set()

async function prerequisites() {
  const missing = []
  if (process.platform !== 'darwin' || process.arch !== 'arm64') missing.push('Apple Silicon Mac')
  else if (parseInt(release(), 10) < 23) missing.push('macOS 14 or newer')
  for (const tool of ['ffmpeg', 'ffprobe']) {
    const found = await Promise.all(binDirs.map((dir) => exists(join(dir, tool), constants.X_OK)))
    if (!found.some(Boolean)) missing.push(tool)
  }
  return missing
}

async function owned(dir) {
  return (await stat(dir))?.isDirectory() && (await matches(join(dir, '.ultra-source'), archiveHash))
}

export async function inspectRGB(root) {
  const dir = directory(root)
  const installed = !!(
    (await owned(dir)) &&
    (await matches(join(dir, '.ultra-ready'), archiveHash)) &&
    (await exists(join(dir, 'SETUP_RECEIPT.json'))) &&
    (await exists(join(dir, '.setup/git-runtime-state.json'))) &&
    !(await exists(join(dir, '.setup/git-sync.pending'))) &&
    (await exists(join(dir, 'launch_source.py'))) &&
    (await exists(python(dir), constants.X_OK))
  )
  return { installed, missing: await prerequisites(), running: running.has(dir), bytes: 1_200_000_000 }
}

async function checkedDirectory(path) {
  const entry = await stat(path)
  if (!entry) await mkdir(path, { mode: 0o700 })
  else if (!entry.isDirectory()) throw new Error('Invalid RGB MoCap directory. Check for symbolic links.')
}

async function environment(dir) {
  const home = join(dir, '.ultra-home')
  const temp = join(dir, '.ultra-tmp')
  for (const path of [home, temp, join(dir, '.setup')]) await checkedDirectory(path)
  return {
    HOME: home,
    TMPDIR: temp,
    PATH: binDirs.join(':'),
    LANG: 'en_US.UTF-8',
    XDG_CACHE_HOME: join(home, 'cache'),
    UV_NO_CONFIG: '1',
    PYTHONNOUSERSITE: '1',
    HF_HUB_DISABLE_TELEMETRY: '1',
    DO_NOT_TRACK: '1',
  }
}

async function extract(root, signal, onProgress) {
  const dir = directory(root)
  const engines = resolve(root, 'engines')
  await mkdir(resolve(root), { recursive: true, mode: 0o700 })
  await checkedDirectory(engines)
  if (await stat(dir)) {
    if (await owned(dir)) return
    throw new Error('An unmanaged RGB MoCap folder already exists. Its files were left unchanged.')
  }
  const work = await mkdtemp(join(engines, '.rgb-'))
  try {
    const timeout = AbortSignal.timeout(600_000)
    const response = await fetch(source, {
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) throw new Error('RGB MoCap source unavailable. GitHub returned HTTP ' + response.status)
    const archive = join(work, 'source.tar.gz')
    const handle = await open(archive, 'wx', 0o600)
    const hash = createHash('sha256')
    let received = 0
    try {
      for await (const chunk of response.body) {
        signal?.throwIfAborted()
        received += chunk.length
        if (received > archiveSize) throw new Error('Unexpected RGB MoCap archive size.')
        hash.update(chunk)
        await handle.writeFile(chunk)
        onProgress?.({ message: 'Downloading RGB MoCap source', progress: (0.1 * received) / archiveSize })
      }
    } finally {
      await handle.close()
    }
    if (hash.digest('hex') !== archiveHash) throw new Error('RGB MoCap source failed SHA-256 verification.')
    const stage = join(work, 'source')
    await mkdir(stage)
    await launch('/usr/bin/tar', ['-xzf', archive, '--strip-components', '1', '-C', stage], {
      signal,
      env: { PATH: '/usr/bin:/bin' },
    }).done
    signal?.throwIfAborted()
    await writeFile(join(stage, '.ultra-source'), archiveHash, { flag: 'wx' })
    await rename(stage, dir)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

async function checkFiles(dir) {
  for (const [file, hash] of Object.entries(pins)) {
    const path = join(dir, file)
    if (
      !(await stat(path))?.isFile() ||
      createHash('sha256')
        .update(await readFile(path))
        .digest('hex') !== hash
    ) {
      throw new Error('The RGB MoCap installation changed. Refusing to run ' + file)
    }
  }
}

function bindCancellation(child, signal) {
  const cancel = () => {
    if (!child.pid || child.exitCode !== null || child.signalCode) return
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill()
    }
  }
  signal?.addEventListener('abort', cancel, { once: true })
  return () => signal?.removeEventListener('abort', cancel)
}

async function install(dir, signal, onProgress) {
  const env = await environment(dir)
  signal?.throwIfAborted()
  const child = spawn('/bin/sh', ['install.sh', '--verify-all'], {
    cwd: dir,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const remove = bindCancellation(child, signal)
  let tail = '',
    progress = 0.13
  child.stderr.on('data', (chunk) => {
    tail = (tail + chunk).slice(-2048)
  })
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (!line.startsWith('@@SETUP@@')) return
    let event
    try {
      event = JSON.parse(line.slice(9))
    } catch {
      return
    }
    const portion = event.total > 0 ? Math.min(1, event.current / event.total) : 0
    const fraction =
      event.phase === 'install'
        ? 0.8 + portion * 0.18
        : event.phase === 'download'
          ? 0.2 + portion * 0.6
          : 0.15
    if (Number.isFinite(fraction)) progress = Math.max(progress, fraction)
    onProgress?.({ message: String(event.message || 'Installing RGB MoCap').slice(0, 150), progress })
  })
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    signal?.throwIfAborted()
    if (code !== 0)
      throw new Error(
        'RGB MoCap setup failed. ' +
          (tail.trim().split('\n').at(-1)?.slice(-360) ||
            'Check the installation logs under .setup/logs and retry.'),
      )
  } finally {
    remove()
  }
}

async function exclusive(root, action) {
  const dir = directory(root)
  if (busy.has(dir)) throw new Error('RGB MoCap is already starting or installing.')
  busy.add(dir)
  try {
    const state = await inspectRGB(root)
    if (state.missing.length) throw new Error('RGB MoCap requires ' + state.missing.join(', '))
    return await action(dir, state)
  } finally {
    busy.delete(dir)
  }
}

export async function setupRGB({ root, signal, onProgress }) {
  signal?.throwIfAborted()
  return exclusive(root, async (dir, state) => {
    if (state.running) throw new Error('Close RGB MoCap before running setup.')
    await extract(root, signal, onProgress)
    await checkFiles(dir)
    onProgress?.({ message: 'Preparing the private RGB MoCap runtimes', progress: 0.13 })
    await install(dir, signal, onProgress)
    await writeFile(join(dir, '.ultra-ready'), archiveHash, { mode: 0o600 })
    const result = await inspectRGB(root)
    if (!result.installed) throw new Error('RGB MoCap installation incomplete. Run setup again.')
    onProgress?.({ message: 'RGB MoCap installed. Choose weights in Model Manager.', progress: 1 })
    return result
  })
}

export async function startRGB({ root, signal, onProgress }) {
  signal?.throwIfAborted()
  return exclusive(root, async (dir, state) => {
    if (state.running) return state
    if (!state.installed) throw new Error('Install RGB MoCap in Ultra before launching.')
    await checkFiles(dir)
    const env = await environment(dir)
    onProgress?.({ message: 'Starting the RGB MoCap desktop app', progress: 0.3 })
    const log = await open(
      join(dir, '.ultra-launch.log'),
      constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW,
      0o600,
    )
    let child
    try {
      signal?.throwIfAborted()

      child = spawn(python(dir), ['-I', '-X', 'utf8', '-u', '-B', join(dir, 'launch_source.py')], {
        cwd: dir,
        env,
        detached: true,
        stdio: ['ignore', log.fd, log.fd],
      })
      running.set(dir, child)
      child.once('close', () => running.delete(dir))
      const earlyExit = new Promise((_, reject) => {
        child.once('error', reject)
        child.once('exit', () =>
          reject(
            new Error('RGB MoCap exited while starting. Check .ultra-launch.log in its installation folder.'),
          ),
        )
      })
      const remove = bindCancellation(child, signal)
      try {
        await Promise.race([earlyExit, delay(2500, null, { signal })])
      } finally {
        remove()
      }
      signal?.throwIfAborted()
      child.unref()
      onProgress?.({ message: 'RGB MoCap launched', progress: 1 })
      return { ...state, running: true }
    } finally {
      await log.close()
    }
  })
}
