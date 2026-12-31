import { isChat, isImage } from './catalog.mjs'
import { familyOf } from './recipes.mjs'

export const tasks = [
  {
    id: 'chat',
    label: 'Chat',
    studio: 'chat',
    tags: ['gguf'],
    pipelines: ['text-generation', 'image-text-to-text', 'any-to-any'],
  },
  {
    id: 'omni',
    label: 'Omni',
    studio: 'chat',
    tags: ['gguf'],
    pipelines: ['any-to-any', 'audio-text-to-text'],
  },
  {
    id: 'code',
    label: 'Coding',
    studio: 'chat',
    tags: ['gguf'],
    pipelines: ['text-generation'],
    words: 'coder',
  },
  {
    id: 'image',
    label: 'Image',
    studio: 'image',
    pipelines: ['text-to-image'],
    searches: [
      ['text-to-image', ['gguf']],
      ['image-to-image', ['gguf']],
      ['text-to-image', ['stable-diffusion']],
    ],
  },
  {
    id: 'text-to-video',
    label: 'Video',
    studio: 'video',
    pipelines: ['text-to-video'],
    searches: [
      ['text-to-video', ['gguf']],
      ['image-to-video', ['gguf']],
    ],
  },
  { id: 'image-to-3d', label: '3D', pipelines: ['image-to-3d'] },
  {
    id: 'text-to-speech',
    label: 'Voice',
    studio: 'voice',
    pipelines: ['text-to-speech'],
    searches: [
      ['text-to-speech', ['gguf']],
      ['text-to-audio', ['gguf']],
    ],
  },
  { id: 'automatic-speech-recognition', label: 'Transcription', pipelines: ['automatic-speech-recognition'] },
  { id: 'image-text-to-text', label: 'Vision', pipelines: ['image-text-to-text'] },
  { id: 'image-to-image', label: 'Image editing', pipelines: ['image-to-image'] },
  { id: 'image-to-video', label: 'Image to video', pipelines: ['image-to-video'] },
  { id: 'text-to-audio', label: 'Music and sound', pipelines: ['text-to-audio'] },
  { id: 'translation', label: 'Translation', pipelines: ['translation'] },
  { id: 'summarization', label: 'Summarization', pipelines: ['summarization'] },
  { id: 'feature-extraction', label: 'Embeddings', pipelines: ['feature-extraction'] },
  { id: 'object-detection', label: 'Object detection', pipelines: ['object-detection'] },
  { id: 'image-segmentation', label: 'Segmentation', pipelines: ['image-segmentation'] },
  { id: 'depth-estimation', label: 'Depth', pipelines: ['depth-estimation'] },
  { id: 'all', label: 'Everything', pipelines: [] },
]
export const sorts = [
  ['downloads', 'Most downloaded'],
  ['trendingScore', 'Trending'],
  ['likes', 'Most liked'],
  ['createdAt', 'Newest'],
]
export const taskFor = (id) => tasks.find((t) => t.id === id) || tasks.at(-1)

export const loaded = (bytes) => bytes * 1.1 + 6e8

export function fit(bytes, memory) {
  if (!bytes || !memory) return null
  const load = loaded(bytes)
  const budget = memory * 0.7
  return load <= budget * 0.75 ? 'good' : load <= budget ? 'tight' : 'heavy'
}
export const fitLabel = { good: 'Runs well', tight: 'Tight fit', heavy: 'Too large' }

export function parameters(repo, reported = 0) {
  const named =
    Number(
      repo
        .split('/')
        .at(-1)
        .match(/(?:^|[-_])(\d+(?:\.\d+)?)B(?=[-_.]|$)/i)?.[1] || 0,
    ) * 1e9
  return reported < named * 0.5 ? named : reported
}

export const estimate = (params) => (params ? params * 0.6 : 0)

export const quant = (path) =>
  path
    .match(
      /(?:^|[-_.\/])((?:UD-)?(?:I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32|FP16|FP8|INT8|INT4))(?=[-_.\/]|$)/i,
    )?.[1]
    ?.toUpperCase() || ''
