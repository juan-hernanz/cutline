import { useEffect, useMemo, useRef, useState } from 'react'
import type { Engine } from '../lib/client'
import type { Country, ProductHit, TopProduct } from '../lib/types'
import { shortCountry, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'
import { STRAITS, type StraitId } from '../lib/straits'

export type Prod = { hs4: string; name: string }
export type ProductChoice = Prod | 'all' | null
export type Mode = 'attack' | 'defend' | 'strait' | 'trace'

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
  edges: number
  lastMs: number | null
  onConsole: () => void
  onWhy: () => void
  strait: StraitId | null
  setStrait: (id: StraitId) => void
  tracePath: Country[]
  onTraceAdd: (c: Country) => void
  onTraceReset: () => void
}

function useClickOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fn()
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  })
}

function CountryBox({ countries, value, onChange, placeholder }: { countries: Country[]; value: Country | null; onChange: (c: Country) => void; placeholder: string }) {
  const { lang } = useI18n()
  const label = (c: Country) => shortCountryI18n(c.name, lang)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useClickOutside(ref, () => setOpen(false))
  useEffect(() => setText(value ? label(value) : ''), [value, lang])

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase()
    const all = [...countries].sort((a, b) => label(a).localeCompare(label(b), lang))
    if (!q || (value && label(value).toLowerCase() === q)) return all.slice(0, 8)
    const starts = all.filter((c) => label(c).toLowerCase().startsWith(q) || c.iso3.toLowerCase() === q)
    const incl = all.filter((c) => !starts.includes(c) && (c.name.toLowerCase().includes(q) || shortCountry(c.name).toLowerCase().includes(q) || label(c).toLowerCase().includes(q)))
    return [...starts, ...incl].slice(0, 8)
  }, [countries, text, value, lang])

  const pick = (c: Country) => {
    onChange(c)
    setOpen(false)
    input.current?.blur()
  }

  return (
    <div ref={ref} className="relative">
      <input
        ref={input}
        className="field w-[150px] text-[14px] font-medium"
        value={text}
        placeholder={placeholder}
        spellCheck={false}
        onFocus={(e) => {
          setOpen(true)
          e.currentTarget.select()
        }}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setCursor(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setCursor((c) => Math.min(matches.length - 1, c + 1))
          else if (e.key === 'ArrowUp') setCursor((c) => Math.max(0, c - 1))
          else if (e.key === 'Enter' && matches[cursor]) pick(matches[cursor])
          else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && matches.length > 0 && (
        <ul className="glass absolute left-0 top-[44px] z-30 w-[240px] overflow-hidden rounded-[3px] py-1 shadow-2xl">
          {matches.map((c, i) => (
            <li key={c.code}>
              <button
                className={`row-hover flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] ${i === cursor ? 'bg-ink/[0.06]' : ''}`}
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(c)}
              >
                <span>{label(c)}</span>
                <span className="text-[11px] text-dim">{c.iso3}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type Item = { key: string; prod: ProductChoice; title: string; meta: string; sim?: number | null }

function ProductBox({ engine, modelReady, exporter, value, onChange, onEnter }: { engine: Engine; modelReady: boolean; exporter: Country | null; value: ProductChoice; onChange: (p: ProductChoice) => void; onEnter: () => void }) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [cursor, setCursor] = useState(0)
  const [searching, setSearching] = useState(false)
  const [trace, setTrace] = useState<{ ms: number; mode: string } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const seq = useRef(0)
  useClickOutside(ref, () => setOpen(false))

  const { lang } = useI18n()
  useEffect(() => {
    if (typing) return
    if (value === 'all') setText(t('impact.everything'))
    else if (value) setText(shortNameI18n(value.hs4, value.name, lang))
    else setText('')
  }, [value, typing, t, lang])

  useEffect(() => {
    if (!open) return
    const q = typing ? text.trim() : ''
    const id = ++seq.current
    const h = setTimeout(async () => {
      try {
        setSearching(true)
        if (q.length >= 2) {
          const r = await engine.search(q, exporter?.code ?? null)
          if (id !== seq.current) return
          setItems((r.data as ProductHit[]).map((p) => ({
            key: p.hs4,
            prod: { hs4: p.hs4, name: p.product },
            title: shortNameI18n(p.hs4, p.product, lang),
            meta: p.importers != null ? `${t('search.importers', { n: p.importers })} ${String.fromCharCode(183)} ${usd(p.usd)}` : `HS ${p.hs4}`,
            sim: p.sim,
          })))
          setTrace({ ms: r.ms, mode: engine.modelReady ? 'vector' : 'fulltext' })
        } else if (exporter) {
          const r = await engine.topProducts(exporter.code)
          if (id !== seq.current) return
          setItems((r.data as TopProduct[]).map((p) => ({
            key: p.hs4,
            prod: { hs4: p.hs4, name: p.product },
            title: shortNameI18n(p.hs4, p.product, lang),
            meta: `${t('search.importers', { n: p.importers })} ${String.fromCharCode(183)} ${usd(p.usd)}`,
          })))
          setTrace({ ms: r.ms, mode: 'top' })
        } else {
          setItems([])
        }
        setCursor(0)
      } catch {
        if (id === seq.current) setItems([])
      } finally {
        if (id === seq.current) setSearching(false)
      }
    }, typing ? 180 : 0)
    return () => clearTimeout(h)
  }, [text, typing, open, exporter, engine, modelReady, lang, t])

  const pick = (p: ProductChoice) => {
    onChange(p)
    setTyping(false)
    setOpen(false)
    input.current?.blur()
  }
  const showAll = !typing || text.trim().length < 2
  const list: Item[] = showAll ? [{ key: 'all', prod: 'all', title: t('impact.everything'), meta: t('search.embargoMeta') }, ...items] : items

  const traceLabel = trace
    ? searching
      ? '...'
      : `${trace.ms} ms ${String.fromCharCode(183)} ${
          trace.mode === 'vector' ? t('search.vectorGraph') : trace.mode === 'top' ? t('search.graphAggregate') : t('search.fulltext')
        }`
    : ''

  return (
    <div ref={ref} className="relative">
      <input
        ref={input}
        className="field w-[235px] text-[14px] font-medium"
        value={text}
        spellCheck={false}
        placeholder={modelReady ? t('search.placeholderSemantic') : t('search.placeholder')}
        onFocus={(e) => {
          setOpen(true)
          setTyping(false)
          e.currentTarget.select()
        }}
        onChange={(e) => {
          setText(e.target.value)
          setTyping(true)
          setOpen(true)
          if (value) onChange(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setCursor((c) => Math.min(list.length - 1, c + 1))
          else if (e.key === 'ArrowUp') setCursor((c) => Math.max(0, c - 1))
          else if (e.key === 'Enter') {
            if (open && list[cursor]) pick(list[cursor].prod)
            else onEnter()
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && (
        <div className="glass absolute left-0 top-[44px] z-30 w-[400px] max-w-[92vw] overflow-hidden rounded-[3px] py-1 shadow-2xl">
          <div className="flex items-center justify-between px-3 pb-1 pt-1.5">
            <span className="eyebrow">
              {typing && text.trim().length >= 2
                ? engine.modelReady
                  ? t('search.semanticMatches')
                  : t('search.keywordMatches')
                : exporter
                  ? t('search.topProducts', { country: shortCountryI18n(exporter.name, lang) })
                  : t('search.pickProduct')}
            </span>
            {trace && <span className="num text-[10.5px] text-dim">{traceLabel}</span>}
          </div>
          <ul className="scroll max-h-[320px]">
            {list.map((it, i) => (
              <li key={it.key}>
                <button
                  className={`row-hover flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${i === cursor ? 'bg-ink/[0.06]' : ''}`}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => pick(it.prod)}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium">{it.title}</span>
                    <span className="num block truncate text-[11px] text-dim">{it.meta}</span>
                  </span>
                  {it.sim != null && <span className="num shrink-0 rounded-[2px] bg-alive/10 px-1.5 py-0.5 text-[10.5px] text-alive">{Math.round(it.sim * 100)}%</span>}
                </button>
              </li>
            ))}
            {!list.length && <li className="px-3 py-3 text-[12.5px] text-dim">{searching ? t('search.searching') : t('search.noMatch')}</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function Header(p: Props) {
  const { t, lang, setLang } = useI18n()
  const attack = p.mode === 'attack'
  const strait = p.mode === 'strait'
  const trace = p.mode === 'trace'
  const canGo = strait ? !!p.strait : attack ? !!p.exporter && p.product !== null : !!p.exporter
  return (
    <header className="relative z-20 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-ink/20 bg-sheet/80 px-4 py-2.5">
      <div className="flex items-center gap-2.5">
        <Mark size={26} />
        <div className="leading-none">
          <div className="font-serif text-[18px] font-semibold tracking-[-0.01em]">Chokepoint</div>
          <div className="eyebrow mt-1 !text-[8.5px] !tracking-[0.18em] text-dim">{t('header.tagline')}</div>
        </div>
      </div>

      <div className="flex border border-ink/30 bg-sheet p-[2px] text-[12px]">
        {(['attack', 'strait', 'defend', 'trace'] as Mode[]).map((m) => (
          <button key={m} onClick={() => p.setMode(m)} className={`px-3 py-1.5 font-medium transition ${p.mode === m ? (m === 'defend' || m === 'trace' ? 'bg-alive text-sheet' : 'bg-cut text-sheet') : 'text-mute hover:bg-ink/5 hover:text-text'}`}>
            {t(`modes.${m}`)}
          </button>
        ))}
      </div>

      {/* the question, read as a sentence: its own row unless the screen is very wide */}
      <div className="order-last flex basis-full flex-wrap items-center gap-2 text-[14px] min-[1800px]:order-none min-[1800px]:basis-auto">
        {trace ? (
          <>
            <span className="font-serif italic text-mute">{t('header.tracePre')}</span>
            {p.tracePath.map((c, i) => (
              <span key={c.code} className="flex items-center gap-2">
                {i > 0 && <span className="text-alive">→</span>}
                <span className="flex h-[36px] items-center gap-1.5 border border-alive/50 bg-white px-2.5 text-[13.5px] font-medium">
                  <span className="num grid h-[18px] w-[18px] place-items-center rounded-full bg-alive text-[10px] font-semibold text-sheet">{'ABC'[i]}</span>
                  {shortCountryI18n(c.name, lang)}
                </span>
              </span>
            ))}
            {p.tracePath.length < 3 && (
              <>
                {p.tracePath.length > 0 && <span className="text-dim">→</span>}
                <CountryBox
                  key={p.tracePath.length}
                  countries={p.countries}
                  value={null}
                  onChange={p.onTraceAdd}
                  placeholder={t(['header.traceOrigin', 'header.traceDest', 'header.traceHop'][p.tracePath.length])}
                />
              </>
            )}
            {p.tracePath.length > 0 && (
              <button onClick={p.onTraceReset} className="h-[36px] border border-ink/25 px-3 font-mono text-[11px] text-mute hover:border-ink/50 hover:text-text">{t('header.traceReset')}</button>
            )}
          </>
        ) : strait ? (
          <>
            <span className="font-serif italic text-mute">{t('header.straitPre')}</span>
            <div className="flex border border-ink/30 bg-white">
              {STRAITS.map((st) => (
                <button
                  key={st.id}
                  onClick={() => p.setStrait(st.id as StraitId)}
                  className={`flex h-[36px] items-center gap-1.5 border-r border-ink/15 px-3 text-[13px] last:border-r-0 transition ${p.strait === st.id ? 'bg-alive text-sheet' : 'text-text hover:bg-ink/5'}`}
                >
                  <span className={`h-1.5 w-1.5 rotate-45 border ${p.strait === st.id ? 'border-sheet' : 'border-alive'}`} />
                  {t(`straits.${st.id}.short`)}
                </button>
              ))}
            </div>
            {t('header.straitPost') && <span className="font-serif italic text-mute">{t('header.straitPost')}</span>}
          </>
        ) : (
          <>
            <span className="font-serif italic text-mute">{attack ? t('header.if') : t('header.howExposed')}</span>
            <CountryBox countries={p.countries} value={p.exporter} onChange={p.setExporter} placeholder={t('header.countryPlaceholder')} />
          </>
        )}
        {strait || trace ? null : attack ? (
          <>
            <span className="font-serif italic text-mute">{t('header.stopsExporting')}</span>
            <ProductBox engine={p.engine} modelReady={p.modelReady} exporter={p.exporter} value={p.product} onChange={p.setProduct} onEnter={p.onSever} />
          </>
        ) : (
          <span className="font-serif italic text-mute">{t('header.toSingleSupplier')}</span>
        )}
        {!trace && <button className="sever" disabled={!canGo || p.busy} onClick={p.onSever} style={attack ? undefined : { background: 'var(--color-alive)' }}>
          {p.busy ? '...' : strait ? t('header.close') : attack ? t('header.sever') : t('header.scan')}
        </button>}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <button onClick={p.onWhy} className="flex items-center gap-1.5 whitespace-nowrap border border-alive/50 px-2.5 py-1 font-mono text-[11px] text-alive transition hover:bg-alive hover:text-sheet">
          <GraphGlyph /> {t('why.button')}
        </button>
        <div className="flex border border-ink/25 font-mono text-[11px]" role="group" aria-label="Language">
          {(['en', 'es'] as const).map((l) => (
            <button key={l} onClick={() => setLang(l)} className={`px-2 py-1 uppercase transition ${lang === l ? 'bg-ink text-sheet' : 'text-mute hover:text-text'}`}>{l}</button>
          ))}
        </div>
        <button onClick={p.onConsole} className="flex items-center gap-1.5 whitespace-nowrap border border-ink/25 px-2.5 py-1 font-mono text-[11px] text-mute transition hover:border-ink/50 hover:text-text" title={`${t('header.relateConsole')} · ${Math.round(p.edges / 1000)}${t('header.edges')}${p.lastMs != null ? ` · ${Math.round(p.lastMs)} ms` : ''}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-alive" />
          {`</>`} Cypher
        </button>
      </div>
    </header>
  )
}

/** The mark: a draughtsman's target with the supply line struck through. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="#1c2228" strokeWidth="1.4" />
      <circle cx="16" cy="16" r="5" fill="none" stroke="#1c2228" strokeWidth="1" />
      <path d="M16 1.5v6M16 24.5v6M1.5 16h6M24.5 16h6" stroke="#1c2228" strokeWidth="1.2" />
      <path d="M9.5 22.5l13-13" stroke="#c8361f" strokeWidth="2.6" strokeLinecap="square" />
    </svg>
  )
}

function GraphGlyph() {
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden>
      <path d="M2.5 9.5L7 2.5L11.5 9.5M2.5 9.5H11.5" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="7" cy="2.5" r="1.8" fill="currentColor" />
      <circle cx="2.5" cy="9.5" r="1.8" fill="currentColor" />
      <circle cx="11.5" cy="9.5" r="1.8" fill="currentColor" />
    </svg>
  )
}
