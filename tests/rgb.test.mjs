import test from 'node:test'
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { inspectRGB, setupRGB, startRGB } from '../backend/rgb.mjs'

async function workspace(t) {
  await mkdir('output', { recursive: true })
  const root = resolve(await mkdtemp('output/RGB test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = resolve(root, 'engines/RGBMoCap')
  return { root, dir }
}

test('RGB MoCap inspection works offline and never starts installation', async (t) => {
  const { root } = await workspace(t)
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network access'))
  const state = await inspectRGB(root)
  assert.equal(state.installed, false)
  assert.equal(state.running, false)
  assert.ok(Array.isArray(state.missing))
  assert.ok(state.bytes >= 1_000_000_000)
  await assert.rejects(startRGB({ root }), /Install RGB MoCap|requires/)
  assert.deepEqual(await readdir(root), [])
})

test('pre-cancelled setup and launch do not touch the workspace', async (t) => {
  const { root } = await workspace(t)
  const signal = AbortSignal.abort()
  await assert.rejects(setupRGB({ root, signal }), { name: 'AbortError' })
  await assert.rejects(startRGB({ root, signal }), { name: 'AbortError' })
  assert.deepEqual(await readdir(root), [])
})

const supported = !(await inspectRGB('output/test-data')).missing.length
if (supported) {
  test('an unmanaged install and a symlink are both preserved', async (t) => {
    const { root, dir } = await workspace(t)
    await mkdir(dir, { recursive: true })
    t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network access'))
    await writeFile(resolve(dir, 'user-file'), 'preserve')
    await assert.rejects(setupRGB({ root }), /unmanaged/)
    const other = await workspace(t)
    await mkdir(resolve(other.root, 'engines'))
    await symlink(dir, other.dir)
    await assert.rejects(setupRGB({ root: other.root }), /unmanaged/)
    assert.equal(await readFile(resolve(dir, 'user-file'), 'utf8'), 'preserve')
  })

  test('setup fetches one pinned commit and rejects altered bytes before extraction', async (t) => {
    const { root } = await workspace(t)
    t.mock.method(globalThis, 'fetch', (url, options) => {
      assert.match(url, /^https:\/\/codeload\.github\.com\/toyxyz\/toyxyz_RGBMocap\/tar\.gz\/[a-f0-9]{40}$/)
      assert.equal(options.redirect, 'error')
      return new Response('corrupt')
    })
    await assert.rejects(setupRGB({ root }), /SHA-256/)
    assert.deepEqual(await readdir(resolve(root, 'engines')), [])
  })
}

if (supported && process.env.ULTRA_RGB_ARCHIVE) {
  test('real source verification and extraction, then launch an inert GUI stand-in', async (t) => {
    const { root, dir } = await workspace(t)
    const abort = new AbortController()
    t.mock.method(globalThis, 'fetch', () => new Response(createReadStream(process.env.ULTRA_RGB_ARCHIVE)))
    await assert.rejects(
      setupRGB({
        root,
        signal: abort.signal,
        onProgress: ({ progress }) => {
          if (progress >= 0.13) abort.abort()
        },
      }),
      { name: 'AbortError' },
    )
    assert.equal((await inspectRGB(root)).installed, false)
    const marker = await readFile(resolve(dir, '.ultra-source'), 'utf8')
    await writeFile(resolve(dir, '.ultra-ready'), marker)
    await writeFile(resolve(dir, 'SETUP_RECEIPT.json'), '{}')
    await writeFile(resolve(dir, '.setup/git-runtime-state.json'), '{}')
    await mkdir(resolve(dir, 'runtime/bin'), { recursive: true })
    const stub = resolve(dir, 'runtime/bin/python3.10')
    await writeFile(stub, '#!/bin/sh\necho "$HOME"\necho "$@"\nsleep 3\n', { mode: 0o700 })
    assert.equal((await inspectRGB(root)).installed, true)
    assert.equal((await startRGB({ root })).running, true)
    assert.equal((await startRGB({ root })).running, true)
    await assert.rejects(setupRGB({ root }), /Close RGB MoCap/)
    const log = await readFile(resolve(dir, '.ultra-launch.log'), 'utf8')
    assert.ok(log.startsWith(dir + '/.ultra-home\n'))
    assert.ok(log.includes('-I -X utf8 -u -B ' + dir + '/launch_source.py'))
    await writeFile(resolve(dir, '.setup/git-sync.pending'), 'interrupted')
    assert.equal((await inspectRGB(root)).installed, false)
  })
}
