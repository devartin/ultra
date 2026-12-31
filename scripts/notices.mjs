import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(file, 'utf8')
export function rendererLicenses() {
  const seen = new Set()
  const notices = []
  function collect(dep, parent) {
    const places = createRequire(join(parent, 'package.json')).resolve.paths(dep) || []
    const folder = places.map((dir) => join(dir, dep)).find((dir) => existsSync(join(dir, 'package.json')))
    if (!folder || seen.has(folder)) return
    seen.add(folder)
    const meta = JSON.parse(read(join(folder, 'package.json')))
    const licenses = readdirSync(folder).filter((f) => /^(licen[cs]e|notice|ofl)(\.(md|txt))?$/i.test(f))
    notices.push(
      meta.name + ' ' + meta.version + ' · ' + meta.license,
      ...licenses.map((f) => read(join(folder, f))),
    )
    for (const child of Object.keys(meta.dependencies || {})) collect(child, folder)
  }
  const shipped = ['react', 'react-dom', 'three', 'lucide-react', '@fontsource-variable/archivo']
  for (const dep of [...shipped, 'react-markdown', 'remark-gfm', 'pdfjs-dist']) collect(dep, root)
  return notices.join('\n\n')
}
