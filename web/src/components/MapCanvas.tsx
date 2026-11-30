import { useEffect, useRef } from 'react'
import type { Geo } from '../lib/geo'
import type { Scene, SceneArc } from '../lib/scene'
import { shortCountry } from '../lib/format'

// Drafting palette (must match index.css)
const INK = '28,34,40'
const BLUE = '31,79,130'
const RED = '200,54,31'
const OCHRE = '176,122,18'
const PAPER = '251,250,245'

// Timeline (seconds) of a cut: charge-up → severance → shockwave → re-routing
const T_CUT = 1.1
const WAVE = 1.7
const T_REROUTE = T_CUT + 2.0

type Props = {
  geo: Geo
  scene: Scene
  onHover: (code: number | null, x: number, y: number) => void
  onPick: (code: number | null) => void
  resetKey: number
  labelOf?: (name: string) => string
}

type Arc = { ax: number; ay: number; cx: number; cy: number; bx: number; by: number }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3)

function sev(_s: number, a: number) {
  // one hue (vermilion) for "supply lost"; severity is carried by opacity + hatching, ochre stays reserved for strain
  return `rgba(${RED},${a})`
}

/** 45° hatching, the draughtsman's way of saying "this area is affected". */
function makeHatch(ctx: CanvasRenderingContext2D, rgb: string, alpha: number, gap = 5) {
  const t = document.createElement('canvas')
  t.width = gap
  t.height = gap
  const g = t.getContext('2d')!
  g.strokeStyle = `rgba(${rgb},${alpha})`
  g.lineWidth = 0.9
  g.beginPath()
  g.moveTo(0, gap)
  g.lineTo(gap, 0)
  g.moveTo(-1, 1)
  g.lineTo(1, -1)
  g.moveTo(gap - 1, gap + 1)
  g.lineTo(gap + 1, gap - 1)
  g.stroke()
  return ctx.createPattern(t, 'repeat')!
}

function arcGeom(geo: Geo, a: number, b: number): Arc | null {
  const A = geo.xy(a)
  const B = geo.xy(b)
  if (!A || !B) return null
  const mx = (A[0] + B[0]) / 2
  const my = (A[1] + B[1]) / 2
  const dx = B[0] - A[0]
  const dy = B[1] - A[1]
  const len = Math.hypot(dx, dy)
  const lift = Math.min(len * 0.28, 120)
  // control point lifted "up" (negative y) for a flight-path look
  const nx = -dy / (len || 1)
  const ny = dx / (len || 1)
  const sign = ny > 0 ? -1 : 1
  return { ax: A[0], ay: A[1], cx: mx + nx * lift * sign, cy: my + ny * lift * sign, bx: B[0], by: B[1] }
}

const at = (g: Arc, u: number): [number, number] => {
  const i = 1 - u
  return [i * i * g.ax + 2 * i * u * g.cx + u * u * g.bx, i * i * g.ay + 2 * i * u * g.cy + u * u * g.by]
}

