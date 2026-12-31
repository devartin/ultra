import { readFileSync, readdirSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { vendor } from './native.mjs'

const other =
  /(^|-)(bert|clip|t5|t5encoder|whisper|wavtokenizer|embedding)(-|$)|^(mmproj|dflash|imatrix|kokoro|qwen3tts|pockettts|soprano|tiny-voca|zonos3)|assistant/i
let engine

export function supports(arch) {
  if (!arch) return null
  if (other.test(arch)) return false
  try {
    const folder = join(vendor, 'llama')
    engine ??= readFileSync(
      join(
        folder,
        readdirSync(folder).find((name) => /^(lib)?llama\.(dylib|dll|so)/.test(name)),
      ),
    )
  } catch {
    return null
  }
  return engine.includes('\0' + arch + '\0')
}

const widths = [1, 1, 2, 2, 4, 4, 4, 1, 0, 0, 8, 8, 8]
export async function ggufFacts(file) {
  const handle = await open(file, 'r')
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(2 ** 20), 0, 2 ** 20, 0)
    const data = buffer.subarray(0, bytesRead)
    const facts = {}
    if (data.toString('latin1', 0, 4) !== 'GGUF') return facts
    let at = 24
    const number = () => Number(data.readBigUInt64LE((at += 8) - 8))
    const text = () => {
      const length = number()
      return data.toString('utf8', at, (at += length))
    }
    try {
      for (let left = Number(data.readBigUInt64LE(16)); left > 0; left--) {
        const name = text()
        const type = data.readUInt32LE((at += 4) - 4)
        if (type === 8) facts[name] = text()
        else if (type === 9) {
          const inner = data.readUInt32LE((at += 4) - 4)
          const count = number()
          if (inner === 8) for (let i = 0; i < count; i++) text()
          else at += widths[inner] * count
        } else {
          facts[name] =
            type === 7
              ? data.readUInt8(at) === 1
              : type === 4
                ? data.readUInt32LE(at)
                : type === 10
                  ? Number(data.readBigUInt64LE(at))
                  : null
          at += widths[type]
        }
        if (at >= data.length) break
      }
    } catch {
      return facts
    }
    return facts
  } finally {
    await handle.close()
  }
}
export function sensesOf(facts) {
  const see = facts['clip.has_vision_encoder'] === true,
    hear = facts['clip.has_audio_encoder'] === true,
    speak = facts['clip.has_gen_audio_encoder'] === true || !!facts['clip.gen.audio.projector_type']
  return see || hear || speak ? { see, hear, speak } : undefined
}

export async function isStyle(file) {
  const handle = await open(file, 'r')
  try {
    const start = await handle.read(Buffer.alloc(16), 0, 16, 0)
    if (start.bytesRead < 16) return false
    const length = Number(start.buffer.readBigUInt64LE(0))
    if (length < 2 || length > 1e8 || start.buffer[8] !== 0x7b) return false
    const most = Math.min(length, 2e7) + 8
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(most), 0, most, 0)
    return /"[^"]*(?:lora_(?:down|up|a|b)\b|lora_(?:unet|te\d?|transformer)_|\.lora\.|\.hada_w|\.lokr_)[^"]*"\s*:\s*\{/i.test(
      buffer.toString('latin1', 8, Math.min(bytesRead, 8 + length)),
    )
  } finally {
    await handle.close()
  }
}
