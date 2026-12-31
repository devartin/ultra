import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

if (process.platform !== 'darwin') process.exit(0)
const commit = '400a53052b71177602590abfb33f8a39829d7d0a'
const root = resolve(import.meta.dirname, '..')
const work = join(root, 'output/sd')
const source = join(work, 'source')
const build = join(work, 'build')
const made = join(work, 'made')
const place = join(root, 'vendor/sd')
const run = (program, ...args) => execFileSync(program, args, { cwd: source, stdio: 'inherit' })
const texts = {
  'stable-diffusion.cpp.txt': 'LICENSE',
  'ggml.txt': 'ggml/LICENSE',
  'libwebm.txt': 'thirdparty/libwebm/LICENSE.TXT',
  'libwebp.txt': 'thirdparty/libwebp/COPYING',
  'opus.txt': 'thirdparty/opus/COPYING',
}
if (!existsSync(join(made, 'sd-cli'))) {
  mkdirSync(source, { recursive: true })
  mkdirSync(made, { recursive: true })
  if (!existsSync(join(source, '.git'))) run('git', 'init', '--quiet')
  run('git', 'fetch', '--depth=1', 'https://github.com/leejet/stable-diffusion.cpp.git', commit)
  run('git', 'checkout', '--quiet', '--detach', commit)
  run(
    'git',
    'submodule',
    'update',
    '--init',
    '--depth=1',
    'ggml',
    'thirdparty/libwebp',
    'thirdparty/libwebm',
    'thirdparty/opus',
  )
  const map = '-ffile-prefix-map=' + work + '=.'
  run(
    'cmake',
    '-S',
    source,
    '-B',
    build,
    '-DCMAKE_BUILD_TYPE=Release',
    '-DCMAKE_OSX_DEPLOYMENT_TARGET=14.0',
    '-DCMAKE_OSX_ARCHITECTURES=arm64',
    '-DCMAKE_C_FLAGS=' + map,
    '-DCMAKE_CXX_FLAGS=' + map,
    '-DCMAKE_OBJC_FLAGS=' + map,
    '-DSD_METAL=ON',
    '-DGGML_METAL_EMBED_LIBRARY=ON',
    '-DGGML_NATIVE=OFF',
    '-DGGML_OPENMP=OFF',
    '-DSD_BUILD_SHARED_LIBS=OFF',
    '-DSD_OPENSSL=OFF',
    '-DSD_SERVER_BUILD_FRONTEND=OFF',
  )
  run('cmake', '--build', build, '--config', 'Release', '--target', 'sd-cli', '--parallel', '4')
  const cli = join(made, 'sd-cli')
  copyFileSync(join(build, 'bin/sd-cli'), cli)
  run('strip', '-x', cli)
  run('codesign', '--sign', '-', '--force', cli)
  for (const [name, file] of Object.entries(texts)) copyFileSync(join(source, file), join(made, name))
}
const stamp = existsSync(join(place, '.pinned')) ? readFileSync(join(place, '.pinned'), 'utf8') : ''
rmSync(place, { recursive: true, force: true })
mkdirSync(place, { recursive: true })
for (const name of ['sd-cli', ...Object.keys(texts)]) copyFileSync(join(made, name), join(place, name))
copyFileSync(join(made, 'stable-diffusion.cpp.txt'), join(place, 'LICENSE'))
writeFileSync(join(place, '.pinned'), stamp)
execFileSync(join(place, 'sd-cli'), ['--help'], { stdio: 'ignore' })
console.log('sd built for macOS 14 and later')
