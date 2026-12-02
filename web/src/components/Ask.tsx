import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { shortCountryI18n } from '../lib/i18n-format'
import { ask, EXAMPLES, keyStore, replay, type Host, type Step } from '../lib/agent'
import type { Country } from '../lib/types'

type Props = { open: boolean; onClose: () => void; host: Host; onCypher: () => void; autoRun?: { id: string; n: number } | null }

/** "Ask the graph": one sentence in, the agent runs graph queries (visible), the map reacts, a 3-line briefing comes back. */
export default function Ask({ open, onClose, host, onCypher, autoRun }: Props) {
  const { t, lang } = useI18n()
  const [text, setText] = useState('')
  const [steps, setSteps] = useState<Step[]>([])
  const [answer, setAnswer] = useState('')
  const [asked, setAsked] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [key, setKey] = useState(keyStore.get())
  const [showKey, setShowKey] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const nameOf = (c: Country) => shortCountryI18n(c.name, lang)

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 50)
    else abort.current?.abort()
  }, [open])
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && open && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])

  const ran = useRef(0)
  useEffect(() => {
    if (open && autoRun && autoRun.n !== ran.current) {
      ran.current = autoRun.n
      void runExample(autoRun.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoRun])

  if (!open) return null

  const begin = (q: string) => {
    setAsked(q)
    setSteps([])
    setAnswer('')
    setErr('')
    setBusy(true)
  }
  const onStep = (s: Step) => setSteps((x) => [...x, s])

  const runExample = async (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id)!
    begin(ex.q[lang])
    setText('')
    try {
      const turn = await replay(host, ex, lang, nameOf, onStep)
      setAnswer(turn.answer)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    const q = text.trim()
    if (!q || busy) return
    const known = EXAMPLES.find((e) => e.q.en === q || e.q.es === q)
    if (known) return runExample(known.id)
    if (!key) {
      setShowKey(true)
      setErr(t('ask.needKey'))
      return
    }
    begin(q)
    abort.current = new AbortController()
    try {
      const turn = await ask(host, q, key, lang, nameOf, onStep, abort.current.signal)
      setAnswer(turn.answer || t('ask.noAnswer'))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const toolLabel = (s: Step) => t(`ask.tool.${s.tool}`)

  return (
    <div className="glass rise absolute left-3 top-3 z-30 w-[min(520px,calc(100%-24px))] rounded-[3px] shadow-2xl">
      <div className="flex items-center gap-2 border-b border-ink/15 px-3 py-2">
        <span className="text-alive">✦</span>
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          placeholder={t('ask.placeholder')}
          className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-dim"
          spellCheck={false}
        />
        <button onClick={() => void submit()} disabled={busy || !text.trim()} className="pill-btn disabled:opacity-40">{t('ask.send')}</button>
        <button onClick={onClose} className="px-1.5 text-mute hover:text-text" aria-label="Close">✕</button>
      </div>

      {!asked && (
        <div className="flex flex-wrap gap-1.5 px-3 py-3">
          {EXAMPLES.map((e) => (
            <button key={e.id} onClick={() => void runExample(e.id)} className="pill-btn text-left !text-[12.5px] hover:!border-alive hover:!text-alive">{e.q[lang]}</button>
          ))}
        </div>
      )}

      {asked && (
        <div className="px-4 py-3">
          <div className="text-[12.5px] text-dim">{asked}</div>
          <ol className="mt-2 space-y-1">
            {steps.map((s, i) => (
              <li key={i} className="rise num flex items-baseline gap-2 text-[12px] text-mute">
                <span className="text-alive">✓</span>
                <span className="text-text">{toolLabel(s)}</span>
                <span className="truncate">{s.summary}</span>
                {s.ms != null && <span className="ml-auto shrink-0 text-dim">{s.ms} ms</span>}
              </li>
            ))}
            {busy && <li className="shimmer num text-[12px] text-dim">{t('ask.thinking')}</li>}
          </ol>
          {answer && (
            <p className="rise mt-3 border-l-2 border-alive pl-3 font-serif text-[15.5px] leading-snug">{answer}</p>
          )}
          {err && <p className="mt-2 text-[12.5px] text-cut">{err}</p>}
          {!busy && (
            <div className="mt-3 flex items-center gap-3 text-[11.5px] text-dim">
              <button onClick={onCypher} className="hover:text-alive">{`</>`} {t('ask.seeCypher')}</button>
              <button onClick={() => { setAsked(''); setSteps([]); setAnswer(''); setErr('') }} className="hover:text-alive">{t('ask.another')}</button>
            </div>
          )}
        </div>
      )}

      <div className="border-t border-ink/10 px-4 py-1.5 text-[11px] text-dim">
        {showKey ? (
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={key}
              onChange={(e) => { setKey(e.target.value); keyStore.set(e.target.value.trim()) }}
              placeholder="sk-ant-…"
              className="field !h-[26px] min-w-0 flex-1 !text-[12px]"
            />
            <span className="shrink-0">{t('ask.keyNote')}</span>
          </div>
        ) : (
          <button onClick={() => setShowKey(true)} className="hover:text-text">
            {key ? t('ask.keySaved') : t('ask.useKey')}
          </button>
        )}
      </div>
    </div>
  )
}
