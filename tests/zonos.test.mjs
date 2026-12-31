import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectZonos, runZonos, setupZonos } from '../backend/zonos.mjs'

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'Ultra voice test '))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('voice inspection and generation never auto-install weights', async (t) => {
  const root = await temporary(t)
  const state = await inspectZonos(root)
  assert.equal(state.ready, false)
  assert.deepEqual(state.voices, ['Savannah', 'Wyatt', 'Imogen', 'Cillian'])
  assert.equal(state.bytes, 1160865376)
  await assert.rejects(runZonos({ root, prompt: 'Hello' }), /Install ZONOS3-Mini/)
  assert.deepEqual(await readdir(root), [])
})

test('voice setup is cancellable before network or filesystem activity', async (t) => {
  const root = await temporary(t)
  const signal = AbortSignal.abort()
  await assert.rejects(setupZonos({ root, signal }), { name: 'AbortError' })
  await assert.rejects(runZonos({ root, signal, prompt: 'Hello' }), { name: 'AbortError' })
  assert.deepEqual(await readdir(root), [])
})

test('voice setup requests pinned quantized components and propagates cancellation', async (t) => {
  const root = await temporary(t)
  if (!(await inspectZonos(root)).available) return t.skip('Apple Silicon CLI not present')
  const controller = new AbortController()
  const events = []
  const hub = {
    async download({ repo, revision, path, onProgress }) {
      assert.equal(repo, 'Zyphra/ZONOS3-Mini')
      assert.match(revision, /^[a-f0-9]{40}$/)
      assert.equal(path, 'gguf/backbone-ptq.gguf')
      onProgress({ received: 1024 })
      controller.abort()
    },
  }
  await assert.rejects(
    setupZonos({ root, hub, signal: controller.signal, onProgress: (e) => events.push(e) }),
    { name: 'AbortError' },
  )
  assert.equal(events.at(-1).received, 1024)
  assert.equal(events.at(-1).progress, 1024 / events.at(-1).total)
})

test('voice input validation rejects unsupported reference files, long scripts and invalid voices', async () => {
  const prompt = 'Hello'
  await assert.rejects(runZonos({ prompt: 'x'.repeat(1001) }), /1,000/)
  await assert.rejects(runZonos({ prompt: 'invalid\0text' }), /1,000/)
  await assert.rejects(runZonos({ prompt, voice: '../file' }), /Choose a ZONOS/)
  await assert.rejects(
    runZonos({ prompt, input: { name: 'voice.exe', data: Buffer.from('test') } }),
    /reference/,
  )
  await assert.rejects(runZonos({ prompt, input: { name: 'voice.wav', data: Buffer.alloc(0) } }), /reference/)
})

const local = process.env.ULTRA_ZONOS_TEST_ROOT
test(
  'native CPU engine speaks a preset and a synthetic reference without network',
  { skip: !local },
  async (t) => {
    const outputDir = await temporary(t)
    const args = { root: local, outputDir, seed: 42 }
    const [file] = await runZonos({ ...args, prompt: 'Welcome to Ultra, your local creative studio.' })
    const data = await readFile(join(outputDir, file))
    assert.equal(data.readUInt32LE(24), 44100)
    assert.ok(data.length > 88200)
    const [second] = await runZonos({
      ...args,
      prompt: 'This is the next line.',
      input: { name: 'synth.wav', data },
    })
    const next = await readFile(join(outputDir, second))
    assert.equal(next.readUInt32LE(40), next.length - 44)
    assert.ok(next.length > 44100)
    assert.notDeepEqual(next, data)
    assert.deepEqual((await readdir(outputDir)).sort(), [file, second].sort())
  },
)
