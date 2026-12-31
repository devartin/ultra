export const platform = window.ultra?.platform || 'darwin'
export const mac = platform === 'darwin'
export const machine = mac ? 'Mac' : platform === 'win32' ? 'PC' : 'computer'
export const folders = mac ? 'Finder' : platform === 'win32' ? 'File Explorer' : 'Files'
export const shortcut = (key) => (mac ? '⌘' + key : 'Ctrl+' + key)
export const command = (event) => (mac ? event.metaKey : event.ctrlKey)
