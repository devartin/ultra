const opening =
  /^(?:(?:hey|hi|ok|okay|please|kindly|now|then|and|ultra)[,!]?\s+|(?:can|could|would|will) you (?:please )?|(?:i want|i need|i'd like|i would like)(?: you)? (?:to )?|let's |lets )/i
const make = '(?:make|create|generate|design|produce|give me|show me|get me|build|have|see)'
const picture = '(?:image|picture|pic|photo|photograph)'
const art =
  '(?:illustration|drawing|painting|sketch|wallpaper|logo|poster|portrait|artwork|icon|sticker|cartoon|render)'
const written =
  '(?!.{0,14}\\b(?:list|table|plan|story|poem|outline|summary|schedule|script|recipe|quiz|essay|email)\\b)'
const patterns = [
  ['3d', new RegExp(`^${make}\\b.{0,24}\\b(?:3d|three.d)\\s+(?:model|object|mesh|version)\\b`, 'i')],
  ['video', /^animate\b/i],
  [
    'video',
    new RegExp(`^${make}\\b${written}.{0,34}\\b(?:video|clip|animation|movie)\\b(?! (?:idea|title))`, 'i'),
  ],
  ['voice', /^narrate\b|^(?:say|speak)\s*:|^(?:say|speak|read)\b.{0,300}\b(?:aloud|out loud)\b/i],
  ['voice', new RegExp(`^${make}\\b.{0,24}\\b(?:voice ?over|narration|audio)\\b`, 'i')],
  [
    'image',
    new RegExp(
      `^${make}\\b${written}.{0,40}\\b(?:${picture}|${art})s?\\b(?! (?:prompt|idea|caption|description|alt)s?\\b)`,
      'i',
    ),
  ],
  [
    'image',
    /^(?:draw|paint|sketch|illustrate|photograph)\b(?! (?:up|out|on|from|attention|conclusions?|a conclusion|the line|a line)\b)/i,
  ],
  ['image', /^imagine\b(?! (?:you|that|if|we|i|how|what|being|having|a world where)\b)/i],
]
const pointing =
  /\b(?:it|this|that|these|those|him|her|them|above|previous|same|the (?:scene|story|poem|character|idea|answer|place|animal|person))\b/i

export function route(text) {
  let rest = text.trim().replace(/\s+/g, ' ')
  for (let last; last !== rest;) {
    last = rest
    rest = rest.replace(opening, '')
  }
  const mode = rest.length < 600 ? patterns.find(([, pattern]) => pattern.test(rest))?.[0] : undefined
  if (!mode) return { mode: 'chat', subject: text.trim(), refers: false }
  let subject = rest
  if (mode === 'voice')
    subject = rest
      .replace(/^(?:say|narrate|speak)\b[:,]?\s*/i, '')
      .replace(/^read\b\s*(?:(?:this|it|that|the following)\b\s*(?=.*:))?/i, '')
      .replace(/\s*\b(?:aloud|out loud)\b[:,]?\s*/i, ' ')
      .trim()
      .replace(/^["“](.+)["”]$/, '$1')
  else
    subject = rest
      .replace(new RegExp(`^${make}\\s+(?:me\\s+|us\\s+)?`, 'i'), '')
      .replace(new RegExp(`^(?:an?|the|some|one)?\\s*${picture}s?\\s+(?:of|showing|with|about)\\s+`, 'i'), '')
      .replace(
        /^(?:an?|the)?\s*(?:short\s+)?(?:video|clip|animation|movie)\s+(?:of|showing|with|about)\s+/i,
        '',
      )
      .replace(/^(?:draw|imagine|photograph|animate)\s+(?:me\s+)?/i, '')
      .replace(/^paint\s+(?:me\s+)?/i, 'a painting of ')
      .replace(/^sketch\s+(?:me\s+)?/i, 'a pencil sketch of ')
      .replace(/^illustrate\s+(?:me\s+)?/i, 'an illustration of ')
  subject = subject.trim() || rest
  return { mode, subject, refers: subject.length < 90 && pointing.test(subject) }
}

const keep = /^(?:please\s+)?(?:remember|keep in mind|don't forget|note)(?:\s+that)?[:,]?\s+(\S.{2,300})$/is
export function worthKeeping(text) {
  const fact = text.trim().match(keep)?.[1].trim()
  return fact && !/\?$/.test(fact) && !/^(?:when|how|what|why|who|the time)\b/i.test(fact)
    ? fact.replace(/\.$/, '')
    : ''
}
