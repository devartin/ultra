import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { inspectComfy, runComfy } from '../backend/comfy.mjs'

const baseUrl = 'http://127.0.0.1:8188'
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const input = { name: '../../never-trust-this.png', data: png }
const model = 'sd.safetensors'
const meta = {
  checkpoints: [model],
  diffusion_models: [
    'pan2_int8_convrot.safetensors',
    'fastpan2_int8_convrot.safetensors',
    'minimax_h3_image_pruned_int8_convrot.safetensors',
  ],
  text_encoders: [
    'nested/qwen3.5_9b_int8_convrot.safetensors',
    'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
  ],
  vae: [
    'wan2.2_vae.safetensors',
    'minimax_h3_image_vae_fp16.safetensors',
    'ostris_h3_image_vae_fp16.safetensors',
  ],
}
const registry = {
  MiniMaxH3ImageCharacterSheetDesigner: { python_module: 'custom_nodes.H3-Character-Sheet-Designer' },
  PanoramaStudio: { python_module: 'custom_nodes.ComfyUI-Panorama-Stickers' },
  PanoramaFake: { python_module: 'custom_nodes.ComfyUI-Panorama-Stickers' },
  CLIPTextEncode: { python_module: 'nodes' },
  LoadImage: { python_module: 'nodes' },
  KSampler: { python_module: 'nodes' },
  ComfyPartnerNode: { python_module: 'nodes', api_node: true },
  Remote: { python_module: 'comfy_api_nodes.remote' },
  LocalPlugin: { python_module: 'custom_nodes.local' },
}

async function setup(t, options = {}) {
  await mkdir('output', { recursive: true })
  const outputDir = await mkdtemp('output/comfy-test-')
  t.after(() => rm(outputDir, { recursive: true, force: true }))
  const state = {
    outputDir,
    baseUrl,
    mode: 'image',
    prompt: 'mountains',
    model,
    seed: 0,
    paths: [],
    ...options,
  }
  Object.defineProperty(globalThis, 'WebSocket', {
    value: globalThis.WebSocket,
    configurable: true,
    writable: true,
  })
  t.mock.method(globalThis, 'WebSocket', function (url) {
    assert.equal(url.origin, 'ws://127.0.0.1:8188')
    assert.equal(url.searchParams.get('clientId'), state.clientId)
    state.socket = {
      close() {
        state.closed = true
      },
    }
    return state.socket
  })
  const mode = state.mode
  const suffix = { image: 'png', video: 'mp4', '3d': 'glb' }[mode]
  const bytes = { image: png, video: Buffer.from('0000ftypmp4 '), '3d': Buffer.from('glTF0123456789') }[mode]
  state.items = [{ filename: 'example.' + suffix, subfolder: 'Ultra/test', type: 'output' }]
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const parsed = new URL(url)
    assert.equal(parsed.origin, baseUrl)
    assert.equal(opts.redirect, 'error')
    const path = parsed.pathname
    state.paths.push(path)
    if (path.startsWith('/api/models/')) return Response.json(meta[path.split('/').at(-1)])
    if (path === '/api/object_info') return Response.json(registry)
    if (path === '/api/upload/image') {
      const file = opts.body.get('image')
      state.upload = file.name
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), png)
      return Response.json({ name: file.name, subfolder: '' })
    }
    if (path === '/api/prompt') {
      state.clientId = JSON.parse(opts.body).client_id
      state.graph = JSON.parse(opts.body).prompt
      if (state.rejected)
        return Response.json(
          { node_errors: { 3: { errors: [{ details: 'Missing checkpoint' }] } } },
          { status: 400 },
        )
      return Response.json({ prompt_id: 'my-job' })
    }
    if (path === '/api/jobs/my-job/cancel') return Response.json({ cancelled: true })
    if (path === '/api/history/my-job') {
      for (const prompt_id of ['other-job', 'my-job']) {
        state.socket.onmessage({
          data: JSON.stringify({ type: 'progress', data: { prompt_id, value: 5, max: 10 } }),
        })
      }
      const outputs = { 9: { [mode === '3d' ? '3d' : 'images']: state.items } }
      return Response.json({ 'my-job': { outputs, status: state.status || { completed: true } } })
    }
    if (path === '/api/view') {
      state.params = parsed.searchParams
      return new Response(state.badMedia ? 'not a file' : bytes)
    }
    throw new Error('Unexpected path ' + path)
  })
  return state
}

test('inspects checkpoint and split diffusion model lists', async (t) => {
  await setup(t)
  assert.deepEqual(await inspectComfy(baseUrl + '/api'), {
    checkpoints: [model],
    diffusionModels: meta.diffusion_models,
  })
})

