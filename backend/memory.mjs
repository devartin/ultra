import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export function createMemory(root) {
  const file = join(root, 'memory.json')
  let facts = []
  if (existsSync(file))
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      facts = saved.filter((f) => typeof f?.text === 'string' && typeof f.id === 'string')
    } catch {
      renameSync(file, join(root, 'memory-damaged-' + Date.now() + '.json'))
    }
  const save = () => {
    writeFileSync(file + '.tmp', JSON.stringify(facts), { mode: 0o600 })
    renameSync(file + '.tmp', file)
  }
  return {
    list: () => facts,
    add(text) {
      const fact = String(text).trim().slice(0, 300)
      if (fact.length < 3) throw new Error('Write a little more, so it is useful later.')
      const same = facts.find((f) => f.text.toLowerCase() === fact.toLowerCase())
      if (same) return same
      const entry = { id: randomUUID(), text: fact, created: Date.now() }
      facts = [entry, ...facts].slice(0, 60)
      save()
      return entry
    },
    remove(id) {
      facts = facts.filter((f) => f.id !== id)
      save()
    },
    brief: () =>
      facts.length
        ? 'What you know about the person you are helping:\n' + facts.map((f) => '- ' + f.text).join('\n')
        : '',
  }
}
