import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  shell,
  session,
  Menu,
  Notification,
  powerSaveBlocker,
  nativeTheme,
  screen,
  globalShortcut,
} from 'electron'
import { join, basename, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, lstat } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createService, port } from './service.mjs'
import { compute } from './sealed.mjs'
import { projects, github, videoUrl } from './projects.mjs'
import { key } from './catalog.mjs'
import { mac, windows } from './platform.mjs'

const source = 'https://github.com/devartin/ultra'
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0
app.setName('Ultra')
const root = process.env.ULTRA_TEST_ROOT || join(app.getPath('appData'), 'Ultra')
app.setPath('userData', root)
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost')
protocol.registerSchemesAsPrivileged([
  { scheme: 'ultra-run', privileges: { standard: true, secure: true } },
  {
    scheme: 'ultra-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
])
if (!app.requestSingleInstanceLock()) app.quit()
else
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox(
        'Ultra could not open',
        'Ultra needs to read and write its folder:\n' + root + '\n\n' + error.message,
      )
      app.exit(1)
    })
async function settled() {
  if (!mac || !app.isPackaged || process.env.ULTRA_TEST_ROOT || app.isInApplicationsFolder()) return true
  const asked = join(root, 'stay')
  if (existsSync(asked)) return true
  const { response } = await dialog.showMessageBox({
    message: 'Move Ultra to your Applications folder?',
    detail: 'You can then find it with your other apps, and throw away the download.',
    buttons: ['Move to Applications', 'Not now'],
    defaultId: 0,
    cancelId: 1,
  })
  if (response === 0)
    try {
      return !app.moveToApplicationsFolder({ conflictHandler: (kind) => kind === 'exists' })
    } catch (error) {
      dialog.showErrorBox(
        'Ultra could not move itself',
        'Drag it to Applications in Finder.\n\n' + error.message,
      )
    }
  mkdirSync(root, { recursive: true })
  writeFileSync(asked, '')
  return true
}
async function start() {
  if (!(await settled())) return

  const index = join(import.meta.dirname, '../dist/index.html')
  const home = pathToFileURL(index).href
  session.defaultSession.setProxy({ proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' })
  if (!mac) session.defaultSession.setSpellCheckerEnabled(false)
  app.on('web-contents-created', (event, contents) =>
    contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'),
  )
  let win,
    blocker,
    watching = new Set()

  function track(jobs) {
    const busy = jobs.filter((j) => j.status === 'queued' || j.status === 'running')
    if (busy.length && blocker == null) blocker = powerSaveBlocker.start('prevent-app-suspension')
    else if (!busy.length && blocker != null) {
      powerSaveBlocker.stop(blocker)
      blocker = undefined
    }
    if (!busy.length) win.setProgressBar(-1)
    const finished = jobs.filter((j) => watching.has(j.id) && ['done', 'failed'].includes(j.status))
    if (!win.isFocused() && Notification.isSupported())
      for (const j of finished)
        new Notification({
          title:
            j.status === 'failed'
              ? 'Ultra could not finish'
              : j.mode === 'setup'
                ? 'Ready to use'
                : 'Finished',
          body: j.title,
        })
          .on('click', () => win.show())
          .show()
    watching = new Set(busy.map((j) => j.id))
  }
  const service = createService(
    root,
    (jobs, changed) => {
      if (!win || win.isDestroyed()) return
      win.webContents.send('jobs', jobs, changed)
      if (quick && !quick.isDestroyed()) quick.webContents.send('jobs', jobs, changed)

      if (changed) track(jobs)
      else if (jobs[0].progress) win.setProgressBar(jobs[0].progress)
    },
    { compute },
  )
  protocol.handle('ultra-media', async (request) => {
    try {
      const uri = new URL(request.url)
      if (uri.hostname !== 'local') throw new Error('Invalid host')
      const [, id, name] = uri.pathname.split('/')
      const file = await service.output(id, decodeURIComponent(name))
      const response = await net.fetch(pathToFileURL(file).href, { headers: request.headers })
      const headers = new Headers(response.headers)
      headers.set('Access-Control-Allow-Origin', '*')
      if (file.endsWith('.glb')) headers.set('Content-Type', 'model/gltf-binary')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response('Output not found', { status: 404 })
    }
  })
  let quick
  const quickKeys = mac ? 'Alt+Space' : 'Control+Shift+Space'
  function showQuick() {
    if (!quick || quick.isDestroyed()) {
      quick = new BrowserWindow({
        width: 680,
        height: 130,
        frame: false,
        transparent: true,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        show: false,
        title: 'Quick Ask',
        ...(mac ? { type: 'panel' } : {}),
        webPreferences: {
          preload: join(import.meta.dirname, 'preload.cjs'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      })
      quick.setAlwaysOnTop(true, 'floating')
      quick.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      quick.webContents.on('will-navigate', (event) => event.preventDefault())
      quick.on('blur', () => quick.hide())
      quick.loadURL(home + '#quick')
    }
    if (quick.isVisible()) return quick.hide()
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    quick.setPosition(
      Math.round(workArea.x + (workArea.width - 680) / 2),
      Math.round(workArea.y + workArea.height * 0.2),
    )
    quick.show()
    quick.focus()
  }
  function applyQuick() {
    globalShortcut.unregisterAll()
    if (service.settings().quick && !globalShortcut.register(quickKeys, showQuick))
      throw new Error('Another app already uses that shortcut, so Quick Ask is off.')
  }
  const programs = new Map()
  protocol.handle('ultra-run', (request) => {
    const html = programs.get(new URL(request.url).hostname)
    return new Response(html ?? 'Not found', {
      status: html ? 200 : 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'",
      },
    })
  })
  const handlers = {
    ...service.handlers,
    runCode({ html }) {
      const id = randomUUID()
      programs.set(id, String(html).slice(0, 2e6))
      if (programs.size > 24) programs.delete(programs.keys().next().value)
      return 'ultra-run://' + id + '/'
    },
    async settings(data) {
      await service.handlers.settings(data)
      if (typeof data.quick !== 'boolean') return
      try {
        applyQuick()
      } catch (error) {
        await service.handlers.settings({ quick: false })
        throw error
      }
    },
    quickSize({ height }) {
      if (!quick || quick.isDestroyed()) return
      const { workArea } = screen.getDisplayMatching(quick.getBounds())
      quick.setSize(680, Math.max(90, Math.min(Math.round(height) || 90, Math.round(workArea.height * 0.72))))
    },
    quickHide() {
      quick?.hide()
    },
    quickOpen({ page, opts }) {
      quick?.hide()
      if (!win || win.isDestroyed()) return
      win.show()
      win.focus()
      win.webContents.send('navigate', String(page), opts)
    },
    async saveText({ name, text }) {
      const safe =
        String(name)
          .replace(/[^\p{L}\p{N} _-]/gu, '')
          .trim() || 'Conversation'
      const result = await dialog.showSaveDialog(win, {
        defaultPath: join(app.getPath('downloads'), safe + '.md'),
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      })
      if (result.canceled) return false
      writeFileSync(result.filePath, String(text))
      return true
    },
    async saveWorker() {
      const result = await dialog.showSaveDialog(win, {
        defaultPath: join(app.getPath('downloads'), 'ultra4d.py'),
      })
      if (!result.canceled) {
        await copyFile(join(import.meta.dirname, '../worker/ultra4d.py'), result.filePath)
        return true
      }
      return false
    },
    async save({ id, name }) {
      const file = await service.output(id, name)
      const result = await dialog.showSaveDialog(win, { defaultPath: join(app.getPath('downloads'), name) })
      if (!result.canceled) {
        await copyFile(file, result.filePath)
        return true
      }
      return false
    },
    async reveal({ id, name, repo, path, folder }) {
      if (folder) {
        if (!['models', 'outputs'].includes(folder)) throw new Error('Invalid folder')
        const target = join(root, folder)
        await mkdir(target, { recursive: true })
        const err = await shell.openPath(target)
        if (err) throw new Error(err)
      } else if (repo) {
        const f = (await service.hub.list()).find((f) => key(f) === repo + '/' + path)
        if (!f) throw new Error('File was moved or deleted.')
        shell.showItemInFolder(f.absolutePath)
      } else shell.showItemInFolder(await service.output(id, name))
    },
    async importModel() {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: 'Copy a local model to Ultra',
        properties: ['openFile'],
        filters: [{ name: 'Models', extensions: ['gguf', 'safetensors'] }],
      })
      if (canceled) return false
      const file = filePaths[0],
        name = basename(file).replace(/[?|"<>*:\\]/g, '-')
      if (!/\.(gguf|safetensors)$/i.test(file) || name.startsWith('.') || !(await lstat(file)).isFile())
        throw new Error('Choose a local GGUF or Safetensors file.')
      const dir = join(root, 'models', 'Local', 'Imports')
      await mkdir(dir, { recursive: true })
      await copyFile(file, join(dir, name), 1)
      return true
    },
    async read({ url }) {
      const link = new URL(String(url))
      if (link.protocol !== 'https:' && link.protocol !== 'http:') throw new Error('That is not a web page.')
      await shell.openExternal(link.href)
    },
    async update() {
      const response = await fetch('https://api.github.com/repos/devartin/ultra/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) throw new Error('Could not check for updates. Try again later.')
      const latest = String((await response.json()).tag_name).replace(/^v/, '')
      return { latest, newer: newer(latest, app.getVersion()) }
    },
    async link({ project, repo, kind }) {
      if (kind === 'source') return shell.openExternal(source)
      if (kind === 'issues') return shell.openExternal(source + '/issues')
      if (kind === 'release') {
        const file = mac
          ? 'mac.dmg'
          : windows
            ? 'windows.exe'
            : process.env.APPIMAGE
              ? 'linux.AppImage'
              : 'linux.deb'
        return shell.openExternal(source + '/releases/latest/download/Ultra-' + file)
      }

      const p = projects.find((p) => p.id === project)
      if (kind === 'episode') return shell.openExternal(videoUrl)
      if (kind === 'hub' && /^[\w.-]+\/[\w.-]+$/.test(repo))
        return shell.openExternal('https://huggingface.co/' + repo)
      if (kind === 'docs' && p) return shell.openExternal(github(p))
      if (kind === 'local' && p?.path) {
        const number = port(service.settings()[p.extension ? 'comfy' : p.id])
        const url = 'http://127.0.0.1:' + number + p.path
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'error' })
          await response.body?.cancel()
          if (!response.ok) throw new Error()
        } catch {
          throw new Error(
            'No ' +
              p.name +
              ' workspace found on port ' +
              number +
              '. Check setup and the local port in Settings.',
          )
        }

        const child = new BrowserWindow({
          parent: win,
          width: 1240,
          height: 860,
          title: p.name,
          backgroundColor: '#111214',
          webPreferences: {
            partition: 'ultra-local-' + p.id,
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
          },
        })
        const isolated = child.webContents.session
        isolated.setPermissionRequestHandler((wc, permission, allow) => allow(false))
        isolated.setPermissionCheckHandler(() => false)
        const origin = new URL(url).origin
        isolated.webRequest.onBeforeRequest((details, cb) => {
          const target = new URL(details.url)
          cb({
            cancel:
              !['blob:', 'data:', 'about:'].includes(target.protocol) &&
              target.origin.replace(/^ws:/, 'http:') !== origin,
          })
        })
        child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        child.webContents.on('will-navigate', (event, where) => {
          if (new URL(where).origin !== origin) event.preventDefault()
        })
        await child.loadURL(url)
        return true
      }
      if (kind === 'rgb') {
        const choice = await dialog.showOpenDialog(win, {
          title: 'Choose your RGB MoCap app',
          properties: ['openFile'],
          filters: [{ name: 'Mac application', extensions: ['app'] }],
        })
        if (!choice.canceled && extname(choice.filePaths[0]) === '.app') {
          const err = await shell.openPath(choice.filePaths[0])
          if (err) throw new Error(err)
        }
        return
      }
      throw new Error('Unknown link.')
    },
  }
  ipcMain.handle('ultra', async (event, method, data) => {
    if (
      ![win, quick].some((w) => w && !w.isDestroyed() && event.senderFrame === w.webContents.mainFrame) ||
      event.senderFrame?.url.split('#')[0] !== home ||
      !Object.hasOwn(handlers, method)
    )
      throw new Error('Invalid request.')
    return handlers[method](data || {})
  })
  const allowed = (contents, permission, details, sound) => {
    const one = (w) => !!w && !w.isDestroyed() && contents === w.webContents
    if (permission === 'pointerLock') return one(win)
    if (details.isMainFrame === false) return false
    if (permission === 'clipboard-sanitized-write') return one(win) || one(quick)
    return one(win) && (permission === 'fullscreen' || (permission === 'media' && sound))
  }
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) =>
    callback(
      allowed(
        contents,
        permission,
        details,
        (details.mediaTypes || []).every((type) => type === 'audio'),
      ),
    ),
  )
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    allowed(contents, permission, details, details.mediaType === 'audio'),
  )
  const visit = (page, opts) => () => {
    if (!win || win.isDestroyed()) return
    win.show()
    win.webContents.send('navigate', page, opts)
  }
  const visitItem = (label, page, accelerator, opts) => ({ label, accelerator, click: visit(page, opts) })
  const rule = { type: 'separator' }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Ultra',
        submenu: [
          { role: 'about' },
          rule,
          visitItem('Settings…', 'settings', 'CmdOrCtrl+,'),
          rule,
          ...(mac
            ? [{ role: 'services' }, rule, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, rule]
            : []),
          { role: 'quit' },
        ],
      },
      {
        label: 'File',
        submenu: [
          visitItem('New Chat', 'chat', 'CmdOrCtrl+N', { fresh: true }),
          { label: 'Quick Ask', click: () => showQuick() },
          visitItem('Add Models…', 'hub'),
          rule,
          { role: 'close' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          rule,
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Go',
        submenu: [
          visitItem('Home', 'home', 'Shift+CmdOrCtrl+H'),
          rule,
          ...['Chat', 'Image', 'Video', '3D', 'Voice', 'Listen'].map((label, i) =>
            visitItem(label, label.toLowerCase(), 'CmdOrCtrl+' + (i + 1)),
          ),
          rule,
          visitItem('Library', 'library', 'CmdOrCtrl+L'),
          visitItem('Models', 'hub'),
          visitItem('Tools', 'tools'),
          visitItem('Activity', 'queue'),
        ],
      },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          { label: 'Ultra on GitHub', click: () => shell.openExternal(source) },
          { label: 'Report a Problem', click: () => shell.openExternal(source + '/issues') },
        ],
      },
    ]),
  )

  const place = join(root, 'window.json')
  const portrait = () =>
    join(import.meta.dirname, '../dist', nativeTheme.shouldUseDarkColors ? 'icon-dark.png' : 'icon-light.png')
  if (process.platform !== 'darwin')
    nativeTheme.on('updated', () => win && !win.isDestroyed() && win.setIcon(portrait()))
  function bounds() {
    try {
      const last = JSON.parse(readFileSync(place, 'utf8'))
      const area = screen.getDisplayMatching(last).workArea
      const visible =
        last.x < area.x + area.width - 120 &&
        last.x + last.width > area.x + 120 &&
        last.y >= area.y - 5 &&
        last.y < area.y + area.height - 120
      if (visible && last.width >= 885 && last.height >= 650) return last
    } catch {}
    return { width: 1340, height: 880 }
  }
  function open() {
    win = new BrowserWindow({
      ...bounds(),
      minWidth: 885,
      minHeight: 650,
      title: 'Ultra',
      ...(mac
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } }
        : { autoHideMenuBar: true }),
      ...(windows
        ? {
            titleBarStyle: 'hidden',
            titleBarOverlay: { color: '#00000000', symbolColor: '#7d7f82', height: 36 },
          }
        : {}),
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#2b2c2d' : '#dcddde',
      ...(process.platform === 'darwin' ? {} : { icon: portrait() }),
      show: false,
      webPreferences: {
        preload: join(import.meta.dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
      },
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    win.webContents.on('will-frame-navigate', (event) => {
      if (!event.isMainFrame && !event.url.startsWith('ultra-run:')) event.preventDefault()
    })
    win.on('close', () => {
      try {
        writeFileSync(place, JSON.stringify(win.getNormalBounds()))
      } catch {}
    })
    win.once('ready-to-show', () => win.show())
    win.loadURL(home)
  }
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) open()
    else {
      win.restore()
      win.focus()
    }
  })
  app.on('before-quit', () => service.close())
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('window-all-closed', () => app.quit())
  open()
  service.handlers
    .inspect()
    .then(applyQuick)
    .catch(() => {})
  win.on('closed', () => {
    if (quick && !quick.isDestroyed()) quick.destroy()
  })
}
