import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectEngine, installExtension, setupEngine, startEngine, stopEngine } from '../backend/engine.mjs'

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'Ultra engine test '))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('inspecting or starting a missing engine never runs setup', async (t) => {
  const root = await temporary(t)
  assert.deepEqual(await inspectEngine(root), {
    supported: process.platform === 'darwin' && process.arch === 'arm64',
    installed: false,
    running: false,
    port: null,
    extensions: [],
  })
  await assert.rejects(startEngine({ root }), /Install ComfyUI/)
  await stopEngine()
  assert.deepEqual(await readdir(root), [])
})

test('declines unknown extensions and requires a managed install first', async (t) => {
  const root = await temporary(t)
  for (const extension of ['../fake', 'constructor', '__proto__', 'https://example.org/custom.tar.gz']) {
    await assert.rejects(installExtension({ root, extension }), /unavailable/)
  }
  await assert.rejects(installExtension({ root, extension: 'panorama' }), /Install ComfyUI/)
  assert.deepEqual(await readdir(root), [])
})

test('cancelled setup, startup and extension installation have no side effects', async (t) => {
  const root = await temporary(t)
  const signal = AbortSignal.abort()
  for (const action of [setupEngine, startEngine, installExtension]) {
    await assert.rejects(action({ root, signal, extension: 'panorama' }), { name: 'AbortError' })
  }
  assert.deepEqual(await readdir(root), [])
})

test('rejects an unexpectedly changed source archive before extraction', async (t) => {
  const root = await temporary(t)
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('corrupt archive'))
  await assert.rejects(setupEngine({ root }), /SHA-256/)
  assert.equal(fetch.mock.calls.length, 1)
  assert.deepEqual(await readdir(join(root, 'engines')), [])
})

test('leaves any existing unmanaged ComfyUI checkout untouched', async (t) => {
  const root = await temporary(t)
  const dir = join(root, 'engines', 'ComfyUI')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'main.py'), 'pass')
  await assert.rejects(setupEngine({ root }), /left unchanged/)
  assert.deepEqual(await readdir(dir), ['main.py'])
})

const root = process.env.ULTRA_COMFY_TEST_ROOT
test('verified managed engine serves local API then releases its port', { skip: !root }, async (t) => {
  const port = 18477
  const controller = new AbortController()
  t.after(stopEngine)
  const state = await startEngine({ root, port, signal: controller.signal })
  assert.equal(state.running, true)
  controller.abort()
  const endpoint = 'http://127.0.0.1:' + port + '/system_stats'
  const stats = await (await fetch(endpoint)).json()
  assert.ok(stats.system)
  assert.equal((await inspectEngine(root)).running, true)
  await stopEngine()
  assert.equal((await inspectEngine(root)).running, false)
  await assert.rejects(fetch(endpoint, { signal: AbortSignal.timeout(500) }))
})
