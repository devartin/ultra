import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { join, resolve } from 'node:path'

const flags = process.argv.slice(2)
const program = flags.find((word) => !word.startsWith('--'))
const full = flags.includes('--full')
const deep = flags.includes('--deep')
const models = flags.includes('--models')
const place = resolve('output/smoke')
const root = join(place, 'profile-' + Date.now())
mkdirSync(root, { recursive: true })
const speech = readFileSync('docs/examples/welcome.wav')
const voice = Buffer.concat([speech, Buffer.alloc(speech.readUInt32LE(28) * 3)])
voice.writeUInt32LE(voice.length - 8, 4)
voice.writeUInt32LE(voice.length - speech.indexOf('data') - 8, speech.indexOf('data') + 4)
const microphone = join(place, 'microphone.wav')
writeFileSync(microphone, voice)
await sharp({ create: { width: 64, height: 64, channels: 3, background: '#d2552b' } })
  .png()
  .toFile(join(place, 'small.png'))
const sound = [
  '--use-fake-device-for-media-stream',
  '--use-file-for-fake-audio-capture=' + microphone,
  '--disable-features=AudioServiceSandbox,AudioServiceOutOfProcess',
]
const app = await _electron.launch({
  executablePath:
    program ||
    resolve(
      'node_modules/electron/dist',
      process.platform === 'darwin'
        ? 'Electron.app/Contents/MacOS/Electron'
        : process.platform === 'win32'
          ? 'electron.exe'
          : 'electron',
    ),
  args: [...(program ? [] : ['.']), ...sound],
  env: { ...process.env, ULTRA_TEST_ROOT: root },
  timeout: 60000,
})
const page = await app.firstWindow({ timeout: 60000 })
page.setDefaultTimeout(20000)
const problems = []
page.on('pageerror', (error) => problems.push(error.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const go = (name) => page.locator('aside').getByRole('button', { name, exact: true }).click()
const idle = async (timeout) => {
  await page.waitForTimeout(700)
  await page.waitForFunction(() => !document.querySelector('.nav em'), null, { timeout })
}
const jobs = () => page.evaluate(async () => (await window.ultra.call('inspect')).jobs)
async function step(name, action) {
  const started = Date.now()
  let note
  try {
    note = 'ok    ' + name + ' ' + ((await action()) ?? '')
  } catch (error) {
    const failed = (await jobs().catch(() => [])).find((j) => j.status === 'failed')
    const shown = await page.locator('.toast.error').allInnerTexts()
    note =
      'FAIL  ' +
      name +
      ' ' +
      String(error.message).split('\n')[0] +
      (failed ? ' | ' + failed.message : '') +
      (shown.length ? ' | ' + shown.join(' ') : '')
    problems.push(note)
  }
  console.log(note + ' (' + ((Date.now() - started) / 1000).toFixed(1) + 's)')
  await page.screenshot({ path: join(place, name.replaceAll(' ', '-') + '.png') }).catch(() => {})
}
function pdf(lines) {
  const stream = 'BT /F1 14 Tf 60 760 Td 20 TL ' + lines.map((l) => '(' + l + ') Tj T*').join(' ') + ' ET'
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const places = parts.map((part, i) => {
    const at = body.length
    body += i + 1 + ' 0 obj\n' + part + '\nendobj\n'
    return at
  })
  const table = places.map((at) => String(at).padStart(10, '0') + ' 00000 n \n').join('')
  return (
    body +
    'xref\n0 6\n0000000000 65535 f \n' +
    table +
    'trailer << /Size 6 /Root 1 0 R >>\nstartxref\n' +
    body.length +
    '\n%%EOF'
  )
}

await page.locator('.hero').waitFor({ timeout: 60000 })
await step('home', async () =>
  page.evaluate(async () => {
    const { system, voices } = await window.ultra.call('inspect')
    return system.cpu + ', ' + voices.length + ' system voices'
  }),
)
await step('first run', async () => {
  const kits = await page.locator('.kit').allInnerTexts()
  if (kits.length !== 6) throw new Error('Expected six studios to choose from')
  return (await page.locator('.welcome .primary').innerText()).replace(/\s+/g, ' ')
})
await step('home follows the words', async () => {
  const box = page.locator('.hero textarea')
  await page.getByRole('tab', { name: 'Voice' }).click()
  await box.pressSequentially('draw a yellow star')
  await page.locator('.gels [aria-selected=true]', { hasText: 'Image' }).waitFor()
  await box.fill('')
  await box.pressSequentially('why is the sky blue?')
  await page.locator('.gels [aria-selected=true]', { hasText: 'Chat' }).waitFor()
  await box.fill('')
})
await step('first question with nothing installed', async () => {
  await page.locator('.hero textarea').fill('What is the capital of France? One word.')
  await button('Ask').click()
  await page.locator('.fetching').waitFor()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(place, 'fetching.png') })
  await idle(1200000)
  const job = (await jobs()).find((j) => j.mode === 'chat')
  if (job.status !== 'done' || !/paris/i.test(job.text)) throw new Error(job.message + ' ' + job.text)
  return JSON.stringify(job.text.slice(0, 60)) + ' from ' + job.model.split('/').at(-1)
})
const answer = async (prompt) => {
  await page.locator('.composer textarea').fill(prompt)
  await page.keyboard.press('Enter')
  await idle(600000)
  const [job] = await jobs()
  if (job.status !== 'done') throw new Error(job.message)
  await page.waitForTimeout(1300)
  return job
}
await step('works out a sum', async () => {
  const job = await answer('What is 17% of 2340, plus 12.5?')
  if (!job.steps?.some((s) => /^410\.3/.test(s.output)) || !/410\.3/.test(job.text))
    throw new Error(JSON.stringify(job.steps) + ' ' + job.text)
  return JSON.stringify(job.text.slice(0, 80))
})
await step('adds up a spreadsheet', async () => {
  const rows = Array.from(
    { length: 150 },
    (_, i) => ['Tesco', 'Boots', 'Shell'][i % 3] + ',' + (i * 1.37 + 3).toFixed(2),
  )
  const right = rows.filter((r) => r.startsWith('Boots')).reduce((n, r) => n + Number(r.split(',')[1]), 0)
  const file = join(place, 'spending.csv')
  writeFileSync(file, 'shop,amount\n' + rows.join('\n'))
  await button('New chat').click()
  await page.waitForTimeout(500)
  await page.getByLabel('Add documents').setInputFiles(file)
  await page.locator('.clip').waitFor()
  const job = await answer('What is the total amount spent at Boots?')
  const said = (job.steps || []).map((s) => s.output).join(' ')
  if (!said.includes(String(Math.trunc(right))))
    throw new Error('Expected ' + right.toFixed(2) + ', got ' + said + ' ' + job.text)
  return right.toFixed(2) + ' ' + JSON.stringify(job.text.slice(0, 90))
})
await step('looks up a fact', async () => {
  await button('New chat').click()
  await page.waitForTimeout(500)
  await button('Look things up on Wikipedia').click()
  await page.waitForTimeout(400)
  const job = await answer('Who designed the Sydney Opera House, and when did it open?')
  await button('Stop looking things up').click()
  const links = (job.steps || []).flatMap((s) => s.links || [])
  if (!links.length || !/utzon/i.test(job.text) || !/1973/.test(job.text))
    throw new Error(JSON.stringify(job.steps) + job.text)
  return JSON.stringify(job.text.slice(0, 120))
})
await step('model download', async () => {
  await go('Models')
  await page.getByLabel('Search models').fill('https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF')
  await page.locator('.best .btn').click({ timeout: 40000 })
  await page.locator('.best').getByRole('button', { name: 'Open' }).waitFor({ timeout: 240000 })
})
await step('chat', async () => {
  await page.locator('.best').getByRole('button', { name: 'Open' }).click()
  await page.locator('.composer textarea').fill('What is the capital of France? One word.')
  await page.keyboard.press('Enter')
  for (let i = 0; i < 600; i++) {
    const [job] = await jobs()
    if (
      /capital of France\? One word/.test(job.prompt) &&
      job.status !== 'queued' &&
      job.status !== 'running'
    )
      break
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(900)
  if ((await page.locator('.bubble').count()) !== 1)
    throw new Error('Opening a model did not start a new chat')
  await page.getByLabel('Copy answer').last().click()
  const flat = (text) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const shown = flat(await page.locator('.prose').last().innerText())
  let copied = ''
  for (let i = 0; i < 20 && copied !== shown; i++) {
    await page.waitForTimeout(150)
    copied = flat(await app.evaluate(({ clipboard }) => clipboard.readText()))
  }
  if (!shown || copied !== shown) throw new Error('Copied "' + copied + '" instead of "' + shown + '"')
  const { speed } = (await jobs())[0]
  return (
    JSON.stringify(await page.locator('.prose').last().innerText()) + ' at ' + Math.round(speed) + ' tokens/s'
  )
})
await step('document', async () => {
  const file = join(place, 'badge.pdf')
  writeFileSync(file, pdf(['Visitor handbook', 'Every visitor wears a teal badge at all times.']))
  await button('New chat').click()
  await page.waitForTimeout(500)
  await page.getByLabel('Add documents').setInputFiles(file)
  await page.locator('.clip').waitFor()
  await page.locator('.composer textarea').fill('What colour badge does a visitor wear?')
  await page.keyboard.press('Enter')
  await page.locator('.sources').waitFor({ timeout: 120000 })
  await page.locator('.sources summary').click()
  await page.waitForTimeout(700)
  const source = await page.locator('.sources li').first().innerText()
  if (!/badge\.pdf, page 1/.test(source) || !/teal/.test(source)) throw new Error('Wrong source: ' + source)
  return JSON.stringify(await page.locator('.prose').last().innerText())
})
await step('system voice', async () => {
  await go('Voice')
  await page.getByLabel('Engine').selectOption('system')
  await page.locator('.composer textarea').fill('Ultra is speaking on this machine.')
  await button('Generate speech').click()
  await page.locator('.player .bars i').first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(800)
  return page.locator('.player .sub').innerText()
})
if (full) {
  const install = (id) => page.evaluate((id) => window.ultra.call('setup', { id }), id)
  await step('large downloads', async () => {
    for (const id of ['sd', 'zonos', 'mesh', 'listen', 'enlarge']) await install(id)
    await idle(1500000)
    const bad = (await jobs()).filter((j) => j.mode === 'setup' && j.status !== 'done')
    if (bad.length) throw new Error(bad.map((j) => j.title + ': ' + j.message).join(' | '))
  })
  await step('image', async () => {
    await go('Image')
    await page.waitForTimeout(500)
    await page.locator('.controls summary').click()
    for (const [name, value] of Object.entries({ Width: '256', Height: '256', Steps: '4' }))
      await page.locator('.numbers').getByLabel(name, { exact: true }).fill(value)
    await page.locator('.composer textarea').fill('A red apple on a table')
    await button('Generate image').click()
    await page.locator('.canvas .preview').waitFor({ timeout: 900000 })
    await page.waitForTimeout(1500)
    const { started, ended } = (await jobs())[0]
    return 'made in ' + Math.round((ended - started) / 1000) + 's'
  })
  await step('picture in a chat', async () => {
    await go('Chat')
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.locator('.composer textarea').fill('draw a yellow star')
    await page.locator('.plan b').waitFor()
    await page.evaluate(async () => {
      const { library, jobs } = await window.ultra.call('inspect')
      const pick = (test) => {
        const file = library.find(test)
        return file.repo + '/' + file.path
      }
      await window.ultra.call('generate', {
        mode: 'image',
        preset: 'sd',
        inChat: true,
        asked: 'draw a yellow star',
        prompt: 'a yellow star',
        width: 256,
        height: 256,
        steps: 4,
        model: pick((f) => /emaonly/.test(f.path)),
        thread: jobs.find((j) => j.mode === 'chat').thread,
      })
    })
    await idle(900000)
    const job = (await jobs())[0]
    if (job.status !== 'done' || !job.thread) throw new Error(job.message)
  })
  await step('transcribe', async () => {
    await go('Listen')
    await page.getByLabel('Choose a recording').setInputFiles(resolve('docs/examples/welcome.wav'))
    await page.locator('.lines p').first().waitFor({ timeout: 240000 })
    const text = await page.locator('.lines').innerText()
    if (!/ultra|welcome|local|studio/i.test(text)) throw new Error('Heard: ' + text)
    return JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 140))
  })
  await step('dictate', async () => {
    await go('Chat')
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.locator('.composer textarea').fill('')
    await button('Dictate').click()
    await page.waitForTimeout(6000)
    await button('Finish dictating').click()
    await page.waitForFunction(() => document.querySelector('.composer textarea').value.length > 4, null, {
      timeout: 90000,
    })
    const heard = await page.locator('.composer textarea').inputValue()
    await page.locator('.composer textarea').fill('')
    if (!/ultra|welcome|local|studio|creative/i.test(heard)) throw new Error('Heard: ' + heard)
    return JSON.stringify(heard.slice(0, 120))
  })
  await step('talk', async () => {
    await button('Talk').click()
    await page
      .locator('.is-speaking')
      .waitFor({ timeout: 180000 })
      .catch(async (error) => {
        await page.keyboard.press('Escape')
        throw error
      })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: join(place, 'talking.png') })
    await page.keyboard.press('Escape')
    await idle(120000)
    return JSON.stringify((await jobs())[0].text.slice(0, 120))
  })
  await step('enlarge', async () => {
    await go('Image')
    await page.getByLabel('Engine').selectOption('enlarge')
    await page.locator('input[type=file]').setInputFiles(join(place, 'small.png'))
    await button('Enlarge picture').click()
    await page.waitForTimeout(600)
    await idle(600000)
    const [job] = await jobs()
    if (job.preset !== 'enlarge' || job.status !== 'done') throw new Error(job.preset + ' ' + job.message)
    await page.waitForTimeout(900)
    const size = await page.locator('.canvas .preview').evaluate((i) => i.decode().then(() => i.naturalWidth))
    if (size !== 256) throw new Error('Expected 256 pixels, got ' + size)
  })
  await step('natural voice', async () => {
    await go('Voice')
    await page.getByLabel('Engine').selectOption('zonos')
    await page.locator('.composer textarea').fill('Hello from Ultra.')
    await button('Generate speech').click()
    await page
      .waitForFunction(() => document.querySelector('.developing'), null, { timeout: 10000 })
      .catch(() => {})
    await idle(600000)
    const job = (await jobs())[0]
    if (job.status !== 'done') throw new Error(job.message)
  })
  await step('cut out', async () => {
    await go('Image')
    await page.getByLabel('Engine').selectOption('cutout')
    await page.locator('input[type=file]').setInputFiles(resolve('docs/examples/cube.png'))
    await button('Remove background').click()
    await page.waitForTimeout(600)
    await idle(600000)
    if ((await jobs())[0].status !== 'done') throw new Error((await jobs())[0].message)
    await page.locator('.clear .preview').waitFor({ timeout: 120000 })
  })
  await step('3d', async () => {
    await go('3D')
    await page.locator('input[type=file]').setInputFiles(resolve('docs/examples/cube.png'))
    await button('Generate 3D model').click()
    await page.waitForTimeout(600)
    await idle(600000)
    if ((await jobs())[0].status !== 'done') throw new Error((await jobs())[0].message)
    await page.locator('.meshbox').waitFor({ timeout: 600000 })
    await page.waitForTimeout(2500)
  })
}
if (deep) {
  const ready = async (data) => {
    await page.evaluate((data) => window.ultra.call('setup', data), data)
    await idle(1500000)
    const job = (await jobs()).find((j) => j.mode === 'setup')
    if (job.status !== 'done') throw new Error(job.message)
  }
  const talk = (data) =>
    page.evaluate(async (data) => {
      const id = await window.ultra.call('generate', {
        mode: 'chat',
        preset: 'chat',
        maxTokens: 700,
        ...data,
      })
      return id
    }, data)
  await step('thinking model', async () => {
    await ready({ id: 'qwen3-4b' })
    const model = 'Qwen/Qwen3-4B-GGUF/Qwen3-4B-Q4_K_M.gguf'
    await talk({ model, think: true, prompt: 'What is 17 + 25? Reply with the number only.' })
    await idle(1200000)
    const [thought] = await jobs()
    if (thought.status !== 'done' || !thought.thinking || !/42/.test(thought.text))
      throw new Error(thought.message + ' ' + thought.text + ' thinking: ' + !!thought.thinking)
    await talk({ model, prompt: 'Name the capital of Italy. One word.' })
    await idle(600000)
    const [plain] = await jobs()
    if (!/rome/i.test(plain.text) || plain.thinking) throw new Error(plain.message + ' ' + plain.text)
    return 'thought for ' + thought.thinking.length + ' characters, ' + Math.round(plain.speed) + ' tokens/s'
  })
  await step('run a page', async () => {
    await go('Chat')
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.getByLabel('Chat model').selectOption('Qwen/Qwen3-4B-GGUF/Qwen3-4B-Q4_K_M.gguf')
    await page
      .locator('.composer textarea')
      .fill(
        'Write a very short complete HTML page with one button labelled Press. Reply with only the html code block.',
      )
    await page.keyboard.press('Enter')
    await idle(900000)
    await page.waitForTimeout(1500)
    await button('Run it').first().click()
    await page.frameLocator('.stage iframe').locator('button').first().waitFor()
  })
  await step('model that sees', async () => {
    const repo = 'ggml-org/SmolVLM-500M-Instruct-GGUF'
    await ready({
      id: 'files',
      repo,
      paths: ['SmolVLM-500M-Instruct-Q8_0.gguf', 'mmproj-SmolVLM-500M-Instruct-Q8_0.gguf'],
    })
    await go('Chat')
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.getByLabel('Chat model').selectOption(repo + '/SmolVLM-500M-Instruct-Q8_0.gguf')
    await page.getByLabel('Add documents').setInputFiles(resolve('docs/examples/cube.png'))
    await page.locator('.clip img').waitFor()
    await page.locator('.composer textarea').fill('What shape and colour is this object?')
    await page.keyboard.press('Enter')
    await idle(900000)
    const [seen] = await jobs()
    if (seen.status !== 'done' || !seen.images?.length) throw new Error(seen.message)
    await page.waitForTimeout(900)
    return JSON.stringify(seen.text.slice(0, 160))
  })
}
if (models) {
  const set = (data) => page.evaluate((data) => window.ultra.call('setup', data), data)
  const get = async (data) => {
    await set(data)
    await idle(2400000)
    const job = (await jobs()).find((j) => j.mode === 'setup')
    if (job.status !== 'done') throw new Error(job.message)
  }
  const free = (test) =>
    page.evaluate(async (test) => {
      const { library } = await window.ultra.call('inspect')
      for (const f of library.filter((f) => new RegExp(test, 'i').test(f.repo + '/' + f.path)))
        await window.ultra.call('removeModel', { repo: f.repo, path: f.path })
    }, test)
  const outcome = async (timeout = 3000000) => {
    await page.waitForTimeout(600)
    await idle(timeout)
    const [job] = await jobs()
    if (job.status !== 'done') throw new Error(job.message)
    await page.waitForTimeout(900)
    return { ...job, took: Math.round((job.ended - job.started) / 1000) + 's' }
  }
  const memory = await page.evaluate(async () => (await window.ultra.call('inspect')).system.memory)
  await step('finds new image models', async () => {
    await go('Models')
    await page.getByLabel('Search models').fill('leejet/FLUX.2-klein-4B-GGUF')
    await page.keyboard.press('Enter')
    await page.locator('.best').waitFor({ timeout: 40000 })
    const best = await page.locator('.best').innerText()
    if (!/helper files/.test(best)) throw new Error('No companion files offered: ' + best)
    return JSON.stringify(best.replace(/\s+/g, ' '))
  })
  const omni = 'ggml-org/LFM3-Omni-2B-GGUF'
  const attach = async (file, prompt, model = omni + '/LFM3-Omni-2B-Q4_K_M.gguf') => {
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.getByLabel('Chat model').selectOption(model)
    await page.getByLabel('Add documents').setInputFiles(file)
    await page.locator('.clip').waitFor({ timeout: 60000 })
    if (prompt) await page.locator('.composer textarea').fill(prompt)
    await page.locator('.send').click()
    const job = await outcome()
    return { ...job, line: JSON.stringify(job.text.slice(0, 200)) + ' in ' + job.took }
  }
  await step('photo with no model that sees', async () => {
    await go('Chat')
    await button('New chat').click()
    await page.waitForTimeout(500)
    await page.getByLabel('Add documents').setInputFiles(resolve('docs/examples/cube.png'))
    await page.locator('.clip img').waitFor()
    await page.locator('.composer textarea').fill('What shape is this object?')
    await page.keyboard.press('Enter')
    await page.locator('.fetching').waitFor()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: join(place, 'fetching-eyes.png') })
    const job = await outcome()
    if (!/cube|box|block/i.test(job.text)) throw new Error(job.text)
    return JSON.stringify(job.text.slice(0, 100)) + ' from ' + job.model.split('/').at(-1)
  })
  if (memory > 12e9) {
    await step('gemma 4 hears', async () => {
      const model = 'unsloth/gemma-4-E4B-it-GGUF/gemma-4-E4B-it-Q4_K_M.gguf'
      const heard = await attach(resolve('docs/examples/welcome.wav'), 'Write down what is said.', model)
      if (!/ultra|welcome|studio/i.test(heard.text)) throw new Error(heard.line)
      return heard.line
    })
    await step('speed file', async () => {
      await page.evaluate(() => window.ultra.call('tune'))
      const { speeds } = await page.evaluate(() => window.ultra.call('inspect'))
      const [[model, speed]] = Object.entries(speeds)
      if (!(speed.plain > 0) || !(speed.boosted > 0)) throw new Error(JSON.stringify(speeds))
      const gain = speed.boosted / speed.plain
      await go('Chat')
      const job = await attach(resolve('docs/examples/cube.png'), 'What colour is this?', model)
      return (
        speed.plain.toFixed(1) +
        ' to ' +
        speed.boosted.toFixed(1) +
        ' tokens/s, ' +
        (gain > 1.08 ? 'kept' : 'left off') +
        ', then ' +
        job.line
      )
    })
    await free('gemma')
  }
  await step('omni model hears', async () => {
    await get({
      id: 'files',
      repo: omni,
      paths: ['LFM3-Omni-2B-Q4_K_M.gguf', 'mmproj-LFM3-Omni-2B-Q8_0.gguf'],
    })
    const { library } = await page.evaluate(() => window.ultra.call('inspect'))
    console.log('      senses ' + JSON.stringify(library.find((f) => f.senses)?.senses))
    await go('Chat')
    const job = await attach(resolve('docs/examples/welcome.wav'), 'What does the speaker say?')
    if (!job.sounds?.length || !/ultra|welcome|local|studio/i.test(job.text)) throw new Error(job.line)
    return job.line
  })
  await step('omni model sees', async () => {
    const job = await attach(resolve('docs/examples/cube.png'), 'What shape is this object?')
    if (!job.images?.length || !/cube|box|block|square/i.test(job.text)) throw new Error(job.line)
    return job.line
  })
  await step('omni model watches', async () => {
    const data = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 })
      const pen = canvas.getContext('2d')
      const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' })
      const chunks = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      const over = new Promise((done) => (recorder.onstop = done))
      recorder.start(200)
      for (let i = 0; i < 60; i++) {
        pen.fillStyle = '#fff'
        pen.fillRect(0, 0, 320, 240)
        pen.fillStyle = '#d21'
        pen.beginPath()
        pen.arc(30 + i * 4.4, 120, 28, 0, 7)
        pen.fill()
        await new Promise((r) => setTimeout(r, 50))
      }
      recorder.stop()
      await over
      return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
    })
    const file = join(place, 'ball.webm')
    writeFileSync(file, Buffer.from(data))
    const job = await attach(file, 'What colour is the ball?')
    if (!job.film || job.images.length < 3 || !/red/i.test(job.text)) throw new Error(job.line)
    return job.images.length + ' frames, ' + job.line
  })
  await step('new voices', async () => {
    await free('LFM3')
    await get({ id: 'kokoro' })
    await go('Voice')
    await page.getByLabel('Engine').selectOption('speech')
    await page.waitForFunction(
      () => document.querySelectorAll('.controls select:last-of-type option').length > 5,
      null,
      { timeout: 90000 },
    )
    const count = await page.locator('.controls label', { hasText: 'Voice' }).locator('option').count()
    await page
      .locator('.composer textarea')
      .fill('Hello from Ultra. This voice runs on this computer, and nothing leaves it.')
    await button('Generate speech').click()
    const job = await outcome()
    await page.locator('.player .bars i').first().waitFor()
    return count + ' voices, ' + (await page.locator('.player .sub').innerText()) + ' in ' + job.took
  })
  await step('read aloud', async () => {
    const size = await page.evaluate(
      async () =>
        (
          await window.ultra.call('utter', {
            text: 'Reading this aloud.',
            model: 'ggml-org/Kokoro-82M-GGUF/Kokoro-82M-F32.gguf',
          })
        ).byteLength,
    )
    if (size < 20000) throw new Error('Only ' + size + ' bytes of sound')
    return size + ' bytes'
  })
  const small = async (values) => {
    if (
      !(await page
        .locator('.controls details')
        .getAttribute('open')
        .catch(() => null))
    )
      await page.locator('.controls summary').click()
    for (const [name, value] of Object.entries(values))
      await page.locator('.numbers').getByLabel(name, { exact: true }).fill(value)
  }
  await step('flux 2 picture', async () => {
    await get({ id: 'flux2' })
    await go('Image')
    await page.waitForTimeout(500)
    await page.getByLabel('Engine').selectOption('sd')
    const steps = await page.locator('.numbers').getByLabel('Steps', { exact: true }).inputValue()
    if (steps !== '4') throw new Error('Expected four steps, got ' + steps)
    await small({ Width: '384', Height: '384' })
    await page.locator('.composer textarea').fill('A green pear on a white table, product photo')
    await button('Generate image').click()
    return 'made in ' + (await outcome()).took
  })
  await step('flux 2 edit', async () => {
    await page.locator('input[type=file]').first().setInputFiles(resolve('docs/examples/cube.png'))
    await page.locator('.composer textarea').fill('Make the object bright blue')
    await button('Generate image').click()
    const job = await outcome()
    if (!job.hasInput) throw new Error('The picture was not used')
    return 'made in ' + job.took
  })
  if (memory > 12e9) {
    await step('z-image picture', async () => {
      await get({ id: 'zimage' })
      await page.evaluate(async () => {
        await window.ultra.call('generate', {
          mode: 'image',
          preset: 'sd',
          model: 'leejet/Z-Image-Turbo-GGUF/z_image_turbo-Q4_K.gguf',
          prompt: 'A red bicycle against a blue wall',
          width: 256,
          height: 256,
          steps: 8,
          guidance: 1,
        })
      })
      await go('Image')
      return 'made in ' + (await outcome()).took
    })
    await step('wan 2.2 from a photo', async () => {
      await free('flux|z_image|Qwen3-4B')
      await get({ id: 'wan22' })
      await go('Video')
      await page.waitForTimeout(500)
      await page.getByLabel('Engine').selectOption('wan22')
      await small({ Width: '256', Height: '160', Frames: '5', Steps: '3' })
      await page.locator('input[type=file]').first().setInputFiles(resolve('docs/examples/cube.png'))
      await page.locator('.composer textarea').fill('The cube slowly turns')
      await button('Generate video').click()
      return 'made in ' + (await outcome()).took
    })
    await step('song', async () => {
      await free('wan')
      await get({ id: 'song' })
      await go('Voice')
      await page.getByLabel('Engine').selectOption('song')
      await page.locator('.controls textarea').first().waitFor()
      await page.evaluate(async () => {
        const { library } = await window.ultra.call('inspect')
        const file = library.find((f) => /YuE2-3B-Q8_0/.test(f.path))
        await window.ultra.call('generate', {
          mode: 'voice',
          preset: 'song',
          model: file.repo + '/' + file.path,
          style: 'gentle acoustic folk, soft female vocals',
          prompt: '[Verse]\nMorning light across the floor\nCoffee steam and an open door',
          limit: 700,
        })
      })
      const job = await outcome()
      await page.locator('.player .bars i').first().waitFor()
      return (await page.locator('.player .sub').innerText()) + ' in ' + job.took
    })
  }
}
await step('share a model', async () => {
  await idle(120000)
  await go('Tools')
  await page.locator('.tool', { hasText: 'Use in other apps' }).click()
  await button('Start sharing').click()
  await page.locator('.station.on').waitFor({ timeout: 90000 })
  await button('Show key').click()
  const [url, key] = await page.locator('.facts dd').allInnerTexts()
  const ask = (headers) =>
    fetch(url + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Say OK' }], max_tokens: 5 }),
    })
  const allowed = await ask({ Authorization: 'Bearer ' + key })
  const refused = await ask({})
  if (allowed.status !== 200 || refused.status !== 401)
    throw new Error(allowed.status + ' and ' + refused.status)
  await button('Stop').click()
  await page.locator('.station:not(.on)').waitFor()
})
await step('library', async () => {
  await go('Library')
  await page.waitForTimeout(700)
  return (await page.locator('.piece').count()) + ' pieces'
})
await step('settings', () => go('Settings'))
await app.close()
if (problems.length) {
  console.error('\n' + problems.join('\n'))
  process.exit(1)
}
console.log('\nEverything passed on ' + process.platform + ' ' + process.arch)
