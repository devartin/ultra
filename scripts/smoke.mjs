import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [program, ...flags] = process.argv.slice(2)
const full = flags.includes('--full')
const place = resolve('output/smoke')
const root = join(place, 'profile-' + Date.now())
mkdirSync(root, { recursive: true })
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
  args: program ? [] : ['.'],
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
    note =
      'FAIL  ' + name + ' ' + String(error.message).split('\n')[0] + (failed ? ' | ' + failed.message : '')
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
    for (const id of ['sd', 'zonos', 'mesh']) await install(id)
    await idle(1500000)
    const bad = (await jobs()).filter((j) => j.mode === 'setup' && j.status !== 'done')
    if (bad.length) throw new Error(bad.map((j) => j.title + ': ' + j.message).join(' | '))
  })
  await step('image', async () => {
    await go('Image')
    await page.waitForTimeout(500)
    await page.locator('.controls summary').click()
    const [width, height, steps] = [0, 1, 2].map((n) => page.locator('.numbers input').nth(n))
    await width.fill('256')
    await height.fill('256')
    await steps.fill('4')
    await page.locator('.composer textarea').fill('A red apple on a table')
    await button('Generate image').click()
    await page.locator('.canvas .preview').waitFor({ timeout: 900000 })
    await page.waitForTimeout(1500)
    const { started, ended } = (await jobs())[0]
    return 'made in ' + Math.round((ended - started) / 1000) + 's'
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
