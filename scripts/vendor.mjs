import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const target = process.platform + '-' + process.arch
const llama = ['ggml-org/llama.cpp', 'b13800', 'LICENSE']
const sd = ['leejet/stable-diffusion.cpp', 'master-1352-400a530', 'LICENSE']
const uv = ['astral-sh/uv', '0.14.0', 'LICENSE-MIT']
const engines = {
  'darwin-arm64': [
    [
      'llama',
      llama,
      'llama-b13800-bin-macos-arm64.tar.gz',
      'e161a1fbccdbb485384f97a6fde84aeff79f9de22802e675d36a60fc8f32c971',
    ],
    [
      'sd',
      sd,
      'sd-master-400a530-bin-Darwin-macOS-26.7.3-arm64.zip',
      '102e391f5a3cebfba1c31aa78d00bf3f26a6f5fcb013e5100797234af396a904',
    ],
    [
      'uv',
      uv,
      'uv-aarch64-apple-darwin.tar.gz',
      '9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1',
    ],
  ],
  'win32-x64': [
    [
      'llama',
      llama,
      'llama-b13800-bin-win-vulkan-x64.zip',
      'cecb2f90529c985f5b77e02c87a3a676648b4389340748d8db9008f9fba46b12',
    ],
    [
      'sd',
      sd,
      'sd-master-400a530-bin-win-vulkan-x64.zip',
      '8deed846e8ca3d3aff009f64bbde37b23719b9484e8fd091382640bfecce694a',
    ],
    [
      'sd-cpu',
      sd,
      'sd-master-400a530-bin-win-cpu-x64.zip',
      '3e33a8c40f7527dcf2a9e0942f44df200529badc1ba7e747c3bc023dcd7e4be0',
    ],
    [
      'uv',
      uv,
      'uv-x86_64-pc-windows-msvc.zip',
      '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f',
    ],
  ],
  'linux-x64': [
    [
      'llama',
      llama,
      'llama-b13800-bin-ubuntu-vulkan-x64.tar.gz',
      '2833d67e7b3ab068c9188d0713b8882784367c6ac7e8c2a515598755a0abdc35',
    ],
    [
      'sd',
      sd,
      'sd-master-400a530-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip',
      '62a5d3f3913ec80cda499c2d2bd52e6d2e49eff6aa021dfbb2a5aa2bb8193d61',
    ],
    [
      'sd-cpu',
      sd,
      'sd-master-400a530-bin-Linux-Ubuntu-24.04-x86_64.zip',
      'd4ea6a1a1e3d98ae55efb136ea62c1e86406547896766fc14dd75cc75e9393dd',
    ],
    [
      'uv',
      uv,
      'uv-x86_64-unknown-linux-gnu.tar.gz',
      '5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9',
    ],
  ],
}[target]
if (!engines) throw new Error('No engine builds are pinned for ' + target + '.')

const wanted = {
  llama: /^(llama-server(\.exe)?|.*\.(dll|dylib)|.*\.so(\.[\d.]+)?)$/,
  sd: /^(sd-cli(\.exe)?|.*\.(dll|dylib)|.*\.so(\.[\d.]+)?|.*\.txt)$/,
  uv: /^uv(\.exe)?$/,
}
async function fetchBytes(url) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url).catch(() => null)
    if (response?.ok) return Buffer.from(await response.arrayBuffer())
    if (attempt === 4) throw new Error('Could not download ' + url)
    await new Promise((done) => setTimeout(done, attempt * 2000))
  }
}
const files = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => !f.isDirectory())
mkdirSync(join(root, 'output'), { recursive: true })
for (const [folder, [repo, tag, license], asset, sum] of engines) {
  const place = join(root, 'vendor', folder)
  if (existsSync(join(place, license))) continue
  const work = mkdtempSync(join(root, 'output/vendor-'))
  const archive = join(work, asset)
  const data = await fetchBytes(`https://github.com/${repo}/releases/download/${tag}/${asset}`)
  if (createHash('sha256').update(data).digest('hex') !== sum)
    throw new Error('Checksum mismatch for ' + asset)
  writeFileSync(archive, data)
  const opened = join(work, 'files')
  mkdirSync(opened)
  if (asset.endsWith('.zip') && process.platform !== 'win32')
    execFileSync('unzip', ['-oq', archive, '-d', opened])
  else execFileSync('tar', ['-xf', archive, '-C', opened])
  mkdirSync(place, { recursive: true })
  const allow = wanted[folder.replace('-cpu', '')]
  const found = files(opened).filter((file) => allow.test(file.name))
  for (const file of found) {
    const from = join(file.parentPath, file.name)
    if (process.platform !== 'linux')
      cpSync(from, join(place, file.name), { verbatimSymlinks: true, force: true })
    else if (!file.isSymbolicLink()) {
      const real = realpathSync(from)
      const short = found.find(
        (link) =>
          link.isSymbolicLink() &&
          /\.so\.\d+$/.test(link.name) &&
          realpathSync(join(link.parentPath, link.name)) === real,
      )
      copyFileSync(from, join(place, short?.name || file.name))
    }
  }
  writeFileSync(
    join(place, license),
    await fetchBytes(`https://raw.githubusercontent.com/${repo}/${tag}/${license}`),
  )
  rmSync(work, { recursive: true, force: true })
  console.log(folder + ' ready')
}
if (process.platform === 'win32') {
  const base = 'C:/Program Files/Microsoft Visual Studio/2022'
  const runtime = existsSync(base)
    ? files(base).filter(
        (f) =>
          /\\x64\\Microsoft\.VC\d+\.(CRT|OpenMP)$/.test(f.parentPath) && !/onecore|debug/i.test(f.parentPath),
      )
    : []
  for (const file of runtime)
    for (const folder of ['llama', 'sd', 'sd-cpu'])
      if (/^(msvcp140|vcruntime140|vcomp140|concrt140).*\.dll$/i.test(file.name))
        copyFileSync(join(file.parentPath, file.name), join(root, 'vendor', folder, file.name))
  console.log(runtime.length ? 'C++ runtime included' : 'C++ runtime not found')
}
