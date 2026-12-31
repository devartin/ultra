const asking = /^(?:can|could|would|will) you (?:please )?/i
const opening =
  /^(?:(?:hey|hi|ok|okay|please|kindly|now|then|and|ultra)[,!]?\s+|(?:can|could|would|will) you (?:please )?|(?:i want|i need|i'd like|i would like)(?: you)? (?:to )?|let's |lets )/i
const make = '(?:make|create|generate|design|produce|give me|show me|get me|build)'
const between =
  '(?:\\s+(?!(?:how|what|why|where|when|which|who|for|about|of|on|in|that|to|with|from|or|my|your|his|her|their|our|this|the)\\b)[^\\s.!?;:]+){0,6}?\\s+'
const after =
  '(?:\\s+(?:design|ad|advert|art|print|set))?(?=\\s*(?:$|[.,!?;:])|\\s+(?:of|for|with|where|that|which|in|on|at|from|by|as|like|about|to|please|and|showing|featuring|depicting|saying|advertising|containing|inspired|based|using|aloud|called|named|titled)\\b)'
const picture = '(?:image|picture|pic|photo|photograph)'
const art =
  '(?:illustration|drawing|painting|sketch|wallpaper|logo|poster|portrait|artwork|icon|sticker|cartoon|render)'
const asked = (nouns, more = 's?') =>
  new RegExp('^' + make + between + '(?:' + nouns + ')' + more + '\\b' + after, 'i')
const code =
  /\b(?:css|html|svg|javascript|typescript|matplotlib|latex|ffmpeg|pygame|tkinter|keyframes)\b|\b(?:in|with|using|via) (?:\w+ )?(?:python|swift|java|react|vue|code|figma|photoshop|canva|imovie|premiere|blender|excel|powerpoint)\b|^animate .*\b(?:div|button|component|element)\b/i
const patterns = [
  ['3d', asked('3d\\s+(?:model|object|mesh|version)')],
  ['image', asked(picture)],
  ['voice', asked('voice ?over|narration|audio(?: (?:clip|file|version|recording))?')],
  ['video', asked('video|clip|animation', '')],
  ['video', /^(?:make|create|generate|produce|film)\b.{0,30}\bmovie (?:of|about|where|showing|with)\b/i],
  [
    'image',
    new RegExp(
      '^' +
        make +
        '(?: me| us)?(?: an?| some)(?: [\\w-]+){0,2} (?:cartoon|anime|pixel[- ]art|watercolou?r|photorealistic|hand-drawn) (?!(?:strip|script|plot|name|idea|list|story|dialogue|app|website|series|plan|title|episode|character names)s?\\b)\\w+',
      'i',
    ),
  ],
  ['video', /^animate\b(?! (?:how|why|what)\b)/i],
  ['voice', /^narrate\b|^(?:say|speak)\s*:|^(?:say|speak|read)\b.{0,300}\b(?:aloud|out loud)\b/i],
  ['image', asked(art)],
  [
    'image',
    /^(?:draw|paint|sketch|illustrate)\b(?! (?:up|out|on|from|attention|inspiration|parallels|lots|names|numbers|cards|how|why|what|conclusions?|a conclusion|the line|a line|an? (?:distinction|comparison|parallel))\b)(?!.{0,24}\b(?:table (?:of|comparing|showing|listing|with (?:\w+ )?(?:columns|rows|headers|data))|chart|graph|diagram|flowchart|timeline|plan|outline|proposal|schedule|difference|concept|point|example|architecture)\b)/i,
  ],
  ['image', /^photograph (?:a|an|the|some|two|three|of)\b/i],
  [
    'image',
    /^imagine\b(?! (?:you|that|if|we|i|he|she|they|how|what|being|having)\b)(?! (?:a|an|the|this|some) (?:world where|scenario|situation|company|conversation|case|function|dialogue|time|day|discussion|debate|interview)\b)(?!.*[.!]\s+\S)/i,
  ],
]
const pointing =
  /\b(?:it|this|that|these|those|him|her|them|above|previous|same|the (?:scene|story|poem|character|idea|answer|place|animal|person))\b/i

export function route(text) {
  let rest = text
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/^(?:i want|i need|i'd like|i would like) to see\b/i, 'show me'),
    polite = false
  for (let last; last !== rest;) {
    last = rest
    polite ||= asking.test(rest)
    rest = rest.replace(opening, '')
  }
  let mode = rest.length < 600 ? patterns.find(([, pattern]) => pattern.test(rest))?.[0] : undefined
  if (mode && mode !== 'voice' && ((!polite && /\?/.test(rest)) || code.test(rest))) mode = undefined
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

const keep =
  /^(?:please\s+)?(?:remember|keep in mind|don't forget|note)(?:\s+(?:that\b|this:))?[:,]?\s+(\S.{2,300})$/is
const passing =
  /^(?:when|how|what|why|who|to (?!always\b|never\b)|the (?:time|following|last|above|previous)|this|these|those|it|me|him|her|them|us)\b/i
const short = '(?:dr|mr|mrs|ms|st|prof|jr|sr|vs|no|mt|ave|rd|inc|ltd|co|yrs|approx|[a-z])'
const sentences = new RegExp('(?<!\\b' + short + '\\.)(?<=[.!?])\\s+(?=\\S)', 'i')
const abbreviated = new RegExp('\\b' + short + '\\.$', 'i')
export function worthKeeping(text) {
  const fact = text.trim().match(keep)?.[1].trim()
  if (!fact || passing.test(fact) || /\n|:\s*$/.test(fact)) return ''
  const [first, ...others] = fact.split(sentences)
  if (others.length && !/^(?:i|i'm|i’m|my|we|our)\b/i.test(first)) return ''
  if (/\?$/.test(first)) return ''
  const kept = abbreviated.test(first) ? first : first.replace(/[.!]$/, '')
  return kept.length > 3 ? kept : ''
}
