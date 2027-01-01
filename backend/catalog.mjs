import { families, familyOf, partsOf } from './recipes.mjs'

const pack = (id, mode, name, description, files, workflow = false) => ({
  workflow,
  id,
  mode,
  name,
  description,
  files: files.map(([repo, path, size]) => ({ repo, path, size })),
  bytes: files.reduce((n, f) => n + f[2], 0),
})
const wan = 'Comfy-Org/Wan_2.1_ComfyUI_repackaged'
const h3 = 'Comfy-Org/MiniMax-H3-Image'
const pan = 'Comfy-Org/PAN2'
const recipe = (id, description, main) => {
  const family = families.find((f) => f.id === id)
  return pack(id, family.mode, family.name, description, [
    main,
    ...partsOf(family).map(({ repo, path, size }) => [repo, path, size]),
  ])
}
export const packs = [
  pack('qwen', 'chat', 'Qwen2.5 1.5B', 'Chat, writing and code', [
    ['Qwen/Qwen2.5-1.5B-Instruct-GGUF', 'qwen2.5-1.5b-instruct-q4_k_m.gguf', 1117320736],
  ]),
  pack('sd', 'image', 'Stable Diffusion 1.5', 'Create or remix images', [
    ['Comfy-Org/stable-diffusion-v1-5-archive', 'v1-5-pruned-emaonly-fp16.safetensors', 2132696762],
  ]),
  pack('wan', 'video', 'Wan 2.1 1.3B', 'Turn a prompt into a short video', [
    [wan, 'split_files/diffusion_models/wan2.1_t2v_1.3B_fp16.safetensors', 2838303560],
    ['city96/umt5-xxl-encoder-gguf', 'umt5-xxl-encoder-Q4_K_M.gguf', 3655145312],
    [wan, 'split_files/vae/wan_2.1_vae.safetensors', 253815318],
  ]),
  pack('qwen3-4b', 'chat', 'Qwen3 4B', 'The best balance of quality and speed', [
    ['Qwen/Qwen3-4B-GGUF', 'Qwen3-4B-Q4_K_M.gguf', 2497280256],
  ]),
  pack('qwen3-8b', 'chat', 'Qwen3 8B', 'Best chat quality for 16 GB Macs', [
    ['Qwen/Qwen3-8B-GGUF', 'Qwen3-8B-Q4_K_M.gguf', 5027783488],
  ]),
  pack('enlarge', 'image', 'Real-ESRGAN', 'Makes any picture four times bigger', [
    ['Comfy-Org/Real-ESRGAN', 'RealESRGAN_x4plus.safetensors', 66857836],
  ]),
  pack('gemma', 'chat', 'Gemma 4 E4B', 'Sees pictures and hears sound', [
    ['unsloth/gemma-4-E4B-it-GGUF', 'gemma-4-E4B-it-Q4_K_M.gguf', 4977171584],
    ['unsloth/gemma-4-E4B-it-GGUF', 'mmproj-F16.gguf', 990372672],
    ['unsloth/gemma-4-E4B-it-GGUF', 'mtp-gemma-4-E4B-it.gguf', 98653248],
  ]),
  pack('omni', 'chat', 'LFM3 Omni 2B', 'Sees, hears and watches on almost any computer', [
    ['ggml-org/LFM3-Omni-2B-GGUF', 'LFM3-Omni-2B-Q4_K_M.gguf', 1099630048],
    ['ggml-org/LFM3-Omni-2B-GGUF', 'mmproj-LFM3-Omni-2B-Q8_0.gguf', 506842432],
  ]),
  recipe('zimage', 'Sharp, realistic pictures in eight steps', [
    'leejet/Z-Image-Turbo-GGUF',
    'z_image_turbo-Q4_K.gguf',
    3864250304,
  ]),
  recipe('flux2', 'Fast pictures, and edits from plain instructions', [
    'leejet/FLUX.2-klein-4B-GGUF',
    'flux-2-klein-4b-Q4_0.gguf',
    2460378560,
  ]),
  recipe('wan22', 'Sharper video that can also bring a photo to life', [
    'QuantStack/Wan2.2-TI2V-5B-GGUF',
    'Wan2.2-TI2V-5B-Q4_K_M.gguf',
    3433116000,
  ]),
  pack('kokoro', 'voice', 'Kokoro', 'Many natural voices in a tiny download', [
    ['ggml-org/Kokoro-82M-GGUF', 'Kokoro-82M-F32.gguf', 61774240],
    ['ggml-org/Kokoro-82M-GGUF', 'mmproj-Kokoro-82M-F16.gguf', 208456512],
  ]),
  pack('song', 'voice', 'YuE2 songs', 'Sings your lyrics with a full band, for personal use', [
    ['ggml-org/YuE2-3B-GGUF', 'YuE2-3B-Q8_0.gguf', 2308515712],
    ['ggml-org/YuE2-3B-GGUF', 'mmproj-YuE2-3B-BF16.gguf', 3104474688],
  ]),
  pack('smol', 'chat', 'SmolLM2 135M', 'Lightweight test model', [
    ['bartowski/SmolLM2-135M-Instruct-GGUF', 'SmolLM2-135M-Instruct-Q4_K_M.gguf', 105454432],
  ]),
  pack(
    'minimax',
    'image',
    'MiniMax H3 Image',
    'ComfyUI • high memory • check license',
    [
      [h3, 'diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors', 20979314802],
      [h3, 'text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors', 27141342152],
      [h3, 'vae/minimax_h3_image_vae_fp16.safetensors', 1168505312],
    ],
    true,
  ),
  pack(
    'pan2',
    'video',
    'PAN 2',
    'ComfyUI • high memory',
    [
      [pan, 'diffusion_models/pan2_int8_convrot.safetensors', 26680974884],
      [pan, 'text_encoders/qwen3.5_9b_int8_convrot.safetensors', 9748121532],
      [pan, 'vae/wan2.2_vae.safetensors', 1409400960],
    ],
    true,
  ),
]
export const key = (f) => f.repo + '/' + f.path
export const fileFor = (library, file) =>
  library.find((f) => key(f) === key(file) && (!file.size || file.size === f.size))
