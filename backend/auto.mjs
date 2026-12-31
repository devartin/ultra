import { eyes, isChat, isImage, key, packs, partsOfSplit, senses } from './catalog.mjs'
import { familyOf, makers, sizesFor } from './recipes.mjs'
import { fit } from './tasks.mjs'

const roomy = (memory) => memory >= 15e9
const starters = {
  chat: ['qwen3-4b', 'qwen'],
  image: ['flux2', 'sd'],
  video: ['wan22', 'wan'],
  '3d': ['mesh', 'mesh'],
  voice: ['kokoro', 'kokoro'],
  listen: ['listen', 'listen'],
}
export function starter(mode, memory, need = {}) {
  if (mode === 'chat' && (need.see || need.hear)) return memory >= 12e9 ? 'gemma' : 'omni'
  return starters[mode][roomy(memory) ? 0 : 1]
}
export const packKey = (id) => {
  const pack = packs.find((p) => p.id === id)
  return pack ? key(pack.files[0]) : ''
}
const suits = (library, file, { see, hear } = {}) => {
  const can = senses(library, key(file))
  return (!see || can.see) && (!hear || can.hear)
}
const rank = { good: 2, tight: 1, heavy: 0 }
export function bestChat(library, memory, need, preferred) {
  const chosen = preferred && library.find((f) => key(f) === preferred && isChat(f))
  if (chosen && suits(library, chosen, need)) return key(chosen)
  const weigh = (f) => {
    const size =
      partsOfSplit(library, f).reduce((n, part) => n + part.size, 0) + (eyes(library, key(f))?.size || 0)
    const level = rank[fit(size, memory)] ?? 0
    return { file: f, level, size: level ? size : -size }
  }
  const [best] = library
    .filter((f) => isChat(f) && suits(library, f, need))
    .map(weigh)
    .sort((a, b) => b.level - a.level || b.size - a.size)
  return best ? key(best.file) : ''
}
export const painters = (library) => [...makers(library).map((m) => m.file), ...library.filter(isImage)]
export function painting(file, memory) {
  const family = familyOf(file)
  if (family) {
    const [width, height] = sizesFor(family, memory).Square
    return { steps: family.steps, guidance: family.guidance, width, height }
  }
  return {
    steps: 16,
    ...(/xl|illustrious|pony|noob/i.test(file.path) ? { width: 1024, height: 1024 } : {}),
  }
}
