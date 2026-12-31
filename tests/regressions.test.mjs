import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { route, worthKeeping } from '../backend/intent.mjs'
import { createMemory } from '../backend/memory.mjs'
import { Queue } from '../backend/queue.mjs'
import { createService } from '../backend/service.mjs'
import { createDocuments, find } from '../backend/documents.mjs'
import { bulk, compose, explain } from '../backend/native.mjs'
import { isChat, reader, senses } from '../backend/catalog.mjs'
import { familyOf } from '../backend/recipes.mjs'
import { recommend, variants } from '../backend/tasks.mjs'
import { split } from '../backend/sound.mjs'

const folder = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-hunt-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
const settle = async (queue) => {
  while (queue.work.size) await new Promise((r) => setTimeout(r, 5))
}

test('ordinary questions are answered, not drawn or filmed', () => {
  const chat = [
    'Have you seen the movie Inception?',
    'Give me some movie recommendations',
    'Create a video game in Python',
    'Show me how to edit a video in iMovie',
    'Animate a div with CSS',
    'Give me a caption for this photo',
    'Give me feedback on my logo',
    'Show me how to crop a photo in Photoshop',
    'Imagine a triangle with sides 3, 4 and 5. What is its area?',
    'Illustrate the difference between TCP and UDP',
    'Draw a table comparing cats and dogs',
    'Create an audio player in React',
    'Make a list of video ideas',
    'Paint the bedroom blue or green?',
    'Design a website for a photo studio',
    'Generate a story about a painter',
    'Give me the steps to print a poster',
    'Build a photo gallery',
    'Sketch out a plan for the week',
    'Imagine a scenario where the power fails',
  ]
  assert.deepEqual(
    chat.filter((text) => route(text).mode !== 'chat').map((text) => [text, route(text).mode]),
    [],
  )
  const made = {
    'Create an image of a movie poster': 'image',
    'Generate a picture of a video game character': 'image',
    'can you draw a fox?': 'image',
    'make a logo for my cafe': 'image',
    'make me three pictures of dogs': 'image',
    'show me a photo of the alps at dawn': 'image',
    'create a short animation of falling leaves': 'video',
    'make a video where a dog surfs': 'video',
    'create a 3d model of a teapot': '3d',
    'make an audio clip that says hello': 'voice',
  }
  assert.deepEqual(
    Object.entries(made).filter(([text, mode]) => route(text).mode !== mode),
    [],
  )
})
test('only lasting facts are remembered', () => {
  for (const text of [
    'Remember me.',
    'Remember it.',
    'Remember to answer in French this time',
    'Note the following error and tell me how to fix it: x',
    'Keep in mind the audience is children. Rewrite the story',
  ])
    assert.equal(worthKeeping(text), '', text)
  assert.equal(worthKeeping("Remember that I'm vegan. What can I cook?"), "I'm vegan")
})
test('one bad entry does not cost the whole history, and documents survive it', async (t) => {
  const dir = await folder(t)
  const good = { id: 'a', mode: 'chat', preset: 'chat', status: 'done', prompt: 'x' }
  await writeFile(join(dir, 'history.json'), JSON.stringify([null, {}, good]))
  assert.deepEqual(
    new Queue(dir).jobs.map((j) => j.id),
    ['a'],
  )
  assert.ok((await readdir(dir)).some((name) => name.startsWith('history-damaged-')))
  const odd = { id: 'b', mode: 'image', status: 'done', files: null, title: null, prompt: 5, progress: null }
  await writeFile(join(dir, 'history.json'), JSON.stringify([odd, { ...odd, mode: 'hologram' }]))
  const [saved, ...rest] = new Queue(dir).jobs
  assert.deepEqual([saved.title, saved.prompt, saved.files, saved.progress], ['Untitled', '', [], 0])
  assert.equal(rest.length, 0)
  const other = await folder(t)
  await mkdir(join(other, 'documents'))
  const old = join(other, 'documents', 'a'.repeat(8) + '-0000-0000-0000-000000000000.json')
  await writeFile(old, '{}')
  const { utimes } = await import('node:fs/promises')
  await utimes(old, 1, 1)
  await writeFile(join(other, 'history.json'), '[{"id":"a')
  const service = createService(other, () => {})
  t.after(() => service.close())
  await new Promise((r) => setTimeout(r, 60))
  assert.ok(existsSync(old))
  await writeFile(join(other, 'memory.json'), '[{"text":')
  createMemory(other).add('I like tea')
  assert.ok((await readdir(other)).some((name) => name.startsWith('memory-damaged-')))
})
test('a full disk is reported and never blocks the queue', async (t) => {
  const dir = await folder(t)
  const queue = new Queue(dir)
  await mkdir(join(dir, 'history.json.tmp'))
  const quiet = console.error
  console.error = () => {}
  assert.throws(() => queue.add({ mode: 'chat' }, async () => ({})), /could not save/)
  assert.equal(queue.jobs.length, 0)
  await rm(join(dir, 'history.json.tmp'), { recursive: true })
  const order = []
  let go
  const added = new Promise((resolve) => (go = resolve))
  queue.add({ mode: 'chat' }, async () => {
    await added
    await mkdir(join(dir, 'history.json.tmp'))
    order.push(1)
  })
  queue.add({ mode: 'chat' }, async () => void order.push(2))
  go()
  await settle(queue)
  console.error = quiet
  assert.deepEqual(order, [1, 2])
})
test('pictures are saved as soon as a message is sent, and edits keep them', async (t) => {
  const dir = await folder(t)
  const service = createService(dir, () => {})
  t.after(() => service.close())
  let free
  service.queue.add({ mode: 'image' }, () => new Promise((resolve) => (free = resolve)))
  const picture = { name: 'a.png', data: Buffer.from('picture') }
  const ask = { mode: 'chat', preset: 'chat', prompt: 'What is this?', model: 'none', film: true }
  const id = await service.handlers.generate({ ...ask, images: [picture] })
  assert.equal(await readFile(join(dir, 'outputs', id, 'picture-1.png'), 'utf8'), 'picture')
  service.queue.cancel(id)
  const again = await service.handlers.generate({ ...ask, film: undefined, replace: id })
  const same = await service.handlers.generate({ ...ask, replace: id })
  assert.equal(same, again, 'a double click makes one new answer')
  const edited = await service.handlers.generate({ ...ask, film: undefined, prompt: 'And this?', from: id })
  for (const next of [again, edited]) {
    const job = service.queue.jobs.find((j) => j.id === next)
    assert.deepEqual([job.images, job.film], [['picture-1.png'], true])
    assert.equal(await readFile(join(dir, 'outputs', next, 'picture-1.png'), 'utf8'), 'picture')
  }
  free({})
  await settle(service.queue)
  assert.ok(service.queue.jobs.some((j) => j.id === id))
})
test('documents are read in the encoding they were saved in', async (t) => {
  const documents = createDocuments(await folder(t), false)
  const read = async (name, data) => {
    const { id } = await documents.add({ name, data })
    return (await documents.search([id], '', 1e6)).map((c) => c.text).join('')
  }
  assert.equal(await read('a.csv', Buffer.from('José Müller,£40', 'latin1')), 'José Müller,£40')
  assert.equal(await read('b.txt', Buffer.from('\ufeffZürich café', 'utf16le')), 'Zürich café')
  assert.match(await read('c.html', Buffer.from('<p>Café Zoë</p>')), /Café Zoë/)
  await assert.rejects(
    documents.add({ name: 'd.docx', data: Buffer.from('not a zip') }),
    /could not be opened/,
  )
  await assert.rejects(documents.add({ name: 'e.exe', data: Buffer.from([77, 90, 0, 1, 255]) }), /plain text/)
})
test('search finds singular and plural words', () => {
  const filler = Array.from({ length: 60 }, (_, i) => ({
    text: 'Unrelated line ' + i + ' about gardens and weather. '.repeat(8),
  }))
  for (const [question, answer] of [
    ['What are the prices?', 'The price is forty pounds.'],
    ['Any warranties?', 'The warranty lasts two years.'],
    ['Which policy applies?', 'All policies end in May.'],
  ])
    assert.ok(
      find([...filler, { text: answer }], question, 2000).some((c) => c.text === answer),
      question,
    )
})
test('long chats keep their beginning, and dense scripts count for more', () => {
  const messages = Array.from({ length: 44 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'turn ' + i,
  }))
  assert.equal(compose({ messages, prompt: 'x', room: 9000 })[0].content, 'turn 0')
  assert.equal(bulk('日本語'), 9)
  assert.equal(bulk('abc'), 3)
})
test('prices, versions and addresses are spoken in one piece', () => {
  for (const text of ['It costs $4.99 today.', 'Version 2.1.0 is out.', 'Visit example.com now.'])
    assert.deepEqual(split(text), [text])
  assert.equal(split('你好。再见。', 3).length, 2)
})
test('helper files are never offered as the model', () => {
  const file = (path) => ({ repo: 'unsloth/Qwen4-35B-A3B-GGUF', path })
  for (const path of [
    'MTP/dflash-Qwen4-35B-A3B-Q4_K_M.gguf',
    'MTP/mtp-gemma-4-26B-Q4_0.gguf',
    'eagle3-gpt-oss-20b-Q8_0.gguf',
    'model-lora-f16.gguf',
    'imatrix.gguf',
    'Qwen.imatrix.gguf',
  ])
    assert.ok(!isChat(file(path)), path)
  assert.ok(isChat({ repo: 'a/gpt-NEO-Imatrix-gguf', path: 'OpenAI-20B-NEO-Imatrix-Q4_K_M.gguf' }))
  assert.ok(isChat({ repo: 'a/j4n4_Flux-35B-GGUF', path: 'j4n4_Flux-35B-Q4_K_M.gguf' }))
  const files = [
    { path: 'MTP/dflash-Qwen4-8B-Q4_K_M.gguf', size: 2e8 },
    { path: 'Qwen4-8B-Q4_K_M.gguf', size: 5e9 },
  ]
  assert.equal(recommend(variants('a/b', files, 'text-generation'), 17e9).path, 'Qwen4-8B-Q4_K_M.gguf')
})
test('imported models do not borrow each other’s eyes or voice', () => {
  const file = (path, more) => ({ repo: 'Local/Imports', path, size: 1, ...more })
  const speak = { senses: { see: false, hear: false, speak: true } }
  const library = [
    file('SmolLM2-Q4_K_M.gguf'),
    file('Kokoro-82M-F32.gguf'),
    file('mmproj-Kokoro-82M-F16.gguf', speak),
  ]
  assert.equal(senses(library, 'Local/Imports/SmolLM2-Q4_K_M.gguf').speak, false)
  assert.equal(reader(library), 'Local/Imports/Kokoro-82M-F32.gguf')
})
test('a repository name helps, but never turns an encoder into a picture model', () => {
  const id = (repo, path) => familyOf({ repo, path })?.id
  assert.equal(id('x/flux2-klein-4b-gguf', 'Qwen3-4B-Q4_K_M.gguf'), undefined)
  assert.equal(id('x/z-image-turbo-v2-GGUF', 'z_image_v2-Q4_K.gguf'), 'zimage')
  assert.equal(id('x/FLUX-3-Image-Klein_GGUFs', 'BASE/flux3-image-klein-Q4_K.gguf'), 'flux3base')
  assert.equal(id('unsloth/MOSS-Image-Base-GGUF', 'moss-image-base-Q4_K_M.gguf'), 'moss')
})
test('engine crashes are explained in words', () => {
  const log = 'loading\nGGML_ASSERT(buffer) failed\n0   sd-cli  0x000000010c778000 _ZN2sd + 504\n'
  assert.match(explain(log, 'SIGABRT'), /GGML_ASSERT\(buffer\) failed$/)
  const metal =
    'x.cpp:1422: pre-allocated tensor (a.weight) in a buffer (MTL0) that cannot run the operation (NONE)\nWARNING: failed trace\n'
  assert.match(explain(metal, 'SIGABRT'), /cannot run the operation/)
  assert.match(explain('', 'SIGKILL'), /memory/)
})

