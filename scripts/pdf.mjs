class Matrix {
  constructor(values = [1, 0, 0, 1, 0, 0]) {
    ;[this.a, this.b, this.c, this.d, this.e, this.f] = values
  }
}
globalThis.DOMMatrix ??= Matrix
globalThis.Path2D ??= class {}
globalThis.ImageData ??= class {}

const load = Promise.all([
  import('pdfjs-dist/legacy/build/pdf.mjs'),
  import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
]).then(([library, worker]) => {
  globalThis.pdfjsWorker = worker
  return library
})
export async function pages(data) {
  const { getDocument } = await load
  let file
  try {
    file = await getDocument({
      data: new Uint8Array(data),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    }).promise
  } catch (error) {
    throw new Error(
      error.name === 'PasswordException'
        ? 'This PDF is locked. Remove its password first.'
        : 'This PDF could not be opened.',
    )
  }
  const list = []
  for (let n = 1; n <= file.numPages; n++) {
    const page = await file.getPage(n)
    const { items } = await page.getTextContent()
    list.push(items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join(''))
    page.cleanup()
  }
  await file.loadingTask.destroy()
  return list
}
