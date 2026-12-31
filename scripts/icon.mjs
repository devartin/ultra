import sharp from 'sharp'
import { readFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
const mark = await readFile('public/mark.svg', 'utf8')

const gels = ['#7fb2ff', '#ff9d42', '#ff8ab8', '#62cf8c', '#ffd53d']
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><clipPath id="card"><rect x="92" y="92" width="840" height="840" rx="188"/></clipPath><g clip-path="url(#card)"><rect width="1024" height="1024" fill="#dcddde"/>' +
  gels.map((c, i) => `<rect x="${92 + i * 168}" y="744" width="168" height="188" fill="${c}"/>`).join('') +
  '</g>' +
  mark.replace('<svg ', '<svg x="282" y="196" width="460" height="426" ') +
  '</svg>'
await mkdir('output/Ultra.iconset', { recursive: true })
await sharp(Buffer.from(svg)).png().toFile('output/icon.png')
if (process.platform === 'darwin')
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2])
      await sharp(Buffer.from(svg))
        .resize(size * scale)
        .png()
        .toFile('output/Ultra.iconset/icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png')
if (process.platform === 'darwin')
  execFileSync('iconutil', ['-c', 'icns', 'output/Ultra.iconset', '-o', 'output/Ultra.icns'])
