import React, { useState } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { looks } from '../backend/looks.mjs'
import { Glider } from './motion'

const all = [{ id: '', name: 'No look' }, ...looks]
const first = 6
export default function Looks({ value, change }) {
  const [open, unfold] = useState(false)
  const at = all.findIndex((l) => l.id === value)
  const shown = open ? all : at < first ? all.slice(0, first) : [...all.slice(0, first - 1), all[at]]
  const step = (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key]
    if (!by) return
    e.preventDefault()
    const next = shown[(shown.findIndex((l) => l.id === value) + by + shown.length) % shown.length]
    change(next.id)
    e.currentTarget.querySelector('[data-look="' + next.id + '"]').focus()
  }
  return (
    <>
      <div className="looks" role="radiogroup" aria-label="Look" onKeyDown={step}>
        <Glider target="[aria-checked=true] .swatch" watch={value + open} />
        {shown.map(({ id, name }, i) => (
          <button
            key={id}
            role="radio"
            data-look={id}
            aria-checked={value === id}
            tabIndex={value === id ? 0 : -1}
            className={open && i >= first ? 'more' : ''}
            style={{ '--i': i - first }}
            onClick={() => change(id)}
          >
            <span className="swatch">
              {id ? <img src={'./looks/' + id + '.webp'} alt="" draggable="false" /> : <Sparkles />}
            </span>
            <span className="ellipsis">{name}</span>
          </button>
        ))}
      </div>
      <button className="inline self" aria-expanded={open} onClick={() => unfold(!open)}>
        {open ? 'Fewer looks' : 'All ' + looks.length + ' looks'}
        <ChevronDown className={'turn ' + (open ? 'up' : '')} />
      </button>
    </>
  )
}
