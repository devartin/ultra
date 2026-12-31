import React from 'react'
import { Sparkles } from 'lucide-react'
import { looks } from '../backend/looks.mjs'
import { Glider } from './motion'

const all = [{ id: '', name: 'As described' }, ...looks]
export default function Looks({ value, change }) {
  const step = (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key]
    if (!by) return
    e.preventDefault()
    const next = all[(all.findIndex((l) => l.id === value) + by + all.length) % all.length]
    change(next.id)
    e.currentTarget.querySelector('[data-look="' + next.id + '"]').focus()
  }
  return (
    <div className="looks" role="radiogroup" aria-label="Look" onKeyDown={step}>
      <Glider target="[aria-checked=true] .swatch" watch={value} />
      {all.map(({ id, name }) => (
        <button
          key={id}
          role="radio"
          data-look={id}
          aria-checked={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => change(id)}
        >
          <span className="swatch">
            {id ? <img src={'./looks/' + id + '.webp'} alt="" draggable="false" /> : <Sparkles />}
          </span>
          <span className="ellipsis">{name}</span>
        </button>
      ))}
    </div>
  )
}