export function quality(name) {
  const bits = Number(name.match(/Q(\d)/)?.[1] || (/F16|FP16/.test(name) ? 16 : /F32/.test(name) ? 32 : 0))
  if (!bits) return ''
  return bits <= 2
    ? 'Lowest quality'
    : bits === 3
      ? 'Reduced quality'
      : bits === 4
        ? 'Balanced'
        : bits <= 6
          ? 'High quality'
          : bits === 8
            ? 'Near original'
            : 'Original precision'
}
const preferred = [
  'Q4_K_M',
  'UD-Q4_K_XL',
  'UD-Q4_K_M',
  'Q5_K_M',
  'Q4_K_S',
  'Q4_0',
  'IQ4_XS',
  'Q6_K',
  'Q8_0',
  'Q3_K_M',
  'UD-Q3_K_XL',
  'IQ3_XS',
  'Q2_K',
]
const shard = /-(\d{5})-of-(\d{5})(?=\.(?:gguf|safetensors)$)/i

export function variants(repo, files, task) {
  const groups = new Map()
  for (const f of files) {
    const id = f.path.replace(shard, '-of-$2')
    const g = groups.get(id) || { path: f.path, paths: [], size: 0, expected: 1 }
    const part = f.path.match(shard)
    if (part) g.expected = Number(part[2])
    g.paths.push(f.path)
    g.size += f.size || 0
    groups.set(id, g)
  }

  const whole = new Set([...groups.values()].filter((g) => g.expected === 1).map((g) => g.path))
  const unique = [...groups.values()].filter((g) => g.expected === 1 || !whole.has(g.path.replace(shard, '')))
  return unique.map(({ expected, ...g }) => {
    g.paths.sort()
    g.path = g.paths[0]
    const file = { repo, path: g.path, size: g.size }
    const other =
      task &&
      !['text-generation', 'image-text-to-text', 'any-to-any', 'audio-text-to-text', 'chat', 'code'].includes(
        task,
      )
    const family = g.paths.length === 1 ? familyOf(file) : undefined
    const speech =
      /^text-to-(speech|audio)$/.test(task || '') && /\.gguf$/i.test(g.path) && !/mmproj/i.test(g.path)
    const kind =
      g.paths.length !== expected
        ? 'weights'
        : family
          ? family.mode
          : speech
            ? 'voice'
            : /high[-_ ]?noise|(^|\/)tokenizer\.json$/i.test(g.path)
              ? 'support'
              : isChat(file) && !other
                ? 'chat'
                : isImage(file) && g.paths.length === 1 && g.size > 1e9 && (!task || /image/.test(task))
                  ? 'image'
                  : /\.(gguf|safetensors|onnx|bin|pth?|ckpt|sft|npz|tflite|mlmodel)$/i.test(g.path)
                    ? 'weights'
                    : 'support'
    return {
      ...g,
      kind,
      quant: quant(g.path),
      name: g.path.replace(shard, ''),
      ...(family ? { family: family.id } : {}),
    }
  })
}

export function recommend(list, memory) {
  const rank = (v) => preferred.indexOf(v.quant) + 1 || preferred.length + 1
  const ready = list.filter((v) => ['chat', 'image', 'video', 'voice'].includes(v.kind))
  const largest = Math.max(...ready.map((v) => v.size), 0)
  const usable = ready.filter((v) => v.size * 14 > largest)
  for (const level of ['good', 'tight']) {
    const match = usable
      .filter((v) => fit(v.size, memory) === level)
      .sort((a, b) => rank(a) - rank(b) || b.size - a.size)[0]
    if (match) return match
  }
}
export const filesKey = (repo, paths) =>
  repo + '/' + paths[0] + (paths.length > 1 ? ' +' + (paths.length - 1) : '')

export function parseHub(text) {
  const value = text.trim().replace(/^(https?:\/\/)?(www\.)?(huggingface\.co|hf\.co)\//i, '')
  const m = value.match(
    /^([\w.-]+\/[\w.-]+?)(?:\/(?:blob|resolve|tree)\/[^/]+(?:\/([^?#]+))?)?\/?(?:[?#].*)?$/,
  )
  if (!m) return null
  let path = m[2] || ''
  try {
    path = decodeURIComponent(path)
  } catch {}
  return { repo: m[1], path }
}
