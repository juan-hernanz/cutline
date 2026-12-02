/// <reference lib="webworker" />
// Relate (graph DB) running as WebAssembly inside this worker.
// Every number the UI shows is the result of a Cypher statement executed here.
import init, { RelateDb } from '@relate/relate-wasm'
import wasmUrl from '@relate/relate-wasm/relate_bg.wasm?url'
import type { Country, RpcRequest, RpcResponse, WorkerEvent } from './types'

const ctx = self as unknown as DedicatedWorkerGlobalScope
let STORE = 'opfs://chokepoint-v5' // durable store: second visit skips the 272k-edge import (suffix = data variant)
const SCHEMA_VERSION = 5

const SCHEMA = [
  'CREATE CONSTRAINT country_iso IF NOT EXISTS FOR (c:Country) REQUIRE c.code IS UNIQUE',
  'CREATE CONSTRAINT product_hs4 IF NOT EXISTS FOR (p:Product) REQUIRE p.hs4 IS UNIQUE',
  'CREATE INDEX supplies_hs4 IF NOT EXISTS FOR ()-[r:SUPPLIES]-() ON (r.hs4)',
  "CREATE VECTOR INDEX product_emb IF NOT EXISTS FOR (p:Product) ON (p.embedding) OPTIONS {indexConfig: {'vector.dimensions': 384, 'vector.similarity_function': 'cosine'}}",
  'CREATE FULLTEXT INDEX product_text IF NOT EXISTS FOR (p:Product) ON EACH [p.name]',
]


// ───────────────────────────── derived layer (materialised once, queried in ms) ─────────────────────────────
// A second, coarser graph layer on top of SUPPLIES: (Country)-[:EXPORTS]->(Product) with the aggregates every screen needs.
export const DERIVED = [
  `MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
   WITH x, s.hs4 AS hs4, count(*) AS importers, sum(s.value_usd) AS usd,
        sum(CASE WHEN s.share_of_importer >= 0.5 THEN 1 ELSE 0 END) AS crippled,
        sum(CASE WHEN s.share_of_importer >= 0.8 THEN 1 ELSE 0 END) AS hostage,
        sum(CASE WHEN s.share_of_importer >= 0.5 THEN s.value_usd ELSE 0 END) AS crippledUsd
   MATCH (p:Product {hs4: hs4})
   CREATE (x)-[:EXPORTS {usd: usd, importers: importers, crippled: crippled, hostage: hostage, crippledUsd: crippledUsd}]->(p)`,
  `MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
   WITH s.hs4 AS hs4, m, max(s.importer_total_usd) AS t
   WITH hs4, sum(t) AS world, count(*) AS importers
   MATCH (p:Product {hs4: hs4}) SET p.world_usd = world, p.importers = importers`,
  `MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
   WITH m, s.hs4 AS hs4, max(s.importer_total_usd) AS t
   WITH m, sum(t) AS total SET m.imports_usd = total`,
]

// ───────────────────────────── Cypher used by the app ─────────────────────────────

/** Global radar: every (exporter, product) pair, how many importers would be crippled if it stopped. */
export const Q_RADAR = `
MATCH (x:Country)-[e:EXPORTS]->(p:Product)
WHERE e.crippled >= 4
RETURN x.code AS code, x.name AS exporter, p.hs4 AS hs4, p.name AS product,
       e.importers AS importers, e.crippled AS crippled, e.hostage AS hostage,
       e.usd AS usd, e.crippledUsd AS crippledUsd
ORDER BY e.crippledUsd DESC
LIMIT 400`

/** One country stops exporting one product: who is hit, and who could take over. */
export const Q_SCENARIO = `
MATCH (x:Country {code: $x})-[s:SUPPLIES {hs4: $hs4}]->(m:Country)
WHERE x <> m
OPTIONAL MATCH (alt:Country)-[a:SUPPLIES {hs4: $hs4}]->(m)
WHERE alt <> x AND alt <> m
WITH m, s, alt, a ORDER BY a.share_of_importer DESC
WITH m, s, collect({code: alt.code, name: alt.name, share: a.share_of_importer, usd: a.value_usd}) AS alts
RETURN m.code AS code, m.name AS name, s.share_of_importer AS share,
       s.value_usd AS usd, s.importer_total_usd AS total, s.supplier_rank AS rank,
       alts[0..6] AS alts
ORDER BY usd DESC`

