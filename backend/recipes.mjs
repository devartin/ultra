const wan = 'Comfy-Org/Wan_2.1_ComfyUI_repackaged'
export const companions = {
  qwen3: ['Qwen/Qwen3-4B-GGUF', 'Qwen3-4B-Q4_K_M.gguf', 2497280256],
  qwen3vl4: ['Qwen/Qwen3-VL-4B-Instruct-GGUF', 'Qwen3VL-4B-Instruct-Q4_K_M.gguf', 2497281664],
  qwen3vl8: ['Qwen/Qwen3-VL-8B-Instruct-GGUF', 'Qwen3VL-8B-Instruct-Q4_K_M.gguf', 5027784800],
  ministral: [
    'unsloth/Ministral-3-3B-Instruct-2512-GGUF',
    'Ministral-3-3B-Instruct-2512-Q4_K_M.gguf',
    2146497824,
  ],
  clip: ['comfyanonymous/flux_text_encoders', 'clip_l.safetensors', 246144152],
  t5: ['city96/t5-v1_1-xxl-encoder-gguf', 't5-v1_1-xxl-encoder-Q4_K_M.gguf', 2896123072],
  umt5: ['city96/umt5-xxl-encoder-gguf', 'umt5-xxl-encoder-Q4_K_M.gguf', 3655145312],
  flux1vae: ['Comfy-Org/z_image_turbo', 'split_files/vae/ae.safetensors', 335304388],
  flux2vae: ['Comfy-Org/flux2-klein-4B', 'split_files/vae/flux2-vae.safetensors', 336211292],
  qwenvae: ['Comfy-Org/Qwen-Image-2.1', 'vae/qwen_image_2.1_vae_bf16.safetensors', 675509688],
  wan21vae: [wan, 'split_files/vae/wan_2.1_vae.safetensors', 253815318],
  wan22vae: ['Comfy-Org/Wan_2.2_ComfyUI_Repackaged', 'split_files/vae/wan2.2_vae.safetensors', 1409400960],
}
export const families = [
  {
    id: 'zimage',
    name: 'Z-Image Turbo',
    mode: 'image',
    match: /z[-_ ]?image[-_ ]?turbo/i,
    needs: { '--vae': 'flux1vae', '--llm': 'qwen3' },
    steps: 8,
    guidance: 1,
  },
  {
    id: 'zimagebase',
    name: 'Z-Image',
    mode: 'image',
    match: /z[-_ ]?image(?![-_ ]?(?:turbo|edit|l2p))/i,
    needs: { '--vae': 'flux1vae', '--llm': 'qwen3' },
    steps: 24,
    guidance: 5,
  },
  {
    id: 'flux2base',
    name: 'FLUX.2 klein base',
    mode: 'image',
    match: /flux[-_. ]?2[-_. ]?klein[-_. ]?base[-_. ]?4b/i,
    needs: { '--vae': 'flux2vae', '--llm': 'qwen3' },
    steps: 20,
    guidance: 4,
    edits: true,
  },
  {
    id: 'flux2',
    name: 'FLUX.2 klein',
    mode: 'image',
    match: /flux[-_. ]?2[-_. ]?klein[-_. ]?4b/i,
    needs: { '--vae': 'flux2vae', '--llm': 'qwen3' },
    steps: 4,
    guidance: 1,
    edits: true,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'flux3base',
    name: 'FLUX 3 klein base',
    mode: 'image',
    match: /flux[-_. ]?3[-_. ]?image[-_. ]?klein[-_. ]?base/i,
    needs: { '--vae': 'flux2vae', '--llm': 'qwen3vl4' },
    steps: 20,
    guidance: 3.5,
    edits: true,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'flux3',
    name: 'FLUX 3 klein',
    mode: 'image',
    match: /flux[-_. ]?3[-_. ]?image[-_. ]?klein/i,
    needs: { '--vae': 'flux2vae', '--llm': 'qwen3vl4' },
    steps: 16,
    guidance: 1,
    edits: true,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'qwenimage',
    name: 'Qwen-Image 2.1',
    mode: 'image',
    match: /qwen[-_. ]?image[-_. ]?2[-_. ]1(?!.*turbo)/i,
    needs: { '--vae': 'qwenvae', '--llm': 'qwen3vl8' },
    steps: 24,
    guidance: 6,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'krea2',
    name: 'Krea 2 Turbo',
    mode: 'image',
    match: /krea[-_. ]?2[-_. ]?turbo/i,
    needs: { '--vae': 'wan21vae', '--llm': 'qwen3vl4' },
    steps: 8,
    guidance: 1,
  },
  {
    id: 'ernie',
    name: 'ERNIE-Image Turbo',
    mode: 'image',
    match: /ernie[-_. ]?image[-_. ]?turbo/i,
    needs: { '--vae': 'flux2vae', '--llm': 'ministral' },
    steps: 8,
    guidance: 1,
  },
  {
    id: 'ideogram',
    name: 'Ideogram 4.6',
    mode: 'image',
    match: /ideogram[-_. ]?4[-_. ]6/i,
    needs: { '--vae': 'flux2vae', '--llm': 'qwen3vl8' },
    steps: 12,
    guidance: 1,
  },
  {
    id: 'flux1',
    name: 'FLUX.1 schnell',
    mode: 'image',
    match: /flux[-_. ]?1?[-_. ]?schnell/i,
    needs: { '--vae': 'flux1vae', '--clip_l': 'clip', '--t5xxl': 't5' },
    steps: 4,
    guidance: 1,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'flux1dev',
    name: 'FLUX.1 dev',
    mode: 'image',
    match: /flux[-_. ]?1?[-_. ]?dev(?!.*kontext)/i,
    needs: { '--vae': 'flux1vae', '--clip_l': 'clip', '--t5xxl': 't5' },
    steps: 20,
    guidance: 1,
    args: ['--sampling-method', 'euler'],
  },
  {
    id: 'wan22',
    name: 'Wan 2.2 5B',
    mode: 'video',
    match: /wan[-_. ]?2[-_. ]?2[-_. ]?ti2v[-_. ]?5b/i,
    needs: { '--vae': 'wan22vae', '--t5xxl': 'umt5' },
    steps: 20,
    guidance: 5,
    args: ['--sampling-method', 'euler', '--flow-shift', '5', '--vae-tiling'],
  },
]
const weights = /\.(gguf|safetensors|sft)$/i
const partial =
  /(?:^|[/_.-])(?:vae|ae|clip|t5|umt5|text_encoders?|text_encoder|mmproj|llm|lora|loras|taesd|taef\d|tae|uncond|controlnet|control|adapter|encoder|decoder|connector|upscaler?)(?=[/_.-]|\d|$)|-\d{5}-of-\d{5}|diffusion_pytorch_model/i
