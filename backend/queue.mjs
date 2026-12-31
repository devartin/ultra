import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { rm } from 'node:fs/promises'

export const active = (j) => j.status === 'queued' || j.status === 'running'
const modes = ['chat', 'image', 'video', '3d', 'voice', 'listen', 'setup']
const states = ['queued', 'running', 'done', 'failed', 'cancelled']
const checks = {
  title: (v) => typeof v === 'string' || 'Untitled',
  prompt: (v) => typeof v === 'string' || '',
  message: (v) => typeof v === 'string' || '',
  text: (v) => typeof v === 'string' || '',
  created: (v) => Number.isFinite(v) || 0,
  progress: (v) => Number.isFinite(v) || 0,
  files: (v) => (Array.isArray(v) && v.every((name) => typeof name === 'string')) || [],
  images: (v) => (Array.isArray(v) && v.every((name) => typeof name === 'string')) || [],
  sounds: (v) => (Array.isArray(v) && v.every((name) => typeof name === 'string')) || [],
  documents: (v) => (Array.isArray(v) && v.every((f) => typeof f?.id === 'string')) || [],
  sources: (v) => (Array.isArray(v) && v.every((f) => typeof f?.text === 'string')) || [],
}
function mended(job) {
  if (typeof job?.id !== 'string' || !modes.includes(job.mode) || !states.includes(job.status)) return
  const fixed = { ...job }
  for (const [name, check] of Object.entries(checks)) {
    if (!(name in job)) continue
    const verdict = check(job[name])
    if (verdict !== true) fixed[name] = verdict
  }
  return fixed
}
export class Queue {
  constructor(root, notify = () => {}) {
    this.root = root
    this.path = join(root, 'history.json')
    mkdirSync(join(root, 'outputs'), { recursive: true, mode: 0o700 })
    this.jobs = []
    if (existsSync(this.path)) {
      const saved = readFileSync(this.path, 'utf8')
      try {
        const jobs = JSON.parse(saved)
        if (!Array.isArray(jobs)) throw new Error('Invalid history')
        this.jobs = jobs.map(mended).filter(Boolean)
        this.damaged = this.jobs.length < jobs.length
      } catch {
        this.damaged = true
      }
      if (this.damaged) {
        renameSync(this.path, join(root, 'history-damaged-' + Date.now() + '.json'))
        if (this.jobs.length) writeFileSync(this.path, JSON.stringify(this.jobs), { mode: 0o600 })
      }
    }
    for (const job of this.jobs)
      if (active(job)) Object.assign(job, { status: 'cancelled', message: 'Interrupted when Ultra closed' })
    this.notify = notify
    this.work = new Map()
    this.closed = false
  }

  publish(save = true, job) {
    if (save)
      try {
        writeFileSync(this.path + '.tmp', JSON.stringify(this.jobs), { mode: 0o600 })
        renameSync(this.path + '.tmp', this.path)
        this.unsaved = false
      } catch (error) {
        this.unsaved = true
        console.error('History was not saved: ' + error.message)
      }
    this.notify(save ? this.jobs : [job], save)
  }
  add(details, task) {
    if (this.closed) throw new Error('Ultra is closing.')
    if (this.work.size >= 20) throw new Error('The queue is full. Wait for a job to finish.')
    const job = {
      ...details,
      id: details.id || randomUUID(),
      status: 'queued',
      created: Date.now(),
      progress: 0,
      message: 'Waiting',
    }
    this.jobs.unshift(job)
    this.work.set(job.id, { task, controller: new AbortController() })
    this.publish()
    if (this.unsaved) {
      this.jobs.shift()
      this.work.delete(job.id)
      this.notify(this.jobs, true)
      throw new Error('Ultra could not save to your disk. Free up some space, then try again.')
    }
    this.run()
    return job.id
  }

  blocked(job) {
    return !!job.waits && this.jobs.some((j) => j.id === job.waits && active(j))
  }
  run() {
    if (this.closed) return
    for (const job of this.jobs) {
      if (job.status !== 'queued' || !job.waits || this.blocked(job)) continue
      const carrier = this.jobs.find((j) => j.id === job.waits)
      if (carrier?.status === 'done') continue

      this.work.delete(job.id)
      Object.assign(job, {
        status: 'failed',
        message:
          'The download did not finish. ' +
          ((carrier?.status === 'failed' && carrier.message) || 'Try again when you are ready.'),
        ended: Date.now(),
      })
      this.publish()
    }
    for (const [lane, limit] of [
      ['generation', 1],
      ['setup', 1],
      ['download', 2],
    ]) {
      const same = (j) => (j.mode === 'setup' ? j.lane || 'setup' : 'generation') === lane
      let running = this.jobs.filter((j) => same(j) && j.status === 'running').length
      while (running++ < limit) {
        const job = this.jobs.findLast((j) => same(j) && j.status === 'queued' && !this.blocked(j))
        if (!job) break
        this.perform(job)
      }
    }
  }
  async perform(job) {
    const { task, controller } = this.work.get(job.id)
    const { signal } = controller
    Object.assign(job, { status: 'running', message: 'Starting…', started: Date.now() })
    this.publish()
    let last = 0
    const onProgress = (info) => {
      if (signal.aborted || !active(job)) return
      Object.assign(job, info)
      if (Date.now() - last > 90) {
        last = Date.now()
        this.publish(false, job)
      }
    }
    const outputDir = join(this.root, 'outputs', job.id)
    try {
      if (job.mode !== 'setup') mkdirSync(outputDir, { recursive: true, mode: 0o700 })
      const result = await task({ outputDir, signal, onProgress })
      signal.throwIfAborted()
      Object.assign(job, result, { status: 'done', message: 'Complete', progress: 1 })
      for (const j of this.jobs) if (j.waits === job.id) delete j.waits
    } catch (e) {
      Object.assign(job, {
        status: signal.aborted ? 'cancelled' : 'failed',
        message: signal.aborted ? 'Cancelled' : String(e?.message || e).slice(0, 650),
      })
    } finally {
      job.ended = Date.now()
      this.work.delete(job.id)
      this.publish()
      this.run()
    }
  }
  adopt(jobs) {
    this.jobs.unshift(...jobs)
    this.publish()
  }
  cancel(id) {
    const job = this.jobs.find((j) => j.id === id)
    if (!job || !active(job)) return
    this.work.get(id)?.controller.abort()
    if (job.status === 'queued') {
      this.work.delete(id)
      Object.assign(job, { status: 'cancelled', message: 'Cancelled', ended: Date.now() })
    } else job.message = 'Stopping…'
    this.publish()
    this.run()
  }
  async remove(id) {
    const job = this.jobs.find((j) => j.id === id)
    if (!job || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Unknown item.')
    if (active(job)) throw new Error('Stop this job first.')
    await rm(join(this.root, 'outputs', id), { recursive: true, force: true })
    this.jobs = this.jobs.filter((j) => j.id !== id)
    this.publish()
  }
  close() {
    this.closed = true
    for (const id of this.work.keys()) this.cancel(id)
  }
}
