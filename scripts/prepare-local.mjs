import { mkdir, copyFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { setupMesh } from '../backend/mesh.mjs'
import { setupZonos } from '../backend/zonos.mjs'
import { packs } from '../backend/catalog.mjs'
import { createHub } from '../backend/hub.mjs'

const target = join(homedir(), 'Library/Application Support/Ultra')
const root = resolve('output/test-data')
const hub = createHub(target)
await mkdir(target, { mode: 0o700 })
const wanted = packs.filter((p) => ['qwen', 'sd', 'wan'].includes(p.id)).flatMap((p) => p.files)
const extra = ['Zyphra/ZONOS3-Mini', 'BritishWerewolf/U-2-Netp', 'fernandotonon/QtMeshEditor-triposr-onnx']
for (const file of await createHub(root).list()) {
  if (!wanted.some((f) => f.repo === file.repo && f.path === file.path) && !extra.includes(file.repo))
    continue
  const dest = join(target, 'models', file.repo, file.path)
  await mkdir(dirname(dest), { recursive: true, mode: 0o700 })
  await copyFile(file.absolutePath, dest, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
}
for (const f of wanted) {
  const result = await hub.download(f)
  console.log(f.path, result.size)
}
const signal = AbortSignal.timeout(600000)
await setupZonos({ root: target, signal, hub })
await setupMesh({ root: target, signal, hub })
console.log('Five recommended packs are ready in the local user profile.')
