import sharp from 'sharp'
import { mkdir, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const mark =
  (await readFile('public/mark.svg', 'utf8'))
    .match(/<path[^>]*>/g)
    .map((p) => p.replace(/\s*\/?>$/, ''))
    .join('/>') + '/>'
const gels = [
  ['#a9ccff', '#5c9bff'],
  ['#ffc188', '#ff8a1f'],
  ['#ffb5d3', '#ff6fa6'],
  ['#96e6b4', '#3fbd72'],
  ['#ffe880', '#ffc814'],
  ['#d5c6ff', '#a086f5'],
]
const card =
  'M' +
  Array.from({ length: 240 }, (_, i) => {
    const angle = (i / 240) * Math.PI * 2
    const place = (v) => (512 + Math.sign(v) * Math.abs(v) ** (2 / 5.2) * 412).toFixed(2)
    return place(Math.cos(angle)) + ' ' + place(Math.sin(angle))
  }).join('L') +
  'Z'
const strip = 824 / 6
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
<defs>
<radialGradient id="paper" cx=".5" cy=".06" r="1"><stop stop-color="#ffffff"/><stop offset=".55" stop-color="#e6e7e8"/><stop offset="1" stop-color="#b9bbbe"/></radialGradient>
<linearGradient id="edge" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".4" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient>
<linearGradient id="ink" x2="0" y2="1"><stop stop-color="#3a3b3d"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>
<linearGradient id="fall" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".5"/><stop offset=".12" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
${gels.map(([a, b], i) => `<linearGradient id="g${i}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".7" stop-color="${b}"/></linearGradient><linearGradient id="s${i}" x2="0" y2="1"><stop stop-color="${b}" stop-opacity="0"/><stop offset="1" stop-color="${b}" stop-opacity=".5"/></linearGradient>`).join('')}
<filter id="drop" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="17"/></filter>
<filter id="soft" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="13"/></filter>
<filter id="glow" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="26"/></filter>
<clipPath id="card"><path d="${card}"/></clipPath>
</defs>
<path d="${card}" transform="translate(0 15)" fill="#000" opacity=".3" filter="url(#drop)"/>
<g clip-path="url(#card)">
<rect width="1024" height="1024" fill="url(#paper)"/>
<g filter="url(#glow)">${gels.map((_, i) => `<rect x="${100 + i * strip}" y="560" width="${strip}" height="190" fill="url(#s${i})"/>`).join('')}</g>
<g>${gels.map((_, i) => `<rect x="${100 + i * strip}" y="742" width="${strip + 0.6}" height="190" fill="url(#g${i})"/>`).join('')}</g>
<rect x="100" y="742" width="824" height="190" fill="url(#fall)"/>
<rect x="100" y="741" width="824" height="3" fill="#fff" opacity=".75"/>
${[1, 2, 3, 4, 5].map((i) => `<rect x="${100 + i * strip - 1}" y="744" width="2" height="190" fill="#000" opacity=".09"/>`).join('')}
</g>
<svg x="290" y="196" width="444" height="404" viewBox="0 0 44 40" overflow="visible" fill="none" stroke-width="6.3" stroke-linecap="round">
<g stroke="#000" opacity=".32" transform="translate(0 2.6)" filter="url(#blur)">${mark}</g>
<g stroke="#17181a">${mark}</g>
</svg>
<path d="${card}" fill="none" stroke="url(#edge)" stroke-width="5"/>
</svg>`.replace('filter="url(#blur)"', 'style="filter:blur(1.3px)"')
await mkdir('output/Ultra.iconset', { recursive: true })
const icon = await sharp(Buffer.from(svg), { density: 72 }).resize(1024).png().toBuffer()
await sharp(icon).toFile('output/icon.png')
if (process.platform === 'darwin') {
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2])
      await sharp(icon)
        .resize(size * scale, size * scale, { kernel: 'lanczos3' })
        .png()
        .toFile('output/Ultra.iconset/icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png')
  execFileSync('iconutil', ['-c', 'icns', 'output/Ultra.iconset', '-o', 'output/Ultra.icns'])
}
