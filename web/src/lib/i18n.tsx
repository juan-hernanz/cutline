import { createContext, useContext, useEffect, useState } from 'react'
import en from '../locales/en.json'
import es from '../locales/es.json'

export type Lang = 'en' | 'es'

type Messages = typeof en

const I18nContext = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (key: string, defaults?: Record<string, any>) => string }>({
  lang: 'en',
  setLang: () => {},
  t: () => '',
})

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('chokepoint-lang') as Lang | null
    return saved || 'en'
  })

  useEffect(() => {
    localStorage.setItem('chokepoint-lang', lang)
  }, [lang])

  const messages: Record<Lang, Messages> = { en, es }
  const dict = messages[lang]

  const t = (key: string, defaults?: Record<string, any>): string => {
    const keys = key.split('.')
    let value: any = dict
    for (const k of keys) {
      value = value?.[k]
    }
    if (typeof value !== 'string') return key
    if (!defaults) return value
    return value.replace(/\{(\w+)\}/g, (_, k: string) => String(defaults[k] ?? ''))
  }

  return (
    <I18nContext.Provider value={{ lang, setLang: setLangState, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n() {
  return useContext(I18nContext)
}
