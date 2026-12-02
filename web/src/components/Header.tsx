import { useI18n } from '../lib/i18n'

type Props = {
  edges: number
  lastMs: number | null
  onConsole: () => void
  onWhy: () => void
}

/** Slim top bar: the brand on the left, the tools on the right. Everything you *do* lives on the map sheet. */
export default function Header({ edges, lastMs, onConsole, onWhy }: Props) {
  const { t, lang, setLang } = useI18n()
  return (
    <header className="relative z-20 flex items-center justify-between gap-4 border-b border-ink/20 bg-sheet/80 px-4 py-2">
      <div className="flex items-center gap-2.5">
        <Mark size={26} />
        <div className="leading-none">
          <div className="font-serif text-[18px] font-semibold tracking-[-0.01em]">Chokepoint</div>
          <div className="eyebrow mt-1 !text-[8.5px] !tracking-[0.18em] text-dim">{t('header.tagline')}</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button onClick={onWhy} className="flex h-[28px] items-center gap-1.5 whitespace-nowrap border border-alive/50 px-2.5 font-mono text-[11px] text-alive transition hover:bg-alive hover:text-sheet">
          <GraphGlyph /> {t('why.button')}
        </button>
        <div className="flex h-[28px] border border-ink/25 font-mono text-[11px]" role="group" aria-label="Language">
          {(['en', 'es'] as const).map((l) => (
            <button key={l} onClick={() => setLang(l)} className={`px-2 uppercase transition ${lang === l ? 'bg-ink text-sheet' : 'text-mute hover:text-text'}`}>{l}</button>
          ))}
        </div>
        <button
          onClick={onConsole}
          className="flex h-[28px] items-center gap-1.5 whitespace-nowrap border border-ink/25 px-2.5 font-mono text-[11px] text-mute transition hover:border-ink/50 hover:text-text"
          title={`${t('header.relateConsole')} · ${Math.round(edges / 1000)}${t('header.edges')}${lastMs != null ? ` · ${Math.round(lastMs)} ms` : ''}`}
        >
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
