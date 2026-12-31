import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { find, passages } from './documents.mjs'
import { readPages, readText } from './readers.mjs'
import { askTable, choices, shapeOf, tablesIn } from './tables.mjs'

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
  [/[\u3040-\u30ff]/, 'ja'],
  [/[\uac00-\ud7af]/, 'ko'],
  [/[\u3400-\u9fff]/, 'zh'],
  [/[\u0400-\u04ff]/, 'ru'],
  [/[\u0600-\u06ff]/, 'ar'],
  [/[\u0590-\u05ff]/, 'he'],
  [/[\u0900-\u097f]/, 'hi'],
  [/[\u0370-\u03ff]/, 'el'],
  [/[\u0e00-\u0e7f]/, 'th'],
]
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
  const words = String(query || '').slice(0, 200)
  if (!words.trim()) throw new Error('Nothing to look up.')
  const language = scripts.find(([script]) => script.test(words))?.[1] || 'en'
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
export async function publicAddress(link) {
  const url = new URL(link)
  if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port)))
    throw new Error('Ultra can only read ordinary web pages.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => [])
  if (!addresses.length) throw new Error('That page could not be found.')
  if (addresses.some(({ address }) => inside(address)))
    throw new Error('Ultra does not open addresses on your own network.')
  return url
}
export const linksIn = (text) => [...new Set(text.match(/https?:\/\/[^\s<>"')\]]+/g) || [])].slice(0, 4)
export async function readPage({ url: link }, { signal, prompt, links }) {
  const wanted = links.find((known) => known === link || known.startsWith(link) || link?.startsWith(known))
  if (!wanted) throw new Error('Ultra only opens links that you typed.')
  let url = await publicAddress(wanted)
  const limit = AbortSignal.any([signal, AbortSignal.timeout(15_000)].filter(Boolean))
  for (let hops = 0; hops < 5; hops++) {
    const response = await fetch(url, { headers: { 'User-Agent': agent }, redirect: 'manual', signal: limit })
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location')
    if (next) {
      url = await publicAddress(new URL(next, url).href)
      continue
    }
    if (!response.ok) throw new Error('That page answered with an error (' + response.status + ').')
    const type = response.headers.get('content-type') || ''
    if (!/text|html|json|xml|pdf/.test(type)) throw new Error('That link is not a page Ultra can read.')
    const parts = []
    let size = 0
    for await (const chunk of response.body) {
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
    const best = find(passages(pages), prompt, 6000)
    return {
      text: best.map((p) => p.text).join('\n\n') || 'The page has no readable text.',
      shown: (title || url.hostname).trim(),
      links: [{ title: (title || url.hostname).trim(), url: url.href }],
    }
  }
  throw new Error('That link redirects too many times.')
}

const asksFact =
  /\?\s*$|^(?:who|what|when|where|which|why|how (?:many|much|old|long|far|tall|big|did|does|do)|is|are|was|were|did|does|tell me about)\b/i
const personal = /\b(?:my|me|mine|i|i'm|we|us|our|you|your)\b/i
const reckons =
  /\d[\d,.]*\s*(?:%|percent|per cent|[+*/×÷^]|-\s*\d|plus|minus|times|divided|multiplied|squared)|\b(?:days?|weeks?|months?|years?|hours?|minutes?)\b.{0,20}\b(?:until|till|between|since|from|left)\b|\b(?:square root|average of|sum of|convert \d|compound interest)\b/i
const counts =
  /\b(?:total|sum|average|mean|median|how many|how much|count|highest|lowest|most|least|biggest|smallest|maximum|minimum|top \d+|per (?:month|week|day|year)|by (?:month|week|category|shop))\b/i
export function firstTool(prompt, kit, files = {}) {
  const words = prompt.trim()
  if (words.length > 700) return undefined
  const data = Object.keys(tablesIn(files)).length > 0
  if (data && kit.ask_table && counts.test(words)) return 'ask_table'
  if (kit.run_code && (reckons.test(words) || (data && counts.test(words)))) return 'run_code'
  if (kit.read_page && linksIn(words).length) return 'read_page'
  const fact =
    words.length > 14 && asksFact.test(words) && !personal.test(words) && !Object.keys(files).length
  return kit.look_up && fact ? 'look_up' : undefined
}

export const asksPicture = (prompt) =>
  /\b(?:and|then|also|plus|with)\b.{0,30}\b(?:draw|paint|illustrate|(?:make|create|generate|add|include|give me|show me)?\s*(?:it|me|us|them)?\s*(?:an?|the|some|one)\s+(?:\w+\s+){0,2}(?:picture|image|drawing|illustration|painting))\b/i.test(
    prompt,
  ) && !/\b(?:this|that|my|the attached) (?:picture|image|drawing|photo)\b/i.test(prompt)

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

export function kitFor({ compute, web, links = [], files = {}, paint }) {
  const kit = {}
  const tables = tablesIn(files)
  const alone = Object.keys(tables).length === 1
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
        const { value, error } = await compute(String(code || ''), { files, tables }, signal)
        if (error) throw new Error(clip(error, 600) + (described.length ? ' ' + described.join(' ') : ''))
        return {
          text:
            'The code finished. Its exact final result is: ' +
            clip(value || 'nothing', 6000) +
            '\nGive this result as it is. Do not calculate anything again.',
          shown: clip(value || 'No result', 1200),
        }
      },
    }
  const [[sheet, rows] = []] = alone ? Object.entries(tables) : []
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
      show: (wanted) => askTable(rows, wanted).about,
      async run(wanted) {
        const { about, value, more } = askTable(rows, wanted)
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
      show: ({ query }) => String(query || ''),
      run: lookUp,
    }
  if (web && links.length)
    kit.read_page = {
      spec: spec('read_page', 'Read the web page at a link the person gave: ' + links.join(' '), {
        url: { type: 'string' },
      }),
      doing: 'Reading the page…',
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
