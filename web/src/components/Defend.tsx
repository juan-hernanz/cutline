import { useState } from 'react'
import type { DefendResult } from '../lib/types'
import { pct, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'

type Props = {
  country: string
  result: DefendResult
  ms: number
  selected: number | null
  onSelect: (code: number | null) => void
  onCut: (supplier: number, hs4: string, product: string) => void
  onClose: () => void
  noImports?: boolean
}

export default function Defend({ country, result, ms, selected, onSelect, onCut, onClose, noImports }: Props) {
  const { t, lang } = useI18n()
  const name = shortCountryI18n(country, lang)
  const [more, setMore] = useState(false)
  const totalCritical = result.suppliers.reduce((s, r) => s + r.criticalUsd, 0)
  const lines = result.suppliers.reduce((s, r) => s + r.critical, 0)
  const top = result.suppliers[0]
  const maxC = Math.max(1, ...result.suppliers.map((s) => s.criticalUsd))
  const rows = selected != null ? result.rows.filter((r) => r.code === selected) : result.rows

  return (
    <aside className="glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[3px]">
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div>
          <div className="eyebrow flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-alive" /> {t('defend.exposure')}
          </div>
          <h2 className="mt-1 text-[19px] font-semibold leading-tight">{t('defend.title', { country: name })}</h2>
          <div className="num mt-0.5 text-[11px] text-dim">{t('defend.rule')} · {t('impact.computed', { ms })}</div>
        </div>
        <button onClick={onClose} className="rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Close">✕</button>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 pb-5">
        {noImports && (
          <div className="mb-3 border border-dashed border-ink/40 bg-paper/50 px-3 py-2 text-[12px] leading-relaxed text-mute">
            <b className="text-text">{t('defend.noImportsTitle')}</b> {t('defend.noImportsBody', { country: name })}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div className="rise border border-ink/20 bg-paper/40 px-3 py-2.5">
            <div className="eyebrow !text-[9.5px]">{t('defend.fragile')}</div>
            <div className="num mt-1 text-[24px] font-semibold leading-none text-cut">{lines}</div>
            <div className="mt-1.5 text-[11px] text-mute">{t('defend.eachHangs')}</div>
          </div>
          <div className="rise border border-ink/20 bg-paper/40 px-3 py-2.5">
            <div className="eyebrow !text-[9.5px]">{t('defend.valueAtMercy')}</div>
            <div className="num mt-1 text-[24px] font-semibold leading-none">{usd(totalCritical)}</div>
            <div className="mt-1.5 text-[11px] text-mute">{top ? `${shortCountryI18n(top.name, lang)} ${t('defend.alone', { usd: usd(top.criticalUsd) })}` : t('defend.nothingCritical')}</div>
          </div>
        </div>

        <h3 className="eyebrow mt-5 mb-1.5">{t('defend.suppliers')} {selected != null && <button className="ml-2 normal-case tracking-normal text-alive" onClick={() => onSelect(null)}>{t('defend.showAll')}</button>}</h3>
        <ul>
          {result.suppliers.filter((s) => s.critical > 0).slice(0, 5).map((s) => (
            <li key={s.code}>
              <button onClick={() => onSelect(selected === s.code ? null : s.code)} className={`row-hover w-full rounded-[2px] px-2 py-1.5 text-left ${selected === s.code ? 'bg-ink/[0.06]' : ''}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] font-medium">{shortCountryI18n(s.name, lang)}</span>
                  <span className="num shrink-0 text-[12px] text-mute">
                    <b className="text-text">{s.critical}</b> {t('defend.lines')} · {usd(s.criticalUsd)}
                  </span>
                </div>
                <div className="mt-1 h-[3px] rounded-full bg-ink/[0.06]">
                  <div className="bar h-full rounded-full bg-alive" style={{ width: `${Math.max(3, (s.criticalUsd / maxC) * 100)}%` }} />
                </div>
              </button>
            </li>
          ))}
        </ul>

        <h3 className="eyebrow mt-5 mb-1.5">{t('defend.biggest')}</h3>
        <ul>
          {rows.slice(0, more ? 14 : 6).map((r) => (
            <li key={`${r.code}-${r.hs4}`}>
              <button onClick={() => onCut(r.code, r.hs4, r.product)} className="row-hover group w-full rounded-[2px] px-2 py-1.5 text-left">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[13px] font-medium">
                    {shortNameI18n(r.hs4, r.product, lang)} <span className="font-normal text-dim">←</span> {shortCountryI18n(r.supplier, lang)}
                  </span>
                  <span className="num shrink-0 text-[12px] text-mute">
                    <b className={r.share >= 0.8 ? 'text-cut' : 'text-strain'}>{pct(r.share)}</b> · {usd(r.usd)}
                  </span>
                </div>
                <div className="text-[11px] text-cut opacity-0 transition group-hover:opacity-100">{t('defend.simulate')}</div>
              </button>
            </li>
          ))}
          {rows.length > 6 && (
            <li><button onClick={() => setMore((v) => !v)} className="mt-1 w-full rounded-[2px] py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">{more ? t('impact.showLess') : t('radar.more')}</button></li>
          )}
          {!rows.length && <li className="px-2 py-3 text-[12.5px] text-dim">{t('defend.nothing', { country: name })}</li>}
        </ul>

        <details className="mt-5 text-[10.5px] leading-relaxed text-dim">
          <summary className="cursor-pointer select-none hover:text-mute">{t('impact.source_title')}</summary>
          <p className="mt-1">{t('defend.source')}</p>
        </details>
      </div>
    </aside>
  )
}
