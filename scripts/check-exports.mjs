import { _electron } from 'playwright-core'
import { mkdir, mkdtemp, writeFile, readFile, access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const root = await mkdtemp(resolve('output/export-test-'))
const fixture = join(root, 'local-import.gguf')
await writeFile(fixture, 'local file chooser test')
const destination = join(root, 'export.wav')
const executablePath = resolve(process.env.ULTRA_TEST_APP || 'release/Ultra.app/Contents/MacOS/Ultra')
const app = await _electron.launch({
  executablePath,
  args: [],
  env: { ...process.env, ULTRA_TEST_ROOT: root },
})
try {
  const page = await app.firstWindow()
  await app.evaluate(
    ({ dialog }, { fixture, destination }) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture] })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination })
    },
    { fixture, destination },
  )
  const click = async (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 12000 })
  await click('Model Hub')
  await click('Import model')
  await page.getByText('local-import.gguf', { exact: true }).waitFor()
  const copied = join(root, 'models/Local/Imports/local-import.gguf')
  assert.deepEqual(await readFile(copied), await readFile(fixture))
  await click('Remove file')
  await click('Delete')
  await page.getByText('No local downloads yet').waitFor()
  await assert.rejects(access(copied))
  await access(fixture)
  await click('Voice')
  await click('Try an example')
  await click('Generate speech')
  await click('Export WAV')
  await page.getByText('File saved', { exact: true }).waitFor()
  const job = JSON.parse(await readFile(join(root, 'history.json'), 'utf8'))[0]
  const exported = await readFile(destination)
  assert.equal(exported.toString('ascii', 0, 4), 'RIFF')
  assert.ok(exported.length > 1000)
  assert.deepEqual(exported, await readFile(join(root, 'outputs', job.id, job.files[0])))
  await click('Library')
  await page.locator('.item').first().click()
  await page.locator('.modal audio').evaluate((a) => a.play())
  await click('Delete')
  await page.locator('.modal').last().getByRole('button', { name: 'Delete' }).click()
  await page.getByText('No saved work here yet').waitFor()
  await access(destination)
  console.log('PASS import, remove, WAV export, reopen, playback, delete, source and export preservation')
} finally {
  await app.close()
}
