import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createDocuments, excerpt, find, passages } from '../backend/documents.mjs'
import { compose } from '../backend/native.mjs'
import { createService } from '../backend/service.mjs'
import { eyes } from '../backend/catalog.mjs'

const mac = { skip: process.platform !== 'darwin' }
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-docs-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
const filler = Array.from(
  { length: 60 },
  (_, i) => 'Paragraph ' + i + ' covers routine office matters. '.repeat(6),
)
const long = [
  ...filler.slice(0, 40),
  'The warranty lasts seven years and covers the motor.',
  ...filler.slice(40),
].join('\n\n')

test('search finds the passage that answers, and samples when nothing matches', () => {
  const chunks = passages([long])
  assert.ok(chunks.length > 10 && chunks.every((c) => c.text.length <= 1000))
  const hit = find(chunks, 'How long is the warranty?', 2000)
  assert.ok(hit.some((c) => /seven years/.test(c.text)))
  assert.ok(hit.reduce((n, c) => n + c.text.length, 0) <= 2000)
  const spread = find(chunks, 'zzz', 3000)
  assert.ok(spread.length > 1 && spread.reduce((n, c) => n + c.text.length, 0) <= 3000)
  assert.equal(find(chunks.slice(0, 2), 'anything', 9000).length, 2)
})
test('text, Word and PDF files are read, and only the passages are kept', mac, async (t) => {
  const dir = await folder(t)
  const docs = createDocuments(dir)
  const text = join(dir, 'note.txt')
  await writeFile(text, 'The launch code word is marigold.')
  execFileSync('/usr/bin/textutil', ['-convert', 'docx', text])
  execFileSync('/usr/sbin/cupsfilter', ['-m', 'application/pdf', text], {
    stdio: [
      'ignore',
      await import('node:fs').then((fs) => fs.openSync(join(dir, 'note.pdf'), 'w')),
      'ignore',
    ],
  })
  for (const name of ['note.txt', 'note.docx', 'note.pdf']) {
    const info = await docs.add({ name, data: await readFile(join(dir, name)) })
    const [found] = await docs.search([info.id], 'code word', 500)
    assert.match(found.text, /marigold/, name)
    assert.equal(found.page, name.endsWith('pdf') ? 1 : 0)
  }
  assert.ok((await readdir(join(dir, 'documents'))).every((f) => f.endsWith('.json')))
  await assert.rejects(docs.add({ name: 'x.bin', data: Buffer.from([1, 0, 2]) }), /PDF, Word/)
  await assert.rejects(docs.add({ name: 'blank.txt', data: Buffer.from('  \n ') }), /No text found/)
  await assert.rejects(docs.search(['../../etc/passwd'], 'x', 10), /no longer available|Unknown/)
})
test('a request keeps instructions and the question when history does not fit', () => {
  const messages = Array.from({ length: 10 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'x'.repeat(500),
  }))
  const list = compose({
    messages,
    prompt: 'Why?',
    system: 'Be brief.',
    passages: [{ name: 'a.pdf', page: 2, text: 'Because.' }],
    room: 1500,
  })
  assert.equal(list[0].role, 'system')
  assert.match(list.at(-1).content, /\[1\] a\.pdf, page 2\nBecause\.\n\nQuestion: Why\?$/)
  assert.ok(list.length < 6 && list[1].role === 'user')
  const seen = compose({
    messages: [],
    prompt: 'What is this?',
    images: ['data:image/jpeg;base64,AA'],
    room: 9000,
  })
  assert.deepEqual(
    seen[0].content.map((c) => c.type),
    ['text', 'image_url'],
  )
})
test('a model can see only when its own projector is installed', () => {
  const library = [
    { repo: 'a/v', path: 'v-Q4_K_M.gguf' },
    { repo: 'a/v', path: 'mmproj-v-f16.gguf' },
    { repo: 'b/t', path: 't-Q4_K_M.gguf' },
  ]
  assert.equal(eyes(library, 'a/v/v-Q4_K_M.gguf').path, 'mmproj-v-f16.gguf')
  assert.equal(eyes(library, 'b/t/t-Q4_K_M.gguf'), undefined)
})

