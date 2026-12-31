import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, statfs, unlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { ggufFacts, isStyle, sensesOf, supports } from './arch.mjs'
import { isImage } from './catalog.mjs'
import { familyOf } from './recipes.mjs'
import { taskFor, sorts, parameters } from './tasks.mjs'

const origin = 'https://huggingface.co'
const model =
  /\.(gguf|safetensors|onnx|onnx_data|onnxdata|ggml|bin|ort|mlmodel|tflite|npz|npy|pth|pt|ckpt|sft|piper|rknn|weights)$/i
const asset = /\.(json|txt|yaml|yml|model|vocab|merges|spm|jinja|tiktoken|data|csv|md|xml)$/i

function safePart(part) {
  return (
    part &&
    !part.startsWith('.') &&
    !/[. ]$/.test(part) &&
    !/[\x00-\x1f\\/:*?"<>|]/.test(part) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part) &&
    Buffer.byteLength(part) <= 255
  )
}

function validRepo(id) {
  return typeof id === 'string' && /^[\w.-]{1,96}\/[\w.-]{1,96}$/.test(id) && id.split('/').every(safePart)
}

function validFile(path) {
  return (
    typeof path === 'string' &&
    path.length <= 1024 &&
    path.split('/').every(safePart) &&
    (model.test(path) || asset.test(path))
  )
}

function checkRepo(repo) {
  if (!validRepo(repo)) throw new Error('Enter a Hugging Face repository as owner/model.')
}

async function request(path, { token, signal, offset = 0 }) {
  let url = new URL(path, origin)
  for (let i = 0; i <= 5; i++) {
    const headers = { 'Accept-Encoding': 'identity' }
    if (token && url.origin === origin) headers.Authorization = 'Bearer ' + token.trim()
    if (offset) headers.Range = 'bytes=' + offset + '-'
    let res
    try {
      res = await fetch(url, { headers, signal, redirect: 'manual' })
    } catch {
      signal.throwIfAborted()
      throw new Error('Could not connect to Hugging Face. Check your connection and try again.')
    }
    if (res.ok) return res
    await res.body?.cancel()
    const redirect = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && redirect) {
      url = new URL(redirect, url)
      if (url.protocol !== 'https:' || url.port || !/(^|\.)(huggingface\.co|hf\.co)$/i.test(url.hostname)) {
        throw new Error('Unexpected Hugging Face download host.')
      }
      continue
    }
    if ([401, 403].includes(res.status))
      throw new Error('Access denied. Check your Hugging Face token and accept any model terms on the Hub.')
    if (res.status === 404) throw new Error('Model or file not found on Hugging Face.')
    if (res.status === 429) throw new Error('Hugging Face rate limit reached. Try again in a few minutes.')
    throw new Error('Hugging Face returned HTTP ' + res.status + '. Try again later.')
  }
  throw new Error('Too many redirects from Hugging Face.')
}

