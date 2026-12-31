import { execFile } from 'node:child_process'
import { stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { launch } from './native.mjs'
import { mac, windows } from './platform.mjs'

const run = promisify(execFile)
const quiet = { windowsHide: true, maxBuffer: 8e6, timeout: 30000 }
const powershell = (script) => [
  '-NoProfile',
  '-NonInteractive',
  '-EncodedCommand',
  Buffer.from(
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; " + script,
    'utf16le',
  ).toString('base64'),
]
const listed = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
(New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | Where-Object Enabled |
ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }`
const spoken = `$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($env:ULTRA_VOICE) { $s.SelectVoice($env:ULTRA_VOICE) }
$s.Rate = [int]$env:ULTRA_RATE
$s.SetOutputToWaveFile($env:ULTRA_OUT)
$s.Speak([IO.File]::ReadAllText($env:ULTRA_TEXT, [Text.Encoding]::UTF8))
$s.Dispose()`

export async function systemVoices() {
  const names = []
  const add = (name, language) => {
    if (name && !names.some((v) => v.name === name)) names.push({ name, language })
  }
  if (mac) {
    const { stdout } = await run('/usr/bin/say', ['-v', '?'], quiet)
    for (const row of stdout.split('\n')) {
      const m = row.match(/^(.+?)\s+(\w+_\w+)\s+#/)
      if (m) add(m[1].trim(), m[2])
    }
  } else if (windows) {
    const { stdout } = await run('powershell.exe', powershell(listed), quiet)
    for (const row of stdout.split(/\r?\n/)) add(...row.trim().split('|'))
  } else {
    const { stdout } = await run('espeak-ng', ['--voices'], quiet)
    for (const row of stdout.split('\n').slice(1)) {
      const [, , language, , name] = row.split(/\s+/)
      if (name) add(name.replaceAll('_', ' '), language)
    }
  }
  return names
}

export async function speak({ prompt, voice, rate, outputDir, signal }) {
  const file = join(outputDir, 'speech.wav')
  const source = join(outputDir, 'speech.txt')
  await writeFile(source, prompt)
  try {
    if (mac) {
      const format = ['--file-format=WAVE', '--data-format=LEI16@22050']
      const chosen = voice ? ['-v', voice] : []
      await launch('/usr/bin/say', ['-o', file, ...format, '-r', String(rate), ...chosen, '-f', source], {
        signal,
      }).done
    } else if (windows) {
      const env = {
        ...process.env,
        ULTRA_VOICE: voice || '',
        ULTRA_RATE: String(Math.max(-10, Math.min(10, Math.round((rate - 165) / 17)))),
        ULTRA_OUT: file,
        ULTRA_TEXT: source,
      }
      await launch('powershell.exe', powershell(spoken), { signal, env }).done
    } else {
      const language = (await systemVoices()).find((v) => v.name === voice)?.language || 'en'
      await launch('espeak-ng', ['-v', language, '-s', String(rate), '-w', file, '-f', source], { signal })
        .done
    }
    if ((await stat(file)).size < 60) throw new Error('No audio returned. Try a different system voice.')
    return ['speech.wav']
  } finally {
    await unlink(source).catch(() => {})
  }
}
