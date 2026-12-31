import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { fit, variants, recommend, quant, parseHub, filesKey, parameters } from '../backend/tasks.mjs'
import { isChat } from '../backend/catalog.mjs'
import { createService, meter } from '../backend/service.mjs'
import { Queue } from '../backend/queue.mjs'
import { explain, readReply } from '../backend/native.mjs'

const GB = 1e9
const mac = 16 * 2 ** 30
const repo = 'owner/Model-GGUF'

test('memory fit separates comfortable, tight and oversized models', () => {
  assert.equal(fit(5 * GB, mac), 'good')
  assert.equal(fit(9 * GB, mac), 'tight')
  assert.equal(fit(20 * GB, mac), 'heavy')
  assert.equal(fit(0, mac), null)
})
test('a mislabelled parameter count cannot make a huge model look small', () => {
  assert.equal(parameters('a/Qwen4-35B-A3B-GGUF', 26.8e6), 35e9)
  assert.equal(parameters('a/Qwen4-35B-A3B-GGUF'), 35e9)
  assert.equal(parameters('a/Nemotron-3.5-Bolt-E4B-GGUF', 7.5e9), 7.5e9)
  assert.equal(parameters('a/SmolLM2-135M-GGUF', 134e6), 134e6)
})
test('split weights become one choice and incomplete sets are never runnable', () => {
  const part = (n) => ({ path: `big-Q4_K_M-0000${n}-of-00002.gguf`, size: 2 * GB })
  const [whole] = variants(repo, [part(2), part(1)], 'text-generation')
  assert.deepEqual([whole.kind, whole.size, whole.paths.length], ['chat', 4 * GB, 2])
  assert.match(whole.path, /00001-of/)
  assert.equal(variants(repo, [part(2)], 'text-generation')[0].kind, 'weights')
  const both = variants(
    repo,
    [part(1), { path: 'big-Q4_K_M.gguf', size: 4 * GB }, part(2)],
    'text-generation',
  )
  assert.deepEqual([both.length, both[0].path, both[0].size], [1, 'big-Q4_K_M.gguf', 4 * GB])
  assert.ok(isChat({ repo, path: part(1).path }) && !isChat({ repo, path: part(2).path }))
})
test('the recommendation balances quality with this Mac’s memory', () => {
  const files = [
    { path: 'm-Q2_K.gguf', size: 3 * GB },
    { path: 'm-Q4_K_M.gguf', size: 5 * GB },
    { path: 'm-Q8_0.gguf', size: 9 * GB },
    { path: 'mmproj-F16.gguf', size: GB },
  ]
  const list = variants(repo, files, 'text-generation')
  assert.equal(recommend(list, mac).quant, 'Q4_K_M')
  assert.equal(recommend(list, 8 * 2 ** 30).quant, 'Q2_K')
  assert.equal(recommend(list, 4 * 2 ** 30), undefined)
  assert.equal(list.find((v) => /mmproj/.test(v.path)).kind, 'weights')

  assert.equal(recommend(variants(repo, files, 'text-to-image'), mac), undefined)
})
test('quantization names and pasted links are understood', () => {
  assert.equal(quant('Qwen3-4B-Q4_K_M.gguf'), 'Q4_K_M')
  assert.equal(quant('a/model-UD-Q4_K_XL.gguf'), 'UD-Q4_K_XL')
  assert.equal(quant('config.json'), '')
  assert.deepEqual(parseHub('https://huggingface.co/a/b/blob/main/dir/f%20x.gguf?download=true'), {
    repo: 'a/b',
    path: 'dir/f x.gguf',
  })
  assert.deepEqual(parseHub('a/b'), { repo: 'a/b', path: '' })
  assert.equal(parseHub('two words'), null)
  assert.notEqual(filesKey('a/b', ['x']), filesKey('a/b', ['x', 'y']))
})
test('download progress reports speed and time remaining', () => {
  let now = 0
  const read = meter(() => now)
  assert.equal(read(0, 100e6), '')
  now = 1000
  assert.equal(read(10e6, 100e6), '10.0 MB/s · under a minute left')
})
test('two downloads run together without blocking installs, and progress sends one job', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-lanes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const sent = []
  const q = new Queue(dir, (jobs, full) => full || sent.push(jobs))
  const started = []
  let finish
  const gate = new Promise((resolve) => (finish = resolve))
  for (const [name, lane] of [['a', 'download'], ['b', 'download'], ['c', 'download'], ['install']])
    q.add({ mode: 'setup', lane, name }, async ({ onProgress }) => {
      started.push(name)
      onProgress({ progress: 0.5 })
      await gate
    })
  assert.deepEqual(started, ['a', 'b', 'install'])
  assert.ok(sent.length && sent.every((jobs) => jobs.length === 1))
  finish()
  while (q.work.size) await new Promise((r) => setTimeout(r, 5))
  assert.equal(started.at(-1), 'c')
})
test('a dropped connection resumes from the partial file without user action', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-resume-'))
  const data = Buffer.from('0123456789')
  const sha256 = createHash('sha256').update(data).digest('hex')
  const ranges = []
  t.mock.method(globalThis, 'fetch', async (url, { headers }) => {
    if (url.pathname.startsWith('/api/'))
      return Response.json({
        sha: 'c'.repeat(40),
        siblings: [{ rfilename: 'm.safetensors', size: data.length, lfs: { sha256 } }],
      })
    ranges.push(headers.Range)
    if (ranges.length > 1)
      return new Response(data.subarray(4), {
        status: 206,
        headers: { 'content-range': 'bytes 4-9/10' },
      })
    let sent
    return new Response(
      new ReadableStream({
        pull(c) {
          if (sent) c.error(new TypeError('terminated'))
          else c.enqueue(data.subarray(0, 4))
          sent = true
        },
      }),
    )
  })
  const service = createService(dir, () => {})
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true, force: true })
  })
  await service.handlers.setup({ id: 'files', repo: 'a/b', paths: ['m.safetensors'] })
  while (service.queue.work.size) await new Promise((r) => setTimeout(r, 20))
  assert.equal(service.queue.jobs[0].status, 'done', service.queue.jobs[0].message)
  assert.deepEqual(ranges, [undefined, 'bytes=4-'])
  assert.deepEqual(await readFile(join(dir, 'models/a/b/m.safetensors')), data)
})

