function open(wav) {
  if (wav.toString('latin1', 0, 4) !== 'RIFF') throw new Error('The voice model returned no sound.')
  let format,
    at = 12
  while (at + 8 <= wav.length) {
    const name = wav.toString('latin1', at, at + 4)
    const size = wav.readUInt32LE(at + 4)
    if (name === 'fmt ') format = wav.subarray(at + 8, at + 8 + size)
    if (name === 'data') return { format, data: wav.subarray(at + 8, Math.min(wav.length, at + 8 + size)) }
    at += 8 + size + (size & 1)
  }
  throw new Error('The voice model returned no sound.')
}
export function joinSound(list, pause = 0.16) {
  if (!list.length) throw new Error('Write something to say first.')
  if (list.length === 1) return list[0]
  const parts = list.map(open)
  const { format } = parts[0]
  const frame = format.readUInt16LE(12)
  const gap = Buffer.alloc(Math.round(format.readUInt32LE(4) * pause) * frame)
  const data = Buffer.concat(parts.flatMap((p, i) => (i ? [gap, p.data] : [p.data])))
  const head = Buffer.alloc(20)
  head.write('RIFF', 0, 'latin1')
  head.writeUInt32LE(20 + format.length + data.length, 4)
  head.write('WAVEfmt ', 8, 'latin1')
  head.writeUInt32LE(format.length, 16)
  const tail = Buffer.alloc(8)
  tail.write('data', 0, 'latin1')
  tail.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, format, tail, data])
}
export function split(text, most = 260) {
  const out = []
  for (const sentence of text
    .replace(/\s+/g, ' ')
    .match(/.+?(?:[.!?]+["”’)]*(?=\s|$)|[。！？]+["”’)]*|$)\s*/g) || []) {
    let rest = sentence.trim()
    while (rest.length > most) {
      const cut = Math.max(
        rest.lastIndexOf(', ', most),
        rest.lastIndexOf('; ', most),
        rest.lastIndexOf(' ', most),
      )
      out.push(rest.slice(0, cut > 40 ? cut + 1 : most).trim())
      rest = rest.slice(cut > 40 ? cut + 1 : most).trim()
    }
    if (!rest) continue
    if (out.length && out.at(-1).length + rest.length < most * 0.7) out[out.length - 1] += ' ' + rest
    else out.push(rest)
  }
  return out
}
