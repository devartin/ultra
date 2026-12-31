import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, symlink, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { askTable, readTable, shapeOf, tablesIn } from '../backend/tables.mjs'
import { asksPicture, firstTool, kitFor, linksIn, publicAddress, readPage } from '../backend/tools.mjs'
import { bestChat, packKey, painting, starter } from '../backend/auto.mjs'
import { packs, quickener } from '../backend/catalog.mjs'
import { Queue } from '../backend/queue.mjs'
import { unlessStopped } from '../backend/signals.mjs'
import { borrow, neighbours, places } from '../backend/neighbours.mjs'

const folder = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-tools-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
const settle = async (queue) => {
  while (queue.work.size) await new Promise((r) => setTimeout(r, 5))
}

test('spreadsheets become rows with real numbers', () => {
  const rows = readTable('date,shop,amount\n2026-01-01,"Tesco, Leeds","1,240.50"\n2026-01-02,Boots,£3.20\n\n')
  assert.deepEqual(rows, [
    { date: '2026-01-01', shop: 'Tesco, Leeds', amount: 1240.5 },
    { date: '2026-01-02', shop: 'Boots', amount: 3.2 },
  ])
  assert.deepEqual(readTable('a;b\r\n007;"say ""hi"""\r\n'), [{ a: '007', b: 'say "hi"' }])
  assert.equal(readTable('just a sentence, with a comma'), undefined)
  assert.deepEqual(Object.keys(tablesIn({ 'a.csv': 'x,y\n1,2', 'b.txt': 'x,y\n1,2' })), ['a.csv'])
})
test('untidy spreadsheets still make sense', () => {
  assert.deepEqual(readTable('Report 2026,,\nshop,amount,\nBoots,3,\nTesco,4,'), [
    { shop: 'Boots', amount: 3 },
    { shop: 'Tesco', amount: 4 },
  ])
  assert.deepEqual(readTable('\ufeffname;amount\nA;1.234,50\nB;2,5'), [
    { name: 'A', amount: 1234.5 },
    { name: 'B', amount: 2.5 },
  ])
  assert.deepEqual(readTable('x,x\n1,2'), [{ x: 1, 'x 2': 2 }])
  assert.deepEqual(readTable('a,b\n'), [])
  assert.deepEqual(readTable('card,cost\n4111111111111111222,-$5\n1,(7.50)')[0], {
    card: '4111111111111111222',
    cost: -5,
  })
  assert.equal(readTable('card,cost\n1,(7.50)')[0].cost, -7.5)
})
test('questions about a table are answered from its own names', () => {
  const rows = readTable('Category,January,February\nRent,900,900\nFood,210.5,250\nTravel,45,80')
  const ask = (given) =>
    askTable(rows, {
      only: 'all rows',
      measure: 'every number column',
      how: 'total',
      split: 'one answer',
      ...given,
    }).value
  assert.equal(ask({ only: 'Food' }), '460.5')
  assert.equal(ask({ split: 'each number column' }), 'February: 1230\nJanuary: 1155.5')
  assert.equal(ask({ measure: 'February', how: 'average' }), '410')
  assert.equal(ask({ split: 'Category' }).split('\n')[0], 'Rent: 1800')
  assert.equal(ask({ how: 'count' }), '3')
  const spending = readTable('date,shop,amount\n2026-01-05,Boots,3\n2026-01-20,Tesco,4\n2026-02-02,Boots,5')
  const { values, dates, numbers } = shapeOf(spending)
  assert.deepEqual(
    [dates, numbers, [...values.keys()]],
    [['date'], ['amount'], ['Boots', 'Tesco', 'January 2026', 'February 2026']],
  )
  const total = { measure: 'amount', how: 'total' }
  assert.equal(askTable(spending, { ...total, only: 'January 2026', split: 'one answer' }).value, '7')
  assert.equal(
    askTable(spending, { ...total, only: 'all rows', split: 'month of date' }).value,
    'January 2026: 7\nFebruary 2026: 5',
  )
})
test('stopping works even when the signal came first', async () => {
  const never = new Promise(() => {})
  await assert.rejects(unlessStopped(AbortSignal.abort(new Error('stop')), never), /stop/)
  assert.equal(await unlessStopped(undefined, Promise.resolve(3)), 3)
})
test('the right tool comes first', () => {
  const kit = kitFor({ compute: () => {}, web: true, links: ['https://a.org/x'], paint: () => {} })
  assert.deepEqual(Object.keys(kit), ['run_code', 'look_up', 'read_page', 'make_picture'])
  const cases = {
    'What is 17% of 2340?': 'run_code',
    'How many days until 25 December 2027?': 'run_code',
    'Who designed the Sydney Opera House?': 'look_up',
    'When did the Berlin Wall fall?': 'look_up',
    'Summarise https://a.org/x for me': 'read_page',
    'Write a haiku about rain': undefined,
    'What should I cook with my leftover rice?': undefined,
    'Hello there!': undefined,
    'Can you help me write an email to my boss?': undefined,
  }
  for (const [prompt, tool] of Object.entries(cases)) assert.equal(firstTool(prompt, kit), tool, prompt)
  const files = { 'spending.csv': 'shop,amount\nBoots,3' }
  assert.equal(
    firstTool('What is the total for Boots?', kitFor({ compute: () => {}, files }), files),
    'ask_table',
  )
  assert.equal(firstTool('Who is mentioned in this file?', kit, files), undefined)
  assert.ok(!kitFor({ compute: () => {} }).look_up, 'nothing online is offered unless it is switched on')
})
test('a picture asked for along the way is noticed', () => {
  for (const text of [
    'Write a short story about a cat, and make a picture of it for me',
    'Explain photosynthesis with a drawing',
    'Write a poem about rain then illustrate it',
    'Tell me about owls and show me a picture',
  ])
    assert.ok(asksPicture(text), text)
  for (const text of [
    'Write a caption to go with this picture',
    'Write a story about a painter and a cat',
    'What do you see, and what is odd about that image?',
  ])
    assert.ok(!asksPicture(text), text)
})
test('code results are handed back plainly, with the data already loaded', async () => {
  let given
  const compute = async (code, data) => (
    (given = data),
    code === 'bad' ? { error: 'Error: no' } : { value: '42' }
  )
  const kit = kitFor({ compute, files: { 'a.csv': 'x,y\n1,2' } })
  assert.match(kit.run_code.spec.function.description, /rows holds the 1 rows of a\.csv/)
  const { text, shown } = await kit.run_code.run({ code: '6*7' }, {})
  assert.match(text, /exact final result is: 42/)
  assert.equal(shown, '42')
  assert.deepEqual(given.tables['a.csv'], [{ x: 1, y: 2 }])
  await assert.rejects(kit.run_code.run({ code: 'bad' }, {}), /Error: no rows holds the 1 rows/)
})
test('web pages are limited to links the person typed, and never to private addresses', async () => {
  assert.deepEqual(linksIn('see (https://a.org/x?y=1) and http://b.org.'), [
    'https://a.org/x?y=1',
    'http://b.org.',
  ])
  await assert.rejects(
    readPage({ url: 'https://evil.org' }, { links: ['https://a.org'], prompt: '' }),
    /links that you typed/,
  )
  for (const link of [
    'http://127.0.0.1/x',
    'http://localhost/x',
    'http://192.168.1.1/',
    'http://10.0.0.8/',
    'http://169.254.169.254/latest',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://100.100.1.1/',
    'http://0.0.0.0/',
  ])
    await assert.rejects(publicAddress(link), /own network|could not be found/, link)
  await assert.rejects(publicAddress('file:///etc/passwd'), /ordinary web pages/)
  await assert.rejects(publicAddress('http://example.org:8080/'), /ordinary web pages/)
  assert.equal((await publicAddress('http://1.1.1.1/')).hostname, '1.1.1.1')
})
test('a model is chosen by what the message needs and what the computer can run', () => {
  const small = { repo: 'a/small', path: 'small-Q4_K_M.gguf', size: 1e9 }
  const large = { repo: 'a/large', path: 'large-Q4_K_M.gguf', size: 5e9 }
  const huge = { repo: 'a/huge', path: 'huge-Q4_K_M.gguf', size: 60e9 }
  const eyes = { repo: 'a/eyes', path: 'eyes-Q4_K_M.gguf', size: 2e9 }
  const projector = { repo: 'a/eyes', path: 'mmproj-F16.gguf', size: 5e8, senses: { see: true, hear: false } }
  const library = [small, large, huge, eyes, projector]
  assert.equal(bestChat(library, 17e9), 'a/large/large-Q4_K_M.gguf')
  assert.equal(bestChat(library, 8e9), 'a/eyes/eyes-Q4_K_M.gguf')
  assert.equal(bestChat(library, 17e9, { see: true }), 'a/eyes/eyes-Q4_K_M.gguf')
  assert.equal(bestChat(library, 17e9, { hear: true }), '')
  assert.equal(bestChat(library, 17e9, {}, 'a/small/small-Q4_K_M.gguf'), 'a/small/small-Q4_K_M.gguf')
  assert.equal(bestChat([], 17e9), '')
  for (const memory of [8e9, 17e9])
    for (const mode of ['chat', 'image', 'video', 'voice']) assert.ok(packKey(starter(mode, memory)), mode)
  assert.ok(packs.some((p) => p.id === starter('chat', 8e9, { hear: true })))
  const flux = packs.find((p) => p.id === 'flux2').files[0]
  assert.deepEqual(painting(flux, 17e9), { steps: 4, guidance: 1, width: 768, height: 768 })
})
test('a request waits for its download, then runs, and says so if the download fails', async (t) => {
  const queue = new Queue(await folder(t))
  const order = []
  let finish
  const setup = queue.add(
    { mode: 'setup', lane: 'download' },
    () => new Promise((resolve) => (finish = resolve)),
  )
  queue.add({ mode: 'image', waits: setup }, async () => void order.push('waited'))
  queue.add({ mode: 'chat' }, async () => void order.push('free'))
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(order, ['free'], 'other work is not held up')
  finish()
  await settle(queue)
  assert.deepEqual(order, ['free', 'waited'])
  const broken = queue.add({ mode: 'setup', lane: 'download' }, async () => {
    throw new Error('offline')
  })
  const left = queue.add({ mode: 'image', waits: broken }, async () => order.push('never'))
  await settle(queue)
  const job = queue.jobs.find((j) => j.id === left)
  assert.deepEqual([job.status, order.length], ['failed', 2])
  assert.match(job.message, /download did not finish/)
})
test('speed files are matched to their model', () => {
  const file = (path, size, repo = 'a/m') => ({ repo, path, size })
  const main = file('gemma-4-E4B-it-Q4_K_M.gguf', 5e9)
  const files = [
    main,
    file('MTP/mtp-gemma-4-E4B-it-BF16.gguf', 17e7),
    file('mtp-gemma-4-E4B-it-Q8_0.gguf', 98e6),
    file('mmproj-F16.gguf', 1e9),
    file('mtp-other.gguf', 5e7, 'b/x'),
  ]
  assert.equal(quickener(files, main).path, 'mtp-gemma-4-E4B-it-Q8_0.gguf')
  assert.equal(quickener([main], main), undefined)
})
test('models from other apps are found and shared without using more space', async (t) => {
  const home = await folder(t)
  const string = (s) => {
    const length = Buffer.alloc(8)
    length.writeBigUInt64LE(BigInt(s.length))
    return Buffer.concat([length, Buffer.from(s)])
  }
  const header = (arch, more = []) => {
    const start = Buffer.alloc(24)
    start.write('GGUF')
    start.writeUInt32LE(3, 4)
    start.writeBigUInt64LE(BigInt(1 + more.length), 16)
    const type = (n) => Buffer.from([n, 0, 0, 0])
    return Buffer.concat([
      start,
      string('general.architecture'),
      type(8),
      string(arch),
      ...more.flatMap((name) => [string(name), type(7), Buffer.from([1])]),
    ])
  }
  const make = async (path, size, arch, more) => {
    await mkdir(join(home, path, '..'), { recursive: true })
    await writeFile(join(home, path), header(arch, more))
    await truncate(join(home, path), size)
  }
  await make(
    '.lmstudio/models/bartowski/Llama-3.2-3B-Instruct-GGUF/Llama-3.2-3B-Instruct-Q4_K_M.gguf',
    3e7,
    'llama',
  )
  const blob = 'sha256-' + 'a'.repeat(64),
    lens = 'sha256-' + 'b'.repeat(64)
  await make('.ollama/models/blobs/' + blob, 3.1e7, 'qwen3')
  await make('.ollama/models/blobs/' + lens, 2.5e7, 'clip', ['clip.has_vision_encoder'])
  const layer = (kind, digest) => ({
    mediaType: 'application/vnd.ollama.image.' + kind,
    digest: digest.replace('-', ':'),
  })
  await mkdir(join(home, '.ollama/models/manifests/registry.ollama.ai/library/qwen3-vl'), { recursive: true })
  await writeFile(
    join(home, '.ollama/models/manifests/registry.ollama.ai/library/qwen3-vl/4b'),
    JSON.stringify({ layers: [layer('model', blob), layer('projector', lens), layer('license', blob)] }),
  )
  await make('.cache/huggingface/hub/models--unsloth--gemma-3-1b-it-GGUF/blobs/abc', 3.2e7, 'gemma3')
  const shot = join(home, '.cache/huggingface/hub/models--unsloth--gemma-3-1b-it-GGUF/snapshots/1')
  await mkdir(shot, { recursive: true })
  await symlink('../../blobs/abc', join(shot, 'gemma-3-1b-it-Q4_K_M.gguf'))
  await make('.lmstudio/models/x/y-GGUF/notes.gguf', 100, 'llama')
  await make('.lmstudio/models/x/z-GGUF/flux1-dev-Q4.gguf', 3e7, 'flux')
  const found = await neighbours([], places(home, {}))
  assert.deepEqual(found.map((f) => [f.app, f.repo, f.path]).sort(), [
    ['Hugging Face', 'unsloth/gemma-3-1b-it-GGUF', 'gemma-3-1b-it-Q4_K_M.gguf'],
    ['LM Studio', 'bartowski/Llama-3.2-3B-Instruct-GGUF', 'Llama-3.2-3B-Instruct-Q4_K_M.gguf'],
    ['Ollama', 'Ollama/qwen3-vl-4b', 'mmproj-qwen3-vl-4b.gguf'],
    ['Ollama', 'Ollama/qwen3-vl-4b', 'qwen3-vl-4b.gguf'],
  ])
  const root = join(home, 'Ultra')
  await borrow(root, found)
  const mine = join(root, 'models/Ollama/qwen3-vl-4b/qwen3-vl-4b.gguf')
  assert.equal((await stat(mine)).ino, (await stat(join(home, '.ollama/models/blobs', blob))).ino)
  await rm(mine)
  assert.equal((await readFile(join(home, '.ollama/models/blobs', blob))).toString('latin1', 0, 4), 'GGUF')
  assert.deepEqual(await neighbours([{ size: 3e7 }, { size: 3.1e7 }, { size: 3.2e7 }], places(home, {})), [])
})
