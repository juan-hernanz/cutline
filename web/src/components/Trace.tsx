import { useState } from 'react'
import type { ChainResult, Country, PairResult, PairRow } from '../lib/types'
import { pct, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'

type Props = {
  path: Country[]
  res: PairResult | ChainResult
  ms: number
  reversed: boolean
  onReverse: () => void
  onPopHop: () => void
  onReset: () => void
  onConsole: () => void
  noData: Set<number>
}

const LETTERS = 'ABC'

/** The statement your clicks just wrote, with the clicked countries spelled out. */
function receipt(path: Country[], name: (c: Country) => string, chain: boolean, reversed: boolean) {
  const [a, b, c] = path
  if (chain && c) {
    return `MATCH (a:Country {code: ${a.code}})-[s1:SUPPLIES]->(b:Country {code: ${b.code}})
WITH b, collect(s1) AS legs
MATCH (b)-[s2:SUPPLIES]->(c:Country {code: ${c.code}})
UNWIND legs AS s1
WITH s1, s2 WHERE s1.hs4 = s2.hs4
RETURN s1.hs4, s1.share_of_importer * s2.value_usd AS via
ORDER BY via DESC
// a = ${name(a)}, b = ${name(b)}, c = ${name(c)}`
  }
  const [x, y] = reversed ? [b, a] : [a, b]
  return `MATCH (a:Country {code: ${x.code}})-[s:SUPPLIES]->(b:Country {code: ${y.code}})
RETURN s.hs4, s.value_usd, s.share_of_importer, s.supplier_rank
ORDER BY s.value_usd DESC
// a = ${name(x)}, b = ${name(y)}`
}

function Stat({ label, value, sub, tone = 'text' }: { label: string; value: string; sub?: string; tone?: 'text' | 'alive' | 'strain' | 'cut' }) {
  const color = { text: 'text-text', alive: 'text-alive', strain: 'text-strain', cut: 'text-cut' }[tone]
  return (
    <div className="rise border border-ink/20 bg-paper/40 px-3 py-2.5">
      <div className="eyebrow !text-[9.5px]">{label}</div>
      <div className={`num mt-1 text-[22px] font-semibold leading-none ${color}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[11px] leading-snug text-mute">{sub}</div>}
    </div>
  )
}

function Letter({ i }: { i: number }) {
  return <span className="num mr-1 inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-alive text-[10px] font-semibold text-sheet align-[2px]">{LETTERS[i]}</span>
}

export default function Trace({ path, res, ms, reversed, onReverse, onPopHop, onReset, onConsole, noData }: Props) {
  const { t, lang } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const name = (c: Country) => shortCountryI18n(c.name, lang)
  const chain = res.kind === 'chain'
  const [A, B, C] = path
  const from = chain ? A : reversed ? B : A
  const to = chain ? C : reversed ? A : B

  const sum = (rows: PairRow[]) => rows.reduce((s, r) => s + (r.usd ?? 0), 0)

  return (
    <aside className="glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[3px]">
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-alive" /> {t(chain ? 'trace.chainEyebrow' : 'trace.pairEyebrow')}
          </div>
          <h2 className="mt-1 text-[19px] leading-snug">
            {path.map((c, i) => (
              <span key={c.code}>
                {i > 0 && <span className="mx-1 text-alive">→</span>}
                {name(c)}
              </span>
            ))}
          </h2>
          <div className="num mt-0.5 text-[11px] text-dim">{t('impact.computed', { ms })}</div>
        </div>
        <button onClick={onReset} className="rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close">✕</button>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 pb-5">
        {res.kind === 'pair' && (
          <>
            {/* direction switch: the same edge type, read the other way */}
            <div className="mb-3 flex border border-ink/30 text-[12.5px]">
              {[false, true].map((rev) => (
                <button key={String(rev)} onClick={() => rev !== reversed && onReverse()} className={`flex-1 px-3 py-1.5 transition ${rev === reversed ? 'bg-alive text-sheet' : 'text-mute hover:bg-ink/5'}`}>
                  {rev ? `${name(B)} → ${name(A)}` : `${name(A)} → ${name(B)}`}
                </button>
              ))}
            </div>
            {(() => {
              const rows = reversed ? res.rev : res.fwd
              const other = reversed ? res.fwd : res.rev
              const crit = rows.filter((r) => r.share >= 0.5).length
              const firsts = rows.filter((r) => r.rank === 1).length
              const visible = showAll ? rows : rows.slice(0, 10)
              return (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Stat label={t('trace.exports')} value={usd(sum(rows))} sub={t('trace.products', { n: rows.length })} tone="alive" />
                    <Stat
                      label={t('trace.backflow')}
                      value={other.length ? usd(sum(other)) : '—'}
                      sub={other.length ? t('trace.backflowSub', { from: name(to), to: name(from) }) : noData.has(from.code) ? t('trace.backflowNoData', { to: name(from) }) : t('trace.backflowNone')}
                      tone="strain"
                    />
                    <Stat label={t('trace.critical')} value={String(crit)} sub={t('trace.criticalSub', { to: name(to), from: name(from) })} tone={crit ? 'cut' : 'text'} />
                    <Stat label={t('trace.firsts')} value={String(firsts)} sub={t('trace.firstsSub', { from: name(from), to: name(to) })} />
                  </div>
                  <h3 className="eyebrow mt-5 mb-1.5">{t('trace.list', { from: name(from), to: name(to) })}</h3>
                  {!rows.length && <p className="px-2 py-3 text-[12.5px] text-dim">{noData.has(to.code) ? t('trace.noReporter', { to: name(to) }) : t('trace.none', { from: name(from), to: name(to) })}</p>}
                  <ul>
                    {visible.map((r) => (
                      <li key={r.hs4} className="px-2 py-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate text-[13px] font-medium">
                            {r.rank === 1 && <span className="num mr-1.5 border border-alive px-1 text-[9.5px] text-alive">#1</span>}
                            {shortNameI18n(r.hs4, r.product, lang)}
                          </span>
                          <span className="num shrink-0 text-[12px] text-mute">
                            <b className={r.share >= 0.5 ? 'text-cut' : 'text-text'}>{pct(r.share)}</b> · {usd(r.usd)}
                          </span>
                        </div>
                        <div className="mt-1 h-[3px] bg-ink/[0.06]">
                          <div className="bar h-full" style={{ width: `${Math.max(3, r.share * 100)}%`, background: r.share >= 0.5 ? 'var(--color-cut)' : 'var(--color-alive)' }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                  {rows.length > 10 && (
                    <button onClick={() => setShowAll((v) => !v)} className="mt-1 w-full py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">
                      {showAll ? t('impact.showLess') : t('trace.showAll', { n: rows.length })}
                    </button>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-dim">{t('trace.shareNote', { to: name(to) })}</p>
                  <div className="mt-4 border border-dashed border-alive/60 bg-alive/[0.04] px-3 py-2 text-[12px] leading-relaxed text-alive">
                    <b className="font-semibold">{t('trace.addHopTitle')}</b> {t('trace.addHopBody', { b: name(B) })}
                  </div>
                </>
              )
            })()}
          </>
        )}

        {res.kind === 'chain' && C && (
          <>
            <button className="mb-3 text-[12px] text-alive hover:underline" onClick={onPopHop}>{t('trace.popHop', { b: name(B) })}</button>
            {(() => {
              const total = res.rows.reduce((s, r) => s + (r.via ?? 0), 0)
              const top = res.rows[0]
              const visible = showAll ? res.rows : res.rows.slice(0, 10)
              return (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Stat label={t('trace.chainProducts')} value={String(res.rows.length)} sub={t('trace.chainProductsSub', { a: name(A), b: name(B), c: name(C) })} tone="alive" />
                    <Stat label={t('trace.via')} value={usd(total)} sub={t('trace.viaSub', { a: name(A), c: name(C) })} tone="strain" />
                  </div>
                  {top && (
                    <p className="mt-3 font-serif text-[13.5px] italic leading-snug text-mute">
                      {t('trace.chainLead', { c: name(C), b: name(B), a: name(A), product: shortNameI18n(top.hs4, top.product, lang), usd: usd(top.via) })}
                    </p>
                  )}
                  <h3 className="eyebrow mt-4 mb-1.5">{t('trace.chainList')}</h3>
                  <div className="num mb-1 flex justify-end gap-3 px-2 text-[9.5px] uppercase tracking-[0.1em] text-dim">
                    <span><Letter i={0} />→<Letter i={1} /></span>
                    <span><Letter i={1} />→<Letter i={2} /></span>
                    <span className="w-[54px] text-right">{t('trace.viaShort')}</span>
                  </div>
                  {!res.rows.length && <p className="px-2 py-3 text-[12.5px] text-dim">{t('trace.noneChain')}</p>}
                  <ul>
                    {visible.map((r) => (
                      <li key={r.hs4} className="flex items-baseline justify-between gap-3 px-2 py-1.5">
                        <span className="min-w-0 truncate text-[13px] font-medium">{shortNameI18n(r.hs4, r.product, lang)}</span>
                        <span className="num flex shrink-0 gap-3 text-[12px] text-mute">
                          <span className={r.share1 >= 0.5 ? 'text-cut' : ''}>{pct(r.share1)}</span>
                          <span className={r.share2 >= 0.5 ? 'text-cut' : ''}>{pct(r.share2)}</span>
                          <b className="w-[54px] text-right text-text">{usd(r.via)}</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {res.rows.length > 10 && (
                    <button onClick={() => setShowAll((v) => !v)} className="mt-1 w-full py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">
                      {showAll ? t('impact.showLess') : t('trace.showAllProducts', { n: res.rows.length })}
                    </button>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-dim">{t('trace.viaNote', { a: name(A), b: name(B), c: name(C) })}</p>
                </>
              )
            })()}
          </>
        )}

        {/* receipt: the Cypher these clicks wrote */}
        <div className="mt-5">
          <div className="flex items-baseline justify-between">
            <div className="eyebrow !text-[9px] !text-alive">{t('trace.receipt')}</div>
            <button onClick={onConsole} className="font-mono text-[10.5px] text-mute hover:text-text">{`</>`} {t('trace.openConsole')}</button>
          </div>
          <pre className="mono-block mt-1 overflow-x-auto whitespace-pre border border-alive/30 bg-alive/[0.04] px-3 py-2 text-[10.5px] leading-[1.5]">{receipt(path, name, chain, reversed)}</pre>
        </div>

        <details className="mt-4 text-[10.5px] leading-relaxed text-dim">
          <summary className="cursor-pointer select-none hover:text-mute">{t('impact.source_title')}</summary>
          <p className="mt-1">{t('impact.source')}</p>
        </details>
      </div>
    </aside>
  )
}