export const installed = (library, pack) => pack.files.every((f) => fileFor(library, f))
const helper =
  /mmproj|vision-encoder|vocab|dense[-_]?only|(?:^|\/)(?:mtp|dflash|dspark|eagle3|ple|imatrix)(?:[-_][^/]*)?\.gguf$|(?:[-_](?:dflash\d?|dspark|draft)|(?:^|[-_./])lora|[-_.]imatrix)\.gguf$|(?:^|[-_./])(?:dflash\d?|dspark|draft|cvec)(?=[-_./])/i
const other =
  /umt5|t5-v1|kokoro|yue2|minimax[-_]?(?:music|h3)|[-_]tts|[-_]asr|voxcpm|chatterbox|z[-_]?image|flux[-_.]?[123](?!\d)|flux[-_.](?:schnell|dev|klein)|qwen[-_]?image|krea[-_.]?2|ernie[-_]image|ideogram|chroma[-_.]?(?:1|unlocked)|(?:moss|longcat)[-_]?image|ltx[-_.]?2|wan[-_.]?2[-_.]/i
const vectors = /embed|rerank|colbert|minilm|(?:^|[-_./])(?:bge|gte|e5|nomic|outetts|orpheus)(?=[-_./])/i
export const isChat = (f) =>
  f.chat !== false &&
  !vectors.test(key(f)) &&
  /\.gguf$/i.test(f.path) &&
  !familyOf(f) &&
  !/ZONOS|triposr/i.test(f.repo) &&
  !helper.test(f.path) &&
  !(/(?:^|[-_./])lora[-_]/i.test(f.path) && !(f.size > 1.5e9)) &&
  !other.test(f.path) &&
  !/-(?!00001)\d{5}-of-\d{5}\.gguf$/i.test(f.path)
