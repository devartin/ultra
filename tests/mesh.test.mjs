import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { setupMesh, inspectMesh, runMesh } from '../backend/mesh.mjs'

async function workspace(t) {
  await mkdir('output', { recursive: true })
  const root = await mkdtemp('output/mesh-test-')
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('mesh inspection works offline and reports the total model download', async (t) => {
  const root = await workspace(t)
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network access'))
  assert.deepEqual(await inspectMesh(root), { ready: false, bytes: 440821109 })
  await assert.rejects(runMesh({ root, input: { data: Buffer.from('image') } }), /Install TripoSR/)
  assert.deepEqual(await readdir(root), [])
})

test('mesh requires a nonempty bounded image buffer', async (t) => {
  const root = await workspace(t)
  for (const data of [null, 'filename.png', Buffer.alloc(0), Buffer.alloc(32 * 1024 ** 2 + 1)]) {
    await assert.rejects(runMesh({ root, input: { data } }), /image up to 32 MB/)
  }
})

test('cancelled jobs never create a private runtime or output directory', async (t) => {
  const root = await workspace(t)
  const signal = AbortSignal.abort()
  await assert.rejects(setupMesh({ root, signal }), { name: 'AbortError' })
  await assert.rejects(runMesh({ root, signal }), { name: 'AbortError' })
  assert.deepEqual(await readdir(root), [])
})

const root = process.env.ULTRA_MESH_TEST_ROOT
if (root) {
  test('TripoSR reconstructs an opaque object into a self-contained colored GLB', async (t) => {
    const outputDir = await workspace(t)
    const { default: sharp } = await import('sharp')
    const data = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">
      <rect width="480" height="480" fill="white"/>
      <path d="M240 49L403 131L240 216L76 131Z" fill="#ffc63e"/>
      <path d="M76 131L240 216L240 417L76 328Z" fill="#e69000"/>
      <path d="M240 216L403 131L403 328L240 417Z" fill="#ee5300"/></svg>`),
    )
      .png()
      .toBuffer()
    const progress = []
    const [file] = await runMesh({
      root,
      outputDir,
      input: { name: '../ignore-this.png', data },
      onProgress: (info) => progress.push(info.progress),
    })
    assert.match(file, /^TripoSR-[a-f0-9-]+\.glb$/)
    assert.equal(progress.at(-1), 1)
    assert.deepEqual(
      progress,
      [...progress].sort((a, b) => a - b),
    )
    const result = await readFile(join(outputDir, file))
    assert.equal(result.toString('ascii', 0, 4), 'glTF')
    assert.equal(result.readUInt32LE(8), result.length)
    const gltf = JSON.parse(result.toString('utf8', 20, 20 + result.readUInt32LE(12)))
    const surface = gltf.meshes[0].primitives[0]
    const count = gltf.accessors[surface.attributes.POSITION].count
    assert.ok(count > 500)
    assert.equal(gltf.accessors[surface.attributes.COLOR_0].count, count)
    assert.equal(gltf.accessors[surface.attributes.NORMAL].count, count)
    assert.equal(gltf.buffers[0].uri, undefined)
  })

  test('running CPU worker can be stopped without leaving partial files', async (t) => {
    const outputDir = await workspace(t)
    const abort = new AbortController()
    await assert.rejects(
      runMesh({
        root,
        outputDir,
        signal: abort.signal,
        input: { data: Buffer.from('test') },
        onProgress: ({ progress }) => {
          if (progress >= 0.08) abort.abort()
        },
      }),
      { name: 'AbortError' },
    )
    assert.deepEqual(await readdir(outputDir), [])
  })
}
