import { rendererLicenses } from './notices.mjs'
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'

if (process.platform !== 'darwin' || process.arch !== 'arm64')
  throw new Error('Build Ultra on Apple Silicon.')
const root = resolve(import.meta.dirname, '..')
const release = join(root, 'release')
const electron = join(root, 'node_modules/electron/dist')
const read = (file) => readFileSync(file, 'utf8')
const pkg = JSON.parse(read(join(root, 'package.json')))
const name = 'Ultra'
const identifier = 'local.ultra.studio'
const version = pkg.version
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a numeric major.minor.patch version.')
const stem = name + '-mac'
const run = (file, ...args) => execFileSync(file, args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim()
const node = (script) => execFileSync(process.execPath, [script], { cwd: root, stdio: 'inherit' })
if (!existsSync(join(electron, 'Electron.app'))) node('node_modules/electron/install.js')
if (read(join(electron, 'version')).trim() !== pkg.devDependencies.electron) {
  throw new Error('Electron version mismatch. Reinstall the locked dependencies with npm ci.')
}
node('scripts/icon.mjs')
const adaptive = join(root, 'output/adaptive/Assets.car')
if (!existsSync(adaptive) && process.env.CI) throw new Error('The dark icon was not built. Xcode is missing.')
for (const file of [
  'dist/index.html',
  pkg.main,
  'backend/preload.cjs',
  'backend/mesh/reconstruct.py',
  'backend/mesh/cutout.py',
  'backend/listen/listen.py',
  'backend/listen/requirements.txt',
  'backend/mesh/requirements.txt',
  'backend/comfy-requirements.txt',
  'backend/zonos/bin/zonos3-cli',
  'backend/zonos/bin/NOTICES.txt',
  'vendor/llama/llama-server',
  'vendor/llama/LICENSE',
  'vendor/sd/sd-cli',

  'vendor/sd/LICENSE',
  'vendor/uv/uv',
  'vendor/uv/LICENSE-MIT',
]) {
  if (!existsSync(join(root, file))) throw new Error('Missing ' + file + '. See docs/BUILD.md.')
}

const later = (a, b) => (a.localeCompare(b, undefined, { numeric: true }) > 0 ? a : b)
const natives = ['vendor/llama', 'vendor/sd', 'vendor/uv', 'backend/zonos/bin'].flatMap((folder) =>
  readdirSync(join(root, folder))
    .filter((file) => !/\.txt$|^LICENSE|^\./.test(file))
    .map((file) => join(root, folder, file)),
)
const oldest = natives.reduce((floor, file) => {
  const found = /minos (\d+\.\d+)/.exec(run('otool', '-arch', 'arm64', '-l', file))?.[1]
  return found ? later(floor, found) : floor
}, '14.0')
if (oldest !== '14.0') {
  if (process.env.CI) throw new Error('An engine needs macOS ' + oldest + '. Run node scripts/sd.mjs first.')
  console.log('This build needs macOS ' + oldest + '. Run node scripts/sd.mjs to support macOS 14.')
}

function brand(bundle, executable, id, main = false) {
  const plist = join(bundle, 'Contents/Info.plist')
  const values = JSON.parse(run('plutil', '-convert', 'json', '-o', '-', plist))
  const fields = {
    CFBundleDisplayName: executable,
    CFBundleName: executable,
    CFBundleIdentifier: id,
    CFBundleExecutable: executable,
    CFBundleVersion: version,
    CFBundleShortVersionString: version,
  }
  if (main) {
    Object.assign(fields, {
      CFBundleIconFile: 'Ultra.icns',
      ...(existsSync(adaptive) ? { CFBundleIconName: 'Ultra' } : {}),
      LSMinimumSystemVersion: oldest,
      NSMicrophoneUsageDescription:
        'Ultra listens when you dictate, record or talk. Sound stays on this Mac.',
      LSApplicationCategoryType: 'public.app-category.productivity',
    })
    if (values.ElectronAsarIntegrity) run('plutil', '-remove', 'ElectronAsarIntegrity', plist)
  }
  for (const [key, value] of Object.entries(fields)) {
    run('plutil', key in values ? '-replace' : '-insert', key, '-string', value, plist)
  }
  const bin = join(bundle, 'Contents/MacOS')
  renameSync(join(bin, values.CFBundleExecutable || values.CFBundleName), join(bin, executable))
}

function sign(file) {
  run('codesign', '--force', '--sign', '-', '--timestamp=none', file)
  run('codesign', '--verify', '--strict', file)
}

function copyNative(source, target, allow) {
  mkdirSync(target, { recursive: true })
  for (const file of readdirSync(source).filter(allow)) {
    const from = join(source, file)
    const to = join(target, file)
    if (lstatSync(from).isSymbolicLink()) {
      const link = readlinkSync(from)
      if (basename(link) !== link || !allow(link) || !existsSync(from))
        throw new Error('Invalid link ' + file)
      symlinkSync(link, to)
    } else if (file.startsWith('LICENSE') || file.endsWith('.txt')) {
      copyFileSync(from, to)
    } else {
      const archs = run('lipo', '-archs', from).split(/\s+/)
      if (!archs.includes('arm64')) throw new Error('Expected an arm64 binary at ' + from)
      if (archs.length > 1) run('lipo', from, '-thin', 'arm64', '-output', to)
      else copyFileSync(from, to)
      chmodSync(to, 0o755)
      sign(to)
    }
  }
}

async function assemble(app) {
  const contents = join(app, 'Contents')
  const resources = join(contents, 'Resources')
  const payload = join(resources, 'app')
  const frameworks = join(contents, 'Frameworks')
  run('ditto', join(electron, 'Electron.app'), app)
  brand(app, name, identifier, true)
  unlinkSync(join(resources, 'default_app.asar'))
  unlinkSync(join(resources, 'electron.icns'))
  copyFileSync(join(root, 'output/Ultra.icns'), join(resources, 'Ultra.icns'))
  if (existsSync(adaptive)) copyFileSync(adaptive, join(resources, 'Assets.car'))
  copyFileSync(join(root, 'LICENSE'), join(resources, 'LICENSE.txt'))
  copyFileSync(join(electron, 'LICENSE'), join(resources, 'LICENSE.electron.txt'))
  const engine = join(frameworks, 'Electron Framework.framework/Versions/A/Resources')
  for (const folder of [resources, engine])
    for (const entry of readdirSync(folder))
      if (entry.endsWith('.lproj') && !/^en(_GB)?\.lproj$/.test(entry))
        rmSync(join(folder, entry), { recursive: true })
  await flipFuses(app, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  })
  copyFileSync(join(electron, 'LICENSES.chromium.html'), join(resources, 'LICENSES.chromium.html'))
  writeFileSync(join(resources, 'LICENSES.renderer.txt'), rendererLicenses())

  mkdirSync(join(payload, 'backend'), { recursive: true })
  copyFileSync(join(root, 'package.json'), join(payload, 'package.json'))
  cpSync(join(root, 'dist'), join(payload, 'dist'), {
    recursive: true,
    filter: (file) => !basename(file).startsWith('.') && !/(\.map|pdf\.mjs)$/.test(file),
  })
  for (const folder of ['backend', 'backend/mesh', 'backend/listen', 'worker']) {
    mkdirSync(join(payload, folder), { recursive: true })
    for (const file of readdirSync(join(root, folder))) {
      if (/^[\w-]+\.(mjs|cjs|py|json|txt|in)$/.test(file)) {
        copyFileSync(join(root, folder, file), join(payload, folder, file))
      }
    }
  }
  const native = (folder, allow) => copyNative(join(root, folder), join(payload, folder), allow)
  native('backend/zonos/bin', (f) => ['zonos3-cli', 'NOTICES.txt'].includes(f))
  native('vendor/llama', (f) => f === 'llama-server' || f.endsWith('.dylib') || f.startsWith('LICENSE'))
  native(
    'vendor/sd',
    (f) => ['sd-cli', 'libstable-diffusion.dylib', 'LICENSE'].includes(f) || f.endsWith('.txt'),
  )
  native('vendor/uv', (f) => ['uv', 'LICENSE-MIT'].includes(f))

  for (const entry of readdirSync(frameworks)) {
    const folder = join(frameworks, entry)
    if (entry.endsWith('.framework')) {
      for (const file of readdirSync(folder, { recursive: true })) {
        if (
          /^Versions\/A\/(Libraries|Helpers|Resources)\/(.*\.dylib|ShipIt|chrome_crashpad_handler|app_shim_loader)$/.test(
            file,
          )
        ) {
          sign(join(folder, file))
        }
      }
      sign(folder)
    } else if (entry.endsWith('.app')) {
      const helper = basename(entry, '.app').replace(/^Electron/, name)
      const renamed = join(frameworks, helper + '.app')
      const role = entry.match(/\((\w+)\)/)?.[1].toLowerCase()
      renameSync(folder, renamed)
      brand(renamed, helper, identifier + '.helper' + (role ? '.' + role : ''))
      sign(renamed)
    }
  }
  sign(app)
  run('codesign', '--verify', '--deep', '--strict', app)
}

