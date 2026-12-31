const bare = (text) => {
  const plain = text.trim()
  return (/^\(.+\)$/.test(plain) ? '-' + plain.slice(1, -1) : plain)
    .replace(/^([-+]?)\s?[£$€¥]\s?/, '$1')
    .replace(/\s?[£$€¥%]$/, '')
    .replace(/^\+/, '')
}
const forms = {
  point: /^-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)?(?:\.\d+)?$/,
  comma: /^-?(?:0|[1-9]\d{0,2}(?:[.\s]\d{3})+|[1-9]\d*)?(?:,\d+)?$/,
}
const leans = {
  point: /\d\.(?:\d{1,2}|\d{4,})$|,\d{3}\.\d|^-?\d{1,3}(?:,\d{3}){2,}$/,
  comma: /\d,(?:\d{1,2}|\d{4,})$|\.\d{3},\d|^-?\d{1,3}(?:\.\d{3}){2,}$/,
}
const toNumber = (text, style) => {
  const plain = bare(text)
  if (!/\d/.test(plain) || plain.replace(/\D/g, '').length > 15 || !forms[style].test(plain)) return undefined
  return Number(style === 'comma' ? plain.replace(/[.\s]/g, '').replace(',', '.') : plain.replaceAll(',', ''))
}
const lean = (values) => {
  const point = values.filter((v) => leans.point.test(v) && forms.point.test(v)).length
  const comma = values.filter((v) => leans.comma.test(v) && forms.comma.test(v)).length
  return point === comma ? undefined : point > comma ? 'point' : 'comma'
}
const numeric = (text) => toNumber(text, 'point') !== undefined || toNumber(text, 'comma') !== undefined
function split(text, mark) {
  const lines = [[]]
  let value = '',
    quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (text[i + 1] === '"') value += text[++i]
      else quoted = false
    } else if (c === '"' && !value.trim()) {
      value = ''
      quoted = true
    } else if (c === mark || c === '\n') {
      lines.at(-1).push(value)
      value = ''
      if (c === '\n') lines.push([])
    } else value += c
  }
  lines.at(-1).push(value)
  return lines.filter((line) => line.some((v) => v.trim()))
}
export function readTable(raw) {
  const text = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const sample = text.slice(0, 20_000)
  const best = [',', '\t', ';', '|']
    .map((mark) => {
      const widths = split(sample, mark)
        .slice(0, 12)
        .map((line) => line.length)
      const wide = Math.max(...widths, 0)
      return { mark, score: wide < 2 ? 0 : widths.filter((n) => n === wide).length * 100 + wide }
    })
    .sort((a, b) => b.score - a.score)[0]
  if (!best.score) return undefined
  const lines = split(text, best.mark)
  const filled = (line) => line.filter((v) => v.trim()).length
  const first = lines.slice(0, 40)
  const tally = Map.groupBy(first, (line) => line.length)
  const usual = [...tally].sort((a, b) => b[1].length - a[1].length || b[0] - a[0])[0][0]
  let top = first.findIndex((line) => line.length >= usual && filled(line) >= Math.max(2, usual * 0.6))
  if (top < 0 || (lines.length < 2 && !text.includes('\n'))) return undefined
  for (; top < Math.min(lines.length - 2, 12); top++) {
    const [line, next, after] = lines.slice(top, top + 3)
    if (next.some(numeric)) break
    const titled = line.some((v) => /\b(?:19|20)\d\d\b/.test(v) || v.trim().split(/\s+/).length > 3)
    const wider = filled(next) > filled(line)
    if (
      !wider &&
      !(titled && filled(next) >= filled(line) && !/\d/.test(next.join('')) && after.some(numeric))
    )
      break
  }
  const seen = new Map()
  const names = lines[top].map((name, i) => {
    const plain = name.trim() || 'column ' + (i + 1)
    const count = (seen.get(plain) || 0) + 1
    seen.set(plain, count)
    return count > 1 ? plain + ' ' + count : plain
  })
  const body = lines.slice(top + 1)
  const kept = names.flatMap((name, i) =>
    lines[top][i].trim() || body.some((row) => row[i]?.trim())
      ? [{ name, i, found: body.map((row) => row[i]?.trim() || '').filter(Boolean) }]
      : [],
  )
  const styles = kept.map(({ found }) => lean(found.slice(0, 2000).map(bare)))
  const common =
    ['point', 'comma'].sort(
      (a, b) => styles.filter((s) => s === b).length - styles.filter((s) => s === a).length,
    )[0] || 'point'
  const usualStyle = styles.some(Boolean) ? common : best.mark === ';' ? 'comma' : 'point'
  const columns = kept.map(({ name, i, found }, n) => {
    const style = styles[n] || usualStyle
    const coded = found.some((v) => /^0\d/.test(v))
    const counted = coded ? 0 : found.filter((v) => toNumber(v, style) !== undefined).length
    return { name, i, style, number: counted > 0 && counted >= found.length * 0.6 }
  })
  return body.map((row) =>
    Object.fromEntries(
      columns.map(({ name, i, style, number }) => {
        const value = row[i]?.trim() || ''
        return [name, number ? (value ? (toNumber(value, style) ?? value) : null) : value]
      }),
    ),
  )
}
const read = new WeakMap()
export function tablesIn(files) {
  if (!read.has(files))
    read.set(
      files,
      Object.fromEntries(
        Object.entries(files)
          .filter(([name]) => /\.(?:csv|tsv)$/i.test(name))
          .map(([name, text]) => [name, readTable(text)])
          .filter(([, rows]) => rows),
      ),
    )
  return read.get(files)
}
export function gathered(tables) {
  const list = Object.entries(tables).filter(([, rows]) => rows.length)
  if (list.length < 2) return list[0]
  const shape = (rows) => JSON.stringify(Object.keys(rows[0]))
  if (list.some(([, rows]) => shape(rows) !== shape(list[0][1]))) return undefined
  return [
    'all ' + list.length + ' files',
    list.flatMap(([file, rows]) => rows.map((row) => ({ ...row, file }))),
  ]
}

