import React, { useState } from 'react'
import { Play, RotateCw, X } from 'lucide-react'
import { IconBtn, call } from './shared'

const base =
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>:root{color-scheme:light}body{margin:16px;font:16px system-ui;background:#fff;color:#151515}</style>'
const catcher = `<pre id="log" style="white-space:pre-wrap;font:14px ui-monospace,monospace"></pre><script>
const log=document.getElementById('log');const show=(...a)=>log.append(a.map(x=>typeof x==='object'?JSON.stringify(x,null,2):String(x)).join(' ')+'\\n');
console.log=console.info=console.warn=console.error=show;addEventListener('error',e=>show(e.message));addEventListener('unhandledrejection',e=>show(e.reason));</script>`
export const runnable = (language) => /^(html|svg|xml|javascript|js)$/i.test(language || '')
export function pageFor(language, code) {
  if (/^html$/i.test(language)) return /<html|<!doctype/i.test(code) ? code : base + code
  if (/^(svg|xml)$/i.test(language))
    return (
      base +
      '<style>body{display:grid;place-items:center;min-height:90vh}svg{max-width:100%;height:auto}</style>' +
      code
    )
  return base + catcher + '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>'
}
export default function Run({ language, read }) {
  const [page, open] = useState('')
  const start = async () => open(await call('runCode', { html: pageFor(language, read()) }))
  if (!page)
    return (
      <button className="btn run" onClick={start}>
        <Play />
        Run it
      </button>
    )
  return (
    <div className="stage">
      <div className="row">
        <b>Running</b>
        <span className="sub">It cannot reach the internet or your files.</span>
        <span className="push" />
        <IconBtn label="Start again" onClick={start}>
          <RotateCw />
        </IconBtn>
        <IconBtn label="Stop running" onClick={() => open('')}>
          <X />
        </IconBtn>
      </div>
      <iframe key={page} src={page} sandbox="allow-scripts allow-pointer-lock" title="Running code" />
    </div>
  )
}
