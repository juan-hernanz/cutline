import type { Country, DefendResult, EmbargoScenario, PairResult, ChainResult, ProductScenario, StraitScenario } from './types'
import type { Engine } from './client'
import { pct, shortName } from './format'
import { shortCountryI18n, shortNameI18n } from './i18n-format'

/**
 * "Ask the graph": an LLM agent whose tools are the app's own graph queries.
 * Every number it quotes comes from a tool result, and every tool drives the map.
 */
export const AGENT_MODEL = 'claude-haiku-5-5'
const MAX_STEPS = 6

export type Step = { tool: string; args: Record<string, unknown>; summary: string; cypher?: string[]; ms?: number }
export type Turn = { question: string; steps: Step[]; answer: string; replay?: boolean }

/** What the host app (App.tsx) exposes to the agent: each action also updates the map. */
export type Host = {
  engine: Engine
  countries: () => Country[]
  cut: (x: Country, hs4: string | 'all') => Promise<{ data: ProductScenario | EmbargoScenario; product?: string } | null>
  strait: (id: string, hs4: string | null) => Promise<StraitScenario | null>
  exposure: (c: Country) => Promise<DefendResult | null>
  route: (path: Country[]) => Promise<PairResult | ChainResult | null>
  last: () => { cypher: string[]; ms: number } | null
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

export function findCountry(list: Country[], q: string, nameOf: (c: Country) => string): Country | null {
  const n = norm(q)
  const names = (c: Country) => [nameOf(c), shortCountryI18n(c.name, 'es'), shortCountryI18n(c.name, 'en'), c.name].map(norm)
  return (
    list.find((c) => c.iso3.toLowerCase() === n) ??
    list.find((c) => names(c).includes(n)) ??
    list.find((c) => names(c).some((x) => x.startsWith(n))) ??
    list.find((c) => names(c).some((x) => x.includes(n))) ??
    null
  )
}

// ───────────── compact summaries: what the model (and the replay template) sees ─────────────

const r3 = (n: number) => Math.round(n * 1000) / 1000

export function summariseCut(d: ProductScenario | EmbargoScenario, exporter: string, product?: string) {
  if (d.kind === 'product') {
    const crippled = d.hit.filter((r) => r.share >= 0.5)
    return {
      exporter,
      product,
      importers_affected: d.hit.length,
      importers_losing_over_half: crippled.length,
      most_exposed: d.hit.slice(0, 6).map((r) => ({ country: r.name, share_of_its_imports: r3(r.share), has_alternative_supplier: r.alts.length > 0, best_alternative: r.alts[0]?.name ?? null })),
      strained_alternatives: d.strain.slice(0, 3).map((s) => ({ country: s.name, extra_demand_pct: r3(s.strain) })),
    }
  }
  return {
    exporter,
    scope: 'all products',
    importers_affected: d.hit.length,
    most_exposed: d.hit.slice(0, 6).map((r) => ({ country: r.name, product_lines_lost: r.products, lines_losing_over_half: r.crippled, share_of_total_imports: r3(r.share) })),
    top_products: d.products.slice(0, 5).map((p) => ({ product: p.product, importers_crippled: p.crippled, importers: p.importers })),
  }
}

export function summariseStrait(d: StraitScenario) {
  return {
    strait: d.id,
    product: d.hs4,
    importers_affected: d.hit.length,
    most_exposed: d.hit.slice(0, 6).map((r) => ({ country: r.name, share_of_total_imports: r3(r.share ?? 0), lines_crippled: r.crippled })),
    top_products: d.products.slice(0, 5).map((p) => ({ product: p.product, importers_crippled: p.crippled })),
    trapped_exporters: d.origins.slice(0, 4).map((o) => o.name),
  }
}

export function summariseExposure(d: DefendResult, country: string) {
  return {
    country,
    single_supplier_dependencies: d.rows.length,
    top: d.rows.slice(0, 8).map((r) => ({ supplier: r.supplier, hs4: r.hs4, product: shortName(r.hs4, r.product), share: r3(r.share) })),
    suppliers_most_critical: d.suppliers.slice(0, 4).map((s) => ({ supplier: s.name, critical_products: s.critical })),
  }
}

export function summariseRoute(d: PairResult | ChainResult, path: string[]) {
  if (d.kind === 'pair') {
    return {
      path,
      a_to_b: d.fwd.slice(0, 6).map((r) => ({ product: r.product, share_of_b_imports: r3(r.share) })),
      b_to_a: d.rev.slice(0, 6).map((r) => ({ product: r.product, share_of_a_imports: r3(r.share) })),
      counts: { a_to_b: d.fwd.length, b_to_a: d.rev.length },
    }
  }
  return { path, rows: d.rows.slice(0, 8).map((r) => ({ product: r.product, share_first_leg: r3(r.share1), share_second_leg: r3(r.share2) })), total: d.rows.length }
}

// ───────────── tool schemas ─────────────

export const TOOLS = [
  {
    name: 'cut_supplier',
    description: 'Simulate a country stopping exports of one product (HS4 code from find_product) or of everything ("all"). Returns which importers lose supply and whether alternatives exist. Also draws the result on the map.',
    input_schema: { type: 'object', properties: { country: { type: 'string' }, hs4: { type: 'string', description: 'HS4 code or "all"' } }, required: ['country', 'hs4'] },
  },
  {
    name: 'close_strait',
    description: 'Simulate closing a maritime chokepoint: hormuz, redsea, malacca or bosporus. Optionally restrict to one product (hs4).',
    input_schema: { type: 'object', properties: { strait: { type: 'string', enum: ['hormuz', 'redsea', 'malacca', 'bosporus'] }, hs4: { type: 'string' } }, required: ['strait'] },
  },
  {
    name: 'exposure',
    description: 'How exposed a country is to single suppliers: products where one partner provides more than half of its imports.',
    input_schema: { type: 'object', properties: { country: { type: 'string' } }, required: ['country'] },
  },
  {
    name: 'route',
    description: 'Trade between two countries in both directions, or A to B to C (one extra hop).',
    input_schema: { type: 'object', properties: { countries: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 3 } }, required: ['countries'] },
  },
  {
    name: 'find_product',
    description: 'Semantic search over 1,233 HS4 product categories. Returns the best matches with their hs4 code. Always call this before cut_supplier or close_strait with a product.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'cypher',
    description: 'Run a read-only Cypher query on the Relate graph. Schema: (:Country {code, iso3, name})-[:SUPPLIES {hs4, share_of_importer, supplier_rank}]->(:Country); (:Country)-[:EXPORTS {importers, crippled}]->(:Product {hs4, name}). Max 200 rows.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
]

const SYSTEM = (lang: string) => `You are the analyst of Chokepoint, a trade-dependency map built on a Relate graph (UN Comtrade 2023, 213 countries, 1,233 HS4 products; only each importer's top-10 suppliers per product are stored).
Answer ONLY with facts returned by your tools; never use outside numbers. Use tools to run the simulation (they also draw it on the map for the user), then write a briefing.
Rules: 1-3 tool calls is usually enough; resolve product words with find_product first. Final answer: at most 3 short sentences in ${lang === 'es' ? 'Spanish' : 'English'}, plain language, start with the headline impact, name the most exposed countries with their share (percent). If a country reports no imports it simply has no data: say so. No markdown, no lists.`

type Block = { type: string; [k: string]: unknown }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }

export const keyStore = {
  get: () => localStorage.getItem('chokepoint-anthropic-key') ?? '',
  set: (k: string) => (k ? localStorage.setItem('chokepoint-anthropic-key', k) : localStorage.removeItem('chokepoint-anthropic-key')),
}

/** Execute one tool call against the graph; returns the compact JSON the model will read. */
export async function runTool(host: Host, name: string, input: any, nameOf: (c: Country) => string): Promise<{ result: unknown; summary: string; cypher?: string[]; ms?: number }> {
  const list = host.countries()
  const need = (q: string) => {
    const c = findCountry(list, String(q ?? ''), nameOf)
    if (!c) throw new Error(`Unknown country "${q}"`)
    return c
  }
  if (name === 'find_product') {
    const r = await host.engine.search(String(input.query), null)
    const rows = (r.data as { hs4: string; product: string }[]).slice(0, 5)
    return { result: rows.map((p) => ({ hs4: p.hs4, product: p.product })), summary: `${input.query} → ${rows[0]?.product ?? '—'} (HS ${rows[0]?.hs4 ?? '?'})`, cypher: r.cypher, ms: r.ms }
  }
  if (name === 'cut_supplier') {
    const c = need(input.country)
    const out = await host.cut(c, String(input.hs4))
    if (!out) throw new Error('Simulation failed')
    const l = host.last()
    const s = summariseCut(out.data, c.name, out.product)
    return { result: s, summary: `${nameOf(c)} ✕ ${out.product ?? '*'} → ${s.importers_affected}`, cypher: l?.cypher, ms: l?.ms }
  }
  if (name === 'close_strait') {
    const d = await host.strait(String(input.strait), input.hs4 ? String(input.hs4) : null)
    if (!d) throw new Error('Simulation failed')
    const l = host.last()
    return { result: summariseStrait(d), summary: `${input.strait} → ${d.hit.length}`, cypher: l?.cypher, ms: l?.ms }
  }
  if (name === 'exposure') {
    const c = need(input.country)
    const d = await host.exposure(c)
    if (!d) throw new Error('Query failed')
    const l = host.last()
    return { result: summariseExposure(d, c.name), summary: `${nameOf(c)} → ${d.rows.length}`, cypher: l?.cypher, ms: l?.ms }
  }
  if (name === 'route') {
    const path = (input.countries as string[]).map(need)
    const d = await host.route(path)
    if (!d) throw new Error('Query failed')
    const l = host.last()
    return { result: summariseRoute(d, path.map((c) => c.name)), summary: path.map(nameOf).join(' → '), cypher: l?.cypher, ms: l?.ms }
  }
  if (name === 'cypher') {
    const r = await host.engine.cypher(String(input.query), undefined, true)
    return { result: { columns: r.data.columns, rows: r.data.rows.slice(0, 25), total: r.data.total }, summary: `Cypher · ${r.data.total} rows`, cypher: [String(input.query)], ms: r.ms }
  }
  throw new Error(`Unknown tool ${name}`)
}