const months = 'January February March April May June July August September October November December'.split(
  ' ',
)
const dated = (value) => {
  const text = String(value)
  const iso = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?/.exec(text)
  if (iso) return [iso[1], Number(iso[2])]
  const local = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(text)
  if (!local) return undefined
  const [first, second] = [Number(local[1]), Number(local[2])]
  return [local[3], second > 12 ? first : second]
}
const tidy = (n) => Number(n.toPrecision(12))
export function shapeOf(rows) {
  const columns = Object.keys(rows[0] || {})
  const sample = rows.slice(0, 200)
  const share = (test) => (c) => {
    const filled = sample.filter((r) => r[c] !== '' && r[c] != null)
    return filled.length > 0 && filled.filter((r) => test(r[c])).length > filled.length * 0.6
  }
  const dates = columns.filter(share((v) => !!dated(v)))
  const numbers = columns.filter((c) => !dates.includes(c) && share((v) => typeof v === 'number')(c))
  const labels = columns.filter((c) => !dates.includes(c) && !numbers.includes(c))
  const values = new Map()
  for (const c of labels) {
    const found = new Set(rows.map((r) => String(r[c] ?? '').trim()).filter(Boolean))
    if (found.size <= 60 && found.size < Math.max(rows.length, 4) + 1)
      for (const value of found) if (!values.has(value)) values.set(value, c)
  }
  for (const c of dates) {
    const found = new Set(
      rows
        .map((r) => dated(r[c]))
        .filter(Boolean)
        .map(([y, m]) => months[m - 1] + ' ' + y),
    )
    if (found.size <= 40) for (const value of found) if (!values.has(value)) values.set(value, c)
  }
  return { numbers, labels, dates, values: new Map([...values].slice(0, 90)) }
}
export const choices = {
  hows: ['total', 'average', 'highest', 'lowest', 'count', 'list the rows'],
  every: 'every number column',
  all: 'all rows',
  whole: 'one answer',
  across: 'each number column',
}
export function askTable(rows, { measure, how, only, split: by }) {
  const { numbers, values } = shapeOf(rows)
  if (!choices.hows.includes(how)) how = 'total'
  if (only && only !== choices.all && !values.has(only))
    throw new Error('There is no ' + only + ' in this file.')

  const within = (row, value) => {
    const c = values.get(value)
    const date = dated(row[c])
    return String(row[c]).trim() === value || (!!date && months[date[1] - 1] + ' ' + date[0] === value)
  }
  const kept = !only || only === choices.all ? rows : rows.filter((row) => within(row, only))
  const columns = measure === choices.every || !numbers.includes(measure) ? numbers : [measure]
  const work = (list, names = columns) => {
    if (how === 'count') return list.length
    const found = list.flatMap((row) => names.map((c) => row[c])).filter((v) => typeof v === 'number')
    if (!found.length) return 0
    if (how === 'highest') return found.reduce((a, b) => Math.max(a, b))
    if (how === 'lowest') return found.reduce((a, b) => Math.min(a, b))
    const sum = found.reduce((a, b) => a + b, 0)
    return tidy(how === 'average' ? sum / found.length : sum)
  }
  const about =
    (how === 'count' ? 'Number of rows' : how[0].toUpperCase() + how.slice(1) + ' of ' + columns.join(', ')) +
    (only && only !== choices.all ? ', only ' + only : '')
  if (how === 'list the rows') {
    const shown = kept.slice(0, 40).map((row) => Object.values(row).join(', '))
    return {
      about: kept.length + ' rows' + (only && only !== choices.all ? ' for ' + only : ''),
      value: shown.join('\n'),
    }
  }
  const overall = String(work(kept))
  const each = () =>
    numbers
      .map((c) => [c, work(kept, [c])])
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => name + ': ' + value)
      .join('\n')
  if (!by || by === choices.whole) {
    const several = columns.length > 1 && columns.length <= 40 && how !== 'count'
    return { about, value: overall, more: several ? how + ' of each column, highest first:\n' + each() : '' }
  }
  if (by === choices.across) {
    const extreme = how === 'highest' || how === 'lowest'
    return {
      about: about + ', for each column, highest first',
      value: each(),
      more: extreme
        ? 'Total of each column, highest first:\n' +
          askTable(kept, { measure, how: 'total', split: by }).value
        : 'All together: ' + overall,
    }
  }
  const [, unit, c] = /^(month|year) of (.+)$/.exec(by) || [null, '', by]
  const lists = Map.groupBy(kept, (row) => {
    if (!unit) return String(row[c] ?? '')
    const date = dated(row[c])
    return date ? (unit === 'year' ? date[0] : months[date[1] - 1] + ' ' + date[0]) : 'No date'
  })
  const sorted = [...lists].map(([name, list]) => [name, work(list)]).sort((a, b) => b[1] - a[1])
  return {
    about: about + ', for each ' + by + ', highest first',
    value: sorted
      .slice(0, 40)
      .map(([name, value]) => name + ': ' + value)
      .join('\n'),
    more: 'All together: ' + overall,
  }
}
