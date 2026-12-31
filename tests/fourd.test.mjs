import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile, readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import { inspect4D, run4D } from '../backend/fourd.mjs'

const input = { name: 'source.mp4', data: Buffer.from('0000ftypisomfixture') }
const opts = { baseUrl: 'http://127.0.0.1:7861', token: 'a'.repeat(43), input }
const state = { ready: true, busy: false, maxBytes: 100 * 1024 ** 2, views: [6, 24] }

async function directory(t) {
  await mkdir('output', { recursive: true })
  const dir = resolve(await mkdtemp('output/fourd-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('4D worker requires loopback, a token, an MP4 and one of the supported view counts', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected fetch')
  })
  await assert.rejects(inspect4D({ ...opts, baseUrl: 'https://example.com' }), /local URL/)
  await assert.rejects(inspect4D({ ...opts, token: '' }), /token/)
  await assert.rejects(run4D({ ...opts, views: 12 }), /6 or 24/)
  await assert.rejects(run4D({ ...opts, input: { ...input, data: Buffer.from('0123456789abcdef') } }), /MP4/)
  await assert.rejects(run4D({ ...opts, signal: AbortSignal.abort() }), { name: 'AbortError' })
  assert.equal(calls.mock.callCount(), 0)
})

test('a busy worker receives no new video, and authorization never appears in the URL', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.equal(url, opts.baseUrl + '/v1/status')
    assert.equal(init.headers.Authorization, 'Bearer ' + opts.token)
    assert.equal(init.redirect, 'error')
    return Response.json({ ...state, busy: true })
  })
  await assert.rejects(run4D(opts), /busy/)
  assert.equal(calls.mock.callCount(), 1)
})

test('a failed view transfer discards earlier output, clears the worker and redacts tokens', async (t) => {
  const outputDir = await directory(t)
  let job, removed
  t.mock.method(globalThis, 'fetch', (url, init) => {
    const path = new URL(url).pathname
    if (path === '/v1/status') return Response.json(state)
    if (init.method === 'POST') {
      assert.equal(init.headers['Content-Type'], 'video/mp4')
      assert.deepEqual(init.body, input.data)
      job = path.slice(0, -2)
      return Response.json({ id: job.split('/').at(-1) })
    }
    if (init.method === 'DELETE') {
      removed = path
      return Response.json({ removed: true })
    }
    if (path === job) return Response.json({ state: 'done', views: 6 })
    if (path.endsWith('/00'))
      return new Response(input.data, { headers: { 'Content-Length': input.data.length } })
    return Response.json({ error: 'test error ' + opts.token }, { status: 500 })
  })
  await assert.rejects(
    run4D({ ...opts, outputDir }),
    (error) => /test error/.test(error.message) && !error.message.includes(opts.token),
  )
  assert.equal(job, removed)
  assert.deepEqual(await readdir(outputDir), [])
})

const fixture = `
from pathlib import Path
import sys, time
assert sys.argv[1::2] == ["--video_path", "--output_dir", "--views_per_layer"]
source, output, count = sys.argv[2::2]
data = Path(source).read_bytes()
assert Path(source).name == "source.mp4" and count in ("6","24")
if data.endswith(b"slow"):
    Path("started").write_text("running")
    time.sleep(50)
if data.endswith(b"fail"):
    raise SystemExit(1)
videos = Path(output) / "videos"
videos.mkdir(parents=True)
for i in range(int(count)):
    file = videos / f"{i:02d}.mp4"
    if i == 1 and data.endswith(b"link"):
        file.symlink_to(source)
    else:
        file.write_bytes(data + bytes([i]))
`

test(
  'loopback bridge enforces auth, returns six and 24 views, rejects symlinks and responds to cancellation',
  {
    skip: process.env.ULTRA_4D_TRANSPORT !== '1',
    timeout: 45000,
  },
  async (t) => {
    const root = await directory(t)
    await writeFile(join(root, 'inference.py'), fixture)
    for (const path of ['models/body_models/smplx/SMPLX_NEUTRAL.npz', 'models/4danyone/model.safetensors']) {
      await mkdir(join(root, path, '..'), { recursive: true })
      await writeFile(join(root, path), 'placeholder')
    }
    const proc = spawn('python3', ['-B', resolve('worker/ultra4d.py'), '--port', '0'], {
      cwd: root,
      env: { PATH: process.env.PATH, TMPDIR: root },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let diagnostics = ''
    proc.stderr.on('data', (data) => {
      diagnostics += data
    })
    const exit = once(proc, 'exit')
    t.after(async () => {
      proc.kill()
      await exit
    })
    const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
    const start = (await lines.next()).value
    if (!start) throw new Error('Could not start local fixture: ' + diagnostics)
    const baseUrl = 'http://127.0.0.1:' + start.split(' ').at(-1)
    const token = (await lines.next()).value.split(' ').at(-1)
    const live = { baseUrl, token, input }
    assert.deepEqual(await inspect4D(live), state)
    assert.equal((await fetch(baseUrl + '/v1/status')).status, 401)
    await assert.rejects(inspect4D({ ...live, token: 'Z'.repeat(43) }), /HTTP 401/)
    const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'video/mp4' }
    const invalid = baseUrl + '/v1/jobs/' + 'a'.repeat(32) + '/6'
    assert.equal((await fetch(invalid, { method: 'POST', headers, body: '0123456789abcdefgh' })).status, 400)
    for (const views of [6, 24]) {
      const outputDir = join(root, 'views-' + views)
      const files = await run4D({ ...live, outputDir, views })
      assert.equal(files.length, views)
      assert.equal(files[0], 'view-00.mp4')
      assert.deepEqual(
        await readFile(join(outputDir, files.at(-1))),
        Buffer.concat([input.data, Buffer.from([views - 1])]),
      )
      assert.equal((await inspect4D(live)).busy, false)
    }
    const special = (suffix) => ({
      ...live,
      input: { ...input, data: Buffer.concat([input.data, Buffer.from(suffix)]) },
    })
    await assert.rejects(run4D(special('fail')), /failed/)
    await assert.rejects(run4D(special('link')), /invalid/)
    const controller = new AbortController()
    const cancelled = run4D({ ...special('slow'), signal: controller.signal })
    for (let i = 0; i < 80 && !(await readdir(root)).includes('started'); i++) await wait(25)
    assert.ok((await readdir(root)).includes('started'))
    await assert.rejects(run4D(live), /busy/)
    controller.abort()
    await assert.rejects(cancelled, { name: 'AbortError' })
    assert.equal((await inspect4D(live)).busy, false)
    assert.ok(!(await readdir(root)).some((file) => file.startsWith('ultra4d-')))

    assert.equal(
      (await fetch(invalid, { method: 'POST', headers, body: special('slow').input.data })).status,
      202,
    )
    assert.equal((await inspect4D(live)).busy, true)
    proc.kill('SIGTERM')
    assert.equal((await exit)[0], 0)
    assert.ok(!(await readdir(root)).some((file) => file.startsWith('ultra4d-')))
  },
)
