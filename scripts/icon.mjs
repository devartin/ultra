import sharp from 'sharp'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const paths = (await readFile('public/mark.svg', 'utf8')).match(/<path[^>]*>/g).join('')
const looks = {
  light: { paper: ['#ffffff', '#e4e5e7'], ink: '#17181a', rim: ['#fff', 0.9, '#000', 0.14] },
  dark: { paper: ['#303133', '#131415'], ink: '#f6f6f7', rim: ['#fff', 0.26, '#000', 0.4] },
}
const card =
  'M' +
  Array.from({ length: 240 }, (_, i) => {
    const angle = (i / 240) * Math.PI * 2
    const place = (v) => (512 + Math.sign(v) * Math.abs(v) ** (2 / 5.2) * 412).toFixed(2)
    return place(Math.cos(angle)) + ' ' + place(Math.sin(angle))
  }).join('L') +
  'Z'
const svg = (body) =>
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">' + body + '</svg>')

async function mark(ink, width) {
  const drawn = svg(
    `<svg width="1024" height="1024" viewBox="0 0 44 44"><g fill="none" stroke="${ink}" stroke-width="6.3" stroke-linecap="round">${paths}</g></svg>`,
  )
  const cut = await sharp(drawn).trim().resize({ width }).png().toBuffer({ resolveWithObject: true })
  return {
    input: cut.data,
    left: Math.round((1024 - cut.info.width) / 2),
    top: Math.round((1024 - cut.info.height) / 2),
  }
}
async function draw({ paper, ink, rim }) {
  const base = svg(`<defs>
<linearGradient id="paper" x2="0" y2="1"><stop stop-color="${paper[0]}"/><stop offset="1" stop-color="${paper[1]}"/></linearGradient>
<linearGradient id="rim" x2="0" y2="1"><stop stop-color="${rim[0]}" stop-opacity="${rim[1]}"/><stop offset=".5" stop-color="${rim[0]}" stop-opacity=".04"/><stop offset="1" stop-color="${rim[2]}" stop-opacity="${rim[3]}"/></linearGradient>
<filter id="drop" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
<path d="${card}" transform="translate(0 14)" fill="#000" opacity=".28" filter="url(#drop)"/>
<path d="${card}" fill="url(#paper)"/>
<path d="${card}" fill="none" stroke="url(#rim)" stroke-width="4"/>`)
  return sharp(base)
    .composite([await mark(ink, 440)])
    .png()
    .toBuffer()
}

await mkdir('output/Ultra.iconset', { recursive: true })
await mkdir('output/Ultra.icon/Assets', { recursive: true })
for (const [name, look] of Object.entries(looks)) {
  const icon = await draw(look)
  await sharp(icon).toFile(name === 'light' ? 'output/icon.png' : 'output/icon-dark.png')
  await sharp(icon)
    .resize(256, 256, { kernel: 'lanczos3' })
    .png({ palette: true })
    .toFile('public/icon-' + name + '.png')
  await sharp(svg(''))
    .composite([await mark(look.ink, 548)])
    .png()
    .toFile('output/Ultra.icon/Assets/mark-' + name + '.png')
}
const colour = (hex) =>
  'srgb:' + [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5)).join(',') + ',1.00000'
const both = (value) => [{ value: value('light') }, { appearance: 'dark', value: value('dark') }]
await writeFile(
  'output/Ultra.icon/icon.json',
  JSON.stringify(
    {
      'fill-specializations': both((name) => ({ 'linear-gradient': looks[name].paper.map(colour) })),
      groups: [
        {
          layers: [
            {
              glass: false,
              'image-name-specializations': both((name) => 'mark-' + name + '.png'),
              name: 'mark',
            },
          ],
          shadow: { kind: 'none', opacity: 0.5 },
          specular: false,
          translucency: { enabled: false, value: 0.5 },
        },
      ],
      'supported-platforms': { squares: ['macOS'] },
    },
    null,
    2,
  ),
)
if (process.platform === 'darwin') {
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2])
      await sharp('output/icon.png')
        .resize(size * scale, size * scale, { kernel: 'lanczos3' })
        .png()
        .toFile('output/Ultra.iconset/icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png')
  execFileSync('iconutil', ['-c', 'icns', 'output/Ultra.iconset', '-o', 'output/Ultra.icns'])
  await rm('output/adaptive', { recursive: true, force: true })
  await mkdir('output/adaptive', { recursive: true })
  let compiler = ''
  try {
    compiler = execFileSync('xcrun', ['--find', 'actool'], { stdio: 'pipe', encoding: 'utf8' }).trim()
  } catch {
    console.log('Xcode is not installed, so this build keeps the light icon only.')
  }
  if (compiler)
    execFileSync(
      compiler,
      [
        'output/Ultra.icon',
        ...['--compile', 'output/adaptive', '--app-icon', 'Ultra', '--platform', 'macosx'],
        ...['--minimum-deployment-target', '26.0', '--target-device', 'mac'],
        ...['--output-partial-info-plist', 'output/adaptive/partial.plist', '--errors', '--warnings'],
      ],
      { stdio: 'inherit' },
    )
}
