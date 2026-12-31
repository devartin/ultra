import { inspectEngine, startEngine, stopEngine } from '../backend/engine.mjs'
import { createService } from '../backend/service.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { packs, key } from '../backend/catalog.mjs'
const root = resolve('output/test-data')
const state = await inspectEngine(root)
console.log(state)
try {
  await startEngine({ root, port: 18231, signal: AbortSignal.timeout(90000) })
  const nodes = await (await fetch('http://127.0.0.1:18231/object_info')).json()
  const found = Object.keys(nodes).filter((name) => /H3Character|panorama|h3.*sheet/i.test(name))
  console.log('Nodes available', found.slice(0, 20))
  assert.ok(found.some((n) => n.toLowerCase().includes('panorama')))
  assert.ok(found.some((n) => n.toLowerCase().includes('h3')))
} finally {
  await stopEngine()
}
const s = createService(root)
const id = await s.handlers.generate({
  mode: 'chat',
  preset: 'chat',
  model: key(packs[0].files[0]),
  prompt: 'How many legs does a horse have? Short answer.',
  maxTokens: 80,
  inspectTokens: true,
})
while (s.queue.work.size) await delay(250)
const j = s.queue.jobs.find((j) => j.id === id)
console.log(j.text, j.insights?.slice(0, 2))
assert.ok(j.insights?.length > 1)
s.close()