/** Second-order effect: lost volume is re-routed to current alternatives in proportion to their share; how much must each ramp up? */
export const Q_STRAIN = `
MATCH (x:Country {code: $x})-[s:SUPPLIES {hs4: $hs4}]->(m:Country)
MATCH (alt:Country)-[a:SUPPLIES {hs4: $hs4}]->(m)
WHERE alt <> x AND alt <> m AND x <> m
WITH m, s, sum(a.value_usd) AS altTotal, collect({code: alt.code, usd: a.value_usd}) AS alts
UNWIND alts AS r
WITH r.code AS code, sum(toFloat(s.value_usd) * r.usd / altTotal) AS extra
MATCH (alt:Country {code: code})-[e:EXPORTS]->(p:Product {hs4: $hs4})
RETURN alt.code AS code, alt.name AS name, extra, e.usd AS base, extra / e.usd AS strain
ORDER BY extra DESC
LIMIT 12`

/** Market context for the product: world imports, and who exports it (read off the derived layer). */
export const Q_MARKET = `
MATCH (p:Product {hs4: $hs4})
RETURN p.world_usd AS world, p.importers AS importers`

export const Q_EXPORTERS = `
MATCH (e:Country)-[r:EXPORTS]->(p:Product {hs4: $hs4})
RETURN e.code AS code, e.name AS name, r.usd AS usd
ORDER BY usd DESC LIMIT 8`

/** Total embargo: the exporter stops everything. */
export const Q_EMBARGO = `
MATCH (x:Country {code: $x})-[s:SUPPLIES]->(m:Country)
WHERE x <> m
WITH m, sum(s.value_usd) AS usd, count(*) AS products,
     sum(CASE WHEN s.share_of_importer >= 0.5 THEN 1 ELSE 0 END) AS crippled
RETURN m.code AS code, m.name AS name, usd, products, crippled,
       m.imports_usd AS total, toFloat(usd) / m.imports_usd AS share
ORDER BY usd DESC`

export const Q_EMBARGO_PRODUCTS = `
MATCH (x:Country {code: $x})-[e:EXPORTS]->(p:Product)
RETURN p.hs4 AS hs4, p.name AS product, e.usd AS usd, e.importers AS importers, e.crippled AS crippled
ORDER BY e.usd DESC LIMIT 10`

/** Defend: where is this importer most dependent on a single supplier? */
export const Q_DEFEND = `
MATCH (x:Country)-[s:SUPPLIES]->(m:Country {code: $m})
WHERE s.share_of_importer >= $min AND x <> m
MATCH (p:Product {hs4: s.hs4})
RETURN x.code AS code, x.name AS supplier, s.hs4 AS hs4, p.name AS product,
       s.share_of_importer AS share, s.value_usd AS usd, s.importer_hhi AS hhi
ORDER BY usd DESC LIMIT 60`

export const Q_DEFEND_SUPPLIERS = `
MATCH (x:Country)-[s:SUPPLIES]->(m:Country {code: $m})
WHERE x <> m
WITH x, count(*) AS products, sum(s.value_usd) AS usd,
     sum(CASE WHEN s.share_of_importer >= $min THEN 1 ELSE 0 END) AS critical,
     sum(CASE WHEN s.share_of_importer >= $min THEN s.value_usd ELSE 0 END) AS criticalUsd
RETURN x.code AS code, x.name AS name, products, usd, critical, criticalUsd
ORDER BY criticalUsd DESC, usd DESC LIMIT 14`

/** Semantic product search + graph join in ONE statement: vector index → traversal → aggregation. */
// Hybrid retrieval: 60 nearest products by meaning, re-ranked by how many query keywords appear in the
// customs heading (so "chips" lands on integrated circuits, not on potato chips), then joined to what $x exports.
export const Q_SEARCH_VEC = `
MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 60) SCORE AS sim
WITH p, sim, size([t IN $terms WHERE toLower(p.name) CONTAINS t]) AS hits
MATCH (x:Country {code: $x})-[e:EXPORTS]->(p)
WITH p, sim, e, sim + 0.06 * hits AS score
RETURN p.hs4 AS hs4, p.name AS product, round(sim, 3) AS sim, e.importers AS importers, e.usd AS usd
ORDER BY score DESC LIMIT 6`

