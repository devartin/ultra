import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { join, resolve } from 'node:path'

const [program, ...flags] = process.argv.slice(2)
const full = flags.includes('--full')
const deep = flags.includes('--deep')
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
const idle = (timeout) => page.waitForFunction(() => !document.querySelector('.nav em'), null, { timeout })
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
  await page.getByLabel('Regenerate answer').waitFor({ timeout: 120000 })
  await page.waitForTimeout(900)
  await page.getByLabel('Copy answer').last().click()
  await page.waitForTimeout(300)
  if (!/paris/i.test(await app.evaluate(({ clipboard }) => clipboard.readText())))
    throw new Error('Copy did not work')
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
    await button('Dictate').click()
    await page.waitForTimeout(6000)
    await button('Finish dictating').click()
    await page.waitForFunction(() => document.querySelector('.composer textarea').value.length > 4, null, {
      timeout: 90000,
    })
    const heard = await page.locator('.composer textarea').inputValue()
    await page.locator('.composer textarea').fill('')
    return JSON.stringify(heard.slice(0, 120))
  })
  await step('talk', async () => {
    await button('Talk').click()
    await page.locator('.is-speaking').waitFor({ timeout: 180000 })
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
    await page.locator('.canvas .preview').waitFor({ timeout: 600000 })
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
    await page.locator('.clear .preview').waitFor({ timeout: 120000 })
  })
  await step('3d', async () => {
    await go('3D')
    await page.locator('input[type=file]').setInputFiles(resolve('docs/examples/cube.png'))
    await button('Generate 3D model').click()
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
await step('share a model', async () => {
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
