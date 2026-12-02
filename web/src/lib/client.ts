import type { ChainResult, Country, CypherResult, DefendResult, PairResult, EmbedEvent, ProductHit, RadarRow, RpcResponse, Scenario, StraitScenario, TopProduct, WorkerEvent } from './types'
import { AIR_FREIGHT, straitDirs, type StraitId } from './straits'
import { prepareQuery } from './search-prep'

export type Boot = {
  countries: Country[]
  stats: { countries: number; products: number; supplies: number; persistent: boolean; hasUsd: boolean; fromDisk: boolean; bootMs: number }
}
export type Traced<T> = { data: T; cypher: string[]; ms: number; params?: unknown }

type Pending = { resolve: (r: Traced<any>) => void; reject: (e: Error) => void }

export class Engine {
  private db = new Worker(new URL('./relate.worker.ts', import.meta.url), { type: 'module' })
  private emb = new Worker(new URL('./embedder.worker.ts', import.meta.url), { type: 'module' })
  private seq = 0
  private pending = new Map<number, Pending>()
  private embedPending = new Map<number, { resolve: (v: number[]) => void; reject: (e: Error) => void }>()
  modelReady = false

  onProgress: (label: string, value: number, params?: Record<string, string | number>) => void = () => {}
  onModel: (label: string, value: number, ready: boolean) => void = () => {}

  start(): Promise<Boot> {
    const ready = new Promise<Boot>((resolve, reject) => {
      this.db.onmessage = (ev: MessageEvent<WorkerEvent>) => {
        const m = ev.data
        if (m.type === 'progress') this.onProgress(m.label, m.value, m.params)
        else if (m.type === 'ready') resolve({ countries: m.countries, stats: m.stats })
        else if (m.type === 'bootError') reject(new Error(m.message))
        else if (m.type === 'rpc') this.settle(m)
      }
    })
    this.emb.onmessage = (ev: MessageEvent<EmbedEvent>) => {
      const m = ev.data
      if (m.type === 'progress') this.onModel(m.label, m.value, false)
      else if (m.type === 'ready') {
        this.modelReady = true
        this.onModel('Language model ready', 1, true)
      } else if (m.type === 'embedding') {
        this.embedPending.get(m.id)?.resolve(m.vector)
        this.embedPending.delete(m.id)
      } else if (m.type === 'error' && m.id != null) {
        this.embedPending.get(m.id)?.reject(new Error(m.message))
        this.embedPending.delete(m.id)
      } else if (m.type === 'error') this.onModel(`Language model unavailable: ${m.message}`, 0, false)
    }
    this.db.postMessage({ op: 'boot', id: 0 })
    this.emb.postMessage({ type: 'boot' })
    return ready
  }

  private settle(m: RpcResponse) {
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.ok) p.resolve({ data: m.data, cypher: m.cypher, ms: m.ms, params: m.params })
    else p.reject(new Error(m.error))
  }

  private call<T>(op: string, args?: unknown): Promise<Traced<T>> {
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.db.postMessage({ id, op, args })
    })
  }

  embed(text: string): Promise<number[]> {
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.embedPending.set(id, { resolve, reject })
      this.emb.postMessage({ type: 'embed', id, text })
    })
  }

  radar = () => this.call<RadarRow[]>('radar')
  scenario = (x: number, hs4: string | null) => this.call<Scenario>('scenario', { x, hs4 })
  defend = (m: number, min = 0.5) => this.call<DefendResult>('defend', { m, min })
  strait = (id: StraitId, countries: Country[], hs4: string | null = null) =>
    this.call<StraitScenario>('strait', { id, dirs: straitDirs(id, countries), air: AIR_FREIGHT, hs4 })
  pair = (a: number, b: number) => this.call<PairResult>('pair', { a, b })
  chain = (a: number, b: number, c: number) => this.call<ChainResult>('chain', { a, b, c })
  topProducts = (x: number) => this.call<TopProduct[]>('topProducts', { x })
  cypher = (query: string, params?: unknown, readOnly = false) => this.call<CypherResult>('cypher', { query, params, readOnly })

  async search(text: string, x: number | null): Promise<Traced<ProductHit[]>> {
    const q = prepareQuery(text)
    let qvec: number[] | null = null
    if (this.modelReady) {
      try {
        qvec = await this.embed(q.embedText)
      } catch {
        qvec = null
      }
    }
    return this.call<ProductHit[]>('search', { qvec, text: q.embedText, x, terms: q.terms, boost: q.boost })
  }
}