test('everyday sentences go where people expect', () => {
  const lists = {
    chat: [
      'Show me movies from 1999',
      'Give me movies like The Matrix',
      'Can you give me five movies about space?',
      'Show me videos about knitting',
      'Give me clips on tax law',
      'How long should I boil an egg for?',
      'Make this paragraph shorter',
      'Create a cartoon script about a lazy dog',
      'Give me a logo idea',
      'Write a caption for my holiday photo',
      'Draw a table with three columns for my budget',
      'Animate a button with keyframes',
      'Create a chart in Python',
      'Generate a password',
      'Make a meal plan for the week',
      'Show me how photosynthesis works',
      'Build a quiz about planets',
      'Illustrate this point with an example',
      'Draw up a rental agreement',
      'Give me a summary of this video',
      'Create a poster presentation outline',
      'Design a database for a photo app',
      'Imagine you are my boss',
      'Paint a picture in words of the sea?',
      'What makes a good portrait?',
      'Generate alt text for an image',
      'Create a movie night invitation',
      'Make a list of audio books',
      'Read this and tell me what it means',
      'Say something nice about my sister',
    ],
    image: [
      'Create a cute cartoon cat',
      'make a logo design for my bakery',
      'Create a logo called Bean',
      'Make a black and white photo of a train',
      'Draw a python wrapped around a tree',
      'Create an app icon for a weather app',
      'make a photo of a python snake in the jungle',
      'draw a table with a bowl of fruit',
      'I want to see a picture of a castle',
      'generate an image of a video call',
      'make a watercolor painting of tulips',
      'please draw me a dragon',
      'Could you make a picture of my dog as a king?',
      'sketch a lighthouse at night',
      'design a poster for a jazz night',
      'make a sticker of a smiling avocado',
      'imagine a city floating above the clouds',
      'create a photorealistic owl',
      'give me a wallpaper with mountains',
      'illustrate a fox reading a newspaper',
    ],
    video: [
      'Create a video ad for my bakery',
      'make a short video of waves at night',
      'generate an animation of a bouncing ball',
      'animate a paper boat on a lake',
      'make a movie about a brave mouse',
      'create a clip where a car drives through rain',
    ],
    voice: ['say: good morning everyone', 'read this aloud: hello there', 'narrate once upon a time'],
    '3d': ['make a 3d model of a chair', 'generate a 3D object of a mug'],
  }
  const wrong = Object.entries(lists).flatMap(([mode, list]) =>
    list.filter((text) => route(text).mode !== mode).map((text) => [mode, route(text).mode, text]),
  )
  assert.deepEqual(wrong, [])
})
test('facts keep their abbreviations and lasting instructions', () => {
  const facts = {
    'Remember my doctor is Dr. Smith': 'my doctor is Dr. Smith',
    'Remember that I work at St. Mary hospital.': 'I work at St. Mary hospital',
    'Remember our company is based in the U.S. since 2019': 'our company is based in the U.S. since 2019',
    'Remember to always answer in Spanish': 'to always answer in Spanish',
    'Remember this: my locker is 1234': 'my locker is 1234',
  }
  for (const [text, fact] of Object.entries(facts)) assert.equal(worthKeeping(text), fact)
})
test('a repaired history is still there the next day, with its documents', async (t) => {
  const dir = await folder(t)
  const id = 'b'.repeat(8) + '-0000-0000-0000-000000000000'
  const good = { id: 'a', mode: 'chat', status: 'done', prompt: 'x', documents: [{ id, name: 'a' }] }
  await mkdir(join(dir, 'documents'))
  const paper = join(dir, 'documents', id + '.json')
  await writeFile(paper, '{}')
  await (await import('node:fs/promises')).utimes(paper, 1, 1)
  await writeFile(join(dir, 'history.json'), JSON.stringify([null, good]))
  for (let launch = 1; launch < 3; launch++) {
    const service = createService(dir, () => {})
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(service.queue.jobs.length, 1, 'launch ' + launch)
    service.close()
  }
  assert.ok(existsSync(paper))
})
test('stopped and repeated answers never leak between conversations', async (t) => {
  const dir = await folder(t)
  const service = createService(dir, () => {})
  t.after(() => service.close())
  const { queue, handlers } = service
  const job = (id, more) => ({
    id,
    mode: 'chat',
    preset: 'chat',
    thread: 'one',
    status: 'done',
    files: [],
    ...more,
  })
  const ids = Array.from({ length: 4 }, (_, i) => String(i).repeat(8) + '-0000-4000-8000-000000000000')
  queue.jobs = [
    job(ids[2], { prompt: 'Q2', text: 'half', status: 'cancelled', replaces: ids[1] }),
    job(ids[1], { prompt: 'Q2', text: 'old' }),
    job(ids[0], { prompt: 'Q1', text: 'one' }),
  ]
  const thread = await handlers.fork({ id: ids[2] })
  const copies = queue.jobs.filter((j) => j.thread === thread)
  assert.deepEqual(
    copies.map((j) => [j.prompt, j.replaces]),
    [['Q1', undefined]],
  )
  queue.jobs.unshift(job(ids[3], { prompt: 'Q3', text: 'three' }))
  const again = await handlers.fork({ id: ids[3] })
  const [stopped, old] = queue.jobs.filter((j) => j.thread === again)
  assert.equal(stopped.replaces, old.id)
})
test('web pages keep their accents, prices and columns', async (t) => {
  const documents = createDocuments(await folder(t))
  const page =
    '<table><tr><td>Rent</td><td>&pound;900</td></tr></table><p>Caf&eacute; &Eacute;toile &mdash; open</p>'
  const { id } = await documents.add({ name: 'a.html', data: Buffer.from(page) })
  const [{ text }] = await documents.search([id], '', 1e6)
  assert.match(text, /Rent\s£900/)
  assert.match(text, /Café Étoile — open/)
})
test('generic companions still give imported models sight, and real models stay visible', () => {
  const library = [
    { repo: 'Local/Imports', path: 'gemma-3-12b-it-Q4_K_M.gguf' },
    {
      repo: 'Local/Imports',
      path: 'mmproj-model-f16.gguf',
      senses: { see: true, hear: false, speak: false },
    },
  ]
  assert.ok(senses(library, 'Local/Imports/gemma-3-12b-it-Q4_K_M.gguf').see)
  assert.ok(isChat({ repo: 'Mungert/Eagle2-9B-GGUF', path: 'Eagle2-9B-q4_k_m.gguf' }))
  const merged = { repo: 'm/Qwen3-32B-LoRA-ECHO-GGUF', path: 'Qwen3-32B-LoRA-ECHO.i1-Q4_K_M.gguf' }
  assert.ok(isChat({ ...merged, size: 19e9 }))
  assert.ok(!isChat({ ...merged, size: 2e8 }))
})
