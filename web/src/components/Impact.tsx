import { useMemo, useState } from 'react'
import type { Scenario } from '../lib/types'
import { int, pct, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'
import type { Prod } from './Pickers'

type Props = {
  scenario: Scenario
  exporterName: string
  product: Prod | null
  ms: number
  selected: number | null
  onSelect: (code: number | null) => void
  onDrill: (hs4: string, name: string) => void
  onClose: () => void
}

function Stat({ label, value, sub, tone = 'text' }: { label: string; value: string; sub?: string; tone?: 'text' | 'cut' | 'strain' | 'alive' }) {
  const color = { text: 'text-text', cut: 'text-cut', strain: 'text-strain', alive: 'text-alive' }[tone]
  return (
    <div className="rise border border-ink/20 bg-paper/40 px-3 py-2.5">
      <div className="eyebrow !text-[9.5px]">{label}</div>
      <div className={`num mt-1 text-[24px] font-semibold leading-none ${color}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[11px] leading-snug text-mute">{sub}</div>}
    </div>
  )
}

export default function Impact({ scenario, exporterName, product, ms, selected, onSelect, onDrill, onClose }: Props) {
  const { t, lang } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const name = shortCountryI18n(exporterName, lang)

  const summary = useMemo(() => {
    if (scenario.kind === 'product') {
      const lost = scenario.hit.reduce((s, r) => s + (r.usd ?? 0), 0)
      const crippled = scenario.hit.filter((r) => r.share >= 0.5).length
      const stranded = scenario.hit.filter((r) => r.alts.length === 0).length
      const marketShare = scenario.market.world ? lost / scenario.market.world : 0
      return { lost, crippled, stranded, marketShare, n: scenario.hit.length }
    }
    const lost = scenario.hit.reduce((s, r) => s + r.usd, 0)
    const crippledLines = scenario.hit.reduce((s, r) => s + r.crippled, 0)
    return { lost, crippled: crippledLines, stranded: 0, marketShare: 0, n: scenario.hit.length }
  }, [scenario])

  const title = scenario.kind === 'product' && product ? shortNameI18n(product.hs4, product.name, lang) : t('impact.everything')
  const rows = scenario.hit
  const visible = showAll ? rows : rows.slice(0, 5)
  const maxStrain = scenario.kind === 'product' ? Math.max(1, ...scenario.strain.map((s) => s.strain)) : 1

  return (
    <aside className="glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[3px]">
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-cut" /> {t('impact.severed')}
          </div>
          <h2 className="mt-1 text-[19px] font-semibold leading-tight">
            {name} <span className="text-cut">✕</span> {title}
          </h2>
          {scenario.kind === 'product' && product && <div className="num mt-0.5 text-[11px] text-dim">HS {product.hs4} · {t('impact.computed', { ms })}</div>}
          {scenario.kind === 'embargo' && <div className="num mt-0.5 text-[11px] text-dim">{t('impact.totalEmbargo')} · {t('impact.computed', { ms })}</div>}
        </div>
        <button onClick={onClose} className="rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close">✕</button>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 pb-5">
        <div className="grid grid-cols-2 gap-2">
          <Stat label={t('impact.trade')} value={usd(summary.lost)} sub={scenario.kind === 'product' ? `${pct(summary.marketShare, 0)} ${t('impact.worldImports')}` : `${t('impact.acrossSuppliers', { count: int(scenario.products.reduce((s, p) => s + p.importers, 0)) })}`} tone="cut" />
          <Stat label={t('impact.countriesHit')} value={String(summary.n)} sub={scenario.kind === 'product' ? `${summary.crippled} ${t('impact.crippled')}` : `${int(summary.crippled)} ${t('impact.productLines')}`} />
          {scenario.kind === 'product' && (
            <>
              <Stat label={t('impact.noPlanB')} value={String(summary.stranded)} sub={t('impact.importersNo')} tone={summary.stranded ? 'cut' : 'text'} />
              <Stat label={t('impact.mustRampUp')} value={scenario.strain[0] ? `+${Math.round(scenario.strain[0].strain * 100)}%` : '—'} sub={scenario.strain[0] ? t('impact.rampSub', { country: shortCountryI18n(scenario.strain[0].name, lang) }) : t('impact.noSubstitutes')} tone="strain" />
            </>
          )}
        </div>

        <h3 className="eyebrow mt-5 mb-1.5">{scenario.kind === 'product' ? t('impact.whoLosesSupply') : t('impact.whoHitHardest')}</h3>
        <ul>
          {visible.map((r, i) => {
            const isProduct = scenario.kind === 'product'
            const share = isProduct ? (r as typeof scenario.hit[number]).share : Math.min(1, (r as typeof scenario.hit[number]).share * 1)
            const isSel = selected === r.code
            const width = isProduct ? Math.max(3, share * 100) : Math.max(3, Math.min(100, share * 250))
            return (
              <li key={r.code} className="rise" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                <button onClick={() => onSelect(isSel ? null : r.code)} className={`row-hover w-full rounded-[2px] px-2 py-1.5 text-left ${isSel ? 'bg-ink/[0.06]' : ''}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] font-medium">{shortCountryI18n(r.name, lang)}</span>
                    <span className="num shrink-0 text-[12px] text-mute">
                      <b className={share >= 0.5 ? 'text-cut' : 'text-text'}>{pct(share)}</b> · {usd(r.usd)}
                    </span>
                  </div>
                  <div className="mt-1 h-[3px] rounded-full bg-ink/[0.06]">
                    <div className="bar h-full rounded-full" style={{ width: `${width}%`, background: share >= 0.5 ? 'var(--color-cut)' : 'var(--color-strain)' }} />
                  </div>
                  {isSel && isProduct && (
                    <div className="mt-2 text-[11.5px] leading-relaxed text-mute">
                      {(r as typeof scenario.hit[number]).alts.length ? (
                        <>
                          {t('impact.remaining')}{' '}
                          {(r as typeof scenario.hit[number]).alts.slice(0, 4).map((a, j) => (
                            <span key={a.code}>{j > 0 && ' · '}<b className="text-text">{shortCountryI18n(a.name, lang)}</b> <span className="num">{pct(a.share)}</span></span>
                          ))}
                          <div className="mt-0.5 text-dim">
                            {t('impact.wasSource', { rank: (r as typeof scenario.hit[number]).rank, usd: usd((r as typeof scenario.hit[number]).total) })}
                          </div>
                        </>
                      ) : (
                        <b className="text-cut">{t('impact.noOtherSupplier')}</b>
                      )}
                    </div>
                  )}
                  {isSel && !isProduct && (
                    <div className="num mt-1.5 text-[11.5px] text-mute">
                      {t('impact.linesAffected', { n: (r as { products: number }).products, c: (r as { crippled: number }).crippled })}
                    </div>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
        {rows.length > 5 && (
          <button onClick={() => setShowAll((v) => !v)} className="mt-1 w-full rounded-[2px] py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">
            {showAll ? t('impact.showLess') : t('impact.showAll', { n: rows.length })}
          </button>
        )}

        {scenario.kind === 'product' && scenario.strain.length > 0 && (
          <details className="group mt-5">
            <summary className="eyebrow cursor-pointer select-none list-none !text-strain hover:opacity-80">
              <span className="mr-1.5 inline-block transition group-open:rotate-90">›</span>{t('impact.secondOrder')}
            </summary>
            <div className="mt-2">
            <p className="mb-2 text-[11.5px] leading-relaxed text-dim">
              {t('impact.rerouted')}
            </p>
            <ul>
              {scenario.strain.slice(0, 7).map((s) => (
                <li key={s.code} className="px-2 py-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] font-medium">{shortCountryI18n(s.name, lang)}</span>
                    <span className="num shrink-0 text-[12px] text-mute">
                      <b className="text-strain">+{Math.round(s.strain * 100)}%</b> · +{usd(s.extra)}
                    </span>
                  </div>
                  <div className="mt-1 h-[3px] rounded-full bg-ink/[0.06]">
                    <div className="bar h-full rounded-full bg-strain" style={{ width: `${Math.max(3, (s.strain / maxStrain) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            </div>
          </details>
        )}

        {scenario.kind === 'product' && scenario.exporters.length > 0 && (
          <details className="group mt-3">
            <summary className="eyebrow cursor-pointer select-none list-none hover:text-text">
              <span className="mr-1.5 inline-block transition group-open:rotate-90">›</span>{t('impact.whoElseSells')}
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {scenario.exporters.slice(0, 8).map((e) => (
                <span key={e.code} className="num rounded-full border border-ink/10 bg-ink/[0.03] px-2.5 py-1 text-[11.5px] text-mute">
                  <span className="text-text">{shortCountryI18n(e.name, lang)}</span> {usd(e.usd)}
                </span>
              ))}
            </div>
          </details>
        )}

        {scenario.kind === 'embargo' && (
          <>
            <h3 className="eyebrow mt-5 mb-1.5">{t('impact.products')}</h3>
            <ul>
              {scenario.products.map((p) => (
                <li key={p.hs4}>
                  <button onClick={() => onDrill(p.hs4, p.product)} className="row-hover flex w-full items-baseline justify-between gap-3 rounded-[2px] px-2 py-1.5 text-left">
                    <span className="truncate text-[13px] font-medium">{shortNameI18n(p.hs4, p.product, lang)}</span>
                    <span className="num shrink-0 text-[12px] text-mute">
                      <b className="text-cut">{t('impact.crippledOf', { c: p.crippled, n: p.importers })}</b> · {usd(p.usd)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <details className="mt-5 text-[10.5px] leading-relaxed text-dim">
          <summary className="cursor-pointer select-none hover:text-mute">{t('impact.source_title')}</summary>
          <p className="mt-1">{t('impact.source')}</p>
        </details>
      </div>
    </aside>
  )
}
