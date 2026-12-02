import { feature } from 'topojson-client'
import { geoArea, geoCentroid, geoDistance, geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo'
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import world from 'world-atlas/countries-110m.json'
import iso3Num from '../data/iso3-num.json'
import type { Country } from './types'

type Geom = Feature<Polygon | MultiPolygon, { name: string }>

// Tiny states / city-states with no polygon at 1:110m: drawn as markers.
const POINTS: Record<string, [number, number]> = {
  HKG: [114.17, 22.32], SGP: [103.82, 1.35], BHR: [50.55, 26.07], MLT: [14.4, 35.9], MAC: [113.55, 22.2],
  MDV: [73.5, 3.2], MUS: [57.55, -20.3], SYC: [55.5, -4.7], ABW: [-70, 12.5], CYM: [-81.2, 19.3],
  PYF: [-149.4, -17.6], WSM: [-172.1, -13.8], COM: [43.3, -11.7], GIB: [-5.35, 36.14], AND: [1.6, 42.5],
  STP: [6.6, 0.3], TON: [-175.2, -21.2], CPV: [-23.6, 15.1], BMU: [-64.8, 32.3], BRB: [-59.5, 13.2],
  CUW: [-69, 12.2], ATG: [-61.8, 17.1], KNA: [-62.7, 17.3], LCA: [-61, 13.9], GRD: [-61.7, 12.1],
  VCT: [-61.2, 13.2], DMA: [-61.4, 15.4], FRO: [-6.9, 62], SMR: [12.46, 43.94], TCA: [-71.8, 21.8],
  VGB: [-64.6, 18.4], MHL: [171, 7.1], FSM: [158.2, 6.9], KIR: [173, 1.4], NRU: [166.9, -0.5],
  ASM: [-170.7, -14.3], MSR: [-62.2, 16.7], BLM: [-62.8, 17.9], SPM: [-56.3, 46.8], BES: [-68.3, 12.2],
  IOT: [72.4, -7.3], CCK: [96.8, -12.2], VAT: [12.45, 41.9],
}

export type Place = { code: number; iso3: string; name: string; lonlat: [number, number]; geom: Geom | null }

export class Geo {
  places = new Map<number, Place>()
  geoms: Geom[]
  private byGeomId = new Map<number, Geom>()
  projection = geoNaturalEarth1()
  /** Path2D per dataset country (key = Comtrade code) and per leftover polygon (key = 1e6 + ISO numeric). */
  paths = new Map<number, Path2D>()
  sphere = new Path2D()
  graticule = new Path2D()
  size = { w: 1, h: 1 }

  constructor(countries: Country[]) {
    const topo = world as unknown as Topology
    const fc = feature(topo, topo.objects.countries as GeometryCollection<{ name: string }>) as unknown as FeatureCollection<
      Polygon | MultiPolygon,
      { name: string }
    >
    this.geoms = fc.features.filter((f) => Number(f.id) !== 10) as Geom[] // drop Antarctica
    for (const g of this.geoms) this.byGeomId.set(Number(g.id), g)
    for (const c of countries) {
      const num = (iso3Num as Record<string, number>)[c.iso3]
      const geom = num != null ? (this.byGeomId.get(num) ?? null) : null
      let lonlat: [number, number] | null = null
      if (geom) lonlat = mainlandCentroid(geom)
      else if (POINTS[c.iso3]) lonlat = POINTS[c.iso3]
      if (lonlat) this.places.set(c.code, { ...c, lonlat, geom })
    }
  }

  /** A non-country place (a strait): drawn and hit-tested as a point marker. */
  addPoint(code: number, name: string, lonlat: [number, number]) {
    this.places.set(code, { code, iso3: '', name, lonlat, geom: null })
  }

  /** Fit the projection into a w×h box and rebuild all Path2D objects. */
  fit(w: number, h: number, top = 0) {
    this.size = { w, h }
    const pad = 8
    // leave room at the top for the control card, but never squash the map below 55% of the height
    const t = Math.min(top, h * 0.45)
    this.projection.fitExtent([[pad, pad + t], [w - pad, h - pad]], { type: 'FeatureCollection', features: this.geoms } as FeatureCollection)
    const path = geoPath(this.projection)
    this.paths.clear()
    const used = new Set<number>()
    for (const p of this.places.values()) {
      if (p.geom) {
        this.paths.set(p.code, new Path2D(path(p.geom) ?? ''))
        used.add(Number(p.geom.id))
      }
    }
    for (const g of this.geoms) if (!used.has(Number(g.id))) this.paths.set(1e6 + Number(g.id), new Path2D(path(g) ?? ''))
    this.sphere = new Path2D(path({ type: 'Sphere' }) ?? '')
    this.graticule = new Path2D(path(geoGraticule10()) ?? '')
  }

  xy(code: number): [number, number] | null {
    const p = this.places.get(code)
    if (!p) return null
    return (this.projection(p.lonlat) as [number, number] | null) ?? null
  }

  /** Normalised great-circle distance in [0, 1]. */
  dist(a: number, b: number): number {
    const pa = this.places.get(a)
    const pb = this.places.get(b)
    if (!pa || !pb) return 0.5
    return geoDistance(pa.lonlat, pb.lonlat) / Math.PI
  }
}

/** Centroid of the biggest polygon: keeps France out of the Atlantic and the USA out of the Pacific. */
function mainlandCentroid(g: Geom): [number, number] {
  if (g.geometry.type === 'Polygon') return geoCentroid(g) as [number, number]
  let best: Polygon | null = null
  let area = -1
  for (const coords of g.geometry.coordinates) {
    const poly: Polygon = { type: 'Polygon', coordinates: coords }
    const a = geoArea(poly)
    if (a > area) {
      area = a
      best = poly
    }
  }
  return geoCentroid(best!) as [number, number]
}
