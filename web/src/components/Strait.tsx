import { useState } from 'react'
import type { StraitScenario } from '../lib/types'
import { int, pct, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'
import type { Prod } from './Pickers'

type Props = {
  data: StraitScenario
  product: Prod | null
  ms: number
  selected: number | null
  onSelect: (code: number | null) => void
  onDrill: (p: Prod | null) => void
  onClose: () => void
}

function Stat({ label, value, sub, tone = 'text' }: { label: string; value: string; sub?: string; tone?: 'text' | 'cut' | 'strain' }) {
  const color = { text: 'text-text', cut: 'text-cut', strain: 'text-strain' }[tone]
  return (
    <div className="rise border border-ink/20 bg-paper/40 px-3 py-2.5">
      <div className="eyebrow !text-[9.5px]">{label}</div>
      <div className={`num mt-1 text-[24px] font-semibold leading-none ${color}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[11px] leading-snug text-mute">{sub}</div>}
    </div>
  )
}

export default function Strait({ data, product, ms, selected, onSelect, onDrill, onClose }: Props) {
  const { t, lang } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const id = data.id
  const lost = data.hit.reduce((s, r) => s + (r.usd ?? 0), 0)
  const lines = data.hit.reduce((s, r) => s + r.crippled, 0)
  const pairs = data.hit.reduce((s, r) => s + r.products, 0)
  const heavy = product ? data.hit.filter((r) => r.share >= 0.5).length : data.hit.filter((r) => r.share >= 0.1).length
  const top = data.origins[0]
  const rows = showAll ? data.hit : data.hit.slice(0, 6)

  return (
    <aside className="glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[3px]">
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-2">
            <span className="h-1.5 w-1.5 rotate-45 bg-cut" /> {t('strait.closed')}
          </div>
          <h2 className="mt-1 text-[19px] leading-tight">
            {t(`straits.${id}.name`)}
            {product && (
              <>
                {' '}
                <span className="text-cut">✕</span> {shortNameI18n(product.hs4, product.name, lang)}
              </>
            )}
          </h2>
          <div className="num mt-0.5 text-[11px] text-dim">
            {t('strait.routes', { n: int(pairs) })} · {t('impact.computed', { ms })}
          </div>
        </div>
        <button onClick={onClose} className="rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close">✕</button>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 pb-5">
        <p className="mb-3 font-serif text-[13.5px] italic leading-snug text-mute">{t(`straits.${id}.desc`)}</p>
        {product && (
          <button className="mb-3 text-[12px] text-alive hover:underline" onClick={() => onDrill(null)}>{t('strait.allProducts')}</button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Stat label={t('strait.blocked')} value={usd(lost)} sub={t('strait.importers', { n: data.hit.length })} tone="cut" />
          <Stat label={t('strait.hit')} value={String(heavy)} sub={t(product ? 'strait.hitSubProduct' : 'strait.hitSub')} />
          <Stat label={t('strait.lines')} value={int(lines)} sub={t('strait.linesSub')} tone={lines ? 'cut' : 'text'} />
          <Stat label={t('strait.trapped')} value={top ? usd(top.usd) : '—'} sub={top ? t('strait.trappedSub', { country: shortCountryI18n(top.name, lang) }) : ''} tone="strain" />
        </div>

        <h3 className="eyebrow mt-5 mb-1.5">{t(product ? 'strait.whoSuffersProduct' : 'strait.whoSuffers')}</h3>
        <ul>
          {rows.map((r, i) => {
            const share = r.share ?? 0
            const width = product ? Math.max(3, share * 100) : Math.max(3, Math.min(100, share * 250))
            const isSel = selected === r.code
            return (
              <li key={r.code} className="rise" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                <button onClick={() => onSelect(isSel ? null : r.code)} className={`row-hover w-full rounded-[2px] px-2 py-1.5 text-left ${isSel ? 'bg-ink/[0.06]' : ''}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] font-medium">{shortCountryI18n(r.name, lang)}</span>
                    <span className="num shrink-0 text-[12px] text-mute">
                      <b className={share >= (product ? 0.5 : 0.1) ? 'text-cut' : 'text-text'}>{pct(share, product ? 0 : 1)}</b> · {usd(r.usd)}
                    </span>
                  </div>
                  <div className="mt-1 h-[3px] bg-ink/[0.06]">
                    <div className="bar h-full" style={{ width: `${width}%`, background: share >= (product ? 0.5 : 0.1) ? 'var(--color-cut)' : 'var(--color-strain)' }} />
                  </div>
                  {isSel && (
                    <div className="num mt-1.5 text-[11.5px] text-mute">{t('impact.linesAffected', { n: r.products, c: r.crippled })}</div>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
        {data.hit.length > 6 && (
          <button onClick={() => setShowAll((v) => !v)} className="mt-1 w-full rounded-[2px] py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">
            {showAll ? t('impact.showLess') : t('impact.showAll', { n: data.hit.length })}
          </button>
        )}

        {!product && (
          <>
            <h3 className="eyebrow mt-5 mb-1.5">{t('strait.whatStops')}</h3>
            <ul>
              {data.products.map((p) => (
                <li key={p.hs4}>
                  <button onClick={() => onDrill({ hs4: p.hs4, name: p.product })} className="row-hover flex w-full items-baseline justify-between gap-3 rounded-[2px] px-2 py-1.5 text-left">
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

        {data.origins.length > 0 && (
          <>
            <h3 className="eyebrow mt-5 mb-1.5">{t('strait.whose')}</h3>
            <div className="flex flex-wrap gap-1.5">
              {data.origins.slice(0, 8).map((o) => (
                <span key={o.code} className="num border border-ink/15 bg-sheet px-2 py-1 text-[11.5px] text-mute">
                  <span className="text-text">{shortCountryI18n(o.name, lang)}</span> {usd(o.usd)}
                </span>
              ))}
            </div>
          </>
        )}

        <details className="group mt-5 border border-dashed border-ink/30 px-3 py-2" open>
          <summary className="eyebrow cursor-pointer select-none list-none">
            <span className="mr-1.5 inline-block transition group-open:rotate-90">›</span>
            {t('strait.model')}
          </summary>
          <p className="mt-2 text-[11.5px] leading-relaxed text-mute">{t(`straits.${id}.caveat`)}</p>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-mute">{t('strait.air')}</p>
        </details>

        <details className="mt-4 text-[10.5px] leading-relaxed text-dim">
          <summary className="cursor-pointer select-none hover:text-mute">{t('impact.source_title')}</summary>
          <p className="mt-1">{t('impact.source')}</p>
        </details>
      </div>
    </aside>
  )
}
