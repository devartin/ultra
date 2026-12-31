const cell = (text) => {
  const plain = text.trim()
  if (!plain) return ''
  const number = plain.replace(/^[£$€¥]\s?/, '').replace(/^\((.+)\)$/, '-$1')
  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number)) return Number(number.replaceAll(',', ''))
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?%?$/.test(number) && !/%$/.test(number) ? Number(number) : plain
}
export function readTable(text) {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined)
  const mark = [',', '\t', ';', '|'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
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
      lines.at(-1).push(value.replace(/\r$/, ''))
      value = ''
      if (c === '\n') lines.push([])
    } else value += c
  }
  lines.at(-1).push(value.replace(/\r$/, ''))
  const filled = lines.filter((line) => line.some((v) => v.trim()))
  const [head, ...rows] = filled
  if (!rows.length || head.length < 2) return undefined
  const names = head.map((name, i) => name.trim() || 'column ' + (i + 1))
  return rows.map((row) => Object.fromEntries(names.map((name, i) => [name, cell(row[i] ?? '')])))
}
export const tablesIn = (files) =>
  Object.fromEntries(
    Object.entries(files)
      .filter(([name]) => /\.(?:csv|tsv)$/i.test(name))
      .map(([name, text]) => [name, readTable(text)])
      .filter(([, rows]) => rows),
  )
