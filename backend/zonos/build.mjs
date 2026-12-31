import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const mac = process.platform === 'darwin'
const windows = process.platform === 'win32'

const commit = '9d9dfaae33f8b8303f22966e7b047fb976f261b2'
const local = import.meta.dirname
const work = resolve(local, '../../output/zonos')
const source = join(work, 'cpu-source')
const cmakeDir = join(work, 'cpu')
const bin = join(local, 'bin')
const cli = join(bin, windows ? 'zonos3-cli.exe' : 'zonos3-cli')
const ggml = join(source, 'servers/ggml')
const run = (program, ...args) => execFileSync(program, args, { cwd: source, stdio: 'inherit' })
const git = (...args) => execFileSync('git', args, { cwd: source, encoding: 'utf8' })
const read = (file) => readFileSync(join(source, file), 'utf8')
const upstream = (file) => git('show', commit + ':servers/ggml/' + file)

mkdirSync(bin, { recursive: true })
mkdirSync(source, { recursive: true })
if (existsSync(cli) && process.env.CI) process.exit(0)
if (!existsSync(join(source, '.git'))) run('git', 'init', '--quiet')

if (!git('rev-parse', '--revs-only', 'HEAD').trim()) {
  run('git', 'fetch', '--depth=1', 'https://github.com/Zyphra/ZONOS3-Mini.git', commit)
  run('git', 'checkout', '--detach', commit)
}
if (git('rev-parse', 'HEAD').trim() !== commit) throw new Error('Unexpected ZONOS3-Mini checkout.')
run('git', 'submodule', 'update', '--init', '--depth=1', 'servers/ggml/ggml')

const cmake = upstream('CMakeLists.txt').split('add_executable(zac-cli')[0]
writeFileSync(
  join(ggml, 'CMakeLists.txt'),
  cmake +
    (mac
      ? '\ntarget_link_libraries(zonos3-cli PRIVATE "-framework AudioToolbox" "-framework CoreFoundation")\n'
      : '\n'),
)
copyFileSync(
  join(local, mac ? 'audio-decode.cpp' : 'audio-decode-wav.cpp'),
  join(ggml, 'src/audio-decode.cpp'),
)

const main = upstream('src/main.cpp')
  .replace(/#include "server\/[^"]+"\n/g, '')
  .replace(/\/\/ zonos3-cli <model.gguf> --request[^]*?int main\(/, 'int main(')
  .replace(/ +for \(int i = 2; i < argc; \+\+i\)\n +if \(!strcmp\(argv\[i\], "--request"\)\).*\n/, '')
  .replace(/ +"  --request[^]*?(?= +"  --batch-test)/, '')
  .replace(
    'do_tts = true;\n            text = argv[++i];',
    'do_tts = true;\n            text = argv[++i];\n            if (text == "-") std::getline(std::cin, text, char(0));',
  )
if (!/do_tts = true;[^{}]*std::getline/.test(main)) throw new Error('Could not enable stdin for TTS.')
writeFileSync(join(ggml, 'src/main.cpp'), '#include <iostream>\n' + main)
const map = windows ? '/EHsc /utf-8' : '-ffile-prefix-map=' + work + '=.'
run(
  'cmake',
  '-S',
  ggml,
  '-B',
  cmakeDir,
  '-DCMAKE_BUILD_TYPE=Release',
  '-DCMAKE_C_FLAGS=' + map,
  '-DCMAKE_CXX_FLAGS=' + map,
  ...(mac ? ['-DCMAKE_OSX_DEPLOYMENT_TARGET=13.3', '-DCMAKE_OSX_ARCHITECTURES=arm64'] : []),
  '-DBUILD_SHARED_LIBS=OFF',
  '-DGGML_NATIVE=OFF',
  '-DGGML_METAL=OFF',
  '-DGGML_OPENMP=OFF',
)
run('cmake', '--build', cmakeDir, '--config', 'Release', '--target', 'zonos3-cli', '--parallel', '4')
copyFileSync(join(cmakeDir, windows ? 'Release/zonos3-cli.exe' : 'zonos3-cli'), cli)
if (mac) {
  run('/usr/bin/strip', '-x', cli)
  run('/usr/bin/codesign', '--sign', '-', '--force', cli)
  run('/usr/bin/otool', '-L', cli)
} else if (!windows) run('strip', cli)

const mit = read('LICENSE')
const notices = [
  'Ultra includes a modified CPU-only ZONOS3-Mini CLI, built from https://github.com/Zyphra/ZONOS3-Mini/tree/' +
    commit,
  'Modifications include macOS audio decoding, stdin for prompts and omitting the server. Model weights are acquired separately.',
  'ZONOS3-Mini\n' + mit,
  'ggml\n' + read('servers/ggml/ggml/LICENSE'),
  'JSON for Modern C++\n' + mit.replace('2026 Zyphra, Inc.', '2013-2023 Niels Lohmann <https://nlohmann.me>'),
  'pocketfft\n' + read('servers/ggml/vendor/pocketfft_hdronly.hpp').slice(2).split('*/')[0],
  'LMDB\n' + read('servers/ggml/vendor/lmdb/COPYRIGHT') + '\n' + read('servers/ggml/vendor/lmdb/LICENSE'),
]
writeFileSync(join(bin, 'NOTICES.txt'), notices.join('\n\n'))
