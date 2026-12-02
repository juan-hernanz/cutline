export type Country = { code: number; iso3: string; name: string }

export type RpcRequest = { id: number; op: string; args?: unknown }
export type RpcResponse =
  | { type: 'rpc'; id: number; ok: true; data: unknown; cypher: string[]; params?: unknown; ms: number }
  | { type: 'rpc'; id: number; ok: false; error: string; ms: number }

export type WorkerEvent =
  | { type: 'progress'; label: string; value: number; params?: Record<string, string | number> }
  | {
      type: 'ready'
      countries: Country[]
      stats: { countries: number; products: number; supplies: number; persistent: boolean; hasUsd: boolean; fromDisk: boolean; bootMs: number }
    }
  | { type: 'bootError'; message: string }
  | RpcResponse

export type EmbedEvent =
  | { type: 'progress'; label: string; value: number }
  | { type: 'ready' }
  | { type: 'embedding'; id: number; vector: number[] }
  | { type: 'error'; id?: number; message: string }

// ── query result shapes ──
export type Alt = { code: number; name: string; share: number; usd: number }
export type HitRow = { code: number; name: string; share: number; usd: number; total: number; rank: number; alts: Alt[] }
export type StrainRow = { code: number; name: string; extra: number; base: number; strain: number }
export type ExporterRow = { code: number; name: string; usd: number }
export type ProductScenario = {
  kind: 'product'
  hit: HitRow[]
  strain: StrainRow[]
  market: { world: number; importers: number }
  exporters: ExporterRow[]
}
export type EmbargoRow = { code: number; name: string; usd: number; products: number; crippled: number; total: number; share: number }
export type EmbargoProduct = { hs4: string; product: string; usd: number; importers: number; crippled: number }
export type EmbargoScenario = { kind: 'embargo'; hit: EmbargoRow[]; products: EmbargoProduct[] }
export type StraitOrigin = { code: number; name: string; usd: number }
export type StraitScenario = { kind: 'strait'; id: string; hs4: string | null; cached?: boolean; hit: EmbargoRow[]; products: EmbargoProduct[]; origins: StraitOrigin[] }
export type PairRow = { hs4: string; product: string; usd: number | null; share: number; rank: number }
export type PairResult = { kind: 'pair'; fwd: PairRow[]; rev: PairRow[] }
export type ChainRow = { hs4: string; product: string; usd1: number | null; share1: number; usd2: number | null; share2: number; via: number | null }
export type ChainResult = { kind: 'chain'; rows: ChainRow[] }
export type Scenario = ProductScenario | EmbargoScenario

export type RadarRow = {
  code: number
  exporter: string
  hs4: string
  product: string
  importers: number
  crippled: number
  hostage: number
  usd: number
  crippledUsd: number
}

export type DefendRow = { code: number; supplier: string; hs4: string; product: string; share: number; usd: number; hhi: number }
export type DefendSupplier = { code: number; name: string; products: number; usd: number; critical: number; criticalUsd: number }
export type DefendResult = { rows: DefendRow[]; suppliers: DefendSupplier[] }

export type ProductHit = { hs4: string; product: string; sim: number | null; importers?: number; usd?: number }
export type TopProduct = { hs4: string; product: string; usd: number; importers: number }
export type CypherResult = { columns: string[]; rows: Record<string, unknown>[]; total: number }