export const at = (f) => f.repo + '/' + f.path
const named = Object.values(companions).map(([repo, path]) => repo + '/' + path)

export function familyOf({ repo, path }) {
  const id = repo + '/' + path
  if (!weights.test(path) || partial.test(path) || named.includes(id)) return undefined
  const name = path.split('/').at(-1)
  return (
    families.find((f) => f.match.test(name)) ||
    families.find((f) => f.match.test(repo) && !/lora|edit|control|inpaint/i.test(id))
  )
}
export const partsOf = (family) =>
  Object.entries(family.needs).map(([flag, name]) => {
    const [repo, path, size] = companions[name]
    return { flag, repo, path, size }
  })
export const lacking = (library, family) =>
  partsOf(family).filter((p) => !library.some((f) => at(f) === at(p) && f.size === p.size))

export function makers(library, mode = 'image') {
  return library
    .map((file) => ({ file, family: familyOf(file) }))
    .filter(({ family }) => family?.mode === mode && !lacking(library, family).length)
}
export function sizesFor(family, memory) {
  if (!family) return null
  return memory >= 22e9
    ? { Square: [1024, 1024], Tall: [832, 1216], Wide: [1216, 832] }
    : { Square: [768, 768], Tall: [640, 960], Wide: [960, 640] }
}
