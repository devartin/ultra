import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { get as secure } from 'node:https'
import { get as plain } from 'node:http'
import { find, passages } from './documents.mjs'
import { readPages, readText } from './readers.mjs'
import { askTable, choices, gathered, shapeOf, tablesIn } from './tables.mjs'

const agent = 'Ultra/2.2 (https://github.com/devartin/ultra)'
const spec = (name, description, properties) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required: Object.keys(properties) },
  },
})
const clip = (text, most) => (text.length > most ? text.slice(0, most) + '\n… (shortened)' : text)

const scripts = [
  [/[\u3400-\u9fff\u3040-\u30ff]/g, 'zh'],
  [/[\uac00-\ud7af]/g, 'ko'],
  [/[\u0400-\u04ff]/g, 'ru'],
  [/[\u0600-\u06ff]/g, 'ar'],
  [/[\u0590-\u05ff]/g, 'he'],
  [/[\u0900-\u097f]/g, 'hi'],
  [/[\u0370-\u03ff]/g, 'el'],
  [/[\u0e00-\u0e7f]/g, 'th'],
]
export function languageOf(text) {
  const letters = text.match(/\p{L}/gu)?.length || 1
  const found = scripts.find(([script]) => (text.match(script)?.length || 0) > letters / 2)?.[1] || 'en'
  return found === 'zh' && /[\u3040-\u30ff]/.test(text) ? 'ja' : found
}
async function wiki(language, params, signal) {
  const url = new URL('https://' + language + '.wikipedia.org/w/api.php')
  for (const [name, value] of Object.entries({
    action: 'query',
    format: 'json',
    formatversion: 2,
    ...params,
  }))
    url.searchParams.set(name, value)
  const response = await fetch(url, {
    headers: { 'User-Agent': agent },
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)].filter(Boolean)),
  }).catch(() => null)
  signal?.throwIfAborted()
  if (!response?.ok) throw new Error('Wikipedia could not be reached. Check your connection.')
  return (await response.json()).query || {}
}
export async function lookUp({ query }, { signal, prompt }) {
  const words = String(query || prompt || '').slice(0, 200)
  if (!words.trim()) throw new Error('Nothing to look up.')
  const language = languageOf(String(prompt || '') + ' ' + words)
  const { search = [] } = await wiki(language, { list: 'search', srsearch: words, srlimit: 3 }, signal)
  if (!search.length) return { text: 'Nothing was found for ' + words + '.', shown: 'Nothing found' }
  const pages = await Promise.all(
    search.slice(0, 2).map(async ({ title }) => {
      const params = { prop: 'extracts|info', titles: title, explaintext: 1, inprop: 'url', redirects: 1 }
      const [page] = (await wiki(language, params, signal)).pages || []
      return page?.extract ? { title: page.title, url: page.fullurl, text: page.extract } : null
    }),
  )
  const found = pages.filter(Boolean).map((page) => {
    const parts = passages([page.text.replace(/\n=+ ?(.*?) ?=+\n/g, '\n\n$1: ')])
    const best = find(parts.slice(1), words + ' ' + prompt, 1500)
    return { ...page, text: [parts[0]?.text, ...best.map((p) => p.text)].join('\n') }
  })
  return {
    text: found.map((p) => '# ' + p.title + '\n' + clip(p.text, 2600)).join('\n\n'),
    shown: found.map((p) => p.title).join(', '),
    links: found.map(({ title, url }) => ({ title, url })),
  }
}
const inside = (address) =>
  /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(
    address + '.',
  ) || /^(?:::1?$|f[cd]|fe[89ab]|ff|::ffff:|64:ff9b)/i.test(address)
export async function publicAddress(link, find = lookup) {
  const url = new URL(link)
  if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port)))
    throw new Error('Ultra can only read ordinary web pages.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await find(host, { all: true }).catch(() => [])
  if (!addresses.length) throw new Error('That page could not be found.')
  if (addresses.some(({ address }) => inside(address)))
    throw new Error('Ultra does not open addresses on your own network.')
  return { url, addresses }
}
export const visit = ({ url, addresses }, signal) =>
  new Promise((resolve, reject) => {
    const go = url.protocol === 'https:' ? secure : plain
    const options = {
      agent: false,
      signal,
      headers: { 'User-Agent': agent, 'Accept-Encoding': 'identity' },
      lookup: (host, { all }, answer) =>
        all ? answer(null, addresses) : answer(null, addresses[0].address, addresses[0].family),
    }
    go(url, options, resolve).on('error', reject)
  })
