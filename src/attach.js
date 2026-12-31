import { call } from './shared'
import { split } from '../backend/sound.mjs'
import { reader } from '../backend/catalog.mjs'

export function toWav(samples, rate) {
  const wav = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at, value) => [...value].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  wav.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true)
  wav.setUint32(28, rate * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  text(36, 'data')
  wav.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true))
  return new Uint8Array(wav.buffer)
}
async function decode(file, rate) {
  const sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer())
  const mono = new Float32Array(sound.length)
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const channel = sound.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / sound.numberOfChannels
  }
  return mono
}
export const longest = 120
export async function hearing(file, trim) {
  const samples = await decode(file, 16000)
  if (samples.length > longest * 16000 && !trim)
    throw new Error('Attach up to two minutes of sound here. Open longer recordings in Listen.')
  return { name: file.name, data: toWav(samples.subarray(0, longest * 16000), 16000) }
}
export const sample = async (file, rate = 44100) => ({
  name: 'reference.wav',
  data: toWav(await decode(file, rate), rate),
})
async function picture(source, width, height, most) {
  const scale = Math.min(1, most / Math.max(width, height))
  const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale))
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
  return {
    name: 'picture.jpg',
    data: new Uint8Array(await blob.arrayBuffer()),
    url: URL.createObjectURL(blob),
  }
}
export async function seeing(file) {
  const image = await createImageBitmap(file)
  return picture(image, image.width, image.height, 1280)
}
const once = (target, name) =>
  new Promise((done, fail) => {
    target.addEventListener(name, done, { once: true })
    target.addEventListener('error', () => fail(new Error('That video could not be opened.')), { once: true })
  })
export async function watching(file, hears) {
  const url = URL.createObjectURL(file)
  const video = Object.assign(document.createElement('video'), { muted: true, preload: 'auto' })
  try {
    const loaded = once(video, 'loadeddata')
    video.src = url
    await loaded
    if (!Number.isFinite(video.duration)) {
      const end = once(video, 'seeked')
      video.currentTime = 1e7
      await end
    }
    const length = Number.isFinite(video.duration) ? video.duration : video.currentTime
    const count = Math.min(8, Math.max(3, Math.ceil(length / 2)))
    const frames = []
    for (let i = 0; i < count; i++) {
      const there = once(video, 'seeked')
      video.currentTime = (length * (i + 0.5)) / count
      await there
      frames.push(await picture(video, video.videoWidth, video.videoHeight, 768))
    }
    const sound = hears ? await hearing(file, true).catch(() => null) : null
    return { frames, sound }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const plain = (text) => text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[*_#`>|]/g, '')
globalThis.speechSynthesis?.getVoices()
let current

export function hush() {
  speechSynthesis.cancel()
  current?.()
  current = undefined
}
export const utter = (text, model) =>
  call('utter', { text, model }).then(
    (data) => URL.createObjectURL(new Blob([data], { type: 'audio/wav' })),
    () => '',
  )
export function play(url, follow) {
  return new Promise((done) => {
    const sound = new Audio(url)
    const over = () => {
      sound.pause()
      URL.revokeObjectURL(url)
      done()
    }
    current = over
    sound.ontimeupdate = () => follow?.(sound.currentTime / (sound.duration || 1))
    sound.onended = sound.onerror = over
    sound.play().catch(over)
  })
}
const system = (words) =>
  new Promise((done) => {
    const speech = new SpeechSynthesisUtterance(words)
    speech.onend = speech.onerror = done
    speechSynthesis.speak(speech)
  })
export async function aloud(text, library) {
  hush()
  const model = reader(library),
    words = plain(text)
  if (!model) return system(words)
  let live = true
  const parts = split(words, 220)
  const stop = () => (live = false)
  current = stop
  let next = utter(parts[0], model)
  for (let i = 0; i < parts.length && live; i++) {
    const url = await next
    if (!live) break
    next = parts[i + 1] && utter(parts[i + 1], model)
    if (!url && !i) return system(words)
    if (!url) continue
    const playing = play(url)
    const end = current
    current = () => {
      stop()
      end()
    }
    await playing
  }
}
export function voiceName(id) {
  const found = /^([a-z])([fm])_(\w+)$/.exec(id)
  if (!found) return id
  const tongue = {
    a: 'American',
    b: 'British',
    e: 'Spanish',
    f: 'French',
    h: 'Hindi',
    i: 'Italian',
    j: 'Japanese',
    p: 'Portuguese',
    z: 'Chinese',
  }[found[1]]
  return found[3][0].toUpperCase() + found[3].slice(1) + (tongue ? ' (' + tongue + ')' : '')
}
