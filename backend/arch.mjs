import { readFileSync, readdirSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { vendor } from './native.mjs'

const other = /(^|-)(bert|clip|t5|t5encoder|whisper|wavtokenizer|embedding)(-|$)|^(mmproj|dflash|imatrix)/i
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

export async function ggufContext(file, arch) {
  const handle = await open(file, 'r')
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(262144), 0, 262144, 0)
    const name = arch + '.context_length'
    const at = buffer.subarray(0, bytesRead).indexOf(name)
    if (!arch || at < 0 || at + name.length + 8 > bytesRead) return 0
    return buffer.readUInt32LE(at + name.length) === 4 ? buffer.readUInt32LE(at + name.length + 4) : 0
  } finally {
    await handle.close()
  }
}
export async function ggufArch(file) {
  const handle = await open(file, 'r')
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(65536), 0, 65536, 0)
    const data = buffer.subarray(0, bytesRead)
    if (data.toString('latin1', 0, 4) !== 'GGUF') return ''
    const name = 'general.architecture'
    const at = data.indexOf(name)
    if (at < 0 || at + name.length + 12 > data.length) return ''
    const start = at + name.length + 12
    const length = Number(data.readBigUInt64LE(start - 8))
    return data.readUInt32LE(start - 12) === 8 && length <= 64
      ? data.toString('utf8', start, start + length)
      : ''
  } finally {
    await handle.close()
  }
}
