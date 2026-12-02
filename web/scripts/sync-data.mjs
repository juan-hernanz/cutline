import { cp, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const full = process.argv.includes('--full')
const source = join(here, '..', '..', 'data', full ? 'graph' : 'graph_public')
const target = join(here, '..', 'public', 'data')

await mkdir(target, { recursive: true })
for (const file of ['countries.json', 'products.json', 'supplies.json']) {
  await cp(join(source, file), join(target, file))
  console.log(`synced ${file} from ${full ? 'graph (full, with USD)' : 'graph_public (no USD)'}`)
}
await writeFile(join(target, 'meta.json'), JSON.stringify({ usd: full }))
