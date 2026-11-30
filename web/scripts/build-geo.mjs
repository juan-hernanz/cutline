// Builds src/data/iso3-num.json: ISO3 -> ISO numeric (the id used by world-atlas geometries).
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const iso = require('i18n-iso-countries')
const countries = JSON.parse(readFileSync(new URL('../../data/graph/countries.json', import.meta.url)))
const world = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url)))
const geomIds = new Set(world.objects.countries.geometries.map((g) => Number(g.id)))
const out = {}
const missing = []
for (const c of countries) {
  const n = iso.alpha3ToNumeric(c.iso3)
  if (n && geomIds.has(Number(n))) out[c.iso3] = Number(n)
  else missing.push(`${c.iso3} ${c.name}`)
}
writeFileSync(new URL('../src/data/iso3-num.json', import.meta.url), JSON.stringify(out))
console.log('mapped', Object.keys(out).length, 'of', countries.length)
console.log('unmapped (tiny states / not in 110m):', missing.join('; '))
