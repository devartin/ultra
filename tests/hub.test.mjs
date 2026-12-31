import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, readFile, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { createHub } from '../backend/hub.mjs'

const repo = 'example/model'
const path = 'onnx/my file.onnx'
const revision = 'b'.repeat(40)
const data = Buffer.from('0123456789')
const sha256 = createHash('sha256').update(data).digest('hex')
const sibling = { rfilename: path, size: data.length, lfs: { sha256 } }
const token = 'hf_example'

async function setup(t, handle) {
  await mkdir('output', { recursive: true })
  const root = await mkdtemp('output/hub-test-')
  t.after(() => rm(root, { recursive: true, force: true }))
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.pathname === '/api/models/' + repo) {
      assert.equal(url.searchParams.get('blobs'), 'true')
      return Response.json({ sha: revision, siblings: [sibling] })
    }
    return handle(url, opts)
  })
  return { hub: createHub(root), root }
}

test('search passes query, filter and token, and normalizes GGUF results', async (t) => {
  const { hub } = await setup(t, (url, opts) => {
    assert.equal(url.origin, 'https://huggingface.co')
    assert.equal(url.searchParams.get('filter'), 'gguf')
    assert.equal(url.searchParams.get('search'), 'large & small coder')
    assert.equal(opts.headers.Authorization, 'Bearer ' + token)
    return Response.json([{ id: repo, pipeline_tag: 'text-generation', tags: ['gguf'], downloads: 7 }])
  })
  assert.deepEqual(await hub.search({ query: 'large & small', task: 'code', token }), [
    {
      id: repo,
      downloads: 7,
      likes: 0,
      library: 'gguf',
      tag: 'text-generation',
      gated: false,
      params: 0,
      context: 0,
      arch: '',
      supported: null,
    },
  ])
})

test('pinned file listings skip scripts, hidden files and traversal paths', async (t) => {
  const { hub } = await setup(t, (url) => {
    assert.ok(url.pathname.startsWith('/api/models/' + repo + '/revision/'))
    const siblings = ['README.md', '../outside.gguf', '.hidden/config.json', 'model.py', 'voice.npy'].map(
      (rfilename) => ({ rfilename, size: 10 }),
    )
    return Response.json({ sha: revision, siblings: [...siblings, sibling] })
  })
  const files = await hub.files({ repo, revision })
  assert.deepEqual(files, [
    { path, size: 10, sha256 },
    { path: 'voice.npy', size: 10, sha256: null },
    { path: 'README.md', size: 10, sha256: null },
  ])
  await assert.rejects(hub.files({ repo, revision: 'a'.repeat(40) }), /revision/)
})

test('downloads pin the commit and strip credentials when following a secure CDN redirect', async (t) => {
  const progress = []
  const { hub } = await setup(t, (url, { headers, redirect }) => {
    if (url.hostname === 'huggingface.co') {
      assert.equal(url.pathname, '/' + repo + '/resolve/' + revision + '/onnx/my%20file.onnx')
      assert.equal(headers.Authorization, 'Bearer ' + token)
      assert.equal(redirect, 'manual')
      return Response.redirect('https://cas-bridge.xethub.hf.co/download')
    }
    assert.equal(headers.Authorization, undefined)
    return new Response(data)
  })
  const file = await hub.download({ repo, path, token, onProgress: (p) => progress.push(p) })
  assert.deepEqual(progress.at(-1), { received: data.length, total: data.length })
  assert.deepEqual(await readFile(file.absolutePath), data)
  assert.deepEqual(await hub.list(), [file])
  assert.deepEqual(await hub.download({ repo, path }), file)
  await hub.remove({ repo, path })
  assert.deepEqual(await hub.list(), [])
})

test('small config files are verified as Git objects', async (t) => {
  const path = 'config.json'
  const blobId = createHash('sha1').update('blob 10\0').update(data).digest('hex')
  const { hub } = await setup(t, (url) =>
    url.pathname.startsWith('/api/')
      ? Response.json({ sha: revision, siblings: [{ rfilename: path, size: 10, blobId }] })
      : new Response(data),
  )
  const file = await hub.download({ repo, path, revision })
  assert.deepEqual(await readFile(file.absolutePath), data)
})

for (const resume of [true, false]) {
  test('cancel keeps the partial hidden and retry handles HTTP ' + (resume ? 206 : 200), async (t) => {
    const controller = new AbortController()
    let calls = 0
    const { hub } = await setup(t, (url, { headers }) => {
      if (++calls === 1) return new Response(data.subarray(0, 5))
      assert.equal(headers.Range, 'bytes=5-')
      return resume
        ? new Response(data.subarray(5), {
            status: 206,
            headers: { 'Content-Range': 'bytes 5-9/10' },
          })
        : new Response(data)
    })
    await assert.rejects(
      hub.download({
        repo,
        path,
        signal: controller.signal,
        onProgress: ({ received }) => {
          if (received === 5) controller.abort()
        },
      }),
      { name: 'AbortError' },
    )
    assert.deepEqual(await hub.list(), [])
    const result = await hub.download({ repo, path })
    assert.deepEqual(await readFile(result.absolutePath), data)
  })
}

test('invalid content is never published and a retry starts clean', async (t) => {
  let calls = 0
  const { hub } = await setup(t, (url, { headers }) => {
    assert.equal(headers.Range, undefined)
    return new Response(++calls === 1 ? Buffer.alloc(10) : data)
  })
  await assert.rejects(hub.download({ repo, path }), /checksum/)
  assert.deepEqual(await hub.list(), [])
  await hub.download({ repo, path })
  assert.equal((await hub.list()).length, 1)
})

test('existing user files cannot be silently replaced', async (t) => {
  const { hub, root } = await setup(t, () => assert.fail('Should not fetch content'))
  await mkdir(join(root, 'models', repo, 'onnx'), { recursive: true })
  const target = join(root, 'models', repo, path)
  await writeFile(target, Buffer.alloc(10))
  await assert.rejects(hub.download({ repo, path }), /already exists/)
  assert.deepEqual(await readFile(target), Buffer.alloc(10))
})

test('path traversal, script downloads, redirects and symlinks are rejected', async (t) => {
  const { hub, root } = await setup(t, () => Response.redirect('https://unrelated.example/model'))
  for (const bad of [
    '../a.gguf',
    'a/../other.gguf',
    'C:\\test.bin',
    '/abc.json',
    'run.py',
    '.git/test.txt',
  ]) {
    await assert.rejects(hub.download({ repo, path: bad }), /path/)
    await assert.rejects(hub.remove({ repo, path: bad }), /path/)
  }
  await assert.rejects(hub.download({ repo: '../other', path }), /repository/)
  await assert.rejects(hub.download({ repo, path }), /host/)
  await symlink('../../..', join(root, 'models', repo, 'redirect'))
  await assert.rejects(hub.download({ repo, path: 'redirect/other.gguf' }), /directory/)
  await assert.rejects(hub.remove({ repo, path: 'redirect/other.gguf' }), /directory/)
  assert.deepEqual(await hub.list(), [])
})
