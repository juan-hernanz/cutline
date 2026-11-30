import { Mark } from './Header'
import { useI18n } from '../lib/i18n'
type Props = {
  label: string
  value: number
  modelLabel: string
  modelValue: number
  modelReady: boolean
  error: string | null
  leaving: boolean
}

const STEPS = ['wasm', 'schema', 'products', 'edges']

export default function Loader({ label, value, modelLabel, modelValue, modelReady, error, leaving }: Props) {
  const { t } = useI18n()
  const done = STEPS.map((_, i) => value >= [0.03, 0.08, 0.25, 0.95][i])
  return (
    <div
      className={`stage fixed inset-0 z-50 flex flex-col items-center justify-center px-6 transition-opacity duration-700 ${leaving ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      <div className="rise flex items-center gap-3">
        <Mark size={40} />
        <h1 className="text-[40px] leading-none">Chokepoint</h1>
      </div>
      <p className="rise mt-3 max-w-md text-center font-serif text-[17px] italic text-mute" style={{ animationDelay: '.1s' }}>
        {t('loader.tagline')}
      </p>

      <div className="rise mt-12 w-full max-w-md" style={{ animationDelay: '.2s' }}>
        <div className="ruler relative h-[10px] w-full border-b border-ink/60">
          <div className="absolute bottom-0 left-0 h-[4px] bg-ink transition-[width] duration-300" style={{ width: `${Math.max(2, value * 100)}%` }} />
        </div>
        <div className="num mt-2 flex items-baseline justify-between text-[11.5px]">
          <span className={error ? 'text-cut' : 'text-text'}>{error ?? label}</span>
          <span className="text-dim">{Math.round(value * 100).toString().padStart(3, '0')} / 100</span>
        </div>
        <ol className="num mt-7 border-t border-ink/15 text-[11.5px]">
          {STEPS.map((k, i) => (
            <li key={k} className={`flex items-center justify-between border-b border-ink/15 py-1.5 ${done[i] ? 'text-text' : 'text-dim'}`}>
              <span><span className="mr-3 text-dim">{String(i + 1).padStart(2, '0')}</span>{t(`loader.${k}`)}</span>
              <span className={done[i] ? 'text-alive' : ''}>{done[i] ? 'OK' : '··'}</span>
            </li>
          ))}
          <li className={`flex items-center justify-between border-b border-ink/15 py-1.5 ${modelReady ? 'text-text' : 'text-dim'}`}>
            <span><span className="mr-3 text-dim">05</span>{t('loader.model')}</span>
            <span className={modelReady ? 'text-alive' : 'shimmer text-strain'}>{modelReady ? 'OK' : `${Math.round(modelValue * 100)}%`}</span>
            <span className="sr-only">{modelLabel}</span>
          </li>
        </ol>
      </div>
      <p className="num absolute bottom-6 px-4 text-center text-[10.5px] uppercase tracking-[0.14em] text-dim">
        {t('loader.footer')}
      </p>
    </div>
  )
}
