import { useEffect, useMemo, useRef, useState } from 'react'
import type { Engine } from '../lib/client'
import type { Country, ProductHit, TopProduct } from '../lib/types'
import { shortCountry, usd } from '../lib/format'
import { shortCountryI18n, shortNameI18n } from '../lib/i18n-format'
import { useI18n } from '../lib/i18n'

export type Prod = { hs4: string; name: string }
export type ProductChoice = Prod | 'all' | null
export type Mode = 'attack' | 'defend' | 'strait' | 'trace'

export function useClickOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fn()
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  })
}

export function CountryBox({ countries, value, onChange, placeholder }: { countries: Country[]; value: Country | null; onChange: (c: Country) => void; placeholder: string }) {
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

export function ProductBox({ engine, modelReady, exporter, value, onChange, onEnter }: { engine: Engine; modelReady: boolean; exporter: Country | null; value: ProductChoice; onChange: (p: ProductChoice) => void; onEnter: () => void }) {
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

