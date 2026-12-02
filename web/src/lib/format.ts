/** false in the public build: values are import-share points instead of dollars */
let dollars = true
export const setDollars = (v: boolean) => { dollars = v }
export const usd = (n: number | null | undefined) => {
  if (n == null || !isFinite(n)) return '—'
  if (!dollars) return `${n.toFixed(n >= 10 ? 0 : 1)} pt`
  const a = Math.abs(n)
  if (a >= 1e12) return `$${(n / 1e12).toFixed(2)}T`
  if (a >= 1e9) return `$${(n / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`
  if (a >= 1e6) return `$${(n / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`
  if (a >= 1e3) return `$${(n / 1e3).toFixed(0)}K`
  return `$${n.toFixed(0)}`
}
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`
export const int = (n: number) => Math.round(n).toLocaleString('en-US')

const SHORT: Record<string, string> = {
  '8542': 'Integrated circuits', '8541': 'Semiconductor devices', '8517': 'Phones & network gear', '8471': 'Computers',
  '8473': 'Computer parts', '8486': 'Chip-making machines', '8507': 'Batteries (Li-ion)', '8703': 'Passenger cars',
  '8708': 'Car parts', '2709': 'Crude oil', '2710': 'Refined petroleum', '2711': 'Natural gas & LNG', '2701': 'Coal',
  '1001': 'Wheat', '1005': 'Maize', '1201': 'Soybeans', '1006': 'Rice', '1507': 'Soybean oil', '1512': 'Sunflower oil',
  '3004': 'Medicines (dosed)', '3002': 'Vaccines & blood products', '3003': 'Medicines (bulk)', '2941': 'Antibiotics',
  '3102': 'Nitrogen fertilisers', '3104': 'Potash fertilisers', '3105': 'Mixed fertilisers', '3103': 'Phosphate fertilisers',
  '2844': 'Radioactive elements', '2612': 'Uranium & thorium ores', '2602': 'Manganese ore', '2603': 'Copper ore',
  '7403': 'Refined copper', '2604': 'Nickel ore', '2605': 'Cobalt ore', '2836': 'Carbonates (lithium)', '2805': 'Rare-earth & alkali metals',
  '2846': 'Rare-earth compounds', '8112': 'Gallium, germanium & co.', '7108': 'Gold', '7102': 'Diamonds', '7601': 'Aluminium',
  '7202': 'Ferro-alloys', '7208': 'Flat steel', '8802': 'Aircraft', '8411': 'Jet engines & turbines', '9018': 'Medical instruments',
  '9503': 'Toys', '6109': 'T-shirts', '8528': 'Monitors & TVs', '8525': 'Cameras & transmitters', '8523': 'Storage media',
  '8504': 'Transformers', '8501': 'Electric motors', '8544': 'Cables & wire', '8536': 'Switches & connectors', '8443': 'Printers',
  '8524': 'Flat-panel displays', '8506': 'Primary batteries', '8418': 'Refrigeration', '8415': 'Air conditioners',
  '8701': 'Tractors', '8429': 'Bulldozers & diggers', '2208': 'Spirits', '2204': 'Wine', '1701': 'Sugar', '0901': 'Coffee',
  '1801': 'Cocoa beans', '0303': 'Frozen fish', '0201': 'Beef', '0207': 'Poultry', '0402': 'Milk powder', '4407': 'Sawn wood',
  '4703': 'Wood pulp', '5201': 'Cotton', '3901': 'Polyethylene', '4011': 'New tyres', '2814': 'Ammonia', '3808': 'Pesticides',
}

/** A human-sized product label: curated for famous HS4 headings, otherwise the first clause. */
export function shortName(hs4: string, name: string): string {
  if (SHORT[hs4]) return SHORT[hs4]
  let s = name
    .split(';')[0]
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/,? (not elsewhere|nes|n\.e\.s).*$/i, '')
    .trim()
  s = s.replace(/^(Other|Parts and accessories of)\s+/i, '')
  if (s.length > 42) s = s.slice(0, 40).replace(/[\s,]+\S*$/, '') + '…'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Short country labels for tight spaces. */
export function shortCountry(name: string): string {
  return name
    .replace('Rep. of Korea', 'South Korea')
    .replace("Dem. People's Rep. of Korea", 'North Korea')
    .replace('China, Hong Kong SAR', 'Hong Kong')
    .replace('China, Macao SAR', 'Macao')
    .replace('Russian Federation', 'Russia')
    .replace('United Kingdom', 'UK')
    .replace('United Arab Emirates', 'UAE')
    .replace('Türkiye', 'Turkey')
    .replace(/\s*\(.*\)/, '')
}