test('text to image uses the requested seed, dimensions and guidance, then streams a saved PNG', async (t) => {
  const state = await setup(t, { width: 768, height: 512, guidance: 5.5 })
  const [name] = await runComfy(state)
  assert.match(name, /^[0-9a-f-]+\.png$/)
  assert.equal(state.graph[5].inputs.seed, 0)
  assert.equal(state.graph[5].inputs.cfg, 5.5)
  assert.equal(state.graph[4].inputs.width, 768)
  assert.equal(state.params.get('subfolder'), 'Ultra/test')
  assert.deepEqual(await readFile(join(state.outputDir, name)), png)
})

test('img2img uploads a generated filename and wires denoise to the sampler', async (t) => {
  const state = await setup(t, { input, denoise: 0.42 })
  await runComfy(state)
  assert.match(state.upload, /^Ultra-[0-9a-f-]+\.png$/)
  assert.equal(state.graph[8].inputs.image, state.upload)
  assert.equal(state.graph[5].inputs.denoise, 0.42)
  assert.equal(state.graph[4].class_type, 'VAEEncode')
})

test('SVD XT creates a 25 frame video and saves it as MP4', async (t) => {
  const state = await setup(t, { mode: 'video', input, model: 'svd_xt.safetensors' })
  const [name] = await runComfy(state)
  assert.match(name, /\.mp4$/)
  assert.equal(state.graph[3].inputs.video_frames, 25)
  assert.equal(state.graph[11].inputs.fps, 6)
  assert.equal(state.graph[12].class_type, 'SaveVideo')
})

test('Hunyuan single-view workflow saves a mesh GLB', async (t) => {
  const state = await setup(t, { mode: '3d', input, model: 'hunyuan3d.safetensors' })
  const [name] = await runComfy(state)
  assert.match(name, /\.glb$/)
  assert.equal(state.graph[9].inputs.algorithm, 'surface net')
  assert.equal(state.graph[10].class_type, 'SaveGLB')
})

test('MiniMax H3 uses native conditioning and reference image, without a partner API', async (t) => {
  const state = await setup(t, { preset: 'minimax', model: '', input })
  await runComfy(state)
  assert.equal(state.graph[5].class_type, 'MiniMaxH3ImageConditioning')
  assert.deepEqual(state.graph[5].inputs['images.image_1'], ['4', 0])
  assert.equal(state.graph[2].inputs.type, 'minimax')
  assert.equal(state.graph[7].inputs.steps, 6)
  state.ostris = state.lcm = true
  await runComfy(state)
  assert.equal(state.graph[3].inputs.vae_name, 'ostris_h3_image_vae_fp16.safetensors')
  assert.equal(state.graph[7].inputs.sampler_name, 'lcm')
})

test('PAN2 wraps plain language in a timeline and FastPAN2 also accepts authored JSON', async (t) => {
  const state = await setup(t, { mode: 'video', preset: 'pan2', model: '', prompt: 'The car moves.' })
  await runComfy(state)
  const { events } = JSON.parse(state.graph[5].inputs.text)
  assert.equal(events[0].event_description, state.prompt)
  assert.equal(events[0].time_range_sec, '0 to 2')
  assert.equal(state.graph[8].inputs.cfg, 2.5)
  assert.equal(state.graph[2].inputs.clip_name, meta.text_encoders[0])
  state.model = meta.diffusion_models[1]
  state.prompt = '{"events":[]}'
  state.input = input
  await runComfy(state)
  assert.equal(state.graph[5].inputs.text, state.prompt)
  assert.deepEqual(state.graph[7].inputs.start_image, ['4', 0])
  assert.equal(state.graph[8].inputs.steps, 8)
  assert.equal(state.graph[8].inputs.cfg, 1)
})

test('custom workflow preserves source, injects typed fields once, supports bare API JSON', async (t) => {
  const workflow = {
    1: { class_type: 'CLIPTextEncode', inputs: { text: 'scene {{prompt}}' } },
    2: { class_type: 'CLIPTextEncode', inputs: { text: 'bad' } },
    3: {
      class_type: 'KSampler',
      inputs: { positive: ['1', 0], negative: ['2', 0], seed: 99, steps: '{{steps}}' },
    },
    4: { class_type: 'LoadImage', inputs: { image: 'old.png' } },
  }
  const state = await setup(t, { workflow, prompt: 'woods {{model}}', negative: 'fog', steps: 10, input })
  await runComfy(state)
  assert.equal(state.graph[1].inputs.text, 'scene woods {{model}}')
  assert.equal(state.graph[2].inputs.text, 'fog')
  assert.equal(state.graph[3].inputs.steps, 10)
  assert.equal(state.graph[3].inputs.seed, 0)
  assert.equal(state.graph[4].inputs.image, state.upload)
  assert.equal(workflow[3].inputs.seed, 99)
})