export default function MapCanvas({ geo, scene, onHover, onPick, resetKey, labelOf }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef(scene)
  sceneRef.current = scene
  const cb = useRef({ onHover, onPick, labelOf })
  cb.current = { onHover, onPick, labelOf }
  const st = useRef({ k: 1, x: 0, y: 0, w: 1, h: 1, dpr: 1, sceneId: -1, t0: 0, hover: null as number | null, drag: null as null | { x: number; y: number; vx: number; vy: number; moved: boolean }, arcCache: new Map<string, Arc | null>() })

  useEffect(() => {
    st.current.k = 1
    st.current.x = 0
    st.current.y = 0
  }, [resetKey])

  useEffect(() => {
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const s = st.current
    let raf = 0
    const hatchRed = makeHatch(ctx, RED, 0.75)
    const hatchInk = makeHatch(ctx, INK, 0.5, 4)

    const resize = () => {
      const r = wrap.getBoundingClientRect()
      const w = Math.max(200, Math.floor(r.width))
      const h = Math.max(200, Math.floor(r.height))
      s.dpr = Math.min(2, window.devicePixelRatio || 1)
      s.w = w
      s.h = h
      canvas.width = Math.floor(w * s.dpr)
      canvas.height = Math.floor(h * s.dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      geo.fit(w, h)
      s.arcCache.clear()
      s.k = 1
      s.x = 0
      s.y = 0
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()

    const arcOf = (a: number, b: number) => {
      const key = `${a}>${b}`
      if (!s.arcCache.has(key)) s.arcCache.set(key, arcGeom(geo, a, b))
      return s.arcCache.get(key)!
    }

    const hitTest = (px: number, py: number): number | null => {
      ctx.setTransform(s.dpr * s.k, 0, 0, s.dpr * s.k, s.dpr * s.x, s.dpr * s.y)
      for (const [code, path] of geo.paths) {
        if (code >= 1e6) continue
        if (ctx.isPointInPath(path, px * s.dpr, py * s.dpr)) return code
      }
      let best: number | null = null
      let bd = 11
      for (const p of geo.places.values()) {
        if (p.geom) continue
        const xy = geo.xy(p.code)
        if (!xy) continue
        const d = Math.hypot(xy[0] * s.k + s.x - px, xy[1] * s.k + s.y - py)
        if (d < bd) {
          bd = d
          best = p.code
        }
      }
      return best
    }

    const down = (e: PointerEvent) => {
      s.drag = { x: e.clientX, y: e.clientY, vx: s.x, vy: s.y, moved: false }
      canvas.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      if (s.drag) {
        const dx = e.clientX - s.drag.x
        const dy = e.clientY - s.drag.y
        if (Math.abs(dx) + Math.abs(dy) > 4) s.drag.moved = true
        if (s.drag.moved) {
          s.x = s.drag.vx + dx
          s.y = s.drag.vy + dy
          cb.current.onHover(null, 0, 0)
          return
        }
      }
      const h = hitTest(px, py)
      s.hover = h
      cb.current.onHover(h, e.clientX, e.clientY)
    }
    const up = (e: PointerEvent) => {
      const d = s.drag
      s.drag = null
      canvas.releasePointerCapture(e.pointerId)
      if (d && !d.moved) {
        const r = canvas.getBoundingClientRect()
        cb.current.onPick(hitTest(e.clientX - r.left, e.clientY - r.top))
      }
    }
    const leave = () => {
      s.hover = null
      cb.current.onHover(null, 0, 0)
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = canvas.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      const k2 = clamp(s.k * Math.exp(-e.deltaY * 0.0016), 1, 9)
      s.x = px - ((px - s.x) / s.k) * k2
      s.y = py - ((py - s.y) / s.k) * k2
      s.k = k2
      if (k2 === 1) {
        s.x = 0
        s.y = 0
      }
    }
    const dbl = () => {
      s.k = 1
      s.x = 0
      s.y = 0
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('dblclick', dbl)

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const sc = sceneRef.current
      if (sc.id !== s.sceneId) {
        s.sceneId = sc.id
        s.t0 = now
        s.arcCache.clear()
      }
      const t = (now - s.t0) / 1000
      const { k, dpr } = s
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * s.x, dpr * s.y)
      draw(ctx, sc, t, now / 1000)
    }

    const draw = (c: CanvasRenderingContext2D, sc: Scene, t: number, clock: number) => {
      const k = s.k
      const attack = sc.mode === 'attack'
      const armed = sc.mode === 'armed'
      const epi = sc.epicenter

      // sphere + graticule
      c.fillStyle = `rgba(${BLUE},0.045)`
      c.fill(geo.sphere)
      c.lineWidth = 0.5 / k
      c.setLineDash([2 / k, 3 / k])
      c.strokeStyle = `rgba(${BLUE},0.22)`
      c.stroke(geo.graticule)
      c.setLineDash([])
      c.lineWidth = 1 / k
      c.strokeStyle = `rgba(${INK},0.55)`
      c.stroke(geo.sphere)

      // land
      c.lineWidth = 0.6 / k
      for (const [code, path] of geo.paths) {
        const known = code < 1e6
        c.fillStyle = known ? '#ece8dd' : '#f1eee6'
        c.strokeStyle = `rgba(${INK},0.32)`
        c.fill(path)
        c.stroke(path)
      }

      // hit fills
      for (const [code, sv] of sc.hits) {
        if (code === epi) continue
        const path = geo.paths.get(code)
        const delay = attack ? T_CUT + geo.dist(epi ?? code, code) * WAVE : 0.15 + (epi != null ? geo.dist(epi, code) * 0.9 : 0)
        const a = ease((t - delay) / 0.55)
        if (a <= 0) continue
        const flash = a < 1 ? 1 : 1 + 0.12 * Math.sin(clock * 2.4 + code)
        if (path) {
          c.fillStyle = sev(sv, (0.08 + 0.32 * sv) * a * flash)
          c.fill(path)
          if (sv >= 0.5) {
            c.globalAlpha = a
            c.fillStyle = hatchRed
            c.fill(path)
            c.globalAlpha = 1
          }
          c.strokeStyle = sev(sv, (0.45 + 0.5 * sv) * a)
          c.lineWidth = 0.9 / k
          c.stroke(path)
        } else {
          const xy = geo.xy(code)
          if (xy) {
            c.fillStyle = sev(sv, 0.9 * a)
            c.beginPath()
            c.arc(xy[0], xy[1], (2.2 + 2.4 * sv) / k, 0, 7)
            c.fill()
          }
        }
        // impact ring
        const rt = (t - delay) / 0.9
        if (rt > 0 && rt < 1) {
          const xy = geo.xy(code)
          if (xy) {
            c.strokeStyle = sev(sv, 0.8 * (1 - rt))
            c.lineWidth = 1.5 / k
            c.beginPath()
            c.arc(xy[0], xy[1], (4 + 26 * ease(rt)) / k, 0, 7)
            c.stroke()
          }
        }
      }

      // origins trapped behind a closed strait: graphite hatching
      if (sc.trapped && attack && t > T_CUT) {
        const a = ease((t - T_CUT) / 0.6)
        for (const code of sc.trapped) {
          const path = geo.paths.get(code)
          if (!path) continue
          c.globalAlpha = a
          c.fillStyle = hatchInk
          c.fill(path)
          c.globalAlpha = 1
          c.strokeStyle = `rgba(${INK},${0.7 * a})`
          c.lineWidth = 1 / k
          c.stroke(path)
        }
      }

      // strained substitutes (amber pulse)
      if (attack && t > T_REROUTE - 0.2) {
        const a = ease((t - T_REROUTE + 0.2) / 0.6)
        for (const [code, ratio] of sc.strain) {
          const xy = geo.xy(code)
          if (!xy) continue
          const path = geo.paths.get(code)
          const v = clamp(ratio / 1.2)
          if (path) {
            c.fillStyle = `rgba(${OCHRE},${(0.1 + 0.25 * v) * a})`
            c.fill(path)
            c.strokeStyle = `rgba(${OCHRE},${0.9 * a})`
            c.lineWidth = 1.1 / k
            c.stroke(path)
          }
          const ph = (clock * 0.9 + code * 0.13) % 1
          c.strokeStyle = `rgba(${OCHRE},${(1 - ph) * 0.8 * a})`
          c.lineWidth = 1.4 / k
          c.beginPath()
          c.arc(xy[0], xy[1], (5 + 22 * ph * (0.5 + v)) / k, 0, 7)
          c.stroke()
        }
      }

      // epicenter
      if (epi != null) {
        const path = geo.paths.get(epi)
        const xy = geo.xy(epi)
        const cut = attack && t > T_CUT
        if (path) {
          if (!cut) {
            const pulse = 0.5 + 0.5 * Math.sin(clock * 3)
            c.fillStyle = `rgba(${BLUE},${0.12 + 0.08 * pulse})`
            c.fill(path)
            c.strokeStyle = `rgba(${BLUE},0.95)`
          } else {
            const fade = clamp((t - T_CUT) / 0.5)
            // the supplier "goes dark": inked in, cross-hatched like a redaction
            c.fillStyle = `rgba(${INK},${0.82 * fade})`
            c.fill(path)
            c.globalAlpha = fade
            c.fillStyle = hatchInk
            c.fill(path)
            c.globalAlpha = 1
            c.strokeStyle = `rgba(${RED},0.95)`
          }
          c.lineWidth = 1.6 / k
          c.stroke(path)
        }
        if (xy) {
          if (armed || (attack && t < T_CUT)) {
            // charge-up: converging rings
            // draughtsman's target: crosshair + converging rings
            const R = 34 / k
            c.strokeStyle = `rgba(${BLUE},0.9)`
            c.lineWidth = 1 / k
            c.beginPath()
            c.moveTo(xy[0] - R, xy[1]); c.lineTo(xy[0] - 6 / k, xy[1])
            c.moveTo(xy[0] + 6 / k, xy[1]); c.lineTo(xy[0] + R, xy[1])
            c.moveTo(xy[0], xy[1] - R); c.lineTo(xy[0], xy[1] - 6 / k)
            c.moveTo(xy[0], xy[1] + 6 / k); c.lineTo(xy[0], xy[1] + R)
            c.stroke()
            for (let i = 0; i < 3; i++) {
              const ph = ((clock * 1.2 + i / 3) % 1)
              c.strokeStyle = `rgba(${BLUE},${(1 - ph) * 0.7})`
              c.lineWidth = 1 / k
              c.beginPath()
              c.arc(xy[0], xy[1], (30 - 24 * ph) / k, 0, 7)
              c.stroke()
            }
          } else if (cut) {
            // shockwave
            const dt = t - T_CUT
            for (let i = 0; i < 2; i++) {
              const r = (dt - i * 0.22) / WAVE
              if (r < 0 || r > 1.2) continue
              c.strokeStyle = `rgba(${RED},${0.7 * (1 - clamp(r / 1.2))})`
              c.lineWidth = (2.4 - i) / k
              c.beginPath()
              c.arc(xy[0], xy[1], (r * s.w * 0.52) / 1, 0, 7)
              c.stroke()
            }
            if (dt < 0.35) {
              c.fillStyle = `rgba(${RED},${0.5 * (1 - dt / 0.35)})`
              c.beginPath()
              c.arc(xy[0], xy[1], (6 + 40 * dt) / k, 0, 7)
              c.fill()
            }
            // the cross
            c.strokeStyle = `rgba(${RED},1)`
            c.lineWidth = 2.4 / k
            const d = 6 / k
            c.beginPath()
            c.moveTo(xy[0] - d, xy[1] - d)
            c.lineTo(xy[0] + d, xy[1] + d)
            c.moveTo(xy[0] + d, xy[1] - d)
            c.lineTo(xy[0] - d, xy[1] + d)
            c.stroke()
          } else if (sc.mode === 'defend') {
            for (let i = 0; i < 3; i++) {
              const ph = (clock * 0.7 + i / 3) % 1
              c.strokeStyle = `rgba(${BLUE},${(1 - ph) * 0.75})`
              c.lineWidth = 1.4 / k
              c.beginPath()
              c.arc(xy[0], xy[1], (4 + 30 * ph) / k, 0, 7)
              c.stroke()
            }
            if (path) {
              c.fillStyle = `rgba(${BLUE},0.14)`
              c.fill(path)
              c.strokeStyle = `rgba(${BLUE},0.95)`
              c.lineWidth = 1.4 / k
              c.stroke(path)
            }
          }
        }
      }

      // idle: global threat beacons
      if (sc.mode === 'idle') {
        sc.threats.forEach((th, i) => {
          const xy = geo.xy(th.code)
          if (!xy) return
          const base = 2.5 + th.weight * 7
          c.fillStyle = `rgba(${RED},${0.6 + 0.35 * th.weight})`
          c.beginPath()
          c.arc(xy[0], xy[1], base / k, 0, 7)
          c.fill()
          const ph = (clock * 0.55 + i * 0.37) % 1
          c.strokeStyle = `rgba(${RED},${(1 - ph) * 0.6})`
          c.lineWidth = 1.2 / k
          c.beginPath()
          c.arc(xy[0], xy[1], (base + 26 * ph) / k, 0, 7)
          c.stroke()
        })
      }

      // strait markers: draughtsman's diamond with a tick
      if (sc.markers && (sc.mode === 'idle' || sc.mode === 'armed')) {
        for (const code of sc.markers) {
          const xy = geo.xy(code)
          if (!xy) continue
          const on = code === epi || code === s.hover
          const r = (on ? 7 : 5.5) / k
          c.fillStyle = on ? `rgb(${BLUE})` : `rgba(${PAPER},1)`
          c.strokeStyle = `rgb(${BLUE})`
          c.lineWidth = 1.3 / k
          c.beginPath()
          c.moveTo(xy[0], xy[1] - r)
          c.lineTo(xy[0] + r, xy[1])
          c.lineTo(xy[0], xy[1] + r)
          c.lineTo(xy[0] - r, xy[1])
          c.closePath()
          c.fill()
          c.stroke()
          if (!on) {
            const ph = (clock * 0.6 + code * 0.31) % 1
            c.strokeStyle = `rgba(${BLUE},${(1 - ph) * 0.5})`
            c.beginPath()
            c.arc(xy[0], xy[1], r + (16 * ph) / k, 0, 7)
            c.stroke()
          }
        }
      }

      // arcs + particles
      for (const a of sc.arcs) drawArc(c, a, t, clock, k)

      // hover + selected outlines
      for (const [code, w, col] of [[s.hover, 1.2, `rgba(${INK},0.8)`], [sc.selected, 2, `rgba(${INK},1)`]] as Array<[number | null, number, string]>) {
        if (code == null) continue
        const path = geo.paths.get(code)
        if (path) {
          c.strokeStyle = col
          c.lineWidth = w / k
          c.stroke(path)
        } else {
          const xy = geo.xy(code)
          if (xy) {
            c.strokeStyle = col
            c.lineWidth = w / k
            c.beginPath()
            c.arc(xy[0], xy[1], 7 / k, 0, 7)
            c.stroke()
          }
        }
      }

      // labels
      c.font = `500 ${10 / k}px "IBM Plex Mono", "SF Mono", ui-monospace, Menlo, monospace`
      c.textAlign = 'center'
      c.textBaseline = 'bottom'
      const labelCodes = new Set<number>(sc.labels)
      if (epi != null) labelCodes.add(epi)
      if (sc.selected != null) labelCodes.add(sc.selected)
      if (sc.mode === 'idle') sc.threats.slice(0, 6).forEach((th) => labelCodes.add(th.code))
      if (sc.markers && (sc.mode === 'idle' || sc.mode === 'armed')) sc.markers.forEach((m) => labelCodes.add(m))
      for (const code of labelCodes) {
        if (attack && code !== epi && code !== sc.selected && t < T_CUT + geo.dist(epi ?? code, code) * WAVE + 0.3 && !sc.strain.has(code)) continue
        if (attack && sc.strain.has(code) && !sc.hits.has(code) && t < T_REROUTE) continue
        const xy = geo.xy(code)
        const p = geo.places.get(code)
        if (!xy || !p) continue
        const label = (cb.current.labelOf ?? shortCountry)(p.name).toUpperCase()
        c.lineWidth = 3.4 / k
        c.strokeStyle = `rgba(${PAPER},0.92)`
        c.strokeText(label, xy[0], xy[1] - 7 / k)
        c.fillStyle = code === epi ? `rgb(${RED})` : `rgba(${INK},0.95)`
        c.fillText(label, xy[0], xy[1] - 7 / k)
      }
    }

    const drawArc = (c: CanvasRenderingContext2D, a: SceneArc, t: number, clock: number, k: number) => {
      const g = arcOf(a.from, a.to)
      if (!g) return
      let alpha = 1
      let col: [number, number, number] = [31, 79, 130]
      let dash = false
      let particles = true
      let speed = 0.3

      if (a.kind === 'flow') {
        if (t < T_CUT) {
          alpha = ease(t / 0.5)
        } else {
          const dt = t - T_CUT - geo.dist(sceneRef.current.epicenter ?? a.from, a.to) * WAVE * 0.35
          alpha = clamp(1 - dt / 1.2)
          col = [200, 54, 31]
          particles = false
          if (dt < 0) {
            alpha = 1
            col = [31, 79, 130]
            particles = false
          }
        }
        speed = 0.34
      } else if (a.kind === 'reroute') {
        const dt = t - T_REROUTE - a.order * 0.045
        if (dt < 0) return
        alpha = ease(dt / 0.6)
        col = [176, 122, 18]
        dash = true
        speed = 0.3
      } else {
        const dt = t - 0.1 - a.order * 0.02
        if (dt < 0) return
        alpha = ease(dt / 0.6)
        const crit = a.crit ?? 0
        col = crit >= 0.5 ? [200, 54, 31] : [31, 79, 130]
        speed = 0.26
      }
      if (alpha <= 0.01) return

      c.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha * (0.3 + 0.35 * Math.min(1, a.w))})`
      c.lineWidth = (0.6 + 1.2 * a.w) / k
      if (dash) c.setLineDash([4 / k, 3 / k])
      c.beginPath()
      c.moveTo(g.ax, g.ay)
      c.quadraticCurveTo(g.cx, g.cy, g.bx, g.by)
      c.stroke()
      c.setLineDash([])

      if (!particles) return
      const n = 2 + Math.round(a.w * 4)
      for (let j = 0; j < n; j++) {
        const u = (clock * speed + j / n + (a.order * 0.173) % 1) % 1
        const [x, y] = at(g, u)
        const [x0, y0] = at(g, Math.max(0, u - 0.05))
        c.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.8 * alpha})`
        c.lineWidth = (1 + 1.2 * a.w) / k
        c.beginPath()
        c.moveTo(x0, y0)
        c.lineTo(x, y)
        c.stroke()
        c.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`
        c.beginPath()
        c.arc(x, y, (0.9 + 0.9 * a.w) / k, 0, 7)
        c.fill()
      }
    }

    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('dblclick', dbl)
    }
  }, [geo])

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="block touch-none cursor-crosshair" />
    </div>
  )
}
