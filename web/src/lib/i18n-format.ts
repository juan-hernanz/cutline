import iso from 'i18n-iso-countries'
import isoEs from 'i18n-iso-countries/langs/es.json'
import { shortCountry as shortCountryEn, shortName as shortNameEn } from './format'
import countriesEs from '../locales/countries.es.json'
import productsEs from '../locales/products.es.json'
import type { Country } from './types'

iso.registerLocale(isoEs)

// Comtrade's own names ("Rep. of Korea", "USA"...) -> iso3, filled at boot so every country can be translated.
const iso3ByName = new Map<string, string>()
export function registerCountries(list: Country[]) {
  for (const c of list) {
    iso3ByName.set(c.name, c.iso3)
    iso3ByName.set(shortCountryEn(c.name), c.iso3)
  }
}

// Shorter / more natural than the official ISO long forms.
const ES_OVERRIDE: Record<string, string> = {
  KOR: 'Corea del Sur', PRK: 'Corea del Norte', COD: 'RD del Congo', COG: 'Congo', LAO: 'Laos', CZE: 'Chequia',
  PSE: 'Palestina', TZA: 'Tanzania', BOL: 'Bolivia', VEN: 'Venezuela', IRN: 'Irán', SYR: 'Siria', MDA: 'Moldavia',
  MKD: 'Macedonia del Norte', BIH: 'Bosnia y Herzegovina', CPV: 'Cabo Verde', SWZ: 'Esuatini', VAT: 'Santa Sede',
  FSM: 'Micronesia', DOM: 'Rep. Dominicana', CAF: 'Rep. Centroafricana', TLS: 'Timor Oriental', FLK: 'Islas Malvinas',
  IOT: 'Terr. Británico del Océano Índico', NRU: 'Nauru', TWN: 'Taiwán', GBR: 'Reino Unido', ARE: 'Emiratos',
}

export function countryEs(iso3: string, enName: string): string {
  if (ES_OVERRIDE[iso3]) return ES_OVERRIDE[iso3]
  const curated = (countriesEs as Record<string, string>)[enName]
  if (curated) return curated
  const n = iso.getName(iso3, 'es')
  if (!n) return enName
  return n.replace(/\s*\(.*\)/, '')
}

export function shortCountryI18n(name: string, lang: string): string {
  const enName = shortCountryEn(name)
  if (lang !== 'es') return enName
  const iso3 = iso3ByName.get(name) ?? iso3ByName.get(enName)
  return iso3 ? countryEs(iso3, enName) : ((countriesEs as Record<string, string>)[enName] ?? enName)
}

export function shortNameI18n(hs4: string, fullName: string, lang: string): string {
  if (lang === 'es' && (productsEs as Record<string, string>)[hs4]) return (productsEs as Record<string, string>)[hs4]
  return shortNameEn(hs4, fullName)
}

export function productEs(hs4: string): string | undefined {
  return (productsEs as Record<string, string>)[hs4]
}