async function metadata(path, token, signal) {
  const timeout = AbortSignal.timeout(30_000)
  const res = await request(path, { token, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  return res.json()
}

const fields = ['downloads', 'likes', 'pipeline_tag', 'library_name', 'tags', 'gated', 'gguf', 'createdAt']
async function search({ query = '', task: id, sort = 'downloads', token, signal } = {}) {
  const task = taskFor(id)
  const order = sorts.some(([name]) => name === sort) ? sort : 'downloads'
  const text = [query.trim(), task.words].filter(Boolean).join(' ')

  const pages = await Promise.all(
    (
      task.searches ||
      (task.pipelines.length ? task.pipelines : ['']).map((pipeline) => [pipeline, task.tags])
    ).map(([pipeline, tags]) => {
      const params = new URLSearchParams({ limit: task.studio ? '100' : '50', sort: order, direction: '-1' })
      if (text) params.set('search', text)
      if (pipeline) params.set('pipeline_tag', pipeline)
      for (const tag of tags || []) params.append('filter', tag)
      for (const field of fields) params.append('expand[]', field)
      if (['image', 'text-to-video', 'text-to-speech'].includes(task.id))
        params.append('expand[]', 'siblings')
      return metadata('/api/models?' + params, token, signal)
    }),
  )
  const rank = (m) => (order === 'createdAt' ? Date.parse(m.createdAt) || 0 : (m[order] ?? 0))
  const rows = pages.flat()

  if (pages.length > 1 && order !== 'trendingScore') rows.sort((a, b) => rank(b) - rank(a))
  const seen = new Set()
  return rows
    .filter((m) => validRepo(m.id) && !seen.has(m.id) && seen.add(m.id))
    .filter((m) => {
      const files = (m.siblings || []).map((f) => ({ repo: m.id, path: f.rfilename }))
      if (task.id === 'image') return files.some((f) => isImage(f) || familyOf(f)?.mode === 'image')
      if (task.id === 'text-to-video') return files.some((f) => familyOf(f)?.mode === 'video')
      if (task.id === 'text-to-speech') return files.some((f) => /mmproj.*\.gguf$/i.test(f.path))
      return true
    })
    .map((m) => ({
      id: m.id,
      downloads: m.downloads ?? 0,
      likes: m.likes ?? 0,
      tag: m.pipeline_tag ?? '',
      library: m.library_name || (m.tags?.includes('gguf') ? 'gguf' : ''),
      ...describe(m),
    }))
}

function describe(m) {
  const arch = m.gguf?.architecture || ''
  return {
    gated: !!m.gated,
    params: m.gguf ? parameters(m.id, m.gguf.total) : 0,
    context: m.gguf?.context_length || 0,
    arch,
    supported: supports(arch),
  }
}

async function repository({ repo, token, signal, revision }) {
  checkRepo(repo)
  if (revision && !validHash(revision)) throw new Error('A pinned revision must be a full commit hash.')
  const ref = revision ? '/revision/' + revision : ''
  const info = await metadata('/api/models/' + repo + ref + '?blobs=true', token, signal)
  if (!validHash(info.sha) || (revision && info.sha !== revision) || !Array.isArray(info.siblings)) {
    throw new Error('Hugging Face did not provide a valid repository revision.')
  }
  return info
}

async function manifest(options) {
  return entriesOf(await repository(options))
}

function entriesOf(info) {
  return info.siblings
    .filter((f) => validFile(f.rfilename))
    .map((f) => ({
      path: f.rfilename,
      size: f.lfs?.size ?? f.size,
      sha256: f.lfs?.sha256 ?? null,
      blob: f.blobId,
      revision: info.sha,
    }))
}

function validHash(hash) {
  return typeof hash === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash)
}

async function files(options) {
  return listing(await manifest(options))
}

async function details(options) {
  const info = await repository(options)
  return {
    files: listing(entriesOf(info)),
    task: info.pipeline_tag ?? '',
    license: info.cardData?.license || info.tags?.find((t) => t.startsWith('license:'))?.slice(8) || '',
    ...describe(info),
  }
}

function listing(entries) {
  return entries
    .map(({ path, size, sha256 }) => ({ path, size, sha256 }))
    .sort((a, b) => model.test(b.path) - model.test(a.path) || a.path.localeCompare(b.path))
}

async function inspect(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function directory(root, parts, create) {
  let dir = root
  for (const part of parts) {
    dir = join(dir, part)
    if (create) {
      try {
        await mkdir(dir, { mode: 0o700 })
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    }
    const entry = await inspect(dir)
    if (!entry) return null
    if (!entry.isDirectory()) throw new Error('Invalid model directory. Check for symbolic links.')
  }
  return dir
}

function checksum({ size, sha256, blob }) {
  if (sha256) return createHash('sha256')
  return createHash(blob.length === 40 ? 'sha1' : 'sha256').update('blob ' + size + '\0')
}

async function hashPrefix(file, hash, signal) {
  for await (const chunk of createReadStream(file, {
    signal,
    flags: constants.O_RDONLY | constants.O_NOFOLLOW,
  })) {
    hash.update(chunk)
  }
}

async function transfer(part, file, repo, { token, signal, onProgress }) {
  const { size, path, revision } = file
  const info = await inspect(part)
  if (info && (!info.isFile() || info.nlink !== 1 || info.size > size))
    throw new Error('Invalid partial download.')
  let received = info?.size ?? 0
  const drive = await statfs(join(part, '..'))
  if (size - received > drive.bavail * drive.bsize)
    throw new Error('Not enough free disk space for this model.')
  let hash = checksum(file)
  const progress = () => onProgress?.({ received, total: size })
  progress()
  if (received) await hashPrefix(part, hash, signal)
  if (received === size && info) return hash.digest('hex')

  const controller = new AbortController()
  const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  const timer = setTimeout(
    () => controller.abort(new Error('Download stalled. Try downloading this file again to resume.')),
    120_000,
  )
  const remote = '/' + repo + '/resolve/' + revision + '/' + path.split('/').map(encodeURIComponent).join('/')
  let handle
  try {
    const res = await request(remote, { token, signal: active, offset: received })
    if (res.status === 200) {
      received = 0
      hash = checksum(file)
    } else if (
      res.status !== 206 ||
      res.headers.get('content-range') !== 'bytes ' + received + '-' + (size - 1) + '/' + size
    ) {
      await res.body?.cancel()
      throw new Error('Unexpected byte range from Hugging Face. Please retry.')
    }
    const flags = constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW
    handle = await open(part, flags | (received ? constants.O_APPEND : constants.O_TRUNC), 0o600)
    for await (const chunk of res.body) {
      active.throwIfAborted()
      timer.refresh()
      if (received + chunk.length > size) throw new Error('Download exceeds the advertised file size.')
      await handle.writeFile(chunk)
      hash.update(chunk)
      received += chunk.length
      progress()
    }
    active.throwIfAborted()
    if (received !== size) throw new Error('Incomplete download. Download this file again to resume.')
    return hash.digest('hex')
  } finally {
    clearTimeout(timer)
    controller.abort()
    await handle?.close()
  }
}

export function createHub(dataRoot) {
  const root = resolve(dataRoot)
  const active = new Map()
  const headers = new Map()

  async function local({ repo, path }, create) {
    checkRepo(repo)
    if (!validFile(path)) throw new Error('Invalid or unsupported model file path.')
    if (create) await mkdir(root, { recursive: true, mode: 0o700 })
    const parts = ['models', ...repo.split('/'), ...path.split('/')]
    const name = parts.pop()
    const dir = await directory(root, parts, create)
    return dir && join(dir, name)
  }

  async function download(options) {
    const { repo, path, signal } = options
    signal?.throwIfAborted()
    const absolutePath = await local(options, true)
    const key = absolutePath.toLowerCase().normalize()
    const stopped = new Promise((_, reject) =>
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true }),
    )
    stopped.catch(() => {})
    while (active.has(key)) await Promise.race([active.get(key), stopped])
    let finished
    active.set(key, new Promise((resolve) => (finished = resolve)))
    try {
      const file = options.entry || (await manifest(options)).find((f) => f.path === path)
      if (!file) throw new Error('File not found in this repository.')
      const { size, sha256, blob } = file
      const digest = sha256 || blob
      if (!Number.isSafeInteger(size) || size < 0 || !validHash(digest)) {
        throw new Error('Hugging Face did not provide the size and checksum required to verify this file.')
      }
      const result = { repo, path, size, absolutePath }
      const existing = await inspect(absolutePath)
      if (existing) {
        if (existing.isFile() && existing.size === size) {
          const hash = checksum(file)
          await hashPrefix(absolutePath, hash, signal)
          if (hash.digest('hex') === digest) return result
        }
        throw new Error('A different file already exists here. Remove it before downloading this version.')
      }
      const staging = await directory(root, ['models', '.partial'], true)
      const part = join(
        staging,
        createHash('sha256')
          .update(key + digest)
          .digest('hex') + '.part',
      )
      const actual = await transfer(part, file, repo, options)
      if (actual !== digest) {
        await unlink(part)
        throw new Error('Model checksum mismatch. Corrupt download discarded.')
      }
      signal?.throwIfAborted()
      await rename(part, absolutePath)
      return result
    } finally {
      active.delete(key)
      finished()
    }
  }

  async function list() {
    const models = await directory(root, ['models'], false)
    const results = []
    async function visit(dir, parents) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (!safePart(entry.name)) continue
        const parts = [...parents, entry.name]
        const absolutePath = join(dir, entry.name)
        if (entry.isDirectory()) await visit(absolutePath, parts)
        else if (entry.isFile() && parts.length >= 3) {
          const repo = parts.slice(0, 2).join('/')
          const path = parts.slice(2).join('/')
          if (!validRepo(repo) || !validFile(path)) continue
          const info = await inspect(absolutePath)
          if (!info?.isFile()) continue
          const row = { repo, path, size: info.size, absolutePath }
          if (/\.safetensors$/i.test(path) && info.size < 3e9) {
            const id = absolutePath + info.size + info.mtimeMs
            if (!headers.has(id)) headers.set(id, { style: await isStyle(absolutePath).catch(() => false) })
            if (headers.get(id).style) row.style = true
          }
          if (/\.gguf$/i.test(path)) {
            const id = absolutePath + info.size + info.mtimeMs
            if (!headers.has(id)) {
              const facts = await ggufFacts(absolutePath).catch(() => ({}))
              const arch = facts['general.architecture'] || ''
              headers.set(id, {
                arch,
                context: facts[arch + '.context_length'] || 0,
                senses: sensesOf(facts),
              })
            }
            const { arch, context, senses } = headers.get(id)
            if (context) row.context = context
            if (senses) row.senses = senses
            const known = supports(arch)
            if (known !== null) row.chat = known
          }
          results.push(row)
        }
      }
    }
    if (models) await visit(models, [])
    return results.sort((a, b) => a.absolutePath.localeCompare(b.absolutePath))
  }

  async function remove(options) {
    const absolutePath = await local(options, false)
    if (!absolutePath) return
    if (active.has(absolutePath.toLowerCase().normalize())) throw new Error('Cancel the download first.')
    const entry = await inspect(absolutePath)
    if (!entry) return
    if (!entry.isFile()) throw new Error('Only regular model files can be removed.')
    await unlink(absolutePath)
  }

  async function partials(clear = false) {
    if (clear && active.size) throw new Error('Wait for downloads to finish first.')
    const folder = await directory(root, ['models', '.partial'], false)
    if (!folder) return 0
    let bytes = 0
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[a-f0-9]{64}\.part$/.test(entry.name)) continue
      const file = join(folder, entry.name)
      const info = await inspect(file)
      if (!info?.isFile()) continue
      bytes += info.size
      if (clear) {
        if (active.size) throw new Error('Wait for downloads to finish first.')
        await unlink(file)
      }
    }
    return bytes
  }

  return { search, files, details, manifest, download, list, remove, partials }
}
