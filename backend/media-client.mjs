import { randomUUID } from 'node:crypto'
import { mkdir, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const MiB = 1024 * 1024

async function readJson(response) {
  const chunks = []
  let length = 0
  if (!response.body) return null
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > 32 * MiB) throw new Error('The local engine returned too much metadata.')
    chunks.push(chunk)
  }
  if (!length) return null
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error(`Expected JSON from the local engine (HTTP ${response.status}). Check the server port.`)
  }
}

export function mediaClient(baseUrl, engine, apiPath, bearer) {
  const url = new URL(baseUrl)
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['', apiPath].includes(url.pathname.replace(/\/$/, ''))
  ) {
    throw new Error(`${engine} requires a local URL on 127.0.0.1 or localhost.`)
  }
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1'
  return async (path, { body, method, signal, binary = false, timeout = binary ? 300000 : 30000 } = {}) => {
    signal?.throwIfAborted()
    const deadline = AbortSignal.timeout(timeout)
    const options = { signal: signal ? AbortSignal.any([signal, deadline]) : deadline, redirect: 'error' }
    if (method) options.method = method
    if (body !== undefined) {
      options.method = 'POST'
      if (body instanceof FormData) options.body = body
      else if (Buffer.isBuffer(body)) {
        options.body = body
        options.headers = { 'Content-Type': 'video/mp4' }
      } else {
        options.body = JSON.stringify(body)
        options.headers = { 'Content-Type': 'application/json' }
      }
    }
    if (bearer) options.headers = { ...options.headers, Authorization: 'Bearer ' + bearer }
    let response
    try {
      response = await fetch(url.origin + apiPath + path, options)
    } catch (error) {
      signal?.throwIfAborted()
      if (deadline.aborted) throw new Error(`${engine} timed out. Check its queue before retrying.`)
      throw new Error(`Cannot connect to ${engine} at ${url.origin}. Start the server and verify its port.`, {
        cause: error,
      })
    }
    if (response.ok && binary) return response
    const data = await readJson(response)
    if (!response.ok) {
      const node = Object.values(data?.node_errors || {})[0]?.errors?.[0]
      const reason =
        node?.details || data?.error?.message || data?.detail || data?.error || response.statusText
      const text = typeof reason === 'string' ? reason : JSON.stringify(reason)
      const detail = bearer ? text.replaceAll(bearer, '[redacted]') : text
      throw new Error(`${engine} (HTTP ${response.status}) · ${detail.slice(0, 500)}`)
    }
    return data
  }
}

export function imageForm(input, field) {
  const data = input?.data
  if (!Buffer.isBuffer(data) || !data.length || data.length > 32 * MiB) {
    throw new Error('Choose a source image up to 32 MB.')
  }
  const ext = imageType(data)
  if (!ext) throw new Error('Choose a PNG, JPEG or WebP source image.')
  const form = new FormData()
  form.append(field, new Blob([data], { type: 'image/' + ext }), `Ultra-${randomUUID()}.${ext}`)
  return form
}

function imageType(b) {
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png'
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'jpeg'
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp'
}

function validMedia(header, ext) {
  if (ext === '.glb') return header.toString('ascii', 0, 4) === 'glTF'
  if (ext === '.mp4' || ext === '.mov') return header.toString('ascii', 4, 8) === 'ftyp'
  if (ext === '.webm' || ext === '.mkv') return header.toString('hex', 0, 4) === '1a45dfa3'
  if (ext === '.gif') return /^GIF8[79]a/.test(header.toString('ascii', 0, 6))
  const type = imageType(header)
  return type && (ext === '.' + type || (type === 'jpeg' && ext === '.jpg'))
}

export async function saveMedia(response, outputDir, ext, signal, { view, limit = 2048 * MiB } = {}) {
  await mkdir(outputDir, { recursive: true })
  const name = (Number.isInteger(view) ? 'view-' + String(view).padStart(2, '0') : randomUUID()) + ext
  const path = join(outputDir, name)
  const handle = await open(path, 'wx', 0o600)
  try {
    let size = 0
    let header = Buffer.alloc(0)
    await pipeline(
      response.body,
      async function* (chunks) {
        for await (const chunk of chunks) {
          size += chunk.length
          if (size > limit) throw new Error('This result exceeds the permitted file size.')
          if (header.length < 12) header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)])
          yield chunk
        }
        if (!validMedia(header, ext)) throw new Error(`The server did not return a valid ${ext} file.`)
      },
      handle.createWriteStream(),
      { signal },
    )
    return name
  } catch (error) {
    await unlink(path).catch(() => {})
    throw error
  } finally {
    await handle.close()
  }
}
