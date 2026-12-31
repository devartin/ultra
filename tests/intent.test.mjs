import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { route, worthKeeping } from '../backend/intent.mjs'
import { createMemory } from '../backend/memory.mjs'
import { contextFor } from '../backend/native.mjs'
import { createService } from '../backend/service.mjs'

test('plain requests reach the right studio', () => {
  const cases = {
    'draw a fox in the snow': ['image', 'a fox in the snow'],
    'Can you please make me a picture of a red barn?': ['image', 'a red barn?'],
    'create a watercolor painting of a harbor': ['image', 'a watercolor painting of a harbor'],
    'paint a stormy sea': ['image', 'a painting of a stormy sea'],
    'I want a photo of my dream kitchen': ['chat'],
    'imagine a city made of glass': ['image', 'a city made of glass'],
    'make a short video of waves at night': ['video', 'waves at night'],
    'animate a paper boat': ['video', 'a paper boat'],
    'say: welcome home': ['voice', 'welcome home'],
    'read this aloud: good morning': ['voice', 'good morning'],
    'make a 3d model of this chair': ['3d'],
    'how do I draw a cat?': ['chat'],
    'write a story about a painter': ['chat'],
    'draw up a contract for a tenant': ['chat'],
    'draw a conclusion from this data': ['chat'],
    'imagine you are a pirate': ['chat'],
    'give me ideas for a photo caption': ['chat'],
    'what is a good logo?': ['chat'],
    'make a list of picture books': ['chat'],
    'say something nice to my mum': ['chat'],
    'say hello': ['chat'],
    'say good night out loud': ['voice', 'good night'],
  }
  const wrong = Object.entries(cases).filter(([text, [mode, subject]]) => {
    const found = route(text)
    return found.mode !== mode || (subject && found.subject !== subject)
  })
  assert.deepEqual(
    wrong.map(([text]) => [text, route(text)]),
    [],
  )
  assert.ok(route('draw it').refers && route('paint the scene above').refers && !route('draw a fox').refers)
})
test('facts are kept only when someone asks', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-memory-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  assert.equal(worthKeeping('Remember that I am allergic to nuts.'), 'I am allergic to nuts')
  assert.equal(worthKeeping('do you remember when we met?'), '')
  assert.equal(worthKeeping('Remember when I was ten?'), '')
  const memory = createMemory(dir)
  const { id } = memory.add('I live by the sea')
  memory.add('i live by the sea')
  assert.equal(createMemory(dir).list().length, 1)
  assert.match(memory.brief(), /- I live by the sea/)
  memory.remove(id)
  assert.equal(createMemory(dir).brief(), '')
})
test('context grows with memory and never exceeds the model', () => {
  assert.equal(contextFor({ size: 1e9 }, 17e9), 16384)
  assert.equal(contextFor({ size: 5e9 }, 17e9), 8192)
  assert.equal(contextFor({ size: 5e9 }, 34e9), 32768)
  assert.equal(contextFor({ size: 1e9 }, 8e9), 4096)
  assert.equal(contextFor({ size: 1e9, context: 2048 }, 34e9), 2048)
})
test('editing an earlier message leaves the original conversation alone', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-fork-'))
  const service = createService(dir, () => {})
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true, force: true })
  })
  const say = async (prompt) => {
    const id = service.queue.add({ mode: 'chat', thread: 'one', prompt }, async ({ outputDir }) => {
      await writeFile(join(outputDir, 'response.md'), prompt)
      return { text: 'Re: ' + prompt, files: ['response.md'] }
    })
    while (service.queue.work.size) await new Promise((r) => setTimeout(r, 5))
    return id
  }
  await say('first')
  await say('second')
  const third = await say('third')
  const thread = await service.handlers.fork({ id: third })
  const copies = service.queue.jobs.filter((j) => j.thread === thread)
  assert.deepEqual(
    copies.map((j) => j.prompt),
    ['second', 'first'],
  )
  assert.equal(service.queue.jobs.filter((j) => j.thread === 'one').length, 3)
  assert.equal(await readFile(join(dir, 'outputs', copies[0].id, 'response.md'), 'utf8'), 'second')
  await service.handlers.removeJobs({ ids: [copies[0].id] })
  assert.equal(service.queue.jobs.filter((j) => j.thread === 'one').length, 3)
})