export const Q_SEARCH_VEC_ANY = `
MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 60) SCORE AS sim
WITH p, sim, sim + 0.06 * size([t IN $terms WHERE toLower(p.name) CONTAINS t]) AS score
RETURN p.hs4 AS hs4, p.name AS product, round(sim, 3) AS sim
ORDER BY score DESC LIMIT 6`

/** Exact hits from the Spanish catalogue (matched client-side), shown first. */
export const Q_SEARCH_BOOST = `
MATCH (p:Product) WHERE p.hs4 IN $boost
OPTIONAL MATCH (x:Country {code: $x})-[e:EXPORTS]->(p)
RETURN p.hs4 AS hs4, p.name AS product, null AS sim, e.importers AS importers, e.usd AS usd`

export const Q_SEARCH_TEXT = `
CALL db.index.fulltext.queryNodes('product_text', $text) YIELD node, score
MATCH (x:Country {code: $x})-[e:EXPORTS]->(node)
RETURN node.hs4 AS hs4, node.name AS product, score AS sim, e.importers AS importers, e.usd AS usd
ORDER BY sim DESC LIMIT 6`

export const Q_TOP_PRODUCTS = `
MATCH (x:Country {code: $x})-[e:EXPORTS]->(p:Product)
RETURN p.hs4 AS hs4, p.name AS product, e.usd AS usd, e.importers AS importers
ORDER BY e.usd DESC LIMIT 8`

/**
 * Close a maritime strait. A strait is a list of directed region pairs (from → to), each optionally limited to some
 * products; the pairs are disjoint, so their edges can be unioned without double counting.
 * Each pair becomes its own MATCH with plain node filters, which Relate resolves through the code index in milliseconds;
 * an OR over all pairs would force a per-row evaluation of 272k edges instead.
 * Air-freight goods (gold, chips, vaccines…) are dropped afterwards: shutting a sea lane does not ground them.
 */
type Dir = { from: number[] | null; to: number[] | null; notFrom: number[] | null; notTo: number[] | null; hs: string[] | null }

function straitEdges(dirs: Dir[], hs4: string | null) {
  const params: Record<string, unknown> = { air: AIR_PARAM, hs4 }
  const parts = dirs.map((d, i) => {
    const c = ['x <> m']
    if (d.from) (params[`from${i}`] = d.from), c.push(`x.code IN $from${i}`)
    if (d.notFrom) (params[`notFrom${i}`] = d.notFrom), c.push(`NOT x.code IN $notFrom${i}`)
    if (d.to) (params[`to${i}`] = d.to), c.push(`m.code IN $to${i}`)
    if (d.notTo) (params[`notTo${i}`] = d.notTo), c.push(`NOT m.code IN $notTo${i}`)
    if (d.hs) (params[`hs${i}`] = d.hs), c.push(`s.hs4 IN $hs${i}`)
    return `  MATCH (x:Country)-[s:SUPPLIES]->(m:Country)\n  WHERE ${c.join(' AND ')}\n  RETURN x, m, s`
  })
  const head = `CALL {\n${parts.join('\n  UNION ALL\n')}\n}\nWITH x, m, s WHERE NOT s.hs4 IN $air AND ($hs4 IS NULL OR s.hs4 = $hs4)`
  return { head, params }
}
let AIR_PARAM: string[] = []

/** Who is hit: per importer, value lost and how many product lines lose ≥50% of supply (shares summed across all blocked suppliers). */
const STRAIT_HIT = `
WITH m, s.hs4 AS hs4, sum(s.share_of_importer) AS dep, sum(s.value_usd) AS usd
WITH m, sum(usd) AS usd, count(*) AS products, sum(CASE WHEN dep >= 0.5 THEN 1 ELSE 0 END) AS crippled, max(dep) AS dep
RETURN m.code AS code, m.name AS name, usd, products, crippled, m.imports_usd AS total,
       CASE WHEN $hs4 IS NULL THEN toFloat(usd) / m.imports_usd ELSE dep END AS share
ORDER BY usd DESC`

/** What stops moving: per product. */
const STRAIT_PRODUCTS = `
WITH s.hs4 AS hs4, m, sum(s.share_of_importer) AS dep, sum(s.value_usd) AS usd
WITH hs4, sum(usd) AS usd, count(*) AS importers, sum(CASE WHEN dep >= 0.5 THEN 1 ELSE 0 END) AS crippled
MATCH (p:Product {hs4: hs4})
RETURN hs4, p.name AS product, usd, importers, crippled
ORDER BY usd DESC LIMIT 12`

