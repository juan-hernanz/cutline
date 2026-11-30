import { useEffect, useState } from 'react'
import type { Engine } from '../lib/client'
import type { CypherResult } from '../lib/types'
import { useI18n } from '../lib/i18n'

type Props = { open: boolean; onClose: () => void; engine: Engine; statements: string[]; params: unknown; ms: number | null; label: string }

const EXAMPLES: Array<{ title: string; q: string }> = [
  {
    title: 'examples.hidden',
    q: `// Who feeds the suppliers that feed Brazil's chips?
MATCH (a:Country)-[s1:SUPPLIES {hs4: '8542'}]->(b:Country)-[s2:SUPPLIES {hs4: '8542'}]->(c:Country {name: 'Brazil'})
WHERE a <> b AND b <> c AND a <> c
RETURN a.name AS origin, b.name AS via, round(s1.share_of_importer * s2.share_of_importer, 3) AS indirect_weight,
       s1.share_of_importer AS a_to_b, s2.share_of_importer AS b_to_brazil
ORDER BY indirect_weight DESC LIMIT 10`,
  },
  {
    title: 'examples.monopolists',
    q: `// Countries that are the ≥80% supplier of the most (importer, product) pairs
MATCH (x:Country)-[s:SUPPLIES]->(m:Country)
WHERE s.share_of_importer >= 0.8 AND x <> m
RETURN x.name AS supplier, count(*) AS hostages, count(DISTINCT s.hs4) AS products
ORDER BY hostages DESC LIMIT 12`,
  },
  {
    title: 'examples.search',
    q: `// Full-text over 1,233 HS products (the app also uses the vector index)
CALL db.index.fulltext.queryNodes('product_text', 'lithium cobalt') YIELD node, score
RETURN node.hs4 AS hs4, node.name AS product, round(score, 2) AS score LIMIT 8`,
  },
  {
    title: 'examples.schema',
    q: `CALL db.schema.visualization()`,
  },
]

const KW = /\b(MATCH|OPTIONAL|WHERE|RETURN|WITH|ORDER BY|LIMIT|UNWIND|CALL|YIELD|SEARCH|IN|SCORE AS|AS|AND|OR|NOT|DISTINCT|CASE|WHEN|THEN|ELSE|END|COUNT|SUM|MAX|MIN|AVG|COLLECT|DESC|ASC|CREATE|MERGE|SET)\b/g

function highlight(src: string) {
  const esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return esc
    .split('\n')
    .map((line) => {
      const i = line.indexOf('//')
      const code = i >= 0 ? line.slice(0, i) : line
      const cm = i >= 0 ? `<span class="cm">${line.slice(i)}</span>` : ''
      return (
        code
          .replace(/('[^']*')/g, '<span class="st">$1</span>')
          .replace(KW, '<span class="kw">$1</span>')
          .replace(/(\$[a-zA-Z_]+)/g, '<span class="pr">$1</span>') + cm
      )
    })
    .join('\n')
}

export default function Console({ open, onClose, engine, statements, params, ms, label }: Props) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [res, setRes] = useState<{ r: CypherResult; ms: number } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    if (statements.length) {
      setIdx(0)
      setQuery(statements[0])
    }
  }, [statements])

  const run = async () => {
    setRunning(true)
    setErr(null)
    try {
      // the app's own statements run with the parameters of the last action ($x, $hs4…)
      const out = await engine.cypher(query, statements.includes(query) ? params : undefined)
      setRes({ r: out.data, ms: out.ms })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setRes(null)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className={`glass absolute inset-x-3 bottom-3 z-30 flex max-h-[62%] flex-col overflow-hidden rounded-[3px] shadow-2xl transition-all duration-300 ${open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0'}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="eyebrow">{t('console.title')}</span>
        <span className="text-[11.5px] text-dim">{t('console.subtitle')} · {ms != null && <span className="num text-alive">{t('console.lastAction', { ms })}</span>}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {statements.length > 1 && statements.map((_, i) => (
            <button key={i} className={`pill-btn !px-2.5 !py-1 ${idx === i ? '!border-alive/60 !text-alive' : ''}`} onClick={() => { setIdx(i); setQuery(statements[i]) }}>
              {t(`titleBlock.action.${label}`)} · {t('console.stmt', { n: i + 1 })}
            </button>
          ))}
          {EXAMPLES.map((e) => (
            <button key={e.title} className="pill-btn !px-2.5 !py-1" onClick={() => setQuery(e.q)}>{t(`console.${e.title}`)}</button>
          ))}
          <button onClick={onClose} className="ml-1 rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close console">✕</button>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 md:grid-cols-2">
        <div className="relative min-h-[180px] border-b border-line md:border-b-0 md:border-r">
          <pre className="mono-block pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words p-3 text-text" aria-hidden dangerouslySetInnerHTML={{ __html: highlight(query) + '\n' }} />
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run()
            }}
            spellCheck={false}
            className="mono-block absolute inset-0 h-full w-full resize-none bg-transparent p-3 text-transparent caret-ink outline-none"
          />
          <button onClick={run} disabled={running} className="absolute bottom-3 right-3 rounded-[2px] bg-alive px-3 py-1.5 text-[12px] font-semibold text-sheet shadow-lg disabled:opacity-50">
            {running ? t('console.running') : `${t('console.run')}  ⌘↵`}
          </button>
        </div>
        <div className="scroll min-h-[180px] p-3">
          {err && <pre className="mono-block whitespace-pre-wrap text-cut">{err}</pre>}
          {!err && !res && <div className="text-[12.5px] leading-relaxed text-dim">{t('console.help')}</div>}
          {res && (
            <>
              <div className="num mb-2 text-[11.5px] text-mute">
                {t('console.rows', { n: res.r.total })} · <span className="text-alive">{res.ms} ms</span>
                {res.r.total > res.r.rows.length && ` ${t('console.showing', { n: res.r.rows.length })}`}
              </div>
              <div className="overflow-x-auto">
                <table className="num w-full text-left text-[12px]">
                  <thead>
                    <tr className="text-dim">{res.r.columns.map((c) => <th key={c} className="whitespace-nowrap pb-1 pr-4 font-medium">{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {res.r.rows.map((row, i) => (
                      <tr key={i} className="border-t border-ink/5">
                        {res.r.columns.map((c) => <td key={c} className="max-w-[260px] truncate whitespace-nowrap py-1 pr-4">{fmt(row[c])}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function fmt(v: unknown): string {
  if (v == null) return '—'
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 1000) / 1000)
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
