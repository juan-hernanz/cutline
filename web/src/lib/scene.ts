export type ArcKind = 'flow' | 'reroute' | 'defend' | 'trace'
export type SceneArc = { from: number; to: number; w: number; kind: ArcKind; crit?: number; order: number }

/** Everything the map needs to draw one moment: built by App from Relate results. */
export type Scene = {
  id: number
  mode: 'idle' | 'armed' | 'attack' | 'defend' | 'trace'
  epicenter: number | null
  /** country → severity 0..1 (fill intensity) */
  hits: Map<number, number>
  /** country → ramp-up ratio needed (0.9 = +90%) for the substitutes absorbing the lost volume */
  strain: Map<number, number>
  arcs: SceneArc[]
  /** idle mode: where the world is most fragile */
  threats: { code: number; weight: number }[]
  labels: Set<number>
  selected: number | null
  /** strait markers shown on the map (place codes), drawn as diamonds */
  markers?: number[]
  /** countries whose sea exports are trapped behind a closed strait */
  trapped?: Set<number>
  /** route mode: the clicked countries in order (origin, destination, optional next hop) */
  path?: number[]
}

export const emptyScene = (): Scene => ({
  id: 0,
  mode: 'idle',
  epicenter: null,
  hits: new Map(),
  strain: new Map(),
  arcs: [],
  threats: [],
  labels: new Set(),
  selected: null,
})
