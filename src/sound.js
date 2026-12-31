import { useEffect, useRef, useState } from 'react'

export function useRecorder(onLevel, onLeave) {
  const live = useRef(null),
    opening = useRef(null),
    hear = useRef(onLevel),
    leave = useRef(onLeave)
  hear.current = onLevel
  leave.current = onLeave
  const [on, set] = useState(false)
  async function start() {
    if (live.current || opening.current) return
    const token = (opening.current = {})
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch {
      if (opening.current === token) opening.current = null
      throw new Error(
        'Ultra cannot use the microphone. Allow it in your system’s privacy settings, then try again.',
      )
    }
    if (opening.current !== token) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    opening.current = null
    const context = new AudioContext(),
      meter = context.createAnalyser(),
      samples = new Float32Array(1024),
      chunks = []
    meter.fftSize = 1024
    context.createMediaStreamSource(stream).connect(meter)
    context.resume()
    const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    recorder.start(200)
    const session = { stream, context, recorder, chunks, frame: 0 }
    live.current = session
    const listen = () => {
      session.frame = requestAnimationFrame(listen)
      meter.getFloatTimeDomainData(samples)
      let sum = 0
      for (const v of samples) sum += v * v
      hear.current?.(Math.sqrt(sum / samples.length))
    }
    listen()
    set(true)
  }
  function stop() {
    opening.current = null
    const session = live.current
    live.current = null
    set(false)
    if (!session) return Promise.resolve(null)
    cancelAnimationFrame(session.frame)
    const finish = () => {
      for (const track of session.stream.getTracks()) track.stop()
      session.context.close()
      return new Blob(session.chunks, { type: 'audio/webm' })
    }
    if (session.recorder.state === 'inactive') return Promise.resolve(finish())
    return new Promise((resolve) => {
      session.recorder.onstop = () => resolve(finish())
      session.recorder.stop()
    })
  }
  useEffect(() => () => void stop().then((blob) => blob?.size && leave.current?.(blob)), [])
  return { on, start, stop }
}
export const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer())
export const loudness = (level) => Math.min(1, Math.max(0, (Math.log10(level + 1e-5) + 2.3) / 1.5))
