import type { ReactNode } from 'react'
import type { Engine } from '../lib/client'
import type { Country } from '../lib/types'
import { shortCountryI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'
import { STRAITS, type StraitId } from '../lib/straits'
import CursorIcon, { type CursorKind } from './CursorIcon'
import { CountryBox, ProductBox, type Mode, type ProductChoice } from './Pickers'

type Props = {
  engine: Engine
  modelReady: boolean
  countries: Country[]
  mode: Mode
  setMode: (m: Mode) => void
  exporter: Country | null
  setExporter: (c: Country | null) => void
  product: ProductChoice
  setProduct: (p: ProductChoice) => void
  onSever: () => void
  busy: boolean
  strait: StraitId | null
  setStrait: (id: StraitId) => void
  tracePath: Country[]
  onTraceAdd: (c: Country) => void
  onTraceReset: () => void
  hasResult: boolean
}

const MODES: Array<{ id: Mode; icon: CursorKind }> = [
  { id: 'attack', icon: 'target' },
  { id: 'strait', icon: 'target' },
  { id: 'defend', icon: 'shield' },
  { id: 'trace', icon: 'trace' },
]

type State = 'done' | 'now' | 'todo'

/** One step of the recipe: a numbered label over the real control. The current step is marked with a blue rule. */
function Slot({ n, label, state, children }: { n: number; label: string; state: State; children: ReactNode }) {
  return (
    <div className={`border-t-2 pt-1.5 transition-colors ${state === 'now' ? 'border-alive' : state === 'done' ? 'border-alive/35' : 'border-ink/10'}`}>
      <div className={`mb-1.5 flex items-center gap-1.5 text-[11.5px] ${state === 'now' ? 'font-medium text-text' : state === 'done' ? 'text-mute' : 'text-dim'}`}>
        <span
          className={`num grid h-[16px] w-[16px] shrink-0 place-items-center rounded-full text-[9.5px] font-semibold ${
            state === 'now' ? 'bg-alive text-sheet' : state === 'done' ? 'bg-alive/20 text-alive' : 'bg-ink/10 text-dim'
          }`}
        >
          {state === 'done' ? '✓' : n}
        </span>
        {label}
      </div>
      <div className={state === 'todo' ? 'opacity-60' : ''}>{children}</div>
    </div>
  )
}

/** Reads like a sentence between two steps ("…deja de exportar…"), aligned to the controls' baseline. */
function Join({ children }: { children: ReactNode }) {
  return <span className="self-end whitespace-nowrap pb-[9px] font-serif text-[14px] italic text-mute">{children}</span>
}

/** A filled slot in route mode: the letter badge used on the map's callouts + the country. */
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
 * The control card that sits over the map: pick a mode (each with the cursor it gives you), then follow the
 * numbered steps below it. You can fill a country step with the box or by clicking the map: they are the same state.
 */
export default function ModeBar(p: Props) {
  const { t } = useI18n()
  const { mode } = p
  const st = (done: boolean, now: boolean): State => (p.hasResult || done ? 'done' : now ? 'now' : 'todo')

  const attackDone = [!!p.exporter, p.product !== null] as const
  const canGo = mode === 'strait' ? !!p.strait : mode === 'attack' ? !!p.exporter && p.product !== null : !!p.exporter

  const go = (label: string, color?: string) => (
    <button className="sever" disabled={!canGo || p.busy} onClick={p.onSever} style={color ? { background: color } : undefined}>
      {p.busy ? '...' : label}
    </button>
  )

  return (
    <div className="glass relative rounded-[3px] p-3">
      {/* mode selector */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex border border-ink/30 bg-sheet p-[2px] text-[12.5px]" role="tablist" aria-label="Mode">
          {MODES.map((m) => {
            const on = mode === m.id
            return (
              <button
                key={m.id}
                role="tab"
                aria-selected={on}
                onClick={() => p.setMode(m.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 font-medium transition ${
                  on ? (m.id === 'defend' || m.id === 'trace' ? 'bg-alive text-sheet' : 'bg-cut text-sheet') : 'text-mute hover:bg-ink/5 hover:text-text'
                }`}
              >
                <CursorIcon kind={m.icon} />
                {t(`modes.${m.id}`)}
              </button>
            )
          })}
        </div>
        <p className="font-serif text-[13.5px] italic text-mute">{t(`modeDesc.${mode}`)}</p>
      </div>

      {/* the recipe */}
      <div className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-3">
        {mode === 'attack' && (
          <>
            <Slot n={1} label={t('steps.country')} state={st(attackDone[0], !attackDone[0])}>
              <CountryBox countries={p.countries} value={p.exporter} onChange={p.setExporter} placeholder={t('header.countryPlaceholder')} />
            </Slot>
            <Join>{t('header.stopsExporting')}</Join>
            <Slot n={2} label={t('steps.product')} state={st(attackDone[1], attackDone[0] && !attackDone[1])}>
              <ProductBox engine={p.engine} modelReady={p.modelReady} exporter={p.exporter} value={p.product} onChange={p.setProduct} onEnter={p.onSever} />
            </Slot>
            <Slot n={3} label={t('steps.confirm')} state={st(false, attackDone[0] && attackDone[1])}>
              {go(t('header.sever'))}
            </Slot>
          </>
        )}

        {mode === 'strait' && (
          <>
            <Slot n={1} label={t('steps.strait')} state={st(!!p.strait, !p.strait)}>
              <div className="flex border border-ink/30 bg-white">
                {STRAITS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => p.setStrait(s.id as StraitId)}
                    className={`flex h-[36px] items-center gap-1.5 border-r border-ink/15 px-3 text-[13px] transition last:border-r-0 ${
                      p.strait === s.id ? 'bg-alive text-sheet' : 'text-text hover:bg-ink/5'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rotate-45 border ${p.strait === s.id ? 'border-sheet' : 'border-alive'}`} />
                    {t(`straits.${s.id}.short`)}
                  </button>
                ))}
              </div>
            </Slot>
            <Slot n={2} label={t('steps.confirm')} state={st(false, !!p.strait)}>
              {go(t('header.close'))}
            </Slot>
          </>
        )}

        {mode === 'defend' && (
          <>
            <Slot n={1} label={t('steps.country')} state={st(!!p.exporter, !p.exporter)}>
              <CountryBox countries={p.countries} value={p.exporter} onChange={p.setExporter} placeholder={t('header.countryPlaceholder')} />
            </Slot>
            <Slot n={2} label={t('steps.confirm')} state={st(false, !!p.exporter)}>
              {go(t('header.scan'), 'var(--color-alive)')}
            </Slot>
          </>
        )}

        {mode === 'trace' && (
          <>
            {(['origin', 'dest', 'hop'] as const).map((k, i) => {
              const c = p.tracePath[i]
              const next = p.tracePath.length === i
              return (
                <span key={k} className="contents">
                  {i > 0 && <Join>→</Join>}
                  <Slot n={i + 1} label={t(`steps.${k}`)} state={c ? 'done' : next ? 'now' : 'todo'}>
                    {c ? (
                      <Chip i={i} c={c} />
                    ) : next ? (
                      <CountryBox key={p.tracePath.length} countries={p.countries} value={null} onChange={p.onTraceAdd} placeholder={t(`header.trace${k === 'origin' ? 'Origin' : k === 'dest' ? 'Dest' : 'Hop'}`)} />
                    ) : (
                      <span className="flex h-[38px] w-[150px] items-center border border-dashed border-ink/25 px-3 text-[13px] text-dim">—</span>
                    )}
                  </Slot>
                </span>
              )
            })}
            {p.tracePath.length > 0 && (
              <div className="self-end">
                <button onClick={p.onTraceReset} className="h-[38px] border border-ink/25 px-3 font-mono text-[11px] text-mute hover:border-ink/50 hover:text-text">
                  {t('header.traceReset')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
