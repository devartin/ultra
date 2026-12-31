export function whenStopped(signal) {
  let forget = () => {}
  const stopped = new Promise((_, reject) => {
    if (!signal) return
    const stop = () => reject(signal.reason)
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    forget = () => signal.removeEventListener('abort', stop)
  })
  stopped.catch(() => {})
  return { stopped, forget }
}
export async function unlessStopped(signal, work) {
  const { stopped, forget } = whenStopped(signal)
  try {
    return await Promise.race([work, stopped])
  } finally {
    forget()
  }
}
