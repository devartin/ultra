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
export const isChat = (f) =>
  f.chat !== false &&
  /\.gguf$/i.test(f.path) &&
  !/ZONOS|umt5|mmproj|imatrix|vision-encoder|triposr|wan2[.\-]/i.test(key(f)) &&
  !/-(?!00001)\d{5}-of-\d{5}\.gguf$/i.test(f.path)
export const isImage = (f) =>
  /\.safetensors$/i.test(f.path) &&
  !/ZONOS|triposr|esrgan|faster-whisper|text_encoders|diffusion_models|\/vae\/|unet\/|lora|huggingface.*model-\d+|(?:^|\/)model(?:-\d+-of-\d+)?\.safetensors|hunyuan.?3d|svd|stable.video.diffusion/i.test(
    key(f),
  )

export const eyes = (library, model) => {
  const file = library.find((f) => key(f) === model)
  return (
    file && library.find((f) => f.repo === file.repo && /mmproj/i.test(f.path) && /\.gguf$/i.test(f.path))
  )
}
