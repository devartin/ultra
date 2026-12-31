import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { rendererLicenses } from './notices.mjs'

if (process.platform === 'darwin') await import('./package.mjs')
else {
  await import('./icon.mjs')
  mkdirSync('dist', { recursive: true })
  writeFileSync('dist/LICENSES.renderer.txt', rendererLicenses())
  execSync('npx --yes electron-builder@26.18.0 --publish never', { stdio: 'inherit' })
}