/** Live agent loop (needs the user's own API key; the call goes straight from the browser to Anthropic). */
export async function ask(host: Host, question: string, key: string, lang: string, nameOf: (c: Country) => string, onStep: (s: Step) => void, signal?: AbortSignal): Promise<Turn> {
  const messages: Msg[] = [{ role: 'user', content: question }]
  const steps: Step[] = []
  for (let i = 0; i < MAX_STEPS; i++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: AGENT_MODEL, max_tokens: 700, system: SYSTEM(lang), tools: TOOLS, messages }),
    })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      throw new Error(res.status === 401 ? 'Invalid API key' : `API ${res.status}: ${t.slice(0, 160)}`)
    }
    const body = (await res.json()) as { content: Block[]; stop_reason: string }
    messages.push({ role: 'assistant', content: body.content })
    const uses = body.content.filter((b) => b.type === 'tool_use')
    if (!uses.length) {
      const answer = body.content.filter((b) => b.type === 'text').map((b) => String(b.text)).join(' ').trim()
      return { question, steps, answer }
    }
    const results: Block[] = []
    for (const u of uses) {
      const input = (u.input ?? {}) as Record<string, unknown>
      try {
        const out = await runTool(host, String(u.name), input, nameOf)
        const step: Step = { tool: String(u.name), args: input, summary: out.summary, cypher: out.cypher, ms: out.ms }
        steps.push(step)
        onStep(step)
        results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out.result).slice(0, 6000) })
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        results.push({ type: 'tool_result', tool_use_id: u.id, content: msg, is_error: true })
      }
    }
    messages.push({ role: 'user', content: results })
  }
  return { question, steps, answer: '' }
}

// ───────────── saved examples: the plan is stored, the data is live ─────────────

export type Example = { id: string; q: { en: string; es: string }; plan: Array<{ tool: string; args: Record<string, unknown> }> }

export const EXAMPLES: Example[] = [
  {
    id: 'wheat',
    q: { en: 'What happens to the world if Russia stops exporting wheat?', es: '¿Qué pasa en el mundo si Rusia deja de exportar trigo?' },
    plan: [{ tool: 'find_product', args: { query: 'wheat' } }, { tool: 'cut_supplier', args: { country: 'Russia', hs4: '1001' } }],
  },
  {
    id: 'hormuz',
    q: { en: 'Who suffers most if the Strait of Hormuz closes?', es: '¿Quién sufre más si se cierra el estrecho de Ormuz?' },
    plan: [{ tool: 'close_strait', args: { strait: 'hormuz' } }],
  },
  {
    id: 'chips',
    q: { en: 'Which countries depend on Taiwan-made chips?', es: '¿Qué países dependen de los chips de Taiwán?' },
    plan: [{ tool: 'find_product', args: { query: 'integrated circuits' } }, { tool: 'cut_supplier', args: { country: 'Taiwan', hs4: '8542' } }],
  },
  {
    id: 'spain',
    q: { en: 'Where is Spain dangerously dependent on a single supplier?', es: '¿Dónde depende España de un único proveedor?' },
    plan: [{ tool: 'exposure', args: { country: 'Spain' } }],
  },
]

