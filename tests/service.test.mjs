import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createService } from '../backend/service.mjs'
import { Queue, active } from '../backend/queue.mjs'
import { isChat, isImage, packs } from '../backend/catalog.mjs'
async function root(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
async function wait(q) {
  for (let n = 0; n < 150 && q.jobs.some(active); n++) await delay(15)
  assert.ok(q.jobs.every((j) => !active(j)))
}
test('the recommended packs keep encoder weights out of model menus', () => {
  const [qwen, sd, wan] = packs
  assert.ok(isChat(qwen.files[0]) && isImage(sd.files[0]))
  for (const file of wan.files) assert.ok(!isChat(file) && !isImage(file))
  assert.ok(!isChat({ repo: 'Zyphra/ZONOS3-Mini', path: 'gguf/zac-keep2.gguf' }))
})
test('download and generation lanes advance independently in FIFO order', async (t) => {
  const dir = await root(t)
  const q = new Queue(dir)
  const order = []
  let finish
  const first = q.add({ mode: 'chat' }, async () => {
    order.push(1)
    await new Promise((resolve) => (finish = resolve))
  })
  q.add({ mode: 'image' }, async () => {
    order.push(3)
    throw new Error('test failure')
  })
  q.add({ mode: 'setup' }, async () => {
    order.push(2)
  })
  q.add({ mode: 'video' }, async () => {
    order.push(4)
  })
  await assert.rejects(q.remove(first), /Stop/)
  assert.deepEqual(order, [1, 2])
  finish()
  await wait(q)
  assert.deepEqual(order, [1, 2, 3, 4])
  assert.equal(q.jobs[2].status, 'failed')
  assert.equal(q.jobs[0].status, 'done')
  assert.deepEqual(new Queue(dir).jobs, q.jobs)
})
test('cancel handles running and queued jobs and persists its state', async (t) => {
  const dir = await root(t)
  const q = new Queue(dir)
  const a = q.add({ mode: 'image' }, async ({ signal }) => delay(5000, null, { signal }))
  const b = q.add({ mode: 'image' }, async () => assert.fail('cancelled job ran'))
  assert.equal(new Queue(dir).jobs[0].status, 'cancelled')
  q.cancel(b)
  q.cancel(a)
  await wait(q)
  assert.ok(q.jobs.every((j) => j.status === 'cancelled'))
  await q.remove(b)
  assert.equal(new Queue(dir).jobs.length, 1)
})
test('jobs do not save tokens, attachment data or arbitrary paths', async (t) => {
  const dir = await root(t)
  const s = createService(dir)
  await s.handlers.settings({ token: 'offline-sentinel' })
  assert.doesNotMatch(await readFile(join(dir, 'settings.json'), 'utf8'), /sentinel/)
  await assert.rejects(s.handlers.settings({ comfy: 90001 }), /port/)
  await assert.rejects(
    s.handlers.generate({
      mode: 'voice',
      preset: 'zonos',
      prompt: 'example',
      input: { name: 'a.wav', data: Buffer.of(1) },
    }),
    /permission/,
  )
  await assert.rejects(
    s.handlers.generate({ mode: 'video', preset: 'wan', prompt: 'boat', frames: 12 }),
    /frame count/,
  )
  await assert.rejects(
    s.handlers.generate({
      mode: 'image',
      preset: 'sd',
      prompt: 'fox',
      input: { name: 'test.exe', data: Buffer.of(1) },
    }),
    /supported file/,
  )
  const id = await s.handlers.generate({
    mode: 'image',
    preset: 'sd',
    prompt: 'fox',
    input: { name: 'test.png', data: Buffer.from('not-saved') },
  })
  await wait(s.queue)
  assert.equal(s.queue.jobs[0].status, 'failed')
  assert.doesNotMatch(
    await readFile(join(dir, 'history.json'), 'utf8'),
    /sentinel|not-saved|input.png|test.png/,
  )
  await assert.rejects(s.output(id, '../../settings.json'), /Unknown/)
  s.close()
})
test('only generated files can be previewed, and deletion also removes the file', async (t) => {
  const dir = await root(t)
  const s = createService(dir)
  const id = s.queue.add({ mode: 'chat' }, async ({ outputDir }) => {
    await writeFile(join(outputDir, 'response.md'), 'hello')
    return { files: ['response.md'] }
  })
  await wait(s.queue)
  const file = await s.output(id, 'response.md')
  assert.equal(await readFile(file, 'utf8'), 'hello')
  await assert.rejects(s.output(id, 'settings.json'), /Unknown/)
  await s.handlers.removeJob({ id })
  await assert.rejects(readFile(file), /ENOENT/)
  s.close()
})

test('a damaged history index does not block startup or overwrite existing data', async (t) => {
  const dir = await root(t)
  const { readdir } = await import('node:fs/promises')
  await writeFile(join(dir, 'history.json'), '{')
  assert.equal(new Queue(dir).jobs.length, 0)
  const backup = (await readdir(dir)).find((f) => f.startsWith('history-damaged-'))
  assert.equal(await readFile(join(dir, backup), 'utf8'), '{')
})
test('clearing partial downloads preserves unrelated files and finished models', async (t) => {
  const dir = await root(t)
  const { mkdir } = await import('node:fs/promises')
  const s = createService(dir)
  const staging = join(dir, 'models', '.partial')
  await mkdir(staging, { recursive: true })
  const temp = join(staging, '1'.repeat(64) + '.part')
  const other = join(staging, 'something-else.txt')
  await writeFile(temp, 'part')
  await writeFile(other, 'saved')
  assert.equal(await s.hub.partials(), 4)
  await s.handlers.clearPartial()
  assert.equal(await s.hub.partials(), 0)
  await assert.rejects(readFile(temp), /ENOENT/)
  assert.equal(await readFile(other, 'utf8'), 'saved')
  s.close()
})
