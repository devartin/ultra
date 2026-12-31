import { createHub } from '../backend/hub.mjs'
import { packs } from '../backend/catalog.mjs'
const hub = createHub('output/test-data')
for (const id of process.argv.slice(2)) {
  for (const file of packs.find((p) => p.id === id).files) {
    let last = -1
    console.log(file.path)
    await hub.download({
      ...file,
      onProgress: ({ received, total }) => {
        let n = Math.floor((received / total) * 10)
        if (n !== last) {
          last = n
          console.log(n * 10 + '%')
        }
      },
    })
  }
}
