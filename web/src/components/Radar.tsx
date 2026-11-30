import { useMemo, useState } from 'react'
import type { RadarRow } from '../lib/types'
import { int, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'

type Props = {
  rows: RadarRow[] | null
  ms: number | null
  edges: number
  onPick: (r: RadarRow) => void
  collapsed: boolean
  onToggle: () => void
}

export default function Radar({ rows, ms, edges, onPick, collapsed, onToggle }: Props) {
  const { t, lang } = useI18n()
  const [view, setView] = useState<'usd' | 'hostage'>('usd')
  const [more, setMore] = useState(false)

  const list = useMemo(() => {
    if (!rows) return []
    const sorted = [...rows].sort((a, b) => (view === 'usd' ? b.crippledUsd - a.crippledUsd : b.hostage - a.hostage || b.crippledUsd - a.crippledUsd))
    const perCountry = new Map<number, number>()
    const out: RadarRow[] = []
    for (const r of sorted) {
      const n = perCountry.get(r.code) ?? 0
      if (n >= (view === 'usd' ? 2 : 3)) continue
      perCountry.set(r.code, n + 1)
      out.push(r)
      if (out.length >= 12) break
    }
    return out
  }, [rows, view])

  const max = list.length ? Math.max(...list.map((r) => (view === 'usd' ? r.crippledUsd : r.hostage))) : 1

  if (collapsed) {
    return (
      <button onClick={onToggle} className="glass flex h-full w-full flex-col items-center gap-3 rounded-[3px] py-4 text-mute transition hover:text-text" title={t('radar.toggle')}>
        <span className="h-2 w-2 rounded-full bg-cut" />
        <span className="eyebrow [writing-mode:vertical-rl]">{t('radar.title')}</span>
      </button>
    )
  }

  return (
    <aside className="glass flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[3px]">
      <div className="px-4 pb-2 pt-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="eyebrow flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-cut" /> {t('radar.title')}
            </div>
            <h2 className="mt-1.5 text-[17px] font-semibold leading-tight">{t('radar.subtitle')}</h2>
          </div>
          <button onClick={onToggle} className="rounded-[2px] px-2 py-1 text-mute hover:bg-ink/5 hover:text-text" aria-label="Collapse">‹</button>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-mute">
          {t('radar.scanned', { edges: int(edges), ms: ms != null ? (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`) : '' })}
        </p>
        <div className="mt-3 flex gap-1.5 text-[12px]">
          {([['usd', t('radar.mostMoney')], ['hostage', t('radar.mostHostages')]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`pill-btn ${view === k ? '!border-alive/60 !bg-alive/10 !text-alive' : ''}`}>{l}</button>
          ))}
        </div>
      </div>

      <ol className="scroll min-h-0 flex-1 px-2 pb-3">
        {!rows && Array.from({ length: 8 }).map((_, i) => <li key={i} className="shimmer m-2 h-[54px] rounded-[3px] bg-ink/5" />)}
        {list.slice(0, more ? 12 : 5).map((r, i) => {
          const v = view === 'usd' ? r.crippledUsd : r.hostage
          return (
            <li key={`${r.code}-${r.hs4}`}>
              <button onClick={() => onPick(r)} className="row-hover group w-full rounded-[3px] px-2.5 py-2 text-left">
                <div className="flex items-baseline gap-2.5">
                  <span className="num w-5 shrink-0 text-right text-[11px] text-dim">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                    {shortCountryI18n(r.exporter, lang)} <span className="font-normal text-dim">→</span> {shortNameI18n(r.hs4, r.product, lang)}
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-cut opacity-0 transition group-hover:opacity-100">{t('radar.cut')}</span>
                </div>
                <div className="num ml-[30px] mt-0.5 text-[11.5px] text-mute">
                  <b className="text-text">{r.crippled}</b> {t('radar.countries')}{r.hostage > 0 && <> · <b className="text-cut">{r.hostage}</b> {t('radar.hostage')}</>} · {usd(r.crippledUsd)}
                </div>
                <div className="ml-[30px] mt-1.5 h-[3px] rounded-full bg-ink/[0.06]">
                  <div className="bar h-full rounded-full bg-cut" style={{ width: `${Math.max(4, (v / max) * 100)}%` }} />
                </div>
              </button>
            </li>
          )
        })}
      </ol>
      {list.length > 5 && (
        <button onClick={() => setMore((v) => !v)} className="mx-2 mb-2 rounded-[2px] py-1.5 text-[12px] text-mute hover:bg-ink/5 hover:text-text">
          {more ? t('impact.showLess') : t('radar.more')}
        </button>
      )}
    </aside>
  )
}
