import { readdirSync, unlinkSync } from 'node:fs'
import { build } from 'esbuild'

await build({
  entryPoints: ['scripts/pdf.mjs'],
  outfile: 'dist/pdf.mjs',
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'none',
  external: ['@napi-rs/canvas'],
  banner: {
    js: "import { createRequire as makeRequire } from 'node:module'; const require = makeRequire(import.meta.url);",
  },
  logLevel: 'error',
})

for (const file of readdirSync('dist/assets'))
  if (/^KaTeX.*\.(ttf|woff)$/.test(file)) unlinkSync('dist/assets/' + file)