export const isImage = (f) =>
  !f.style &&
  !(f.size < 9e8) &&
  !/control[-_]?(?:net|lora|v\d)|t2i[-_]?adapter|ip[-_]?adapter/i.test(f.path) &&
  /\.safetensors$/i.test(f.path) &&
  !/ZONOS|triposr|esrgan|faster-whisper|text_encoders|diffusion_models|\/vae\/|unet\/|lora|huggingface.*model-\d+|(?:^|\/)model(?:-\d+-of-\d+)?\.safetensors|hunyuan.?3d|svd|stable.video.diffusion/i.test(
    key(f),
  )

const split = /-00001-of-(\d{5})\.gguf$/i
export const partsOfSplit = (library, f) => {
  if (!split.test(f.path)) return [f]
  const start = f.path.replace(split, '-')
  const ending = f.path.match(split)[1]
  return library.filter(
    (l) =>
      l.repo === f.repo &&
      l.path.startsWith(start) &&
      /^\d{5}-of-/.test(l.path.slice(start.length)) &&
      l.path.includes('-of-' + ending),
  )
}

const stem = (path) =>
  path
    .split('/')
    .at(-1)
    .toLowerCase()
    .replace(/\.gguf$/, '')
    .replace(/[-_.]?mmproj[-_.]?/, '')
    .replace(/(?:^|[-_.])(?:ud|i?q\d\w*|bf16|fp?16|f32|\d{5}-of-\d{5})(?=[-_.]|$)/g, '')
    .replace(/^(?:ggml[-_])?model$/, '')
export const eyes = (library, model) => {
  const file = library.find((f) => key(f) === model)
  if (!file) return undefined
  const near = library.filter((f) => f.repo === file.repo && /\.gguf$/i.test(f.path))
  const found = near.filter((f) => /mmproj/i.test(f.path))
  if (file.repo !== 'Local/Imports') return found[0]
  const name = stem(file.path)
  return (
    found.find((f) => stem(f.path) && (name.startsWith(stem(f.path)) || stem(f.path).startsWith(name))) ||
    (near.length === found.length + 1 ? found.find((f) => !stem(f.path)) : undefined)
  )
}
export const senses = (library, model) => {
  const projector = eyes(library, model)
  return projector
    ? projector.senses || { see: true, hear: false, speak: false }
    : { see: false, hear: false, speak: false }
}
export const speakers = (library) =>
  library.filter(
    (f) => /\.gguf$/i.test(f.path) && !/mmproj|assistant|mtp/i.test(f.path) && senses(library, key(f)).speak,
  )
export const isSong = (path) => /yue-?2|music-?3|minimax-?music/i.test(path)

export const reader = (library) => {
  const file = speakers(library)
    .filter((f) => !isSong(key(f)) && !isChat(f) && !/base|clone/i.test(f.path))
    .sort((a, b) => a.size - b.size)[0]
  return file ? key(file) : ''
}

const drafter = /(?:^|[-_./])(?:mtp|dflash\d?|dspark|eagle3|draft)(?=[-_.])/i
const drafts = ['mtp', 'eagle3', 'dflash2', 'dspark', 'dflash']
export const draftKind = (path) => {
  const name = path.split(/[\\/]/).at(-1)
  return (
    'draft-' +
    (drafts.find((kind) => new RegExp('(?:^|[-_.])' + kind + '(?=[-_.])', 'i').test(name)) || 'simple')
  )
}
export const quickener = (files, main) =>
  files
    .filter(
      (f) =>
        f.repo === main.repo &&
        /\.gguf$/i.test(f.path) &&
        drafter.test(f.path) &&
        !isChat(f) &&
        f.size > 1e7 &&
        f.size < main.size * 0.35,
    )
    .sort((a, b) => /Q8_0/i.test(b.path) - /Q8_0/i.test(a.path) || a.size - b.size)[0]
