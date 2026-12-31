import { constants } from 'node:fs'
import { copyFile, link, mkdir, open, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, sep } from 'node:path'
import { ggufFacts, sensesOf, supports } from './arch.mjs'
import { isChat, partsOfSplit } from './catalog.mjs'

const fine = /^\w[\w.-]*$/
const tidy = (name) =>
  name
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[^\w]+|[.-]+$/g, '')
    .slice(0, 96) || 'model'
const list = (folder) => readdir(folder, { withFileTypes: true }).catch(() => [])
async function deep(folder, most = 5) {
  const found = []
  for (const entry of await list(folder)) {
    const path = join(folder, entry.name)
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) most > 0 && found.push(...(await deep(path, most - 1)))
    else if (/\.gguf$/i.test(entry.name)) found.push(path)
  }
  return found
}
const inFolders = (app, root) => async () =>
  (await deep(root)).map((from) => {
    const parts = relative(root, from).split(sep)
    const [owner, name, ...rest] =
      parts.length > 2 ? parts : [tidy(app), basename(from, '.gguf'), basename(from)]
    return { app, from, repo: tidy(owner) + '/' + tidy(name), path: rest.map(tidy).join('/') }
  })
const huggingFace = (root) => async () => {
  const found = []
  for (const entry of await list(root)) {
    const id = /^models--([^-].*?)--(.+)$/.exec(entry.name)
    if (!id) continue
    for (const version of await list(join(root, entry.name, 'snapshots'))) {
      const base = join(root, entry.name, 'snapshots', version.name)
      const walk = async (folder) => {
        for (const item of await list(folder)) {
          const path = join(folder, item.name)
          if (item.isDirectory()) await walk(path)
          else if (/\.gguf$/i.test(item.name)) {
            const from = await realpath(path).catch(() => '')
            if (from)
              found.push({
                app: 'Hugging Face',
                from,
                repo: tidy(id[1]) + '/' + tidy(id[2]),
                path: relative(base, path).split(sep).map(tidy).join('/'),
              })
          }
        }
      }
      await walk(base)
    }
  }
  return found
}
const ollama = (root) => async () => {
  const found = []
  const read = async (folder, trail) => {
    for (const entry of await list(folder)) {
      const path = join(folder, entry.name)
      if (entry.isDirectory()) await read(path, [...trail, entry.name])
      else {
        const manifest = await readFile(path, 'utf8')
          .then(JSON.parse)
          .catch(() => null)
        const name = trail.slice(trail[1] === 'library' ? 2 : 1).join('-')
        const title = tidy(name + (entry.name === 'latest' ? '' : '-' + entry.name))
        for (const layer of manifest?.layers || []) {
          const kind = /image\.(model|projector)$/.exec(layer.mediaType)?.[1]
          if (!kind || !/^sha256:[a-f\d]{64}$/.test(layer.digest)) continue
          found.push({
            app: 'Ollama',
            from: join(root, 'blobs', layer.digest.replace(':', '-')),
            repo: 'Ollama/' + title,
            path: (kind === 'projector' ? 'mmproj-' : '') + title + '.gguf',
          })
        }
      }
    }
  }
  await read(join(root, 'manifests'), [])
  return found
}
export function places(home = homedir(), env = process.env) {
  const support =
    process.platform === 'darwin'
      ? join(home, 'Library/Application Support')
      : process.platform === 'win32'
        ? env.APPDATA || join(home, 'AppData/Roaming')
        : env.XDG_CONFIG_HOME || join(home, '.config')
  return [
    inFolders('LM Studio', join(home, '.lmstudio/models')),
    inFolders('LM Studio', join(home, '.cache/lm-studio/models')),
    ollama(env.OLLAMA_MODELS || join(home, '.ollama/models')),
    huggingFace(env.HF_HUB_CACHE || join(env.HF_HOME || join(home, '.cache/huggingface'), 'hub')),
    inFolders('Jan', join(support, 'Jan/data/llamacpp/models')),
    inFolders('Msty', join(support, 'Msty/models-gguf')),
  ]
}
const gguf = async (path) => {
  const handle = await open(path, 'r').catch(() => null)
  if (!handle) return false
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, 0)
    return buffer.toString('latin1') === 'GGUF'
  } finally {
    await handle.close()
  }
}
export async function neighbours(library, from = places()) {
  const all = (await Promise.all(from.map((look) => look().catch(() => [])))).flat()
  const sizes = new Set(library.map((f) => f.size)),
    seen = new Set()
  const usable = [],
    parts = []

  for (const file of all) {
    const info = await stat(file.from).catch(() => null)
    if (!info?.isFile() || info.size < 2e7 || seen.has(file.from)) continue
    seen.add(file.from)
    if (sizes.has(info.size) || file.path.split('/').some((part) => !fine.test(part))) continue
    if (!(await gguf(file.from))) continue
    const facts = await ggufFacts(file.from).catch(() => ({}))
    const projector = !!sensesOf(facts)
    if (projector && !/mmproj/i.test(file.path)) file.path = file.path.replace(/([^/]+)$/, 'mmproj-$1')
    const arch = facts['general.architecture'] || ''
    const later = /-(?!00001)\d{5}-of-\d{5}\.gguf$/i.test(file.path)
    if (later) {
      parts.push({ ...file, size: info.size, helper: true })
      continue
    }

    if (!projector && (!isChat({ ...file, size: info.size }) || supports(arch) === false)) continue
    usable.push({ ...file, size: info.size, helper: projector })
  }
  const whole = (f) => {
    const total = Number(/-00001-of-(\d{5})\.gguf$/i.exec(f.path)?.[1] || 1)
    return partsOfSplit([f, ...parts.filter((p) => p.app === f.app)], f).length === total
  }
  const models = usable.filter((f) => !f.helper && whole(f))
  const rest = parts.filter((p) => models.some((m) => m.app === p.app && partsOfSplit([m, p], m).includes(p)))
  return [...models, ...rest, ...usable.filter((f) => f.helper && models.some((m) => m.repo === f.repo))]
}
export async function borrow(root, files) {
  for (const file of files) {
    const target = join(root, 'models', ...file.repo.split('/'), ...file.path.split('/'))
    if (await stat(target).catch(() => null)) continue
    await mkdir(dirname(target), { recursive: true, mode: 0o700 })
    try {
      await link(file.from, target)
    } catch {
      await copyFile(file.from, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
    }
  }
}
