import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { inspectListen, paragraphs, subtitles, transcribe } from '../backend/listen.mjs'
import { createService } from '../backend/service.mjs'
import { isImage } from '../backend/catalog.mjs'

const parts = [
  { start: 0, end: 2.5, text: 'Good morning.' },
  { start: 2.6, end: 4, text: 'Welcome back.' },
  { start: 3661.25, end: 3663, text: 'Goodbye.' },
]
test('transcripts become subtitles and readable paragraphs', () => {
  const text = subtitles(parts)
  assert.match(text, /^1\n00:00:00,000 --> 00:00:02,500\nGood morning\.\n/)
  assert.match(text, /3\n01:01:01,250 --> 01:01:03,000\nGoodbye\.\n$/)
  assert.equal(paragraphs(parts), 'Good morning. Welcome back.\n\nGoodbye.')
})
test('listening explains what is missing before it starts', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-listen-'))
  const service = createService(dir, () => {})
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true, force: true })
  })
  assert.equal((await inspectListen(dir)).ready, false)
  await assert.rejects(transcribe({ root: dir, path: 'x.wav' }), /Set up Listen first/)
  const ask = { mode: 'listen', preset: 'whisper' }
  await assert.rejects(
    service.handlers.generate({ ...ask, path: join(dir, 'history.json') }),
    /audio or video/,
  )
  await assert.rejects(
    service.handlers.generate({ ...ask, path: join(dir, 'missing.mp3') }),
    /could not be found/,
  )
})
test('the enlarger is not offered as an image model', () => {
  assert.equal(isImage({ repo: 'Comfy-Org/Real-ESRGAN', path: 'RealESRGAN_x4plus.safetensors' }), false)
})
test('results keep the name of the file they came from', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-names-'))
  const service = createService(dir, () => {})
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true, force: true })
  })
  await service.handlers.generate({
    mode: '3d',
    preset: 'mesh',
    input: { name: 'My chair.png', data: Buffer.from('x') },
  })
  assert.equal(service.queue.jobs[0].title, 'My chair.png')
  while (service.queue.work.size) await new Promise((r) => setTimeout(r, 5))
})
