import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { inspectTrellis, runTrellis } from '../backend/trellis.mjs'

const baseUrl = 'http://127.0.0.1:7870/api/v1'
const uploadId = 'a'.repeat(32)
const id = 'b'.repeat(32)
const input = { name: 'toy.png', data: Buffer.from('89504e470d0a1a0a00000000', 'hex') }
const glb = Buffer.from('glTF0123456789')
const profiles = [
  'hi3d_comfy_1024',
  'high_detail_native',
  'direct3d_max_detail',
  'unavailable',
  'user_test',
].map((name) => ({
  id: name,
  workflow: { available: name !== 'unavailable' },
  settings: { multiview_only: name === 'user_test' },
}))

async function setup(t) {
  await mkdir('output', { recursive: true })
  const outputDir = await mkdtemp('output/trellis-test-')
  t.after(() => rm(outputDir, { recursive: true, force: true }))
  const state = { baseUrl, outputDir, input, paths: [], job: { state: 'done' } }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.ok(url.startsWith(baseUrl + '/'))
    assert.equal(opts.redirect, 'error')
    const path = url.slice(baseUrl.length)
    state.paths.push(path)
    if (path === '/profiles') return Response.json({ startup_profile: 'high_detail_native', profiles })
    if (path === '/uploads') {
      const file = opts.body.get('file')
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), input.data)
      return Response.json({ id: uploadId })
    }
    if (path === '/generations') {
      state.recipe = JSON.parse(opts.body)
      return Response.json({ id, status_url: 'https://example.org/ignored' }, { status: 202 })
    }
    if (path === '/jobs/' + id) return Response.json(state.job)
    if (path === '/jobs/' + id + '/cancel') return Response.json({ id, state: 'cancelled' })
    if (path === '/models/' + id + '/files/model.glb') return new Response(glb)
    throw new Error('Unexpected path ' + path)
  })
  return state
}

test('inspects available single-image profiles, placing startup profile first', async (t) => {
  await setup(t)
  assert.deepEqual((await inspectTrellis(baseUrl)).profiles, ['high_detail_native', 'hi3d_comfy_1024'])
  await assert.rejects(inspectTrellis('https://example.org'), /local URL/)
})

test('uses explicit TRELLIS recipe and copies the master GLB to Ultra', async (t) => {
  const state = await setup(t)
  state.model = 'hi3d_comfy_1024'
  state.seed = 0
  const [name] = await runTrellis(state)
  assert.equal(state.recipe.seed, 0)
  assert.equal(state.recipe.profile_id, state.model)
  assert.equal(state.recipe.upload_id, uploadId)
  assert.match(name, /^[0-9a-f-]+\.glb$/)
  assert.deepEqual(await readFile(join(state.outputDir, name)), glb)
})

test('invalid selections and seed range are rejected before upload', async (t) => {
  const state = await setup(t)
  await assert.rejects(runTrellis({ ...state, model: 'direct3d_max_detail' }), /single-image/)
  await assert.rejects(runTrellis({ ...state, seed: 2147483648 }), /2147483647/)
  await assert.rejects(runTrellis({ ...state, input: null }), /source image/)
  assert.ok(!state.paths.includes('/uploads'))
})

test('failed generation exposes the engine error without requesting a GLB', async (t) => {
  const state = await setup(t)
  state.job = { state: 'error', error: 'No CUDA device.' }
  await assert.rejects(runTrellis(state), /No CUDA/)
  assert.equal(state.recipe.profile_id, 'high_detail_native')
  assert.ok(!state.paths.some((s) => s.includes('/files/')))
})

test('local cancellation targets only the current job', async (t) => {
  const state = await setup(t)
  const controller = new AbortController()
  state.job = { state: 'running', stage: 'Preparing', progress: 50 }
  state.signal = controller.signal
  state.onProgress = (step) => {
    if (step.message === 'Preparing') controller.abort()
  }
  await assert.rejects(runTrellis(state), { name: 'AbortError' })
  assert.equal(state.paths.at(-1), '/jobs/' + id + '/cancel')
})
