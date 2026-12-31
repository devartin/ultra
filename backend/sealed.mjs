import { BrowserWindow, session } from 'electron'
import { unlessStopped } from './signals.mjs'

const program = `(async (code, { files, tables }) => {
  const said = []
  const show = (v) => {
    if (typeof v === 'string') return v
    if (v === undefined || typeof v === 'function') return ''
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)))
    const plain = (k, x) => (typeof x === 'bigint' ? String(x) : x instanceof Map || x instanceof Set ? [...x] : x)
    return JSON.stringify(v, plain, 1) ?? String(v)
  }
  console.log = console.info = console.warn = console.error = (...all) => void said.push(all.map(show).join(' '))
    const pick = (name) => { const last = String(name).split('/').at(-1); return tables[last] || files[last] }
  const list = (rows) => (Array.isArray(rows) ? rows : pick(rows) || [])
  const number = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\\d.-]/g, '')) || 0)
  const sum = (rows, column) => list(rows).reduce((n, row) => n + number(column === undefined ? row : row?.[column]), 0)
  const average = (rows, column) => (list(rows).length ? sum(rows, column) / list(rows).length : 0)
  const groupSum = (rows, by, column) => { const all = {}; for (const row of list(rows)) all[row[by]] = (all[row[by]] || 0) + number(row[column]); return all }
    const worth = (row) => Object.values(row || {}).filter((v) => typeof v === 'number')
  const rowTotal = (row) => worth(row).reduce((a, b) => a + b, 0)
  const columnTotals = (rows) => { const all = {}; for (const row of list(rows)) for (const [name, v] of Object.entries(row)) if (typeof v === 'number') all[name] = (all[name] || 0) + v; return all }
  for (const table of Object.values(tables)) for (const name of ['rows', 'data']) Object.defineProperty(table, name, { value: table })
  const only = Object.values(tables).length === 1 ? Object.values(tables)[0] : undefined
  if (only) Object.assign(window, { rows: only, data: only })
  Object.assign(window, { rowTotal, columnTotals, sum, average, groupSum, files, tables, require: (name) => /^(node:)?fs/.test(name) ? { readFileSync: (path) => files[String(path).split('/').at(-1)] } : pick(name) })

  try {
    let value
    try {
      value = await (0, eval)(code)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      value = await new (async () => {}).constructor(code)()
    }
    const last = show(value)
    return { value: [...said, ...(last && last !== said.at(-1) ? [last] : [])].join('\\n').slice(0, 20000) }
  } catch (error) {
    return { error: String(error) }
  }
})`
let ready
async function room() {
  const sealed = session.fromPartition('ultra-sealed')
  ready ??= (async () => {
    await sealed.setProxy({ proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' })
    sealed.webRequest.onBeforeRequest((details, answer) =>
      answer({ cancel: !/^(?:about|data|blob):/.test(details.url) }),
    )
    sealed.setPermissionRequestHandler((contents, permission, answer) => answer(false))
    sealed.setPermissionCheckHandler(() => false)
    sealed.setSpellCheckerEnabled(false)
  })()
  await ready
  const box = new BrowserWindow({
    show: false,
    width: 300,
    height: 200,
    webPreferences: {
      session: sealed,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  box.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  box.webContents.on('will-navigate', (event) => event.preventDefault())
  await box.loadURL('about:blank')
  return box
}
export async function compute(code, data, signal, limit = 8000) {
  const box = await room()
  let timer
  try {
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ error: 'The code ran for too long and was stopped.' }), limit)
    })
    const work = box.webContents.executeJavaScript(
      program + '(' + JSON.stringify(code) + ', ' + JSON.stringify(data) + ')',
    )
    work.catch(() => {})
    return await unlessStopped(signal, Promise.race([work, late]))
  } finally {
    clearTimeout(timer)
    if (!box.isDestroyed()) {
      box.webContents.forcefullyCrashRenderer()
      box.destroy()
    }
  }
}
