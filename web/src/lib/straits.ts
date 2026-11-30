import raw from '../data/straits.json'
import type { Country } from './types'

/**
 * Maritime chokepoints. A strait is not a country: closing it severs every SUPPLIES edge whose
 * route runs through it. Each strait is a list of directed region pairs (from → to), optionally
 * limited to some products; the graph query unions them and aggregates the damage per importer.
 */
export type StraitId = 'hormuz' | 'redsea' | 'malacca' | 'bosporus'

type RawDir = { from: string | string[] | null; to: string | string[] | null; notFrom?: string | string[] | null; notTo?: string | string[] | null; hs: string[] | null }
type RawStrait = { id: StraitId; lonlat: [number, number]; dirs: RawDir[] }

export type StraitDir = { from: number[] | null; to: number[] | null; notFrom: number[] | null; notTo: number[] | null; hs: string[] | null }

/** Goods that mostly fly: closing a sea lane does not stop them. */
export const AIR_FREIGHT = ['7108', '7102', '7110', '7106', '7101', '7113', '3002', '8542', '8541', '9701']

const data = raw as unknown as { regions: Record<string, string[]>; straits: RawStrait[] }

export const STRAITS = data.straits.map((s, i) => ({ id: s.id, lonlat: s.lonlat, code: 900_001 + i }))

export const straitByCode = (code: number) => STRAITS.find((s) => s.code === code) ?? null

export function straitDirs(id: StraitId, countries: Country[]): StraitDir[] {
  const s = data.straits.find((x) => x.id === id)
  if (!s) throw new Error(`Unknown strait ${id}`)
  const code = new Map(countries.map((c) => [c.iso3, c.code]))
  const resolve = (v: string | string[] | null | undefined): number[] | null => {
    if (v == null) return null
    const iso = typeof v === 'string' ? data.regions[v] : v
    return iso.map((x) => code.get(x)).filter((x): x is number => x != null)
  }
  return s.dirs.map((d) => ({ from: resolve(d.from), to: resolve(d.to), notFrom: resolve(d.notFrom), notTo: resolve(d.notTo), hs: d.hs }))
}
