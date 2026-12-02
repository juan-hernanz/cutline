import type { ReactNode } from 'react'
import type { Engine } from '../lib/client'
import type { Country } from '../lib/types'
import { shortCountryI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'
import { STRAITS, type StraitId } from '../lib/straits'
import { CountryBox, ProductBox, type Mode, type ProductChoice } from './Pickers'

type Props = {
  engine: Engine
  modelReady: boolean
  countries: Country[]
  mode: Mode
  exporter: Country | null
  onExporter: (c: Country) => void
  product: ProductChoice
  setProduct: (p: ProductChoice) => void
  onSever: () => void
  busy: boolean
  strait: StraitId | null
  onStrait: (id: StraitId) => void
  tracePath: Country[]
  onTraceAdd: (c: Country) => void
  onTraceReset: () => void
}

/** Connective words: the toolbar reads as one sentence, which is all the explanation it needs. */
function Word({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap font-serif text-[15px] italic text-mute">{children}</span>
}

/** Wraps the field the user should fill next: it gets a soft blue ring. */
function Next({ on, children }: { on: boolean; children: ReactNode }) {
  return <div className={on ? 'next-ring' : ''}>{children}</div>
}

function Chip({ i, c }: { i: number; c: Country }) {
  const { lang } = useI18n()
  return (
    <span className="flex h-[38px] items-center gap-1.5 border border-alive/50 bg-white px-2.5 text-[13.5px] font-medium">
      <span className="num grid h-[18px] w-[18px] place-items-center rounded-full bg-alive text-[10px] font-semibold text-sheet">{'ABC'[i]}</span>
      {shortCountryI18n(c.name, lang)}
    </span>
  )
}

/**
 * One row above the map, written as a sentence per mode. Picking a country on the map fills the same fields.
 * Only "cut a supplier" needs a button (it is the one deliberate, dramatic action); the other modes run as soon
 * as the last choice is made.
 */
export default function Toolbar(p: Props) {
  const { t } = useI18n()
  const { mode } = p

  return (
    <div className="glass relative z-20 flex min-h-[54px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[3px] px-3 py-2">
      {mode === 'attack' && (
        <>
          <Word>{t('header.if')}</Word>
          <Next on={!p.exporter}>
            <CountryBox countries={p.countries} value={p.exporter} onChange={p.onExporter} placeholder={t('header.countryPlaceholder')} />
          </Next>
          <Word>{t('header.stopsExporting')}</Word>
          <Next on={!!p.exporter && p.product === null}>
            <ProductBox engine={p.engine} modelReady={p.modelReady} exporter={p.exporter} value={p.product} onChange={p.setProduct} onEnter={p.onSever} />
          </Next>
          <button className="sever" disabled={!p.exporter || p.product === null || p.busy} onClick={p.onSever}>
            {p.busy ? '...' : t('header.sever')}
          </button>
        </>
      )}

      {mode === 'strait' && (
        <>
          <Word>{t('header.straitPre')}</Word>
          <Next on={!p.strait}>
            <div className="flex border border-ink/30 bg-white">
              {STRAITS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => p.onStrait(s.id as StraitId)}
                  className={`flex h-[36px] items-center gap-1.5 border-r border-ink/15 px-3 text-[13.5px] transition last:border-r-0 ${
                    p.strait === s.id ? 'bg-cut text-sheet' : 'text-text hover:bg-ink/5'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rotate-45 border ${p.strait === s.id ? 'border-sheet' : 'border-alive'}`} />
                  {t(`straits.${s.id}.short`)}
                </button>
              ))}
            </div>
          </Next>
        </>
      )}

      {mode === 'defend' && (
        <>
          <Word>{t('header.howExposed')}</Word>
          <Next on={!p.exporter}>
            <CountryBox countries={p.countries} value={p.exporter} onChange={p.onExporter} placeholder={t('header.countryPlaceholder')} />
          </Next>
          <Word>{t('header.toSingleSupplier')}</Word>
        </>
      )}

      {mode === 'trace' && (
        <>
          <Word>{t('header.tracePre')}</Word>
          {p.tracePath.map((c, i) => (
            <span key={c.code} className="flex items-center gap-3">
              {i > 0 && <span className="text-alive">→</span>}
              <Chip i={i} c={c} />
            </span>
          ))}
          {p.tracePath.length < 3 && (
            <span className="flex items-center gap-3">
              {p.tracePath.length > 0 && <span className="text-alive">→</span>}
              <Next on={p.tracePath.length < 2}>
                <CountryBox
                  key={p.tracePath.length}
                  countries={p.countries}
                  value={null}
                  onChange={p.onTraceAdd}
                  placeholder={t(['header.traceOrigin', 'header.traceDest', 'header.traceHop'][p.tracePath.length])}
                />
              </Next>
            </span>
          )}
          {p.tracePath.length > 0 && (
            <button onClick={p.onTraceReset} className="h-[38px] border border-ink/25 px-3 font-mono text-[11px] text-mute hover:border-ink/50 hover:text-text">
              {t('header.traceReset')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