test('regenerating keeps the documents, and stale uploads are cleared', async (t) => {
  const dir = await folder(t)
  const service = createService(dir, () => {})
  t.after(() => service.close())
  const doc = await service.handlers.addDocument({ name: 'a.txt', data: Buffer.from('Blue is the answer.') })
  const settle = async () => {
    while (service.queue.work.size) await new Promise((r) => setTimeout(r, 5))
  }
  const ask = { mode: 'chat', preset: 'chat', prompt: 'Which colour?', model: 'none' }
  const first = await service.handlers.generate({ ...ask, documents: [doc] })
  await settle()
  const second = await service.handlers.generate({ ...ask, replace: first })
  await settle()
  assert.deepEqual(
    service.queue.jobs.map((j) => [j.id, j.status]),
    [
      [second, 'failed'],
      [first, 'failed'],
    ],
    'a failed second try never removes the first answer',
  )
  assert.equal(service.queue.jobs[0].documents[0].id, doc.id)
  assert.deepEqual(await readdir(join(dir, 'documents')), [doc.id + '.json'])
  const old = await service.handlers.addDocument({ name: 'b.txt', data: Buffer.from('Unused.') })
  await utimes(join(dir, 'documents', old.id + '.json'), 1, 1)
  await createDocuments(dir).prune(new Set([doc.id]))
  assert.deepEqual(await readdir(join(dir, 'documents')), [doc.id + '.json'])
})

test('a source excerpt shows the sentence that answers the question', () => {
  const text =
    'Parking is on the left. '.repeat(30) + 'The safe opens at nine. ' + 'Lunch is at noon. '.repeat(30)
  const shown = excerpt(text, 'When does the safe open?')
  assert.match(shown, /safe opens at nine/)
  assert.ok(shown.startsWith('…') && shown.endsWith('…') && shown.length <= 430)
  assert.equal(excerpt('Short.', 'x'), 'Short.')
})

function zip(name, text) {
  const file = Buffer.from(name),
    body = Buffer.from(text)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(file.length, 26)
  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt32LE(body.length, 20)
  entry.writeUInt32LE(body.length, 24)
  entry.writeUInt16LE(file.length, 28)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(30 + file.length + body.length, 16)
  return Buffer.concat([local, file, body, entry, file, end])
}
test('the built-in readers handle Word, OpenDocument, web and rich text files', async (t) => {
  const docs = createDocuments(await folder(t), false)
  const samples = {
    'a.docx': zip(
      'word/document.xml',
      '<w:document><w:p><w:r><w:t>Tom &amp; Ann chose </w:t></w:r><w:r><w:t>marigold.</w:t></w:r></w:p></w:document>',
    ),
    'a.odt': zip('content.xml', '<office:text><text:p>Tom &amp; Ann chose marigold.</text:p></office:text>'),
    'a.html': Buffer.from(
      '<head><title>x</title></head><script>bad()</script><p>Tom &#38; Ann chose <b>marigold</b>.</p>',
    ),
    'a.rtf': Buffer.from('{\\rtf1{\\fonttbl{\\f0 Arial;}}\\f0 Tom & Ann chose \\b marigold\\b0 .\\par}'),
  }
  for (const [name, data] of Object.entries(samples)) {
    const info = await docs.add({ name, data })
    const [found] = await docs.search([info.id], 'marigold', 900)
    assert.equal(found.text, 'Tom & Ann chose marigold.', name)
  }
  if (existsSync('dist/pdf.mjs')) {
    const stream = 'BT /F1 14 Tf 60 700 Td (The gate code is marigold.) Tj ET'
    const parts = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    const body = '%PDF-1.4\n' + parts.map((part, i) => i + 1 + ' 0 obj\n' + part + '\nendobj\n').join('')
    const info = await docs.add({
      name: 'a.pdf',
      data: Buffer.from(body + 'trailer << /Size 6 /Root 1 0 R >>\n%%EOF'),
    })
    const [found] = await docs.search([info.id], 'gate code', 900)
    assert.match(found.text, /marigold/)
    assert.equal(found.page, 1)
  }
  await assert.rejects(docs.add({ name: 'old.doc', data: Buffer.from('x') }), /Save this file as/)
  await assert.rejects(docs.add({ name: 'bad.docx', data: Buffer.from('nope') }), /could not be opened/)
})