/** Whose exports are trapped behind it. */
const STRAIT_ORIGINS = `
WITH x, sum(s.value_usd) AS usd
RETURN x.code AS code, x.name AS name, usd
ORDER BY usd DESC LIMIT 12`

/** Route mode, one hop: everything $a sells to $b (only where $a is one of $b's top-10 suppliers for that product). */
export const Q_PAIR = `
MATCH (a:Country {code: $a})-[s:SUPPLIES]->(b:Country {code: $b})
MATCH (p:Product {hs4: s.hs4})
RETURN s.hs4 AS hs4, p.name AS product, s.value_usd AS usd,
       s.share_of_importer AS share, s.supplier_rank AS rank
ORDER BY usd DESC`

/**
 * Route mode, two hops: products that flow $a → $b → $c.
 * Both ends are anchored and the legs joined on the product, instead of expanding every export of $b.
 * via = value of $c's imports from $b attributable to $a (share of $a in $b's supply × what $c buys from $b).
 */
export const Q_CHAIN = `
MATCH (a:Country {code: $a})-[s1:SUPPLIES]->(b:Country {code: $b})
WITH b, collect(s1) AS legs
MATCH (b)-[s2:SUPPLIES]->(c:Country {code: $c})
UNWIND legs AS s1
WITH s1, s2 WHERE s1.hs4 = s2.hs4
MATCH (p:Product {hs4: s1.hs4})
RETURN s1.hs4 AS hs4, p.name AS product,
       s1.value_usd AS usd1, s1.share_of_importer AS share1,
       s2.value_usd AS usd2, s2.share_of_importer AS share2,
       s1.share_of_importer * s2.value_usd AS via
ORDER BY via DESC`

// ───────────────────────────── engine plumbing ─────────────────────────────

let db: RelateDb | null = null
let persistent = false
let hasUsd = true

function exec(query: string, params?: unknown): Record<string, unknown>[] {
  if (!db) throw new Error('Relate is not ready')
  const env = JSON.parse(db.execute(query, params === undefined ? null : JSON.stringify(params))) as {
    rows: Record<string, unknown>[]
    columns: string[]
    error: string | null
  }
  if (env.error) throw new Error(env.error)
  return env.rows
}

function execWithColumns(query: string, params?: unknown) {
  if (!db) throw new Error('Relate is not ready')
  const env = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null)) as {
    rows: Record<string, unknown>[]
    columns: string[]
    error: string | null
    stats?: Record<string, number>
  }
  if (env.error) throw new Error(env.error)
  return env
}

function emit(e: WorkerEvent) {
  ctx.postMessage(e)
}

function progress(label: string, value: number, params?: Record<string, string | number>) {
  emit({ type: 'progress', label, value, params })
}