test('replies keep reasoning apart from the answer, even when chunks split a line', async () => {
  const lines =
    'data: {"choices":[{"delta":{"reasoning_content":"Hmm. "}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"Yes"}}]}\n\n' +
    'data: {"choices":[{"delta":{}}],"timings":{"predicted_per_second":42}}\n\ndata: [DONE]\n'
  const bytes = new TextEncoder().encode(lines)
  const body = new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 17) c.enqueue(bytes.slice(i, i + 17))
      c.close()
    },
  })
  const seen = []
  const reply = await readReply(body, { onUpdate: (r) => seen.push({ ...r }) })
  assert.deepEqual(reply, { text: 'Yes', thinking: 'Hmm. ', speed: 42, calls: [] })
  assert.deepEqual([seen[0].text, seen[0].thinking], ['', 'Hmm. '])
})
test('engine failures explain what to do', () => {
  assert.match(explain('ggml_metal: error: failed to allocate buffer of size 5', 1), /ran out of memory/)
  assert.match(explain("error: unknown model architecture: 'x'", 1), /does not support/)
  assert.match(explain('something else', 9), /stopped \(9\).*something else/)
})
test('removing a conversation is refused while a reply is running', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-remove-'))
  const service = createService(dir, () => {})
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true, force: true })
  })
  const done = service.queue.add({ mode: 'chat', thread: 'a' }, async () => ({ text: 'x' }))
  while (service.queue.work.size) await new Promise((r) => setTimeout(r, 5))
  let finish
  const busy = service.queue.add({ mode: 'chat', thread: 'a' }, () => new Promise((r) => (finish = r)))
  await assert.rejects(service.handlers.removeJobs({ ids: [done, busy] }), /Stop/)
  assert.equal(service.queue.jobs.length, 2)
  finish({})
  while (service.queue.work.size) await new Promise((r) => setTimeout(r, 5))
  await service.handlers.removeJobs({ ids: [done, busy] })
  assert.equal(service.queue.jobs.length, 0)
})