const trimmed = (link) => {
  for (;;) {
    const last = link.at(-1)
    const open = { ')': '(', ']': '[' }[last]
    const loose = open && link.split(last).length > link.split(open).length
    if (!loose && !/[.,;:!?'"*_”’]/.test(last)) return link
    link = link.slice(0, -1)
  }
}
export const linksIn = (text) =>
  [...new Set((text.match(/https?:\/\/[^\s<>"]+/g) || []).map(trimmed))].slice(-4)
export async function readPage({ url: link }, { signal, prompt, links, find: search }) {
  const now = linksIn(prompt).filter((known) => links.includes(known))
  const wanted =
    links.find((known) => known === link) ||
    (now.length === 1 && now[0]) ||
    (link && links.findLast((known) => known.startsWith(link) || link.startsWith(known)))
  if (!wanted) throw new Error('Ultra only opens links that you typed.')
  let place = await publicAddress(wanted, search)
  const limit = AbortSignal.any([signal, AbortSignal.timeout(15_000)].filter(Boolean))
  for (let hops = 0; hops < 5; hops++) {
    const response = await visit(place, limit).catch((error) => {
      signal?.throwIfAborted()
      throw new Error('That page could not be opened.', { cause: error })
    })
    const status = response.statusCode
    const next = status >= 300 && status < 400 && response.headers.location
    if (next) {
      response.destroy()
      place = await publicAddress(new URL(next, place.url).href, search)
      continue
    }
    const type = response.headers['content-type'] || ''
    if (status !== 200 || !/text|html|json|xml|pdf/.test(type)) {
      response.destroy()
      throw new Error(
        status === 200
          ? 'That link is not a page Ultra can read.'
          : 'That page answered with an error (' + status + ').',
      )
    }
    const parts = []
    let size = 0
    for await (const chunk of response) {
      size += chunk.length
      if (size > 8e6) break
      parts.push(chunk)
    }
    const data = Buffer.concat(parts)
    const pages = /pdf/.test(type)
      ? await readPages('.pdf', data)
      : /html/.test(type)
        ? await readPages('.html', data)
        : [readText(data)]
    const title = data.toString('utf8', 0, 60_000).match(/<title[^>]*>([^<]{1,200})/i)?.[1]
    const shown = (title || place.url.hostname).trim()
    const question = prompt.replaceAll(wanted, ' ')
    const best = find(passages(pages), question.trim() || shown, 6000)
    return {
      text: best.map((p) => p.text).join('\n\n') || 'The page has no readable text.',
      shown,
      links: [{ title: shown, url: place.url.href }],
    }
  }
  throw new Error('That link redirects too many times.')
}

const polite = /^(?:(?:please|ok(?:ay)?|hey|hi|so|now|and|can you|could you|would you|will you),?\s+)+/i
const composing =
  /^(?:write|rewrite|reword|rephrase|explain|name|improve|draft|edit|proofread|translate|summari[sz]e|describe|suggest|brainstorm|compose|design|fix|correct|make up|invent|imagine|pretend|act as)\b/i
const asksFact =
  /\?\s*$|^(?:who|what|when|where|which|why|how (?:many|much|old|long|far|tall|big|did|does)|is|are|was|were|did|does|tell me about)\b/i
const personal = /\b(?:my|me|mine|i|i'm|i’m|we|us|our|you|your)\b/i
const vague =
  /\b(?:today|tonight|tomorrow|yesterday|now|weather|good|better|best|nice|ideas?|tips?|should|could|recommend|suggest|rhymes?|synonyms?|spell|translate|in (?:french|spanish|german|italian|english|japanese|chinese))\b/i
const pointing =
  /\b(?:this|that|these|those|it|its|it's|one|ones|them|they|he|she|his|her|above|previous|other)\b/i
const naming = /(?<=[\p{L}\p{N},]\s)\p{Lu}[\p{L}\p{N}]+/u
const sums = [
  /^[\s\d.,+\-*/×÷x^()=%£$€]*\d\s*[+\-*/×÷x^]\s*\d[\s\d.,+\-*/×÷x^()=%£$€]*\??$/i,
  /^(?:what(?:'s|’s| is| are| do| does)?|calculate|compute|work out|how much is|solve|evaluate|multiply|divide|add|subtract)\b.*\d\s*(?:[+*/×÷^x]|\s[-–]\s)\s*\d/i,
  /\d\s*(?:plus|minus|times|divided by|multiplied by|to the power of|squared|cubed)\b/i,
  /\d\s*(?:%|percent|per cent)\s+(?:of|off|on|from|more than|less than|tip|discount|interest|vat|tax)\b.*\d|\d.*\b(?:plus|add|minus|less|take off|with|at|by)\s+(?:a\s+)?\d[\d.]*\s*(?:%|percent|per cent)/i,
  /\bhow (?:many|long|much)\b.*\b(?:days?|weeks?|months?|years?|hours?|minutes?)\b.{0,24}\b(?:until|till|between|since|from|left|before)\b/i,
  /\b(?:square root|cube root|compound interest|factorial)\b.*\d|\b(?:average|mean|sum|product|total) of\b.*\d.*\d|\bconvert\s+[£$€]?\d/i,
]
const amounts = (text) =>
  (text.match(/[£$€]?\d[\d,]*(?:\.\d+)?/g) || []).filter((n) => !/^(?:1[0-9]|20)\d\d$/.test(n)).length
const problem =
  /\bhow (?:much|many|long)\b|\bwhat(?:'s|’s| is) the (?:total|average|cost|difference|sum|price)\b|\bin total\b|\baltogether\b/i
export const isSum = (words) =>
  !composing.test(words) &&
  (sums.some((rule) => rule.test(words)) || (amounts(words) > 1 && problem.test(words)))
const counts =
  /\b(?:total|totals|sum|add(?:ed)?(?: it| them| all| everything)? up|average|mean|median|how many|how much|count|number of|highest|lowest|most|least|biggest|largest|smallest|cheapest|maximum|minimum|max|min|top \d+|spen[dt]|spending|cost|per (?:\w+)|(?:by|each|every) (?:month|week|day|year|category|shop|store|person|name|type|group|country|city|product|customer|department))\b/i
const wanting =
  /\?|^(?:what|which|how|who|when|where|add|sum|count|total|find|show|list|give|get|calculate|compute|work out|compare|tell|rank|sort)\b/i
export function firstTool(prompt, kit, files = {}) {
  const words = prompt.trim().replace(polite, '')
  if (words.length > 700) return undefined
  if (kit.count_days) return 'count_days'

  const data = Object.keys(tablesIn(files)).length > 0
  if (data && !composing.test(words) && wanting.test(words) && counts.test(words)) {
    if (kit.ask_table) return 'ask_table'
    if (kit.run_code) return 'run_code'
  }
  if (kit.read_page && linksIn(words).length) return 'read_page'
  const sum = isSum(words)
  if (kit.run_code && sum) return 'run_code'
  const fact =
    words.length > 14 &&
    !sum &&
    asksFact.test(words) &&
    !personal.test(words) &&
    !vague.test(words) &&
    !(pointing.test(words) && !naming.test(words)) &&
    !composing.test(words) &&
    !Object.keys(files).length
  return kit.look_up && fact ? 'look_up' : undefined
}

const canvas = '(?:picture|image|drawing|illustration|painting|sketch|artwork|portrait)s?'
const some = '(?:an?|the|some|one|two|three)\\s+(?:[\\w-]+\\s+){0,3}'
const wish = new RegExp(
  '(?:\\b(?:and|then|also|plus)|[.!?;,])\\s+(?:(?:please|then|also|now|afterwards|finally|can you|could you)\\s+)*' +
    '(?:(?:draw|sketch|illustrate|paint)\\s+(?:it|him|her|them|' +
    some +
    canvas +
    ')\\b|(?:draw|sketch|illustrate)\\s+(?:the|an?)\\s+(?!(?:\\w+\\s+)?(?:conclusions?|line|lines|attention|money|cash|blood|parallels?|comparisons?|inferences?|lots?|distinctions?|diagrams?|graphs?|charts?|plans?|maps?|tables?|circle|breath|bath|salary|crowd|card|cards)\\b)|(?:make|create|generate|add|include|show me|give me|do)\\s+(?:(?:it|me|us)\\s+)?' +
    some +
    canvas +
    '\\b)|\\bwith\\s+' +
    some +
    canvas +
    '\\b',
  'i',
)
const telling =
  /\b(?:write|tell|explain|story|stories|poem|describe|make up|invent|imagine|compose|limerick|tale|fable|haiku|letter|recipe|script|article|post|about)\b/i
const otherwise =
  /\b(?:html|css|code|website|web ?page|button|function|javascript|python|svg|slides?|powerpoint|word document|how (?:do|can|to|does|should)|upload|insert|attach|file|app)\b|\b(?:this|that|my|the attached) (?:picture|image|drawing|photo)\b/i
export const asksPicture = (prompt) => telling.test(prompt) && wish.test(prompt) && !otherwise.test(prompt)

function describeTable(name, rows, alone) {
  const place = alone ? 'rows' : 'tables[' + JSON.stringify(name) + ']'
  if (!rows.length) return place + ' is an empty list. The file has headings but no data.'
  const columns = Object.keys(rows[0])
  const sample = rows.slice(0, 60)
  const numeric = columns.filter(
    (c) => sample.filter((r) => typeof r[c] === 'number').length > sample.length / 2,
  )
  const label = columns.find((c) => !numeric.includes(c) && rows[0][c] !== '')
  const quote = JSON.stringify
  const lines = [
    place +
      ' holds the ' +
      rows.length +
      ' rows of ' +
      name +
      ' and is already loaded. The first row is ' +
      clip(quote(rows[0]), 700) +
      '.',
  ]
  if (numeric.length) {
    const pick = label ? '.filter(r => r[' + quote(label) + '] === ' + quote(rows[0][label]) + ')' : ''
    lines.push('Total of a column: sum(' + place + ', ' + quote(numeric[0]) + ').')
    if (pick) lines.push('Only some rows: sum(' + place + pick + ', ' + quote(numeric[0]) + ').')
    if (label)
      lines.push('Totals by group: groupSum(' + place + ', ' + quote(label) + ', ' + quote(numeric[0]) + ').')
    if (numeric.length > 1) {
      lines.push('Total of every column: columnTotals(' + place + ').')
      if (label)
        lines.push(
          'Total across one row: rowTotal(' +
            place +
            '.find(r => r[' +
            quote(label) +
            '] === ' +
            quote(rows[0][label]) +
            ')).',
        )
    }
    lines.push('average(' + place + ', ' + quote(numeric[0]) + ') gives the average.')
  }
  return lines.join(' ')
}

const span =
  /\bhow (?:many|long|much)\b.*\b(?:days?|weeks?|months?|years?)\b.{0,24}\b(?:until|till|to|between|since|from|left|before|after|ago)\b|\bhow long (?:until|till|is it until|ago|has it been since)\b|\b(?:days?|weeks?) (?:until|till|since|between)\b/i
const named = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'
const dateLike = new RegExp(
  '\\b\\d{4}-\\d\\d?-\\d\\d?\\b|\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? ' +
    named +
    '\\b|\\b' +
    named +
    ' \\d{1,2}(?:st|nd|rd|th)?\\b|\\b(?:christmas|new year|halloween|valentine)',
  'i',
)
const every = new RegExp(dateLike.source, 'gi')
export const asksDays = (prompt) => span.test(prompt) && dateLike.test(prompt)
const feasts = [
  [/\bchristmas eve\b/i, 12, 24],
  [/\bchristmas\b/i, 12, 25],
  [/\bnew year(?:'s|’s|s)? eve\b/i, 12, 31],
  [/\bnew year/i, 1, 1],
  [/\bhalloween\b/i, 10, 31],
  [/\bvalentine/i, 2, 14],
]
export function endsOf(prompt, given, now = new Date()) {
  if ((prompt.match(every) || []).length !== 1) return given
  const back = /\b(?:since|ago|from)\b/i.test(prompt) && !/\b(?:until|till|left|to)\b/i.test(prompt)
  const feast = feasts.find(([name]) => name.test(prompt))
  let there =
    [given.to, given.from].find((v) => /^\d{4}-/.test(v || '') && (v === given.to) !== back) ||
    given.to ||
    given.from
  if (feast) {
    const [, month, day] = feast
    const passed = now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() > day)
    const year =
      Number(/\b(?:19|20)\d\d\b/.exec(prompt)?.[0]) ||
      now.getFullYear() + (back ? (passed ? 0 : -1) : passed ? 1 : 0)
    there = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
  }
  return back ? { from: there, to: 'today' } : { from: 'today', to: there }
}

const dayOf = (text, now) => {
  const plain = String(text || '').trim()
  if (/^(?:today|now)$/i.test(plain)) return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const [, y, m, d] = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(plain) || []
  const date = Date.UTC(y, m - 1, d)
  if (!y || new Date(date).getUTCDate() !== Number(d))
    throw new Error('Write both dates like 2026-12-25, or use the word today.')
  return date
}
export function daysApart({ from, to }, now = new Date()) {
  const [a, b] = [dayOf(from, now), dayOf(to, now)]
  const days = Math.round((b - a) / 864e5)
  const long = (v) =>
    new Date(v).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  const count = (n, name) => n + ' ' + name + (n === 1 ? '' : 's')
  const [weeks, rest] = [Math.floor(Math.abs(days) / 7), Math.abs(days) % 7]
  return {
    about: 'From ' + long(a) + ' to ' + long(b),
    value: count(Math.abs(days), 'day'),
    more: weeks ? count(weeks, 'week') + (rest ? ' and ' + count(rest, 'day') : '') : '',
    past: days < 0,
  }
}
const everyday =
  /^(?:may|march|will|all|any|no|none|yes|other|others|total|new|general|how|what|much|is|in|on)$/
const spoken = (prompt, names) => {
  const words = ' ' + prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' '
  const found = names.filter((name) => {
    const plain = name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
    if (everyday.test(plain)) return prompt.lastIndexOf(name) > 0
    return plain.length > 1 && (words.includes(' ' + plain + ' ') || words.includes(' ' + plain + 's '))
  })
  return found.filter(
    (name) => !found.some((other) => other !== name && other.toLowerCase().includes(name.toLowerCase())),
  )
}
export function wantedFrom(prompt, { numbers, values }, given) {
  const wanted = {
    measure: choices.every,
    how: 'total',
    only: choices.all,
    split: choices.whole,
    ...given,
  }
  const named = spoken(prompt, [...values.keys()])
  const columns = spoken(prompt, numbers)
  if (named.length === 1) wanted.only = named[0]
  else if (named.length > 1 && !named.includes(wanted.only)) {
    wanted.only = choices.all
    wanted.split = values.get(named[0])
  }
  if (columns.length === 1) wanted.measure = columns[0]
  if (/\b(?:average|mean)\b/i.test(prompt)) wanted.how = 'average'
  else if (
    /\b(?:total|altogether|add(?:ed)? up|sum)\b/i.test(prompt) &&
    !['total', 'count'].includes(wanted.how)
  )
    wanted.how = 'total'
  return wanted
}
const exact = ['run_code', 'ask_table', 'count_days']
export function withResult(text, steps) {
  const step = steps.findLast((s) => exact.includes(s.tool) && s.state === 'done')
  const shown = String(step?.output || '').trim()
  if (!/^-?\d+(?:\.\d+)?(?: days?)?$/.test(shown)) return text
  const result = Math.abs(parseFloat(shown))
  const said = (text.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => Number(n.replaceAll(',', '')))
  const near = (n) => Math.abs(n - result) <= Math.max(result * 0.006, 0.006)
  const weeks = step.tool === 'count_days' && said.some((n) => Math.floor(result / 7) === n)
  return said.some(near) || weeks ? text : text.trimEnd() + '\n\n**Exact result: ' + shown + '**'
}
export function kitFor({ compute, web, links = [], files = {}, paint, prompt = '' }) {
  const kit = {}
  if (asksDays(prompt))
    kit.count_days = {
      spec: spec('count_days', 'Count the days between two dates exactly.', {
        from: { type: 'string', description: 'The first date like 2026-01-31, or today' },
        to: { type: 'string', description: 'The second date like 2026-12-25, or today' },
      }),
      doing: 'Counting the days…',
      show: (given) => [endsOf(prompt, given)].map(({ from, to }) => from + ' to ' + to)[0],
      async run(given) {
        const { about, value, more, past } = daysApart(endsOf(prompt, given))
        return {
          text:
            about +
            ' is exactly ' +
            value +
            (more ? ', which is ' + more : '') +
            (past ? '. The second date is earlier than the first' : '') +
            '. Answer with this. Do not calculate anything again.',
          shown: value,
          title: about,
        }
      },
    }
  const tables = tablesIn(files)
  const alone = Object.keys(tables).length === 1
  const written = Object.fromEntries(
    Object.entries(files).filter(([name, text]) => !tables[name] || text.length < 1e6),
  )
  const carried = { files: written, tables }

  const described = Object.keys(files).map((name) =>
    tables[name]
      ? describeTable(name, tables[name], alone)
      : 'files[' + JSON.stringify(name) + '] is the full text of that file.',
  )
  if (compute)
    kit.run_code = {
      spec: spec(
        'run_code',
        'Run plain JavaScript to get an exact answer. Use it for every calculation, percentage, date, count, sort or conversion instead of working it out yourself. The value of the last line is the result.' +
          (described.length ? ' Never import, require or retype any data. ' + described.join(' ') : ''),
        { code: { type: 'string', description: 'JavaScript code' } },
      ),
      doing: 'Working it out…',
      show: ({ code }) => String(code || '').trim(),
      async run({ code }, { signal }) {
        const { value, error } = await compute(String(code || ''), carried, signal)
        if (error) throw new Error(clip(error, 600) + (described.length ? ' ' + described.join(' ') : ''))
        if (!value?.trim())
          throw new Error('The code gave no result. Put the answer on the last line by itself.')
        return {
          text:
            'The code finished. Its exact final result is: ' +
            clip(value, 6000) +
            '\nGive this result as it is. Do not calculate anything again.',
          shown: clip(value, 1200),
        }
      },
    }
  const [sheet, rows] = gathered(tables) || []

  const shape = rows?.length ? shapeOf(rows) : undefined
  if (shape?.numbers.length)
    kit.ask_table = {
      spec: {
        type: 'function',
        function: {
          name: 'ask_table',
          description:
            'Work something out from the ' +
            rows.length +
            ' rows of ' +
            sheet +
            '. Columns: ' +
            Object.keys(rows[0]).join(', ') +
            '.',
          parameters: {
            type: 'object',
            properties: {
              only: {
                enum: [choices.all, ...shape.values.keys()],
                description: 'Use one name if the question is about it, otherwise ' + choices.all,
              },
              measure: { enum: [...shape.numbers, ...(shape.numbers.length > 1 ? [choices.every] : [])] },
              how: { enum: choices.hows },
              split: {
                enum: [
                  choices.whole,
                  ...shape.labels,
                  ...shape.dates.flatMap((c) => ['month of ' + c, 'year of ' + c]),
                  ...(shape.numbers.length > 1 ? [choices.across] : []),
                ],
                description: 'Split when the question asks which one, or for each',
              },
            },
            required: ['only', 'measure', 'how', 'split'],
          },
        },
      },
      doing: 'Working it out…',
      show: (wanted) => askTable(rows, wantedFrom(prompt, shape, wanted)).about,
      async run(wanted) {
        const { about, value, more } = askTable(rows, wantedFrom(prompt, shape, wanted))
        return {
          text:
            'Exact result from ' +
            sheet +
            '. ' +
            about +
            ':\n' +
            value +
            (more ? '\n' + more : '') +
            '\nAnswer with this result. Do not calculate anything again.',
          shown: value,
        }
      },
    }
  if (web)
    kit.look_up = {
      spec: spec(
        'look_up',
        'Search Wikipedia. Always use it before answering a question about a real person, place, event, date, work, animal, science or history, because your memory of facts can be wrong.',
        { query: { type: 'string', description: 'A short search, such as a name or topic' } },
      ),
      doing: 'Looking it up…',
      fallback: { query: prompt.slice(0, 200) },

      show: ({ query }) => String(query || ''),
      run: lookUp,
    }
  if (web && links.length)
    kit.read_page = {
      spec: spec('read_page', 'Read the web page at a link the person gave: ' + links.join(' '), {
        url: { type: 'string' },
      }),
      doing: 'Reading the page…',
      fallback: { url: links.at(-1) },

      show: ({ url }) => String(url || ''),
      run: readPage,
    }
  if (paint)
    kit.make_picture = {
      spec: spec(
        'make_picture',
        'Make a picture and show it to the person. Use it only when they ask for a picture, drawing or illustration.',
        {
          description: {
            type: 'string',
            description: 'One detailed sentence naming the subject, setting, light and style',
          },
        },
      ),
      doing: 'Setting up a picture…',
      show: ({ description }) => String(description || ''),
      async run({ description }) {
        const words = String(description || '').trim()
        if (words.length < 3) throw new Error('Describe the picture.')
        paint(words.slice(0, 1200))
        return {
          text: 'The picture is being made and will appear below your answer. Finish your answer without describing the picture or adding a link to it.',
          shown: 'On its way',
        }
      },
    }
  return kit
}