async function fetchJson<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}`)
  if (!res.ok) throw new Error(`Cannot load ${name}: HTTP ${res.status}`)
  return res.json() as Promise<T>
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0))

type Product = { hs4: string; name: string; chapter: string; embedding: number[] }
type Edge = [number, number, string, number | null, number, number | null, number, number]

async function boot() {
  const t0 = performance.now()
  progress('boot.p.engine', 0.02)
  await init({ module_or_path: wasmUrl })
  // the public dataset ships no dollar values (Comtrade licence): weights fall back to import shares
  const meta0 = await fetchJson<{ usd: boolean }>('meta.json').catch(() => ({ usd: true }))
  hasUsd = meta0.usd
  STORE += hasUsd ? '-usd' : '-pct'
  try {
    db = await RelateDb.open(STORE)
    persistent = true
  } catch {
    db = new RelateDb()
    persistent = false
  }

  const countries = await fetchJson<Country[]>('countries.json')
  let loadedFromDisk = false
  let nEdges = 0

  if (persistent) {
    try {
      const meta = exec('MATCH (m:Meta {key: "schema"}) RETURN m.version AS v')
      if (meta[0]?.v === SCHEMA_VERSION) {
        nEdges = Number(exec('MATCH ()-[s:SUPPLIES]->() RETURN count(s) AS n')[0].n)
        loadedFromDisk = nEdges > 0
      }
    } catch {
      /* fresh store */
    }
    if (!loadedFromDisk) {
      try {
        db.reset()
      } catch {
        /* nothing to reset */
      }
    }
  }

  if (!loadedFromDisk) {
    progress('boot.p.schema', 0.04)
    for (const stmt of SCHEMA) exec(stmt)

    progress('boot.p.download', 0.06)
    const [products, supplies] = await Promise.all([fetchJson<Product[]>('products.json'), fetchJson<Edge[]>('supplies.json')])
    // Comtrade lists re-imports as "China supplies China": not a dependency, drop them.
    const edges = supplies.filter((e) => e[0] !== e[1])
    // no-USD build: one "point" = one product line fully dependent on a supplier (value := import share, importer total := 1)
    if (!hasUsd) for (const e of edges) { e[3] = e[4]; e[5] = 1 }

    for (let i = 0; i < countries.length; i += 500) {
      exec('UNWIND $rows AS r MERGE (c:Country {code: r.code}) SET c.iso3 = r.iso3, c.name = r.name', { rows: countries.slice(i, i + 500) })
    }
    for (let i = 0; i < products.length; i += 200) {
      exec(
        `UNWIND $rows AS r MERGE (p:Product {hs4: r.hs4})
         SET p.name = r.name, p.chapter = r.chapter, p.embedding = vector(r.embedding, 384, FLOAT32)`,
        { rows: products.slice(i, i + 200) },
      )
      progress('boot.p.embed', 0.1 + 0.15 * ((i + 200) / products.length), { n: Math.min(i + 200, products.length).toLocaleString() })
      await tick()
    }
    const B = 4000
    for (let i = 0; i < edges.length; i += B) {
      exec(
        `UNWIND $rows AS r
         MATCH (x:Country {code: r[0]}), (m:Country {code: r[1]})
         CREATE (x)-[:SUPPLIES {hs4: r[2], value_usd: r[3], share_of_importer: r[4],
                                importer_total_usd: r[5], supplier_rank: r[6], importer_hhi: r[7]}]->(m)`,
        { rows: edges.slice(i, i + B) },
      )
      progress('boot.p.wire', 0.25 + 0.7 * ((i + B) / edges.length), { n: Math.min(i + B, edges.length).toLocaleString(), total: edges.length.toLocaleString() })
      await tick()
    }
    nEdges = edges.length
    progress('boot.p.derive', 0.96)
    await tick()
    for (const stmt of DERIVED) exec(stmt)
    exec('MERGE (m:Meta {key: "schema"}) SET m.version = $v', { v: SCHEMA_VERSION })
  } else {
    progress('boot.p.reopen', 0.9)
  }

  const nProducts = Number(exec('MATCH (p:Product) RETURN count(p) AS n')[0].n)
  emit({
    type: 'ready',
    countries,
    stats: {
      countries: countries.length,
      products: nProducts,
      supplies: nEdges,
      persistent,
      hasUsd,
      fromDisk: loadedFromDisk,
      bootMs: Math.round(performance.now() - t0),
    },
  })
}

// ───────────────────────────── RPC ─────────────────────────────

type Handler = (args: any) => { data: unknown; cypher: string[]; params?: unknown }

const clean = (s: string) => s.trim()
const straitCache = new Map<string, unknown>()

const handlers: Record<string, Handler> = {
  radar: () => ({ data: exec(Q_RADAR), cypher: [clean(Q_RADAR)] }),

  scenario: ({ x, hs4 }: { x: number; hs4: string | null }) => {
    if (hs4) {
      const hit = exec(Q_SCENARIO, { x, hs4 })
      const strain = exec(Q_STRAIN, { x, hs4 })
      const market = exec(Q_MARKET, { hs4 })[0]
      const exporters = exec(Q_EXPORTERS, { hs4 })
      return {
        data: { kind: 'product', hit, strain, market, exporters },
        cypher: [clean(Q_SCENARIO), clean(Q_STRAIN), clean(Q_MARKET), clean(Q_EXPORTERS)],
      }
    }
    const hit = exec(Q_EMBARGO, { x })
    const products = exec(Q_EMBARGO_PRODUCTS, { x })
    return { data: { kind: 'embargo', hit, products }, cypher: [clean(Q_EMBARGO), clean(Q_EMBARGO_PRODUCTS)] }
  },

  defend: ({ m, min }: { m: number; min: number }) => ({
    data: { rows: exec(Q_DEFEND, { m, min }), suppliers: exec(Q_DEFEND_SUPPLIERS, { m, min }) },
    cypher: [clean(Q_DEFEND), clean(Q_DEFEND_SUPPLIERS)],
  }),

  search: ({ qvec, text, x, terms, boost }: { qvec: number[] | null; text: string; x: number | null; terms: string[]; boost: string[] }) => {
    let rows: Record<string, unknown>[] = []
    let q = ''
    if (qvec && x != null) rows = exec((q = Q_SEARCH_VEC), { qvec, x, terms })
    else if (qvec) rows = exec((q = Q_SEARCH_VEC_ANY), { qvec, terms })
    else if (x != null && text.trim()) {
      const ft = text.replace(/[^a-zA-Z0-9 ]/g, ' ').trim()
      rows = ft ? exec((q = Q_SEARCH_TEXT), { text: ft, x }) : []
    }
    const cypher = q ? [clean(q)] : []
    if (boost.length) {
      // Spanish matches first; with an exporter chosen, keep only what it actually exports
      const b = exec(Q_SEARCH_BOOST, { boost, x }).filter((r) => x == null || r.usd != null)
      const seen = new Set(b.map((r) => r.hs4))
      rows = [...b, ...rows.filter((r) => !seen.has(r.hs4))].slice(0, 6)
      cypher.push(clean(Q_SEARCH_BOOST))
    }
    return { data: rows, cypher }
  },

  strait: ({ id, dirs, air, hs4 }: { id: string; dirs: Dir[]; air: string[]; hs4: string | null }) => {
    AIR_PARAM = air
    const { head, params } = straitEdges(dirs, hs4)
    const qs = [head + STRAIT_HIT, head + STRAIT_PRODUCTS, head + STRAIT_ORIGINS]
    const key = `${id}:${hs4 ?? '*'}`
    const cached = straitCache.get(key)
    if (cached) return { data: { ...(cached as object), cached: true }, cypher: qs, params }
    const data = { kind: 'strait', id, hs4, hit: exec(qs[0], params), products: exec(qs[1], params), origins: exec(qs[2], params) }
    straitCache.set(key, data)
    return { data, cypher: qs, params }
  },

  pair: ({ a, b }: { a: number; b: number }) => ({
    data: { kind: 'pair', fwd: exec(Q_PAIR, { a, b }), rev: exec(Q_PAIR, { a: b, b: a }) },
    cypher: [clean(Q_PAIR)],
    params: { a, b },
  }),

  chain: ({ a, b, c }: { a: number; b: number; c: number }) => ({
    data: { kind: 'chain', rows: exec(Q_CHAIN, { a, b, c }) },
    cypher: [clean(Q_CHAIN)],
    params: { a, b, c },
  }),

  topProducts: ({ x }: { x: number }) => ({ data: exec(Q_TOP_PRODUCTS, { x }), cypher: [clean(Q_TOP_PRODUCTS)] }),

  cypher: ({ query, params, readOnly }: { query: string; params?: unknown; readOnly?: boolean }) => {
    if (readOnly && /\b(create|merge|delete|detach|set|remove|drop|load|call\s+db\.|foreach)\b/i.test(query.replace(/'[^']*'|"[^"]*"/g, ''))) throw new Error('Read-only: write clauses are not allowed')
    const env = execWithColumns(query, params)
    return { data: { columns: env.columns, rows: env.rows.slice(0, 200), total: env.rows.length }, cypher: [query] }
  },
}

ctx.onmessage = async (event: MessageEvent<RpcRequest>) => {
  const req = event.data
  if (req.op === 'boot') {
    try {
      await boot()
    } catch (err) {
      emit({ type: 'bootError', message: err instanceof Error ? err.message : String(err) })
    }
    return
  }
  const t = performance.now()
  try {
    const h = handlers[req.op]
    if (!h) throw new Error(`Unknown op ${req.op}`)
    const { data, cypher, params } = h(req.args)
    const res: RpcResponse = { type: 'rpc', id: req.id, ok: true, data, cypher, params, ms: Math.round((performance.now() - t) * 10) / 10 }
    emit(res)
  } catch (err) {
    emit({ type: 'rpc', id: req.id, ok: false, error: err instanceof Error ? err.message : String(err), ms: 0 })
  }
}
