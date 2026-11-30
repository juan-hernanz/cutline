/// <reference lib="webworker" />
// MiniLM-L6-v2 (384d) in the browser: turns what you type into a vector Relate can search with.
// The model is served from /models (no internet needed on stage); falls back to the HF hub.
import { env, pipeline } from '@huggingface/transformers'
import type { EmbedEvent } from './types'

const ctx = self as unknown as DedicatedWorkerGlobalScope
env.allowLocalModels = true
env.localModelPath = `${import.meta.env.BASE_URL}models/`
env.allowRemoteModels = true
env.useBrowserCache = true
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1

let extractor: Awaited<ReturnType<typeof pipeline<'feature-extraction'>>> | null = null
const emit = (e: EmbedEvent) => ctx.postMessage(e)

async function boot() {
  extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
    dtype: 'q8',
    progress_callback: (p) => {
      const q = p as { status?: string; progress?: number }
      if (q.status === 'progress' && typeof q.progress === 'number') emit({ type: 'progress', label: 'Loading language model', value: q.progress / 100 })
    },
  })
  emit({ type: 'ready' })
}

ctx.onmessage = async (event: MessageEvent<{ type: 'boot' } | { type: 'embed'; id: number; text: string }>) => {
  const msg = event.data
  try {
    if (msg.type === 'boot') return await boot()
    if (!extractor) throw new Error('model not ready')
    const out = await extractor(msg.text, { pooling: 'mean', normalize: true })
    emit({ type: 'embedding', id: msg.id, vector: Array.from(out.data as Float32Array) })
  } catch (err) {
    emit({ type: 'error', id: msg.type === 'embed' ? msg.id : undefined, message: err instanceof Error ? err.message : String(err) })
  }
}
