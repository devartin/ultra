import { _electron } from 'playwright-core'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
const dir = 'output/playwright'
await mkdir(dir, { recursive: true })
const flags = process.argv.slice(2)
const root = resolve(flags.includes('fresh') ? 'output/ui-fresh-' + Date.now() : 'output/test-data')
const built = flags.includes('built')
if (flags.includes('profile') && flags.some((f) => !['profile', 'built', 'small'].includes(f)))
  throw new Error('Run interactive checks in an isolated profile.')
const app = await _electron.launch({
  executablePath:
    process.env.ULTRA_TEST_APP ||
    (built
      ? resolve('release/Ultra.app/Contents/MacOS/Ultra')
      : resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')),
  args: built ? [] : ['.'],
  env: flags.includes('profile') ? process.env : { ...process.env, ULTRA_TEST_ROOT: root },
  timeout: 25000,
})
app.process().stderr.on('data', (b) => console.log('stderr:', b.toString().slice(-500)))
const page = await app.firstWindow({ timeout: 20000 })
const issues = []
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    issues.push(msg.text())
    console.log('ERROR', msg.text())
  }
})
page.on('pageerror', (e) => {
  issues.push(e.message)
  console.log('ERROR', e.message)
})
page.setDefaultTimeout(8000)
const snap = async (id) => {
  await page.waitForTimeout(375)
  await page.screenshot({ path: dir + '/' + id + '.png', scale: 'css' })
}
const btn = (name) => page.getByRole('button', { name, exact: true })
const go = async (name) => {
  await page.locator('aside').getByRole('button', { name, exact: true }).click()
}
const end = async (ms = 60000) => {
  await page.locator('.result').waitFor()
  await page
    .locator('.result')
    .getByRole('button', { name: /Export/ })
    .waitFor({ timeout: ms })
}
try {
  await page.locator('.hero').waitFor()
  await snap(flags.includes('fresh') ? 'home-fresh' : 'home')
  if (flags.includes('profile')) {
    await go('Models')
    await btn('Recommended').click()
    await page.locator('.action.installed').nth(4).waitFor()
    await snap('ready')
  }
  if (flags.includes('small')) {
    const w = await app.browserWindow(page)
    await w.evaluate((win) => win.setSize(900, 680))
    await snap('small')
    await w.evaluate((win) => win.setSize(1340, 880))
  }
  if (flags.includes('extra')) {
    await go('Tools')
    await btn('Community projects').click()
    await page
      .locator('.toolgrid .panel')
      .filter({ hasText: 'inside-llm' })
      .getByRole('button', { name: 'Open Chat' })
      .click()
    await page.locator('.composer textarea').fill('How many days are in a week? Answer in one sentence.')
    await btn('Send message').click()
    await page.locator('.tokens').waitFor({ timeout: 30000 })
    await page.locator('.tokens summary').click()
    await snap('tokens')
    await btn('Send to Voice').click()
    await page.getByRole('heading', { name: 'Voice' }).waitFor()
    if (!(await page.locator('textarea').first().inputValue())) throw Error('No script in Voice')
    await go('Video')
    await page.getByLabel('Engine').selectOption('4d')
    await btn('Setup guide').click()
    await snap('4d-guide')
    await page.keyboard.press('Escape')
    await go('Tools')
    await btn('Community projects').click()
    await btn('Start engine').click()
    await btn('Stop engine').waitFor({ timeout: 90000 })
    const child = app.waitForEvent('window', { timeout: 20000 })
    await btn('Open editor').click()
    const graph = await child
    await graph.waitForLoadState()
    await graph.waitForTimeout(3500)
    await graph.screenshot({ path: dir + '/editor.png', scale: 'css' })
    await graph.close()
    await btn('Stop engine').click()
    await btn('Start engine').waitFor({ timeout: 30000 })
    await go('Image')
    await btn('Try an example').click()
    await btn('Generate image').click()
    await page.locator('.canvas').getByRole('button', { name: 'Cancel' }).click()
    await page.locator('.canvas').getByText('Cancelled').waitFor()
    await go('Library')
    await snap('library')
  }
  if (flags.includes('walk')) {
    for (const title of ['Chat', 'Image', 'Video', '3D', 'Voice', 'Tools', 'Settings', 'Models', 'Library']) {
      await go(title)
      await snap(title.replaceAll(' ', '-') + '-fresh')
    }
    await go('Models')
    await btn('Discover').click()
    await page
      .getByPlaceholder('Search by name, or paste a Hugging Face link…')
      .fill('bartowski/SmolLM2-135M-Instruct-GGUF')
    await page.keyboard.press('Enter')
    await page
      .locator('.filerow', { hasText: 'SmolLM2-135M-Instruct-Q4_K_M.gguf' })
      .waitFor({ timeout: 30000 })
    await snap('hubfiles')
    await page
      .locator('.filerow')
      .filter({ hasText: 'SmolLM2-135M-Instruct-Q4_K_M.gguf' })
      .getByText('Download')
      .click()
    await page
      .locator('.filerow')
      .filter({ hasText: 'SmolLM2-135M-Instruct-Q4_K_M.gguf' })
      .getByText('Open')
      .waitFor({ timeout: 100000 })
    await btn('Installed').click()
    await snap('installed')
  }
  if (flags.includes('chat')) {
    await go('Chat')
    await page.locator('.composer textarea').fill('What color is a ripe banana? Answer briefly.')
    await btn('Send message').click()
    await btn('Export Markdown').last().waitFor({ timeout: 60000 })
    await snap('conversation')
    console.log('chat', await page.locator('.prose').last().innerText())
    await page.locator('.composer textarea').fill('What fruit did we discuss?')
    await btn('Send message').click()
    await page
      .locator('.exchange')
      .nth(1)
      .getByRole('button', { name: 'Export Markdown' })
      .waitFor({ timeout: 60000 })
    console.log('follow-up', await page.locator('.prose').last().innerText())
  }
  if (flags.includes('media')) {
    await go('Voice')
    await page.getByLabel('Engine').selectOption('system')
    await btn('Try an example').click()
    await btn('Generate speech').click()
    await end()
    await page.locator('audio').evaluate((el) => el.play())
    await snap('voice')
    await page.getByLabel('Engine').selectOption('zonos')
    if (!(await page.locator('textarea').first().inputValue()))
      throw Error('Voice script lost on model change')
    await btn('Generate speech').click()
    await end()
    await snap('zonos')
    await page.locator('audio').evaluate((el) => el.play())
    await go('3D')
    await page.locator('input[type=file]').setInputFiles('output/test-data/fixture-cube.png')
    await btn('Generate 3D model').click()
    await end()
    await page.locator('.meshbox canvas').waitFor()
    await snap('3d')
    await go('Image')
    await btn('Try an example').click()
    await btn('Generate image').click()
    await end(100000)
    await page.locator('.preview').evaluate((img) => img.decode())
    await snap('image')
    await btn('More').first().click()
    await btn('Make 3D').click()
    await page.getByText('image.png', { exact: true }).waitFor()
    await go('Library')
    await snap('collection')
  }
  if (flags.includes('video')) {
    await go('Video')
    await btn('Try an example').click()
    await btn('Generate video').click()
    await snap('wan-start')
    await end(900000)
    await page.locator('video').evaluate((el) => el.play())
    await snap('wan')
  }
  if (flags.includes('walk') || flags.includes('media')) {
    await go('Activity')
    await snap('queue')
  }
  if (issues.length) throw new Error(issues.join('\n'))
  console.log('PASS', flags.join(' '))
} catch (e) {
  await snap('failure')
  console.error(
    e,
    await page
      .locator('body')
      .innerText()
      .then((x) => x.slice(-900)),
  )
  process.exitCode = 1
} finally {
  await app.close()
}
