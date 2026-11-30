import productsEs from '../locales/products.es.json'

/**
 * Prepares a free-text product query for hybrid retrieval.
 * MiniLM is an English model and HS headings use customs vocabulary ("accumulators", "integrated circuits"),
 * so everyday words are expanded before embedding, keyword terms are extracted for re-ranking inside Cypher,
 * and Spanish input is matched lexically against the translated catalogue.
 */

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

// everyday word (normalised, EN or ES) → customs wording used in HS headings
const SYNONYMS: Record<string, string> = {
  chip: 'integrated circuits semiconductor', chips: 'integrated circuits semiconductor', microchip: 'integrated circuits', microchips: 'integrated circuits',
  semiconductor: 'integrated circuits semiconductor devices', semiconductors: 'integrated circuits semiconductor devices', semiconductores: 'integrated circuits semiconductor',
  battery: 'electric accumulators batteries', batteries: 'electric accumulators batteries', bateria: 'electric accumulators', baterias: 'electric accumulators',
  ev: 'electric vehicles accumulators', phone: 'telephone sets', phones: 'telephone sets', smartphone: 'telephone sets smartphones', smartphones: 'telephone sets smartphones',
  movil: 'telephone sets', moviles: 'telephone sets', coche: 'motor cars', coches: 'motor cars',
  drug: 'medicaments', drugs: 'medicaments', medicine: 'medicaments', medicines: 'medicaments', medicinas: 'medicaments', medicamentos: 'medicaments',
  vaccine: 'vaccines', oil: 'petroleum oils crude', petroleo: 'petroleum oils crude', crudo: 'petroleum oils crude', gas: 'petroleum gases natural gas', lng: 'liquefied natural gas',
  fertiliser: 'fertilizers', fertilisers: 'fertilizers', fertilizante: 'fertilizers', fertilizantes: 'fertilizers', plane: 'aircraft aeroplanes', planes: 'aircraft aeroplanes',
  avion: 'aircraft aeroplanes', aviones: 'aircraft aeroplanes', laptop: 'automatic data processing machines', computer: 'automatic data processing machines',
  computers: 'automatic data processing machines', ordenador: 'automatic data processing machines', solar: 'photovoltaic photosensitive semiconductor', panel: 'panels',
  wheat: 'wheat meslin', trigo: 'wheat meslin', rice: 'rice', arroz: 'rice', copper: 'copper', cobre: 'copper', lithium: 'lithium carbonates', litio: 'lithium carbonates',
  steel: 'iron steel', acero: 'iron steel', coffee: 'coffee', cafe: 'coffee', sugar: 'sugar', azucar: 'sugar', uranium: 'uranium radioactive', uranio: 'uranium radioactive',
}

const STOP = new Set('the and for with from that this into inside what which los las del para con por una unos unas que como'.split(' '))
const stem = (w: string) => (w.length > 4 ? w.replace(/(ies|es|s)$/, '') : w)

/** Spanish catalogue lookup: products whose Spanish label contains every query word (prefix match). */
function spanishMatches(q: string): string[] {
  const words = norm(q).split(' ').filter((w) => w.length >= 3 && !STOP.has(w)).map(stem)
  if (!words.length) return []
  const out: Array<[string, number]> = []
  for (const [hs4, es] of Object.entries(productsEs as Record<string, string>)) {
    const ws = norm(es).split(' ')
    if (words.every((w) => ws.some((x) => x.startsWith(w) || stem(x) === w))) out.push([hs4, es.length])
  }
  return out.sort((a, b) => a[1] - b[1]).slice(0, 4).map(([h]) => h)
}

export type PreparedQuery = { embedText: string; terms: string[]; boost: string[] }

export function prepareQuery(text: string): PreparedQuery {
  const words = norm(text).split(' ').filter(Boolean)
  const extra = words.map((w) => SYNONYMS[w]).filter(Boolean)
  const embedText = [text, ...extra].join(' ')
  const terms = [...new Set([...words, ...extra.join(' ').split(' ')].filter((w) => w.length >= 4 && !STOP.has(w)).map(stem))]
  return { embedText, terms, boost: spanishMatches(text) }
}