const work = mkdtempSync(join(root, 'output/package-'))
const imageFolder = join(work, 'image')
const app = join(imageFolder, 'Ultra.app')
const zip = join(work, stem + '.zip')
const dmg = join(work, stem + '.dmg')
const checksums = join(work, stem + '.sha256')
try {
  console.log('Assembling and signing Ultra ' + version)
  mkdirSync(imageFolder)
  await assemble(app)
  const archives = []
  if (process.env.ULTRA_ZIP_ONLY === '1') {
    console.log('Creating ZIP')
    run('ditto', '-c', '-k', '--keepParent', '--sequesterRsrc', app, zip)
    archives.push(zip)
  } else {
    console.log('Creating and verifying disk image')
    symlinkSync('/Applications', join(imageFolder, 'Applications'))
    run(
      'hdiutil',
      'create',
      '-volname',
      'Ultra',
      '-srcfolder',
      imageFolder,
      '-fs',
      'HFS+',
      '-format',
      'ULMO',
      dmg,
    )
    run('hdiutil', 'verify', dmg)
    archives.push(dmg)
  }
  let sums = ''
  for (const file of archives) {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    sums += hash.digest('hex') + '  ' + basename(file) + '\n'
  }
  writeFileSync(checksums, sums)
  mkdirSync(release, { recursive: true })
  const prior = join(release, 'Ultra.app')
  if (existsSync(prior)) {
    const id = run('plutil', '-extract', 'CFBundleIdentifier', 'raw', join(prior, 'Contents/Info.plist'))
    if (id !== identifier) throw new Error('Unexpected existing release/Ultra.app. Move it before building.')
    renameSync(prior, join(work, 'previous.app'))
  }
  for (const file of [app, ...archives, checksums]) {
    renameSync(file, join(release, basename(file)))
    console.log('Created release/' + basename(file))
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
