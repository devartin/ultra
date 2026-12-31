import React, { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { bytes, call, modelName, useApp } from './shared'

let known
export default function Neighbours() {
  const { state, request, flash } = useApp()
  const [list, set] = useState(known || []),
    [busy, work] = useState('')
  useEffect(() => {
    let live = true
    call('neighbours').then(
      (found) => {
        known = found
        if (live) set(found)
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [state.library.length])
  const apps = Object.entries(Object.groupBy(list, (f) => f.app))
  if (!apps.length) return null
  return (
    <div className="neighbours">
      {apps.map(([app, files]) => {
        const models = files.filter((f) => !f.projector)
        return (
          <div className="neighbour" key={app} data-gel="chat">
            <div className="flex1">
              <b>
                {models.length === 1 ? 'A model' : models.length + ' models'} from {app} will work here
              </b>
              <span className="ellipsis">
                {models.map((f) => modelName(f.repo + '/' + f.path)).join(', ')}
              </span>
            </div>
            <span className="amount">{bytes(files.reduce((n, f) => n + f.size, 0))}, no extra space</span>
            <button
              className="btn primary"
              disabled={!!busy}
              onClick={async () => {
                work(app)
                const count = await request('borrow', { app })
                work('')
                if (count === false) return
                known = undefined
                set((now) => now.filter((f) => f.app !== app))
                flash(models.length === 1 ? 'Ready to use.' : models.length + ' models are ready to use.')
              }}
            >
              {busy === app ? 'Adding' : <Check />}
              {busy === app ? '' : models.length === 1 ? 'Use it' : 'Use them'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
