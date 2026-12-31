import { setTimeout as wait } from 'node:timers/promises'
import { mediaClient, imageForm, saveMedia } from './media-client.mjs'

const client = (url) => mediaClient(url, 'TRELLIS Studio', '/api/v1')

async function singleViewProfiles(api, signal) {
  const data = await api('/profiles', { signal, timeout: 5000 })
  if (!Array.isArray(data?.profiles))
    throw new Error('Expected the TRELLIS Studio Desktop API. Check the server port.')
  const profiles = data.profiles
    .filter((profile) => {
      const { id, workflow, settings } = profile
      const preset = settings?.preset || id
      return (
        typeof id === 'string' &&
        workflow?.available === true &&
        !settings?.multiview_only &&
        !/^(direct3d_)|multiview|turnaround/i.test(preset) &&
        !/multiview|turnaround/i.test(id)
      )
    })
    .map((profile) => profile.id)
  const start = data.startup_profile
  if (start && profiles.includes(start)) return [start, ...profiles.filter((p) => p !== start)]
  return profiles
}

export async function inspectTrellis(baseUrl) {
  return { profiles: await singleViewProfiles(client(baseUrl)) }
}

function checkId(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new Error('Invalid TRELLIS Studio ID.')
  return id
}

export async function runTrellis(options) {
  const { baseUrl, model, input, seed, outputDir, onProgress = () => {} } = options
  const api = client(baseUrl)
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(4 * 60 * 60 * 1000)].filter(Boolean))
  signal.throwIfAborted()
  const body = imageForm(input, 'file')
  const profiles = await singleViewProfiles(api, signal)
  const profile_id = model || profiles[0]
  if (!profiles.includes(profile_id))
    throw new Error('Enable a single-image generation profile in TRELLIS Studio.')
  const recipe = { profile_id, name: 'Ultra ' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') }
  if (seed != null && seed !== -1) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647)
      throw new Error('TRELLIS Studio accepts seeds from 0 to 2147483647.')
    recipe.seed = seed
  }
  onProgress({ message: 'Sending source image to TRELLIS Studio', progress: 0.02 })
  const uploaded = await api('/uploads', { body, signal })
  recipe.upload_id = checkId(uploaded?.id)
  signal.throwIfAborted()
  const job = await api('/generations', { body: recipe, signal })
  const id = checkId(job?.id)
  const jobPath = '/jobs/' + id
  try {
    for (;;) {
      const status = await api(jobPath, { signal })
      if (status.state === 'error' || status.state === 'cancelled' || status.operation_error) {
        throw new Error(
          String(
            status.error || status.operation_error || status.stage || 'TRELLIS Studio job stopped.',
          ).slice(0, 700),
        )
      }
      if (status.state === 'done') break
      const percent = Math.max(0, Math.min(100, Number(status.progress) || 0))
      onProgress({ message: status.stage || 'Generating mesh', progress: 0.05 + 0.009 * percent })
      await wait(1000, null, { signal })
    }
  } catch (error) {
    if (signal.aborted) await api(jobPath + '/cancel', { body: {}, timeout: 2500 }).catch(() => {})
    throw error
  }
  onProgress({ message: 'Saving 3D model', progress: 0.97 })
  const response = await api('/models/' + id + '/files/model.glb', { binary: true, signal })
  const name = await saveMedia(response, outputDir, '.glb', signal)
  onProgress({ message: 'Saved', progress: 1 })
  return [name]
}
