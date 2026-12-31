export const mac = process.platform === 'darwin'
export const windows = process.platform === 'win32'
export const linux = process.platform === 'linux'
export const exe = (name) => (windows ? name + '.exe' : name)
export const machine = mac ? 'Mac' : windows ? 'PC' : 'computer'
export const inherited = Object.fromEntries(
  [
    ...['PATH', 'HOME', 'TMPDIR', 'LANG', 'SYSTEMROOT', 'SystemRoot', 'SystemDrive', 'windir', 'ComSpec'],
    ...['PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles'],
  ]
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]),
)
