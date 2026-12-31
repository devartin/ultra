import { inflateRawSync } from 'node:zlib'

const latin =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
const entities = {
  ...Object.fromEntries(latin.split(' ').map((name, i) => [name, String.fromCharCode(160 + i)])),
  ...{ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', euro: '€', trade: '™' },
  ...{ ndash: '–', mdash: '—', hellip: '…', bull: '•', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' },
  ...{ sbquo: '‚', bdquo: '„', lsaquo: '‹', rsaquo: '›', larr: '←', rarr: '→', minus: '−', le: '≤', ge: '≥' },
  ...{
    ne: '≠',
    asymp: '≈',
    infin: '∞',
    check: '✓',
    OElig: 'Œ',
    oelig: 'œ',
    Scaron: 'Š',
    scaron: 'š',
    ensp: ' ',
  },
  ...{ emsp: ' ', thinsp: ' ', zwnj: '', zwj: '' },
}
const decode = (text) =>
  text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, name) => {
    if (name[0] !== '#') return entities[name] ?? entities[name.toLowerCase()] ?? all
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
const tidy = (text) =>
  decode(text.replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export function readText(data, declared) {
  const mark = data.subarray(0, 3).toString('hex')
  if (mark.startsWith('fffe')) return new TextDecoder('utf-16le').decode(data)
  if (mark.startsWith('feff')) return new TextDecoder('utf-16be').decode(data)
  if (declared)
    try {
      return new TextDecoder(declared).decode(data)
    } catch {}
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    if (data.includes(0)) throw new Error('Ultra can read PDF, Word, web page and plain text files.')
    return new TextDecoder('windows-1252').decode(data)
  }
}
const charset = (data) =>
  data.toString('latin1', 0, 2048).match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
export function unzip(data, wanted) {
  if (data.toString('latin1', 0, 2) !== 'PK')
    throw new Error('This document could not be opened. If it has a password, remove it first.')
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (end < 0) throw new Error('This document could not be opened.')
  let at = data.readUInt32LE(end + 16)
  for (let left = data.readUInt16LE(end + 10); left > 0; left--) {
    const [name, extra, comment] = [28, 30, 32].map((n) => data.readUInt16LE(at + n))
    if (data.toString('utf8', at + 46, at + 46 + name) === wanted) {
      const from = data.readUInt32LE(at + 42)
      const start = from + 30 + data.readUInt16LE(from + 26) + data.readUInt16LE(from + 28)
      const body = data.subarray(start, start + data.readUInt32LE(at + 20))
      return data.readUInt16LE(at + 10) === 8 ? inflateRawSync(body, { maxOutputLength: 2 ** 27 }) : body
    }
    at += 46 + name + extra + comment
  }
  throw new Error('This document could not be opened.')
}
const html = (text) =>
  tidy(
    text
      .replace(/<(script|style|head|noscript|svg)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/t[dh]>\s*/gi, '\t')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n\n'),
  )
const rtf = (text) =>
  text
    .replace(/\{\\(?:\*|fonttbl|colortbl|stylesheet|info|pict)(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\\'([\da-f]{2})/gi, (_, hex) => new TextDecoder('windows-1252').decode(Buffer.from(hex, 'hex')))
    .replace(/\\u(-?\d+)\s?\??/g, (_, n) => String.fromCharCode(Number(n) & 0xffff))
    .replace(/\\(par|line|row)\b ?/g, '\n\n')
    .replace(/\\tab\b ?/g, '\t')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/\\([{}\\])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export async function readPages(ext, data) {
  if (ext === '.pdf') return (await import('../dist/pdf.mjs')).pages(data)
  if (ext === '.docx')
    return [
      tidy(
        unzip(data, 'word/document.xml')
          .toString('utf8')
          .replace(/<w:tab\/>/g, '\t')
          .replace(/<w:br[^>]*\/>/g, '\n')
          .replace(/<\/w:p>/g, '\n\n'),
      ),
    ]
  if (ext === '.odt')
    return [
      tidy(
        unzip(data, 'content.xml')
          .toString('utf8')
          .replace(/<text:tab[^>]*\/>/g, '\t')
          .replace(/<text:s\b[^>]*\/>/g, ' ')
          .replace(/<text:line-break\/>/g, '\n')
          .replace(/<\/text:(p|h)>/g, '\n\n'),
      ),
    ]
  if (ext === '.html' || ext === '.htm') return [html(readText(data, charset(data)))]
  if (ext === '.rtf') return [rtf(data.toString('latin1'))]
  if (ext === '.doc' || ext === '.webarchive')
    throw new Error('Save this file as PDF, Word (.docx) or text, then add it again.')
  return null
}
