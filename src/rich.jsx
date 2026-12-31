import { useEffect, useMemo, useState } from 'react'
import gfm from 'remark-gfm'

const kit = {}
const loaders = {
  code: () => import('rehype-highlight').then((m) => [m.default, { ignoreMissing: true }]),
  math: async () => {
    const [remark, rehype] = await Promise.all([
      import('remark-math'),
      import('rehype-katex'),
      import('katex/dist/katex.min.css'),
    ])
    return {
      remark: [remark.default, { singleDollarTextMath: false }],
      rehype: [rehype.default, { throwOnError: false, output: 'html' }],
    }
  },
}
const outsideCode = (text, change) =>
  text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : change(part)))
    .join('')

export const plainMath = (text) =>
  outsideCode(text, (part) =>
    part
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, body) => '\n$$\n' + body.trim() + '\n$$\n')
      .replace(/\\\((.+?)\\\)/g, (_, body) => '$$' + body.trim() + '$$')
      .replace(
        /(^|[^$\\])\$([^\s$][^$\n]*?[\\^_{}=][^$\n]*?)\$(?!\$|\d)/g,
        (_, before, body) => before + '$$' + body + '$$',
      ),
  )

export function useRich(source, extra) {
  const text = useMemo(() => plainMath(source), [source])
  const wants = [/```/.test(text) && 'code', /\$\$/.test(text) && 'math'].filter(Boolean).join()
  const [, ready] = useState(0)
  useEffect(() => {
    for (const name of wants.split(',').filter((n) => n && !kit[n]))
      loaders[name]().then(
        (value) => {
          kit[name] = value
          ready((n) => n + 1)
        },
        () => {},
      )
  }, [wants])
  const have = wants
    .split(',')
    .filter((n) => kit[n])
    .join()
  return useMemo(() => {
    const on = (name) => have.split(',').includes(name)
    return {
      text,
      remark: [gfm, ...(on('math') ? [kit.math.remark] : [])],
      rehype: [
        ...(on('math') ? [kit.math.rehype] : []),
        ...(on('code') ? [kit.code] : []),
        ...(extra ? [extra] : []),
      ],
    }
  }, [text, have, extra])
}
