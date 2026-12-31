import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { extname, join, parse } from 'node:path'
import { promisify } from 'node:util'
import { mac } from './platform.mjs'
import { readPages, readText } from './readers.mjs'

const run = promisify(execFile)
const limits = { maxBuffer: 80 * 1024 ** 2, timeout: 60_000 }
const pdf = `function run(argv) {
  ObjC.import('PDFKit')
  const file = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]))
  if (file.isNil()) return '{"error":"This PDF could not be opened."}'
  if (file.isLocked) return '{"error":"This PDF is locked. Remove its password first."}'
  const pages = []
  for (let i = 0; i < file.pageCount; i++) pages.push(ObjC.unwrap(file.pageAtIndex(i).string) || '')
  return JSON.stringify({ pages })
}`

async function pagesOf(path, ext, data, native) {
  if (!native) {
    const pages = await readPages(ext, data)
    if (pages) return pages
  } else if (ext === '.pdf') {
    const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', pdf, path], limits)
    const result = JSON.parse(stdout)
    if (result.error) throw new Error(result.error)
    return result.pages
  }
  if (native && ['.docx', '.odt', '.html', '.htm'].includes(ext)) return readPages(ext, data)
  if (native && ['.doc', '.rtf', '.webarchive'].includes(ext)) {
    const args = ['-convert', 'txt', '-stdout', '-noload', '-encoding', 'UTF-8', path]
    return [(await run('/usr/bin/textutil', args, limits)).stdout]
  }
  const text = readText(data)
  if (text.includes('\0')) throw new Error('Ultra can read PDF, Word, web page and plain text files.')
  return [text]
}

export function passages(pages, size = 900) {
  const out = []
  pages.forEach((page, i) => {
    let part = ''
    const flush = () => {
      if (part.trim()) out.push({ page: i + 1, text: part.trim() })
      part = ''
    }
    for (const block of page.replace(/\r/g, '').split(/\n\s*\n/))
      for (const piece of block.length > size
        ? block.match(/[\s\S]{1,700}(?:[.!?]\s|\s|$)|[\s\S]{1,700}/g)
        : [block]) {
        if (part.length + piece.length > size) flush()
        part += (part ? '\n\n' : '') + piece.trim()
      }
    flush()
  })
  return out
}
const plain = new Set(
  'a an and are as at be by do does for from how in is it me my of on or that the this to was what when where which who why with you your about tell'.split(
    ' ',
  ),
)
const terms = (text) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => !plain.has(w))
    .map((w) => (w.length > 3 ? w.replace(/(ies|es|s|ing|ed|e|y)$/, '') : w))

export function find(chunks, question, room) {
  const total = chunks.reduce((n, c) => n + c.text.length, 0)
  if (total <= room) return chunks
  const words = [...new Set(terms(question))]
  const docs = chunks.map((c) => terms(c.text))
  const average = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1
  const weight = new Map(
    words.map((w) => {
      const n = docs.filter((d) => d.includes(w)).length
      return [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]
    }),
  )
  const scored = chunks.map((chunk, i) => {
    let score = 0
    for (const w of words) {
      const count = docs[i].filter((t) => t === w).length
      score += (weight.get(w) * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * docs[i].length) / average))
    }
    return { chunk, i, score }
  })
  const matched = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score)

  const step = Math.max(1, Math.ceil(total / room))
  const order = matched.length ? matched : scored.filter((s) => s.i % step === 0)
  const best = matched[0]?.score || 0
  const picked = []
  let used = 0
  for (const s of order) {
    if (used + s.chunk.text.length > room || s.score < best * 0.2) continue
    picked.push(s)
    used += s.chunk.text.length
  }
  return picked.sort((a, b) => a.i - b.i).map((s) => s.chunk)
}

export function excerpt(text, question, size = 420) {
  if (text.length <= size) return text
  const words = new Set(terms(question))
  const parts = text.match(/[^.!?\n]+[.!?]*\s*/g) || [text]
  const scores = parts.map((p) => new Set(terms(p).filter((w) => words.has(w))).size)
  let from = scores.indexOf(Math.max(...scores)),
    to = from
  const length = () => parts.slice(from, to + 1).join('').length
  while (from > 0 || to < parts.length - 1) {
    const [a, b] = [from, to]
    if (to < parts.length - 1) to++
    if (length() > size) to = b
    if (from > 0) from--
    if (length() > size) from = a
    if (a === from && b === to) break
  }
  const body = parts
    .slice(from, to + 1)
    .join('')
    .trim()
    .slice(0, size)
  return (from ? '… ' : '') + body + (to < parts.length - 1 ? ' …' : '')
}
export function createDocuments(root, native = mac) {
  const folder = join(root, 'documents')
  const file = (id) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Unknown document.')
    return join(folder, id + '.json')
  }
  const read = async (id) => {
    try {
      return JSON.parse(await readFile(file(id), 'utf8'))
    } catch {
      throw new Error('A document in this conversation is no longer available. Remove it or add it again.')
    }
  }
  return {
    async add({ name, data }) {
      if (!data?.byteLength || data.byteLength > 50 * 1024 ** 2)
        throw new Error('Choose a document up to 50 MB.')
      const id = randomUUID(),
        ext = extname(String(name)).toLowerCase(),
        bytes = Buffer.from(data)
      await mkdir(folder, { recursive: true, mode: 0o700 })
      const source = join(folder, id + (/^\.[a-z]{2,10}$/.test(ext) ? ext : '.txt'))
      let pages
      try {
        await writeFile(source, bytes, { mode: 0o600 })
        pages = await pagesOf(source, ext, bytes, native)
      } finally {
        await unlink(source).catch(() => {})
      }
      const chunks = passages(pages)
      if (!chunks.length)
        throw new Error(
          'No text found. If this is a scan, it needs text recognition before Ultra can read it.',
        )
      const info = { id, name: String(name).slice(0, 200), pages: ext === '.pdf' ? pages.length : 0 }
      const whole = pages.join('\n\n')
      const text = /^\.[ct]sv$/.test(ext) ? whole : whole.slice(0, 4e6)
      await writeFile(file(id), JSON.stringify({ ...info, chunks, text }), { mode: 0o600 })
      return info
    },
    async search(ids, question, room) {
      const all = []
      for (const id of ids) {
        const { name, pages, chunks } = await read(id)
        all.push(...chunks.map((c) => ({ text: c.text, name, page: pages ? c.page : 0 })))
      }
      return find(all, question, room)
    },
    async texts(ids) {
      const all = {}
      for (const id of ids) {
        const { name, text, chunks } = await read(id)
        const { ext: ending, name: stem } = parse(name)
        let title = name
        for (let n = 2; title in all; n++) title = stem + ' (' + n + ')' + ending
        all[title] = text ?? chunks.map((c) => c.text).join('\n')
      }
      return all
    },
    remove: (id) => unlink(file(id)).catch(() => {}),
    async prune(used) {
      const day = Date.now() - 864e5
      for (const name of await readdir(folder).catch(() => [])) {
        const id = name.replace(/\.json$/, '')
        if (used.has(id) || !name.endsWith('.json')) continue
        const path = join(folder, name)
        if ((await stat(path)).mtimeMs < day) await unlink(path)
      }
    },
  }
}