/** Plain-language briefing built from a tool result (used by saved examples, so they work offline and without a key). */
const STRAIT_NAME: Record<string, { en: string; es: string }> = {
  hormuz: { en: 'the Strait of Hormuz', es: 'el estrecho de Ormuz' },
  redsea: { en: 'the Red Sea', es: 'el Mar Rojo' },
  malacca: { en: 'the Strait of Malacca', es: 'el estrecho de Malaca' },
  bosporus: { en: 'the Bosporus', es: 'el Bósforo' },
}

export function briefing(tool: string, r: any, lang: 'en' | 'es'): string {
  const es = lang === 'es'
  const top = (rows: any[], k: string, n = 3) => rows.slice(0, n).map((x) => `${shortC(x.country ?? x.supplier, lang)} (${pct(x[k])})`).join(', ')
  if (tool === 'cut_supplier' && r.most_exposed) {
    const first = r.most_exposed[0]
    if ('share_of_its_imports' in (first ?? {})) {
      return es
        ? `Si ${shortC(r.exporter, lang)} deja de exportar ${r.product}, ${r.importers_affected} países se ven afectados y ${r.importers_losing_over_half} pierden más de la mitad de su suministro. Los más expuestos: ${top(r.most_exposed.map((x: any) => ({ ...x, v: x.share_of_its_imports })), 'v')}.`
        : `If ${shortC(r.exporter, lang)} stops exporting ${r.product}, ${r.importers_affected} countries are hit and ${r.importers_losing_over_half} lose more than half of their supply. Most exposed: ${top(r.most_exposed.map((x: any) => ({ ...x, v: x.share_of_its_imports })), 'v')}.`
    }
  }
  if (tool === 'close_strait') {
    const rows = r.most_exposed.map((x: any) => ({ ...x, v: x.share_of_total_imports }))
    return es
      ? `Cerrar ${STRAIT_NAME[r.strait]?.es ?? r.strait} bloquea comercio hacia ${r.importers_affected} países. Los que más pierden, sobre sus importaciones totales: ${top(rows, 'v', 4)}.`
      : `Closing ${STRAIT_NAME[r.strait]?.en ?? r.strait} blocks trade to ${r.importers_affected} countries. Hardest hit, as a share of their total imports: ${top(rows, 'v', 4)}.`
  }
  if (tool === 'exposure') {
    const rows = r.top.slice(0, 3).map((x: any) => `${shortNameI18n(x.hs4, x.product, lang)} ← ${shortC(x.supplier, lang)} (${pct(x.share)})`).join('; ')
    return es ? `${shortC(r.country, lang)} tiene ${r.single_supplier_dependencies} productos con un único proveedor dominante. Los más críticos: ${rows}.` : `${shortC(r.country, lang)} has ${r.single_supplier_dependencies} products with one dominant supplier. Most critical: ${rows}.`
  }
  return ''
}

function shortC(n: string, lang: 'en' | 'es') {
  return shortCountryI18n(n, lang)
}

/** Play a saved plan: the tools really run on the graph, only the planning text is stored. */
export async function replay(host: Host, ex: Example, lang: 'en' | 'es', nameOf: (c: Country) => string, onStep: (s: Step) => void): Promise<Turn> {
  const steps: Step[] = []
  let last: { tool: string; result: unknown } | null = null
  for (const p of ex.plan) {
    await new Promise((r) => setTimeout(r, 450))
    let args = p.args
    // the product search result decides the HS code the next step uses
    const out = await runTool(host, p.tool, args, nameOf)
    const step: Step = { tool: p.tool, args, summary: out.summary, cypher: out.cypher, ms: out.ms }
    steps.push(step)
    onStep(step)
    if (p.tool !== 'find_product') last = { tool: p.tool, result: out.result }
  }
  return { question: ex.q[lang], steps, answer: last ? briefing(last.tool, last.result, lang) : '', replay: true }
}
