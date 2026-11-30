// Downloads MiniLM-L6-v2 (quantised ONNX, 23 MB) into public/models so the app works offline / on stage wifi.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'Xenova', 'all-MiniLM-L6-v2')
const base = 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main'
for (const f of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']) {
  const res = await fetch(`${base}/${f}`)
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`)
  await mkdir(dirname(join(root, f)), { recursive: true })
  await writeFile(join(root, f), Buffer.from(await res.arrayBuffer()))
  console.log('downloaded', f)
}
