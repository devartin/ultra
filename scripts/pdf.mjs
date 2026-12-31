import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

globalThis.pdfjsWorker = worker
export async function pages(data) {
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
  await file.destroy()
  return list
}
