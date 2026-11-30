import { useEffect, useState } from 'react'
import type { Engine } from '../lib/client'
import type { Country, ProductHit } from '../lib/types'
import { usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'

type Props = { open: boolean; onClose: () => void; engine: Engine; country: Country | null; countries: Country[]; onConsole: () => void }

const TWO_HOP = `MATCH (a:Country)-[s1:SUPPLIES {hs4: $hs4}]->(b:Country)
      -[s2:SUPPLIES {hs4: $hs4}]->(c:Country {code: $c})
WHERE a <> b AND b <> c AND a <> c
RETURN a.name AS origin, b.name AS via,
       s1.share_of_importer * s2.share_of_importer AS indirect
ORDER BY indirect DESC LIMIT 5`

const TWO_HOP_SQL = `SELECT a.name AS origin, b.name AS via,
       s1.share_of_importer * s2.share_of_importer AS indirect
FROM supplies s1
JOIN supplies s2  ON s2.exporter = s1.importer
                 AND s2.hs4 = s1.hs4
JOIN countries a  ON a.code = s1.exporter
JOIN countries b  ON b.code = s1.importer
WHERE s1.hs4 = :hs4 AND s2.importer = :c
  AND a.code <> b.code AND a.code <> :c AND b.code <> :c
ORDER BY indirect DESC LIMIT 5;`

const VECTOR = `MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 60)
       SCORE AS sim
MATCH (x:Country {code: $x})-[e:EXPORTS]->(p)
RETURN p.name, sim, e.importers, e.usd
ORDER BY sim DESC LIMIT 6`

const VECTOR_SQL = `-- 1. ask a separate vector store (Pinecone, pgvector…)
--    for the 60 nearest products, in application code
-- 2. pass the ids back into SQL:
SELECT p.name, v.sim, e.importers, e.usd
FROM unnest(:ids, :sims) AS v(hs4, sim)
JOIN products p ON p.hs4 = v.hs4
JOIN exports  e ON e.hs4 = p.hs4 AND e.exporter = :x
ORDER BY v.sim DESC LIMIT 6;`

const STRAIT = `CALL {
  MATCH (x:Country)-[s:SUPPLIES]->(m:Country)   // out of the Gulf
  WHERE x.code IN $gulf AND NOT m.code IN $gulf
  RETURN x, m, s
  UNION ALL
  MATCH (x:Country)-[s:SUPPLIES]->(m:Country)   // into the Gulf
  WHERE NOT x.code IN $gulf AND m.code IN $gulf
  RETURN x, m, s
}
WITH m, s.hs4 AS hs4, sum(s.share_of_importer) AS dep,
     sum(s.value_usd) AS usd
RETURN m.name, sum(usd) AS lost,
       sum(CASE WHEN dep >= 0.5 THEN 1 ELSE 0 END) AS crippled`

type Run = { rows: string[]; ms: number; n: number; note?: string } | { error: string } | null

function Code({ src, tone = 'cypher' }: { src: string; tone?: 'cypher' | 'sql' }) {
  return (
    <pre className={`mono-block overflow-x-auto whitespace-pre border px-3 py-2 text-[11px] leading-[1.5] ${tone === 'cypher' ? 'border-alive/30 bg-alive/[0.04] text-text' : 'border-ink/15 bg-ink/[0.03] text-mute'}`}>{src}</pre>
  )
}

function Card({ n, title, body, cypher, sql, sqlNote, run, onRun, running }: {
  n: string; title: string; body: string; cypher: string; sql?: string; sqlNote?: string; run: Run; onRun?: () => void; running?: boolean
}) {
  const { t } = useI18n()
  const [showSql, setShowSql] = useState(false)
  return (
    <section className="border-t border-ink/20 pt-4">
      <div className="flex items-baseline gap-3">
        <span className="num text-[12px] text-dim">{n}</span>
        <h3 className="font-serif text-[17px] font-semibold leading-tight">{title}</h3>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-mute">{body}</p>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div>
          <div className="eyebrow mb-1 !text-[9px] !text-alive">Cypher · Relate</div>
          <Code src={cypher} />
        </div>
        {sql && (
          <div>
            <button onClick={() => setShowSql((v) => !v)} className="eyebrow mb-1 !text-[9px] hover:!text-text">
              {showSql ? '▾' : '▸'} {t('why.sameInSql')}
            </button>
            {showSql ? <Code src={sql} tone="sql" /> : <p className="border border-dashed border-ink/20 px-3 py-2 text-[11.5px] leading-relaxed text-dim">{sqlNote}</p>}
          </div>
        )}
      </div>
      {onRun && (
        <div className="mt-2 flex flex-wrap items-start gap-3">
          <button onClick={onRun} disabled={running} className="border border-ink/40 bg-sheet px-3 py-1 font-mono text-[11px] uppercase tracking-[0.1em] hover:bg-ink hover:text-sheet disabled:opacity-40">
            {running ? '…' : `▶ ${t('why.runLive')}`}
          </button>
          {run && 'error' in run && <span className="text-[12px] text-cut">{run.error}</span>}
          {run && !('error' in run) && (
            <div className="min-w-0 flex-1 text-[12px]">
              <div className="num text-alive">{t('why.result', { n: run.n, ms: run.ms })}{run.note ? ` · ${run.note}` : ''}</div>
              <ol className="num mt-1 space-y-0.5 text-[11.5px] text-text">
                {run.rows.map((r, i) => <li key={i} className="truncate"><span className="mr-2 text-dim">{i + 1}</span>{r}</li>)}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default function GraphWhy({ open, onClose, engine, country, countries, onConsole }: Props) {
  const { t, lang } = useI18n()
  const [runs, setRuns] = useState<Record<string, Run>>({})
  const [running, setRunning] = useState<string | null>(null)
  const target = country ?? countries.find((c) => c.iso3 === 'ESP') ?? null
  const cn = (name: string) => shortCountryI18n(name, lang)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const go = async (key: string, fn: () => Promise<Run>) => {
    setRunning(key)
    try {
      setRuns((r) => ({ ...r, [key]: null }))
      const out = await fn()
      setRuns((r) => ({ ...r, [key]: out }))
    } catch (e) {
      setRuns((r) => ({ ...r, [key]: { error: e instanceof Error ? e.message : String(e) } }))
    } finally {
      setRunning(null)
    }
  }

  const runTwoHop = () =>
    go('hop', async () => {
      const r = await engine.cypher(TWO_HOP, { hs4: '8542', c: target?.code ?? 724 })
      return {
        n: r.data.total,
        ms: r.ms,
        rows: r.data.rows.map((x) => `${cn(String(x.origin))} → ${cn(String(x.via))} → ${cn(target?.name ?? 'Spain')} · ${(Number(x.indirect) * 100).toFixed(1)}%`),
      }
    })

  const runVector = () =>
    go('vec', async () => {
      const x = country ?? countries.find((c) => c.iso3 === 'CHN') ?? null
      const r = await engine.search(t('why.vecQuery'), x?.code ?? null)
      const hits = r.data as ProductHit[]
      return {
        n: hits.length,
        ms: r.ms,
        note: engine.modelReady ? t('why.vecNote', { country: x ? cn(x.name) : '' }) : t('why.vecFallback'),
        rows: hits.slice(0, 4).map((h) => `${shortNameI18n(h.hs4, h.product, lang)}${h.sim != null ? ` · ${Math.round(h.sim * 100)}%` : ''}${h.usd != null ? ` · ${usd(h.usd)}` : ''}`),
      }
    })

  const runStrait = () =>
    go('strait', async () => {
      const r = await engine.strait('hormuz', countries)
      return {
        n: r.data.hit.length,
        ms: r.ms,
        note: r.data.cached ? t('why.cached') : undefined,
        rows: r.data.hit.slice(0, 4).map((h) => `${cn(h.name)} · ${usd(h.usd)} · ${t('impact.crippledOf', { c: h.crippled, n: h.products })}`),
      }
    })

  return (
    <div className={`absolute inset-0 z-30 flex justify-center bg-paper/70 p-3 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose}>
      <article className="glass scroll relative h-full w-full max-w-[980px] px-6 pb-8 pt-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3">
          <div>
            <div className="eyebrow">{t('why.eyebrow')}</div>
            <h2 className="mt-1 text-[26px] leading-tight">{t('why.title')}</h2>
          </div>
          <button onClick={onClose} className="px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close">✕</button>
        </div>

        <p className="mt-4 max-w-[760px] font-serif text-[16px] leading-relaxed">{t('why.lead')}</p>

        {/* schema figure */}
        <figure className="mt-5 border border-ink/25 bg-paper/40 px-4 py-3">
          <svg viewBox="0 0 860 170" className="w-full" role="img" aria-label={t('why.figCaption')}>
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="#1c2228" />
              </marker>
            </defs>
            {[
              { x: 90, y: 85, label: ':Country', sub: cn('Taiwan') },
              { x: 400, y: 85, label: ':Country', sub: cn('China') },
              { x: 710, y: 85, label: ':Country', sub: t('why.figYou') },
            ].map((n) => (
              <g key={n.x}>
                <circle cx={n.x} cy={n.y} r="38" fill="#fbfaf5" stroke="#1c2228" strokeWidth="1.4" />
                <text x={n.x} y={n.y - 4} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#545c66">{n.label}</text>
                <text x={n.x} y={n.y + 13} textAnchor="middle" fontFamily="IBM Plex Sans, sans-serif" fontSize="13" fontWeight="600" fill="#1c2228">{n.sub}</text>
              </g>
            ))}
            <line x1="130" y1="85" x2="360" y2="85" stroke="#1f4f82" strokeWidth="1.6" markerEnd="url(#arr)" />
            <line x1="440" y1="85" x2="670" y2="85" stroke="#1f4f82" strokeWidth="1.6" markerEnd="url(#arr)" />
            <text x="245" y="72" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#1f4f82">:SUPPLIES</text>
            <text x="245" y="106" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="#545c66">{'{hs4: 8542, share: 0.42}'}</text>
            <text x="555" y="72" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#1f4f82">:SUPPLIES</text>
            <text x="555" y="106" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="#545c66">{'{hs4: 8542, share: 0.31}'}</text>
            <path d="M120 128 Q 400 175 680 128" fill="none" stroke="#c8361f" strokeWidth="1.2" strokeDasharray="4 3" markerEnd="url(#arr)" />
            <text x="400" y="164" textAnchor="middle" fontFamily="IBM Plex Serif, serif" fontStyle="italic" fontSize="12.5" fill="#c8361f">{t('why.figHidden')}</text>
          </svg>
          <figcaption className="mt-1 text-[11.5px] text-dim">{t('why.figCaption')}</figcaption>
        </figure>

        <div className="mt-6 space-y-6">
          <Card
            n="01"
            title={t('why.r1.title')}
            body={t('why.r1.body', { country: target ? cn(target.name) : '' })}
            cypher={TWO_HOP}
            sql={TWO_HOP_SQL}
            sqlNote={t('why.r1.sqlNote')}
            run={runs.hop ?? null}
            running={running === 'hop'}
            onRun={runTwoHop}
          />
          <Card
            n="02"
            title={t('why.r2.title')}
            body={t('why.r2.body')}
            cypher={VECTOR}
            sql={VECTOR_SQL}
            sqlNote={t('why.r2.sqlNote')}
            run={runs.vec ?? null}
            running={running === 'vec'}
            onRun={runVector}
          />
          <Card
            n="03"
            title={t('why.r3.title')}
            body={t('why.r3.body')}
            cypher={STRAIT}
            run={runs.strait ?? null}
            running={running === 'strait'}
            onRun={runStrait}
          />
          <section className="border-t border-ink/20 pt-4">
            <div className="flex items-baseline gap-3">
              <span className="num text-[12px] text-dim">04</span>
              <h3 className="font-serif text-[17px] font-semibold leading-tight">{t('why.r4.title')}</h3>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-mute">{t('why.r4.body')}</p>
            <p className="mt-2 border-l-2 border-alive pl-3 text-[12.5px] leading-relaxed text-mute">{t('why.r4.wasm')}</p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t-2 border-ink pt-4">
          <button onClick={onConsole} className="border border-ink bg-ink px-3 py-1.5 font-mono text-[11.5px] text-sheet hover:bg-alive">{`</>`} {t('why.openConsole')}</button>
          <span className="text-[12px] text-dim">{t('why.footer')}</span>
        </div>
      </article>
    </div>
  )
}
