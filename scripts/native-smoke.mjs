import { chat, speak, diffusion, systemVoices, stopAll } from '../backend/native.mjs'
import { key, packs } from '../backend/catalog.mjs'
import { createHub } from '../backend/hub.mjs'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
const library = await createHub('output/test-data').list()
const outputDir = resolve('output/native-preview')
await mkdir(outputDir, { recursive: true })
const run = {
  library,
  outputDir,
  signal: AbortSignal.timeout(15 * 60 * 1000),
  onProgress: ({ message }) => {
    if (message !== 'Writing…') console.log(message)
  },
  prompt: 'A vivid orange sailboat crosses a blue lake at sunrise',
  negative: '',
  steps: 6,
  guidance: 5,
  seed: 17,
  frames: 9,
  fps: 8,
  width: 320,
  height: 192,
}
for (const id of process.argv.slice(2)) {
  console.time(id)
  try {
    if (id === 'speech') {
      console.log((await systemVoices()).slice(0, 3), await speak({ ...run, rate: 170, voice: 'Samantha' }))
    } else {
      const p = packs.find((p) => p.id === id)
      const opts = { ...run, mode: p.mode, model: key(p.files[0]) }
      if (p.mode === 'chat')
        console.log(
          await chat({
            ...opts,
            messages: [],
            prompt: 'What color is the sky on a clear day?',
            maxTokens: 60,
            temperature: 0.2,
          }),
        )
      else console.log(await diffusion(opts))
    }
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  }
  console.timeEnd(id)
}

stopAll()
