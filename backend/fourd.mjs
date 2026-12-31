import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { mediaClient, saveMedia } from './media-client.mjs'

const MiB = 1024 * 1024
const maxUpload = 100 * MiB

function client(baseUrl, token) {
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token.trim())) {
    throw new Error('Enter the 43-character token from the running 4DAnyone worker.')
  }
  return mediaClient(baseUrl, 'Ultra 4DAnyone', '/v1', token.trim())
}

async function inspect(api, signal) {
  const state = await api('/status', { timeout: 6000, signal })
  if (
    state?.ready !== true ||
    typeof state.busy !== 'boolean' ||
    state.maxBytes !== maxUpload ||
    state.views?.[0] !== 6 ||
    state.views?.[1] !== 24
  ) {
    throw new Error('Expected Ultra’s 4DAnyone worker. Check the port and SSH tunnel.')
  }
  return { ready: true, busy: state.busy, maxBytes: maxUpload, views: [6, 24] }
}

export async function inspect4D({ baseUrl, token }) {
  return inspect(client(baseUrl, token))
}

export async function run4D({ baseUrl, token, input, views = 6, signal, onProgress = () => {}, outputDir }) {
  const api = client(baseUrl, token)
  if (![6, 24].includes(views)) throw new Error('Choose 6 or 24 views.')
  if (
    !Buffer.isBuffer(input?.data) ||
    input.data.length < 12 ||
    input.data.length > maxUpload ||
    !/\.mp4$/i.test(input.name) ||
    input.data.toString('ascii', 4, 8) !== 'ftyp'
  ) {
    throw new Error('Choose an MP4 source up to 100 MiB.')
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(4 * 60 * 60 * 1000)].filter(Boolean))
  if ((await inspect(api, deadline)).busy) throw new Error('The 4DAnyone worker is busy.')
  const id = randomUUID().replaceAll('-', '')
  const route = '/jobs/' + id
  const files = []
  onProgress({ message: 'Sending video to the 4DAnyone worker', progress: 0.02 })
  try {
    const job = await api(route + '/' + views, { body: input.data, signal: deadline, timeout: 300000 })
    if (job?.id !== id) throw new Error('Unexpected 4DAnyone job ID.')
    onProgress({ message: 'Generating ' + views + ' camera views', progress: 0.1 })
    for (;;) {
      const status = await api(route, { signal: deadline })
      if (status?.state === 'failed') throw new Error(status.error || '4DAnyone generation failed.')
      if (status?.views !== views || !['running', 'done'].includes(status.state))
        throw new Error('Unexpected 4DAnyone job status.')
      if (status.state === 'done') break
      await wait(1500, null, { signal: deadline })
    }
    let total = 0
    for (let i = 0; i < views; i++) {
      onProgress({ message: 'Saving view ' + (i + 1) + ' of ' + views, progress: 0.75 + (0.25 * i) / views })
      const file = await api(route + '/views/' + String(i).padStart(2, '0'), {
        signal: deadline,
        binary: true,
      })
      const size = Number(file.headers.get('content-length'))
      total += size
      if (!Number.isSafeInteger(size) || size < 12 || size > 128 * MiB || total > 1024 * MiB) {
        await file.body?.cancel()
        throw new Error('4DAnyone result exceeds the transfer limits or is missing a size.')
      }
      files.push(await saveMedia(file, outputDir, '.mp4', deadline, { view: i, limit: size }))
    }
    onProgress({ message: 'Saved', progress: 1 })
    return files
  } catch (error) {
    await Promise.all(files.map((name) => unlink(join(outputDir, name)).catch(() => {})))
    if (deadline.aborted) deadline.throwIfAborted()
    throw new Error(
      String(error.message || error)
        .replaceAll(token.trim(), '[redacted]')
        .slice(0, 400),
    )
  } finally {
    await api(route, { method: 'DELETE', timeout: 6000 }).catch(() => {})
  }
}
