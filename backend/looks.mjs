export const looks = [
  [
    'photo',
    'Photo',
    'A sharp, realistic photograph with natural light and true colours, shot on a full-frame camera',
  ],
  [
    'film',
    'Film',
    'A 35mm film photograph with warm faded colours, soft highlights, visible grain and a gentle vignette',
  ],
  [
    'noir',
    'Noir',
    'A dramatic black and white photograph with deep shadows, hard side light and high contrast',
  ],
  [
    'watercolour',
    'Watercolour',
    'A loose watercolour painting with soft washes, bleeding edges and white paper showing through',
  ],
  [
    'oil',
    'Oil',
    'An oil painting on canvas with thick visible brush strokes, rich colour and dramatic light',
  ],
  ['ink', 'Ink', 'A black ink line drawing on white paper with fine cross-hatching and no colour'],
  ['comic', 'Comic', 'A comic book panel with bold black outlines, flat bright colours and halftone dots'],
  [
    'anime',
    'Anime',
    'A hand-painted anime film background with clean line work, bright skies and soft shading',
  ],
  [
    'clay',
    'Clay',
    'A clay stop-motion scene with handmade plasticine figures, fingerprints in the clay and soft studio light',
  ],
  [
    'pixel',
    'Pixel art',
    'Detailed 16-bit pixel art with a limited colour palette, crisp square pixels and no blur',
  ],
  [
    'render',
    '3D',
    'A glossy 3D render with smooth rounded shapes, soft shadows and a clean pastel background',
  ],
  [
    'isometric',
    'Isometric',
    'An isometric miniature scene seen from above at an angle, like a tiny detailed diorama',
  ],
  [
    'paper',
    'Paper cut',
    'A layered paper cut-out scene with crisp edges, coloured card and small shadows between the layers',
  ],
  [
    'sticker',
    'Sticker',
    'A die-cut sticker with a thick white border, bold simple shapes and a plain background',
  ],
  [
    'poster',
    'Poster',
    'A minimal vintage travel poster with flat shapes, a few muted colours, strong composition and no lettering',
  ],
].map(([id, name, words]) => ({ id, name, words }))
export const withLook = (prompt, id) => {
  const look = looks.find((l) => l.id === id)
  return look ? look.words + '. ' + prompt : prompt
}
