import test from 'node:test'
import assert from 'node:assert/strict'
import { familyOf, framesFor, lacking, makers, partsOf } from '../backend/recipes.mjs'
import { isChat, isImage, isSong, packs, senses, speakers } from '../backend/catalog.mjs'
import { variants } from '../backend/tasks.mjs'
import { sensesOf } from '../backend/arch.mjs'
import { joinSound, split } from '../backend/sound.mjs'
import { compose } from '../backend/native.mjs'

test('new image and video models are recognised, and companions are not mistaken for them', () => {
  const cases = {
    'leejet/Z-Image-Turbo-GGUF/z_image_turbo-Q4_K.gguf': 'zimage',
    'unsloth/Z-Image-GGUF/z-image-Q4_K_M.gguf': 'zimagebase',
    'leejet/FLUX.2-klein-4B-GGUF/flux-2-klein-4b-Q8_0.gguf': 'flux2',
    'leejet/FLUX.2-klein-base-4B-GGUF/flux-2-klein-base-4b-Q4_0.gguf': 'flux2base',
    'leejet/flux-3-image-klein-GGUF/flux3-image-klein-Q4_K.gguf': 'flux3',
    'leejet/Qwen-Image-2.1-GGUF/qwen_image_2.1-Q4_K.gguf': 'qwenimage',
    'realrebelai/KREA-2_GGUFs/TURBO/Krea-2-Turbo-Q4_K_M.gguf': 'krea2',
    'unsloth/ERNIE-Image-Turbo-GGUF/ernie-image-turbo-Q4_K_M.gguf': 'ernie',
    'leejet/Ideogram-4.6-dev-GGUF/ideogram_4.6-Q4_K_M.gguf': 'ideogram',
    'city96/FLUX.1-schnell-gguf/flux1-schnell-Q4_K_S.gguf': 'flux1',
    'QuantStack/Wan2.2-TI2V-5B-GGUF/Wan2.2-TI2V-5B-Q4_K_M.gguf': 'wan22',
    'unsloth/FLUX.2-klein-9B-GGUF/flux-2-klein-9b-Q4_K_M.gguf': 'flux2nine',
    'city96/FLUX.2-dev-gguf/flux2-dev-Q4_K_S.gguf': 'flux2dev',
    'QuantStack/FLUX.1-Kontext-dev-GGUF/flux1-kontext-dev-Q4_K_M.gguf': 'kontext',
    'unsloth/Qwen-Image-2.1-Turbo-GGUF/qwen-image-2.1-turbo-Q4_K_M.gguf': 'qwenturbo',
    'unsloth/Qwen-Image-Edit-2511-GGUF/qwen-image-edit-2511-Q4_K_M.gguf': 'qwenedit2511',
    'unsloth/Qwen-Image-2512-GGUF/qwen-image-2512-Q4_K_M.gguf': 'qwenclassic',
    'leejet/MOSS-Image-SFT-GGUF/MOSS-Image-SFT-Q4_K.gguf': 'moss',
    'unsloth/MiniMax-H3-Image-GGUF/minimax_h3_image_pruned-Q4_K_M.gguf': 'h3image',
    'QuantStack/Wan2.2-T2V-A14B-GGUF/LowNoise/Wan2.2-T2V-A14B-LowNoise-Q4_K_M.gguf': 'wan22large',
    'QuantStack/Wan2.2-T2V-A14B-GGUF/HighNoise/Wan2.2-T2V-A14B-HighNoise-Q4_K_M.gguf': undefined,
    'unsloth/LTX-2.3-GGUF/distilled/ltx-2.3-22b-distilled-Q4_K_M.gguf': 'ltx23',
    'unsloth/LTX-2.3-GGUF/vae/ltx-2.3-22b-distilled_video_vae.safetensors': undefined,
    'leejet/MiniMax-H3-GGUF/minimax_h3_fl2va_pruned-Q4_K_M.gguf': 'h3',
    'leejet/MiniMax-H3-GGUF/qwen3vl_32b_minimax_h3-Q4_K_M.gguf': undefined,
    'QuantStack/Wan2.2-TI2V-5B-GGUF/VAE/Wan2.2_VAE.safetensors': undefined,
    'Comfy-Org/z_image_turbo/split_files/vae/ae.safetensors': undefined,
    'Qwen/Qwen3-4B-GGUF/Qwen3-4B-Q4_K_M.gguf': undefined,
    'someone/flux2-style-lora/flux2-klein-4b-lora.safetensors': undefined,
    'Comfy-Org/stable-diffusion-v1-5-archive/v1-5-pruned-emaonly-fp16.safetensors': undefined,
  }
  for (const [id, expected] of Object.entries(cases)) {
    const [owner, name, ...rest] = id.split('/')
    const file = { repo: owner + '/' + name, path: rest.join('/') }
    assert.equal(familyOf(file)?.id, expected, id)
    if (expected) assert.ok(!isChat(file) && !isImage(file), id + ' is not a chat model or checkpoint')
  }
  assert.ok(isChat({ repo: 'Qwen/Qwen3-4B-GGUF', path: 'Qwen3-4B-Q4_K_M.gguf' }))
})
test('a family is ready only with every companion, and packs bring them all', () => {
  const pack = packs.find((p) => p.id === 'flux2')
  const family = familyOf(pack.files[0])
  assert.equal(pack.files.length, 1 + partsOf(family).length)
  assert.equal(makers(pack.files).length, 1)
  assert.equal(makers(pack.files.slice(0, 2)).length, 0)
  assert.equal(lacking(pack.files.slice(0, 1), family).length, 2)
  const [choice] = variants(pack.files[0].repo, [{ path: pack.files[0].path, size: 1e9 }], 'text-to-image')
  assert.deepEqual([choice.kind, choice.family], ['image', 'flux2'])
})
test('senses come from the model files themselves', () => {
  assert.deepEqual(sensesOf({ 'clip.has_vision_encoder': true, 'clip.has_audio_encoder': true }), {
    see: true,
    hear: true,
    speak: false,
  })
  assert.equal(sensesOf({ 'general.architecture': 'llama' }), undefined)
  const library = [
    { repo: 'a/omni', path: 'omni-Q4_K_M.gguf' },
    { repo: 'a/omni', path: 'mmproj-omni.gguf', senses: { see: true, hear: true, speak: false } },
    { repo: 'ggml-org/Kokoro-82M-GGUF', path: 'Kokoro-82M-F32.gguf', chat: false },
    {
      repo: 'ggml-org/Kokoro-82M-GGUF',
      path: 'mmproj-Kokoro-82M-F16.gguf',
      senses: { see: false, hear: false, speak: true },
    },
  ]
  assert.ok(senses(library, 'a/omni/omni-Q4_K_M.gguf').hear)
  assert.deepEqual(
    speakers(library).map((f) => f.path),
    ['Kokoro-82M-F32.gguf'],
  )
  assert.ok(isSong('ggml-org/YuE2-3B-GGUF/x.gguf') && !isSong('ggml-org/Kokoro-82M-GGUF/x.gguf'))
  const [turn] = compose({ messages: [], prompt: 'What is this?', images: ['i'], sounds: ['s'], room: 20000 })
  assert.deepEqual(
    turn.content.map((c) => c.type),
    ['text', 'image_url', 'input_audio'],
  )
})
test('long scripts are spoken in natural pieces and joined without clicks', () => {
  const text =
    'One short line. ' + 'A much longer sentence that keeps going, with commas, for a while. '.repeat(9)
  const parts = split(text)
  assert.ok(parts.length > 2 && parts.every((p) => p.length <= 262))
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text.trim())
  const wav = (samples) => {
    const b = Buffer.alloc(44 + samples * 2)
    b.write('RIFF', 0)
    b.writeUInt32LE(36 + samples * 2, 4)
    b.write('WAVEfmt ', 8)
    b.writeUInt32LE(16, 16)
    b.writeUInt16LE(1, 20)
    b.writeUInt16LE(1, 22)
    b.writeUInt32LE(24000, 24)
    b.writeUInt32LE(48000, 28)
    b.writeUInt16LE(2, 32)
    b.writeUInt16LE(16, 34)
    b.write('data', 36)
    b.writeUInt32LE(samples * 2, 40)
    return b
  }
  const joined = joinSound([wav(100), wav(50)], 0.01)
  assert.equal(joined.readUInt32LE(40), (100 + 240 + 50) * 2)
  assert.equal(joined.length, 44 + 780)
  assert.throws(() => joinSound([Buffer.from('nope'), Buffer.from('nope')]), /no sound/)
})

