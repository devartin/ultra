import { BrowserWindow, session } from 'electron'

const program = `(async (code, { files, tables }) => {
  const said = []
  const show = (v) => {
    if (typeof v === 'string') return v
    if (v === undefined || typeof v === 'function') return ''
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)))
    const plain = (k, x) => (typeof x === 'bigint' ? String(x) : x instanceof Map || x instanceof Set ? [...x] : x)
    return JSON.stringify(v, plain, 1) ?? String(v)
  }
  console.log = console.info = console.warn = console.error = (...all) => said.push(all.map(show).join(' '))
    const pick = (name) => { const last = String(name).split('/').at(-1); return tables[last] || files[last] }
  Object.assign(window, { files, tables, require: (name) => /^(node:)?fs/.test(name) ? { readFileSync: (path) => files[String(path).split('/').at(-1)] } : pick(name) })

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
export async function compute(code, files, signal, limit = 8000) {
  const box = await room()
  let timer, stop
  try {
    const late = new Promise((resolve, reject) => {
      timer = setTimeout(() => resolve({ error: 'The code ran for too long and was stopped.' }), limit)
      stop = () => reject(signal.reason)
      signal?.addEventListener('abort', stop, { once: true })
    })
    const work = box.webContents.executeJavaScript(
      program + '(' + JSON.stringify(code) + ', ' + JSON.stringify(files) + ')',
    )
    work.catch(() => {})
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
    if (!box.isDestroyed()) {
      box.webContents.forcefullyCrashRenderer()
      box.destroy()
    }
  }
}
