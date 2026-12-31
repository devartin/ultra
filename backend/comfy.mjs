import { randomInt, randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { imageForm, mediaClient, saveMedia } from './media-client.mjs'

const client = (url) => mediaClient(url, 'ComfyUI', '/api')
const defaults = {
  image: { width: 512, height: 512, guidance: 7, steps: 24 },
  video: { width: 1024, height: 576, guidance: 2.5, steps: 20, fps: 6 },
  '3d': { guidance: 8, steps: 20 },
  minimax: {
    width: 2048,
    height: 2048,
    guidance: 1,
    steps: 6,
    model: 'minimax_h3_image_pruned_int8_convrot.safetensors',
    encoder: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    vae: 'minimax_h3_image_vae_fp16.safetensors',
  },
  pan2: {
    width: 1248,
    height: 704,
    guidance: 2.5,
    steps: 50,
    fps: 24,
    frames: 49,
    model: 'pan2_int8_convrot.safetensors',
    encoder: 'qwen3.5_9b_int8_convrot.safetensors',
    vae: 'wan2.2_vae.safetensors',
  },
}
const types = {
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
  video: ['.mp4', '.webm', '.mov', '.mkv', '.webp', '.gif'],
  '3d': ['.glb'],
}

async function models(api, kind, signal) {
  const names = await api('/models/' + kind, { signal, timeout: 5000 })
  if (!Array.isArray(names)) throw new Error('Unexpected ComfyUI model list. Check the server port.')
  return names.filter((n) => typeof n === 'string')
}

export async function inspectComfy(baseUrl) {
  const api = client(baseUrl)
  const [checkpoints, diffusionModels] = await Promise.all([
    models(api, 'checkpoints'),
    models(api, 'diffusion_models').catch(() => []),
  ])
  return { checkpoints, diffusionModels }
}

function number(value, label, min, max, multiple = 1) {
  if (!Number.isFinite(value) || value < min || value > max || (multiple && value % multiple)) {
    const suffix = multiple > 1 ? ` and a multiple of ${multiple}` : ''
    throw new Error(`${label} must be between ${min} and ${max}${suffix}.`)
  }
  return value
}

function parameters(options) {
  const { mode, workflow, prompt = '', negative = '' } = options
  if (!Object.hasOwn(types, mode)) throw new Error('Choose image, video or 3D.')
  const preset = workflow ? mode : options.preset || mode
  const mini = mode === 'image' && preset === 'minimax'
  const pan = mode === 'video' && preset === 'pan2'
  if (!mini && !pan && preset !== mode) throw new Error('Unknown ComfyUI preset.')
  const d = defaults[preset]
  const model = options.model || d.model || ''
  const fast = pan && /fastpan2/i.test(model)
  if (!workflow && !model) throw new Error('Choose an installed ComfyUI checkpoint.')
  if (!workflow && (mode === 'image' || pan) && !prompt.trim()) throw new Error('Enter a prompt.')
  if (!workflow && !pan && mode !== 'image' && !options.input) throw new Error('Choose a source image.')
  const multiple = mini || pan ? 32 : 8
  const seed = options.seed == null || options.seed === -1 ? randomInt(2 ** 32) : options.seed
  const frames = options.frames ?? d.frames ?? (/svd.*xt/i.test(model) ? 25 : 14)
  if (pan && (frames - 1) % 4) throw new Error('PAN2 needs 4n + 1 frames, e.g. 49, 97 or 121.')
  return {
    preset,
    model,
    prompt,
    negative,
    ostris: mini && options.ostris === true,
    lcm: mini && options.lcm === true,
    seed: number(seed, 'Seed', 0, Number.MAX_SAFE_INTEGER),
    width: number(options.width ?? d.width ?? 512, 'Width', 64, 8192, multiple),
    height: number(options.height ?? d.height ?? 512, 'Height', 64, 8192, multiple),
    steps: number(options.steps ?? (fast ? 8 : d.steps), 'Steps', 1, 200),
    guidance: number(options.guidance ?? (fast ? 1 : d.guidance), 'Guidance', 0, 100, 0),
    frames: number(frames, 'Frames', 1, 481),
    fps: number(options.fps ?? d.fps ?? 24, 'Frame rate', 1, 120),
    denoise: number(options.denoise ?? 0.65, 'Denoise', 0, 1, 0),
  }
}

const node = (class_type, inputs) => ({ class_type, inputs })
const ref = (id, slot = 0) => [String(id), slot]

function sampler(p, model, positive, negative, latent_image, scheduler, denoise = 1) {
  return node('KSampler', {
    model,
    positive,
    negative,
    latent_image,
    seed: p.seed,
    steps: p.steps,
    cfg: p.guidance,
    sampler_name: p.lcm ? 'lcm' : 'euler',
    scheduler,
    denoise,
  })
}

function saveImage(images) {
  return node('SaveImage', { images, filename_prefix: 'Ultra/image' })
}

function saveVideo(images, fps) {
  return {
    11: node('CreateVideo', { images, fps }),
    12: node('SaveVideo', { video: ref(11), filename_prefix: 'Ultra/video', format: 'mp4', codec: 'auto' }),
  }
}

function stableDiffusion(p, image) {
  const { width, height } = p
  return {
    1: node('CheckpointLoaderSimple', { ckpt_name: p.model }),
    2: node('CLIPTextEncode', { text: p.prompt, clip: ref(1, 1) }),
    3: node('CLIPTextEncode', { text: p.negative, clip: ref(1, 1) }),
    4: image
      ? node('VAEEncode', { pixels: ref(9), vae: ref(1, 2) })
      : node('EmptyLatentImage', { width, height, batch_size: 1 }),
    5: sampler(p, ref(1), ref(2), ref(3), ref(4), 'normal', image ? p.denoise : 1),
    6: node('VAEDecode', { samples: ref(5), vae: ref(1, 2) }),
    7: saveImage(ref(6)),
    ...(image && {
      8: node('LoadImage', { image }),
      9: node('ImageScale', { image: ref(8), width, height, upscale_method: 'lanczos', crop: 'center' }),
    }),
  }
}

function stableVideo(p, image) {
  return {
    1: node('ImageOnlyCheckpointLoader', { ckpt_name: p.model }),
    2: node('LoadImage', { image }),
    3: node('SVD_img2vid_Conditioning', {
      clip_vision: ref(1, 1),
      vae: ref(1, 2),
      init_image: ref(2),
      width: p.width,
      height: p.height,
      video_frames: p.frames,
      motion_bucket_id: 127,
      fps: p.fps,
      augmentation_level: 0,
    }),
    4: node('VideoLinearCFGGuidance', { model: ref(1), min_cfg: 1 }),
    5: sampler(p, ref(4), ref(3), ref(3, 1), ref(3, 2), 'karras'),
    6: node('VAEDecode', { samples: ref(5), vae: ref(1, 2) }),
    ...saveVideo(ref(6), p.fps),
  }
}

function hunyuan3d(p, image) {
  return {
    1: node('ImageOnlyCheckpointLoader', { ckpt_name: p.model }),
    2: node('LoadImage', { image }),
    3: node('CLIPVisionEncode', { image: ref(2), clip_vision: ref(1, 1), crop: 'center' }),
    4: node('Hunyuan3Dv2Conditioning', { clip_vision_output: ref(3) }),
    5: node('EmptyLatentHunyuan3Dv2', { resolution: 3072, batch_size: 1 }),
    6: node('ModelSamplingAuraFlow', { model: ref(1), shift: 1 }),
    7: sampler(p, ref(6), ref(4), ref(4, 1), ref(5), 'normal'),
    8: node('VAEDecodeHunyuan3D', {
      samples: ref(7),
      vae: ref(1, 2),
      num_chunks: 8000,
      octree_resolution: 256,
    }),
    9: node('VoxelToMesh', { voxel: ref(8), algorithm: 'surface net', threshold: 0.6 }),
    10: node('SaveGLB', { mesh: ref(9), filename_prefix: 'Ultra/mesh' }),
  }
}

function panCaption(text, p) {
  if (text.trimStart().startsWith('{')) {
    try {
      JSON.parse(text)
    } catch {
      throw new Error('Invalid PAN2 caption JSON.')
    }
    return text
  }
  const range = '0 to ' + Number(((p.frames - 1) / p.fps).toFixed(3))
  return JSON.stringify({
    video_style: 'A continuous shot with realistic motion.',
    lighting: 'Natural light.',
    perspective_view: 'Eye level.',
    subjects_lifecycle: [],
    init_frame_visual_description: text,
    events: [
      {
        event_index: 0,
        time_range_sec: range,
        event_description: text,
        camera_motion: [{ time_range_sec: range, camera_motion: ['static'] }],
      },
    ],
  })
}

async function splitModel(api, p, image, signal) {
  const mini = p.preset === 'minimax'
  const d = defaults[p.preset]
  async function findFile(kind, file, variant) {
    const names = await models(api, kind, signal)
    const exact = names.find((n) => n === file || n.replaceAll('\\', '/').endsWith('/' + file))
    const match = exact || (variant && names.find((n) => variant.test(n)))
    if (!match) throw new Error(`ComfyUI needs ${file} in models/${kind}. Add the file and refresh.`)
    return match
  }
  const [unet_name, clip_name, vae_name] = await Promise.all([
    findFile('diffusion_models', p.model),
    findFile(
      'text_encoders',
      d.encoder,
      mini ? /qwen3vl_32b_minimax_h3.*\.safetensors$/i : /qwen3\.5_9b_bf16\.safetensors$/i,
    ),
    findFile('vae', p.ostris ? 'ostris_h3_image_vae_fp16.safetensors' : d.vae),
  ])
  const loaders = {
    1: node('UNETLoader', { unet_name, weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name, type: p.preset, device: 'default' }),
    3: node('VAELoader', { vae_name }),
    ...(image && { 4: node('LoadImage', { image }) }),
  }
  if (mini)
    return {
      ...loaders,
      5: node('MiniMaxH3ImageConditioning', {
        clip: ref(2),
        vae: ref(3),
        prompt: p.prompt,
        width: p.width,
        height: p.height,
        ...(image && { 'images.image_1': ref(4) }),
      }),
      6: node('ConditioningZeroOut', { conditioning: ref(5) }),
      7: sampler(p, ref(1), ref(5), ref(6), ref(5, 1), 'simple'),
      8: node('VAEDecode', { samples: ref(7), vae: ref(3) }),
      9: saveImage(ref(8)),
    }
  return {
    ...loaders,
    5: node('CLIPTextEncode', { clip: ref(2), text: panCaption(p.prompt, p) }),
    6: node('CLIPTextEncode', {
      clip: ref(2),
      text: panCaption(p.negative || 'Blur, flicker, flickering shadows, distorted shapes, scene cuts.', p),
    }),
    7: node('Wan22ImageToVideoLatent', {
      vae: ref(3),
      width: p.width,
      height: p.height,
      length: p.frames,
      batch_size: 1,
      ...(image && { start_image: ref(4) }),
    }),
    8: sampler(p, ref(1), ref(5), ref(6), ref(7), 'simple'),
    9: node('VAEDecode', { samples: ref(8), vae: ref(3) }),
    ...saveVideo(ref(9), p.fps),
  }
}

const extensionNodes = new Map([
  [
    'custom_nodes.H3-Character-Sheet-Designer',
    new Set([
      'H3CharacterSheetDesignerReference13',
      'H3CharacterSheetDesignerReferenceV13',
      'MiniMaxH3ImageCharacterSheetDesigner',
    ]),
  ],
  [
    'custom_nodes.ComfyUI-Panorama-Stickers',
    new Set([
      'PanoramaStickers',
      'PanoramaCutout',
      'PanoramaPreview',
      'PanoramaPreviewNode',
      'PanoramaStudio',
      'PanoramaSeamPrep',
      'PanoramaCircularRoPE',
      'PanoramaCircularVAE',
    ]),
  ],
])

async function importedGraph(api, workflow, p, image, signal) {
  const source = workflow.prompt || workflow
  if (typeof source !== 'object' || Array.isArray(source) || source.nodes || !Object.keys(source).length) {
    throw new Error('Export the workflow from ComfyUI in API format.')
  }
  if (Object.keys(source).length > 512) throw new Error('This workflow exceeds 512 nodes.')
  const graph = structuredClone(source)
  const registry = await api('/object_info', { signal })
  const values = { ...p, image }
  const placeholders = new Set()
  const entries = Object.entries(graph)

  function substitute(value) {
    if (typeof value !== 'string') return value
    const variable =
      /\{\{(prompt|negative|image|model|width|height|seed|guidance|steps|fps|frames|denoise)\}\}/g
    function resolve(key) {
      placeholders.add(key)
      if (values[key] == null || (key === 'model' && !values.model))
        throw new Error(`This workflow requires ${key}.`)
      return values[key]
    }
    const exact = variable.exec(value)
    if (exact?.[0] === value) return resolve(exact[1])
    return value.replace(variable, (_, key) => resolve(key))
  }

  for (const [id, n] of entries) {
    if (
      !/^[\w:.-]+$/.test(id) ||
      !n?.class_type ||
      !n.inputs ||
      typeof n.inputs !== 'object' ||
      Array.isArray(n.inputs)
    ) {
      throw new Error('Invalid node. Use a ComfyUI API JSON export.')
    }
    const info = registry[n.class_type]
    if (!info) throw new Error(`Missing ComfyUI node: ${n.class_type}`)
    const isCore = /^(nodes$|comfy_extras\.)/.test(info.python_module)
    const isExtension = extensionNodes.get(info.python_module)?.has(n.class_type)
    if (info.api_node || !(isCore || isExtension)) {
      throw new Error(`Use local core, H3 Designer or Panorama Stickers nodes. Check ${n.class_type}.`)
    }
    for (const key of Object.keys(n.inputs)) {
      const value = substitute(n.inputs[key])
      if (
        typeof value === 'string' &&
        !/^(text|prompt|negative_prompt)$/.test(key) &&
        /(^[\\/]|^[a-z]+:|(?:^|[\\/])\.\.(?:[\\/]|$)|\0)/i.test(value)
      ) {
        throw new Error(`Use local relative inputs on node ${id}.`)
      }
      n.inputs[key] = value
    }
  }

  const nodes = Object.values(graph)
  const samplerNode = nodes.find((n) => /^KSampler(Advanced)?$/.test(n.class_type))
  const text = nodes.filter((n) => n.class_type === 'CLIPTextEncode' && typeof n.inputs.text === 'string')
  for (const [key, role] of [
    ['prompt', 'positive'],
    ['negative', 'negative'],
  ]) {
    if (!p[key] || placeholders.has(key)) continue
    const target = graph[samplerNode?.inputs[role]?.[0]]
    const encode = text.includes(target)
      ? target
      : text.find((n) => /negative/i.test(n._meta?.title) === (role === 'negative'))
    if (encode) encode.inputs.text = p[key]
    else throw new Error(`Set {{${key}}} in your workflow to use this field.`)
  }
  if (image && !placeholders.has('image')) {
    const load = nodes.find((n) => n.class_type === 'LoadImage')
    if (!load) throw new Error('Add a LoadImage node or {{image}} to use an input image.')
    load.inputs.image = image
  }
  if (!placeholders.has('seed')) {
    const firstSeed = nodes.find(
      (n) => Number.isSafeInteger(n.inputs.seed) || Number.isSafeInteger(n.inputs.noise_seed),
    )
    if (firstSeed) firstSeed.inputs['seed' in firstSeed.inputs ? 'seed' : 'noise_seed'] = p.seed
  }
  return graph
}

async function buildGraph(api, options, p, image, signal) {
  if (options.workflow) return importedGraph(api, options.workflow, p, image, signal)
  if (p.preset === 'image') return stableDiffusion(p, image)
  if (p.preset === 'video') return stableVideo(p, image)
  if (p.preset === '3d') return hunyuan3d(p, image)
  return splitModel(api, p, image, signal)
}

async function cancel(api, id) {
  try {
    await api('/jobs/' + id + '/cancel', { body: {}, timeout: 2000 })
  } catch {
    await api('/queue', { body: { delete: [id] }, timeout: 2000 }).catch(() => {})
  }
}

function resultFiles(outputs, mode) {
  const files = new Map()
  for (const node of Object.values(outputs || {})) {
    for (const values of Object.values(node)) {
      if (!Array.isArray(values)) continue
      for (const item of values) {
        if (item?.type !== 'output' || typeof item.filename !== 'string') continue
        const { filename, subfolder = '' } = item
        const ext = extname(filename).toLowerCase()
        if (!types[mode].includes(ext)) continue
        if (
          /[\\/\0]/.test(filename) ||
          typeof subfolder !== 'string' ||
          /(^[\\/]|:|\0|(?:^|[\\/])\.\.(?:[\\/]|$))/.test(subfolder)
        ) {
          throw new Error('Invalid result path returned by ComfyUI.')
        }
        const params = new URLSearchParams({ type: 'output', filename, subfolder })
        files.set('/view?' + params, ext)
      }
    }
  }
  if (!files.size) throw new Error(`No saved ${mode} result. Include a Save node for the correct media type.`)
  if (files.size > 64)
    throw new Error('This workflow returned more than 64 results. See the ComfyUI output folder.')
  return files
}

function watchProgress(baseUrl, clientId, id, onProgress) {
  if (typeof WebSocket !== 'function') return
  const url = new URL('/ws', baseUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1'
  url.searchParams.set('clientId', clientId)
  let socket
  try {
    socket = new WebSocket(url)
  } catch {
    return
  }
  let high = 0.1
  socket.onmessage = (event) => {
    if (typeof event.data !== 'string') return
    let message
    try {
      message = JSON.parse(event.data)
    } catch {
      return
    }
    if (message?.type !== 'progress' || message.data?.prompt_id !== id) return
    const { value, max } = message.data
    if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0 || value > max) return
    high = Math.max(high, 0.1 + (0.75 * value) / max)
    onProgress({ message: 'Rendering · ' + value + ' of ' + max, progress: high })
  }
  return () => {
    socket.onmessage = null
    socket.close()
  }
}

async function poll(api, id, signal) {
  for (let missing = 0, turn = 1; ; turn++) {
    const entry = (await api('/history/' + id, { signal }))[id]
    if (entry) {
      const status = entry.status
      const error = status?.messages?.find(
        ([name]) => name === 'execution_error' || name === 'execution_interrupted',
      )
      if (error || status?.status_str === 'error' || status?.completed === false) {
        throw new Error(
          String(error?.[1]?.exception_message || 'ComfyUI generation stopped. Check its console.').slice(
            0,
            700,
          ),
        )
      }
      return entry.outputs
    }
    if (turn % 5 === 0) {
      const queue = await api('/queue', { signal }).catch(() => null)
      const known = [...(queue?.queue_running || []), ...(queue?.queue_pending || [])].some(
        (j) => j?.[1] === id,
      )
      missing = !queue || known ? 0 : missing + 1
      if (missing > 2) throw new Error('This job was removed in ComfyUI.')
    }
    await wait(1000, null, { signal })
  }
}

export async function runComfy(options) {
  const { baseUrl, outputDir, mode, input, onProgress = () => {} } = options
  const api = client(baseUrl)
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(4 * 60 * 60 * 1000)].filter(Boolean))
  signal.throwIfAborted()
  const p = parameters(options)
  let image
  if (input) {
    onProgress({ message: 'Sending source image to local ComfyUI', progress: 0.02 })
    const body = imageForm(input, 'image')
    const uploaded = await api('/upload/image', { body, signal })
    if (uploaded.name !== body.get('image').name || uploaded.subfolder)
      throw new Error('Unexpected ComfyUI upload path.')
    image = uploaded.name
  }
  const prompt = await buildGraph(api, options, p, image, signal)
  const files = []
  let pending
  const clientId = randomUUID()
  try {
    onProgress({ message: 'Submitting to ComfyUI', progress: 0.05 })
    pending = randomUUID()
    const job = await api('/prompt', { body: { prompt_id: pending, prompt, client_id: clientId }, signal })
    if (!/^[\w-]+$/.test(job?.prompt_id || '')) throw new Error('No job ID returned by ComfyUI.')
    pending = job.prompt_id
    onProgress({ message: 'Waiting for local rendering', progress: 0.1 })
    const stop = watchProgress(baseUrl, clientId, pending, onProgress)
    let outputs
    try {
      outputs = await poll(api, pending, signal)
    } finally {
      stop?.()
    }
    pending = null
    const results = resultFiles(outputs, mode)
    for (const [url, ext] of results) {
      onProgress({ message: 'Saving local result', progress: 0.9 + (0.1 * files.length) / results.size })
      const response = await api(url, { signal, binary: true })
      files.push(await saveMedia(response, outputDir, ext, signal))
    }
    onProgress({ message: 'Saved', progress: 1 })
    return files
  } catch (error) {
    if (pending && signal.aborted) await cancel(api, pending)
    await Promise.all(files.map((name) => unlink(join(outputDir, name)).catch(() => {})))
    throw error
  }
}