test('two-part video models bring both halves, and lengths fit each model', () => {
  const file = {
    repo: 'QuantStack/Wan2.2-T2V-A14B-GGUF',
    path: 'LowNoise/Wan2.2-T2V-A14B-LowNoise-Q4_K_M.gguf',
  }
  const family = familyOf(file)
  const twin = partsOf(family, file).at(-1)
  assert.deepEqual(
    [twin.flag, twin.path],
    ['--high-noise-diffusion-model', 'HighNoise/Wan2.2-T2V-A14B-HighNoise-Q4_K_M.gguf'],
  )
  const others = partsOf(family, file).map((p) => ({ size: 1, ...p }))
  assert.equal(makers([file, ...others], 'video').length, 1)
  assert.equal(makers([file, ...others.slice(0, -1)], 'video').length, 0)
  const half = file.path.replaceAll('Low', 'High')
  assert.deepEqual(
    variants(
      file.repo,
      [
        { path: file.path, size: 9 },
        { path: half, size: 9 },
      ],
      'text-to-video',
    ).map((v) => v.kind),
    ['video', 'support'],
  )
  const lengths = (id, wanted) => framesFor(familyOf(id), wanted)
  assert.equal(lengths(file, 32), 33)
  assert.equal(lengths({ repo: 'a/b', path: 'minimax_h3_fl2va-Q4_K_M.gguf' }, 50), 56)
  assert.equal(lengths({ repo: 'a/b', path: 'ltx-2.3-22b-distilled-Q4_K_M.gguf' }, 120), 121)
})