test('invalid imports, external nodes, remote URLs and unsafe paths stop before submission', async (t) => {
  const state = await setup(t)
  await assert.rejects(inspectComfy('https://example.com'), /local URL/)
  await assert.rejects(inspectComfy('http://127.0.0.1@external.test'), /local URL/)
  await assert.rejects(runComfy({ ...state, workflow: { nodes: [] } }), /API format/)
  for (const class_type of ['ComfyPartnerNode', 'Remote', 'LocalPlugin', 'PanoramaFake']) {
    await assert.rejects(runComfy({ ...state, workflow: { 1: { class_type, inputs: {} } } }), /local core/)
  }
  await assert.rejects(
    runComfy({ ...state, workflow: { 1: { class_type: 'LoadImage', inputs: { image: '../x' } } } }),
    /relative/,
  )
  assert.ok(!state.paths.includes('/api/prompt'))
})

test('node validation, execution errors, invalid paths and bad output signatures are surfaced', async (t) => {
  const state = await setup(t)
  state.rejected = true
  await assert.rejects(runComfy(state), /Missing checkpoint/)
  state.rejected = false
  state.status = {
    status_str: 'error',
    messages: [['execution_error', { exception_message: 'Out of VRAM' }]],
  }
  await assert.rejects(runComfy(state), /Out of VRAM/)
  delete state.status
  state.items[0].filename = '../outside.png'
  await assert.rejects(runComfy(state), /Invalid result path/)
  state.items[0].filename = 'ok.png'
  state.badMedia = true
  await assert.rejects(runComfy(state), /valid .png/)
  assert.deepEqual(await readdir(state.outputDir), [])
})

test('cancellation targets only this ComfyUI job', async (t) => {
  const state = await setup(t)
  const controller = new AbortController()
  state.signal = controller.signal
  state.onProgress = ({ progress }) => {
    if (progress === 0.1) controller.abort()
  }
  await assert.rejects(runComfy(state), { name: 'AbortError' })
  assert.ok(state.paths.includes('/api/jobs/my-job/cancel'))
  assert.ok(!state.paths.includes('/api/interrupt'))
})

test('accepts only known H3 and Panorama extension modules and classes', async (t) => {
  const workflow = {
    1: { class_type: 'MiniMaxH3ImageCharacterSheetDesigner', inputs: {} },
    2: { class_type: 'PanoramaStudio', inputs: { background: ['1', 0] } },
  }
  const state = await setup(t, { workflow, prompt: '' })
  await runComfy(state)
  assert.deepEqual(state.graph, workflow)
})

test('live progress uses this job only and closes the socket after polling', async (t) => {
  const progress = []
  const state = await setup(t, { onProgress: (e) => progress.push(e) })
  await runComfy(state)
  assert.equal(state.closed, true)
  assert.equal(progress.filter((event) => event.message.startsWith('Rendering')).length, 1)
  assert.equal(progress.at(-1).progress, 1)
})

const liveRoot = process.env.ULTRA_COMFY_MEDIA_ROOT
test(
  'managed editor API exports an image, re-uploads it and encodes an MP4 without model downloads',
  { skip: !liveRoot },
  async (t) => {
    const { startEngine, stopEngine } = await import('../backend/engine.mjs')
    const signal = AbortSignal.timeout(120000)
    t.after(stopEngine)
    await startEngine({ root: liveRoot, port: 18497, signal })
    await mkdir('output', { recursive: true })
    const outputDir = await mkdtemp('output/comfy-live-')
    t.after(() => rm(outputDir, { recursive: true, force: true }))
    const opts = { baseUrl: 'http://127.0.0.1:18497', outputDir, signal, preset: 'custom' }
    const [image] = await runComfy({
      ...opts,
      mode: 'image',
      workflow: {
        1: { class_type: 'EmptyImage', inputs: { width: 128, height: 128, color: 6278931, batch_size: 1 } },
        2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'Ultra/SmokeTest' } },
      },
    })
    assert.match(image, /\.png$/)
    const input = { name: image, data: await readFile(join(outputDir, image)) }
    const [clip] = await runComfy({
      ...opts,
      mode: 'video',
      input,
      workflow: {
        1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
        2: { class_type: 'CreateVideo', inputs: { images: ['1', 0], fps: 6 } },
        3: {
          class_type: 'SaveVideo',
          inputs: { video: ['2', 0], filename_prefix: 'Ultra/SmokeTest', format: 'mp4', codec: 'auto' },
        },
      },
    })
    assert.match(clip, /\.mp4$/)
  },
)
