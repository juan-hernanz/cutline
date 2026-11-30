import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Engine } from './lib/client'
import { Geo } from './lib/geo'
import { emptyScene, type Scene, type SceneArc } from './lib/scene'
import type { ChainResult, Country, DefendResult, PairResult, ProductScenario, EmbargoScenario, RadarRow, Scenario, StraitScenario } from './lib/types'
import { pct, usd } from './lib/format'
import { useI18n } from './lib/i18n'
import { shortCountryI18n, registerCountries } from './lib/i18n-format'
import { STRAITS, straitByCode, straitDirs, type StraitId } from './lib/straits'
import MapCanvas from './components/MapCanvas'
import Header, { type Mode, type Prod, type ProductChoice } from './components/Header'
import Radar from './components/Radar'
import Impact from './components/Impact'
import Defend from './components/Defend'
import Strait from './components/Strait'
import Trace from './components/Trace'
import GraphWhy from './components/GraphWhy'
import Console from './components/Console'
import Loader from './components/Loader'

const engine = new Engine()
let bootStarted: Promise<Awaited<ReturnType<Engine['start']>>> | null = null

function getPresets(t: (key: string) => string) {
  return [
    { iso3: 'TWN', hs4: '8542', label: t('presets.taiwan') },
    { iso3: 'RUS', hs4: '1001', label: t('presets.russia') },
    { iso3: 'SAU', hs4: '2709', label: t('presets.saudi') },
    { iso3: 'UKR', hs4: '1512', label: t('presets.ukraine') },
    { iso3: 'CHN', hs4: '8507', label: t('presets.china') },
    { iso3: 'CAN', hs4: '3104', label: t('presets.canada') },
    { iso3: 'IND', hs4: '3004', label: t('presets.india') },
  ]
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

type Action = { label: string; statements: string[]; params: unknown; ms: number }
type T = (key: string, p?: Record<string, unknown>) => string
/** Tooltip lines are stored as functions so they re-render in whatever language is active. */
type Tip = (t: T) => string

let sceneSeq = 1

export default function App() {
  const { t, lang } = useI18n()
  const [boot, setBoot] = useState<{ label: string; value: number; params?: Record<string, string | number> }>({ label: 'boot.starting', value: 0 })
  const [model, setModel] = useState<{ label: string; value: number; ready: boolean }>({ label: '', value: 0, ready: false })
  const [bootErr, setBootErr] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [gone, setGone] = useState(false)
  const [countries, setCountries] = useState<Country[]>([])
  const [stats, setStats] = useState<{ supplies: number } | null>(null)
  const [geo, setGeo] = useState<Geo | null>(null)

  const [mode, setModeState] = useState<Mode>('attack')
  const [exporter, setExporter] = useState<Country | null>(null)
  const [product, setProduct] = useState<ProductChoice>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [radar, setRadar] = useState<RadarRow[] | null>(null)
  const [radarMs, setRadarMs] = useState<number | null>(null)
  const [radarOpen, setRadarOpen] = useState(true)

  const [scenario, setScenario] = useState<{ data: Scenario; exporter: Country; product: Prod | null; ms: number } | null>(null)
  const [defend, setDefend] = useState<{ data: DefendResult; country: Country; ms: number } | null>(null)
  const [straitSel, setStraitSel] = useState<StraitId | null>(null)
  const [straitRes, setStraitRes] = useState<{ data: StraitScenario; product: Prod | null; ms: number } | null>(null)
  const [tracePath, setTracePath] = useState<Country[]>([])
  const [traceRes, setTraceRes] = useState<{ data: PairResult | ChainResult; ms: number } | null>(null)
  const [traceRev, setTraceRev] = useState(false)
  const [whyOpen, setWhyOpen] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [baseScene, setBaseScene] = useState<Scene>(emptyScene())
  const [action, setAction] = useState<Action | null>(null)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [tip, setTip] = useState<{ code: number; x: number; y: number } | null>(null)
  const [info, setInfo] = useState<Map<number, Tip>>(new Map())
  /** countries that do not report imports to Comtrade: their purchases are invisible in the graph */
  const [noData, setNoData] = useState<Set<number>>(new Set())
  const countriesRef = useRef<Country[]>([])
  countriesRef.current = countries

  // ───────── boot ─────────
  useEffect(() => {
    engine.onProgress = (label, value, params) => setBoot({ label, value, params })
    engine.onModel = (label, value, rdy) => setModel({ label, value, ready: rdy })
    bootStarted ??= engine.start()
    bootStarted
      .then((b) => {
        registerCountries(b.countries)
        setCountries(b.countries)
        setStats({ supplies: b.stats.supplies })
        const g = new Geo(b.countries)
        for (const st of STRAITS) g.addPoint(st.code, `strait:${st.id}`, st.lonlat)
        setGeo(g)
        setBoot(b.stats.fromDisk ? { label: 'boot.reopened', value: 1, params: { ms: b.stats.bootMs } } : { label: 'boot.graphBuilt', value: 1, params: { secs: (b.stats.bootMs / 1000).toFixed(1) } })
        setReady(true)
        setTimeout(() => setGone(true), 900)
        // importers with no incoming SUPPLIES edge never reported their imports
        void engine
          .cypher('MATCH (m:Country) WHERE NOT EXISTS { MATCH ()-[:SUPPLIES]->(m) } RETURN m.code AS code')
          .then((r) => setNoData(new Set(r.data.rows.map((x) => Number(x.code)))))
          .catch(() => {})
        return engine.radar()
      })
      .then((r) => {
        setRadar(r.data)
        setRadarMs(r.ms)
        setAction({ label: 'Radar', statements: r.cypher, params: {}, ms: r.ms })
      })
      .catch((e) => setBootErr(e instanceof Error ? e.message : String(e)))
  }, [])

  // ───────── idle scene: global threat beacons ─────────
  useEffect(() => {
    if (mode !== 'strait' || straitRes) return
    const sel = STRAITS.find((x) => x.id === straitSel)
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: sel ? 'armed' : 'idle', epicenter: sel?.code ?? null, markers: STRAITS.map((x) => x.code) })
    setInfo(new Map())
  }, [mode, straitSel, straitRes])

  useEffect(() => {
    if (mode !== 'trace' || traceRes) return
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: 'trace', path: tracePath.map((c) => c.code), labels: new Set(tracePath.map((c) => c.code)) })
    setInfo(new Map())
  }, [mode, tracePath, traceRes])

  useEffect(() => {
    if (mode === 'strait' || mode === 'trace' || !radar || scenario || defend || exporter) return
    const by = new Map<number, number>()
    for (const r of radar) by.set(r.code, (by.get(r.code) ?? 0) + r.crippledUsd)
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16)
    const max = top[0]?.[1] ?? 1
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: 'idle', threats: top.map(([code, w]) => ({ code, weight: Math.sqrt(w / max) })) })
  }, [radar, scenario, defend, exporter, mode])

  // armed state: exporter chosen, nothing cut yet
  useEffect(() => {
    if (scenario || defend || !exporter || mode !== 'attack') return
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: 'armed', epicenter: exporter.code, labels: new Set([exporter.code]) })
    setInfo(new Map())
  }, [exporter, scenario, defend, mode])

  const clearResults = useCallback(() => {
    setScenario(null)
    setDefend(null)
    setStraitRes(null)
    setTraceRes(null)
    setSelected(null)
    setError(null)
  }, [])

  const setMode = (m: Mode) => {
    if (m === mode) return
    setModeState(m)
    clearResults()
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: 'idle' })
    setExporter(null)
    setProduct(null)
    setStraitSel(null)
    setTracePath([])
    setTraceRev(false)
    setRadarOpen(m === 'attack')
  }

  // ───────── scenarios ─────────
  const runAttack = useCallback(async (x: Country, p: Prod | 'all'): Promise<Scenario | null> => {
    setBusy(true)
    setError(null)
    setSelected(null)
    try {
      const r = await engine.scenario(x.code, p === 'all' ? null : p.hs4)
      const data = r.data
      setScenario({ data, exporter: x, product: p === 'all' ? null : p, ms: r.ms })
      setDefend(null)
      setStraitRes(null)
      setAction({ label: p === 'all' ? 'Embargo' : 'Scenario', statements: r.cypher, params: { x: x.code, hs4: p === 'all' ? null : p.hs4 }, ms: r.ms })
      const { scene, info } = buildAttackScene(data, x.code)
      setBaseScene(scene)
      setInfo(info)
      setRadarOpen(false)
      return data
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return null
    } finally {
      setBusy(false)
    }
  }, [])

  const runDefend = useCallback(async (c: Country): Promise<DefendResult | null> => {
    setBusy(true)
    setError(null)
    setSelected(null)
    try {
      const r = await engine.defend(c.code, 0.5)
      setDefend({ data: r.data, country: c, ms: r.ms })
      setScenario(null)
      setStraitRes(null)
      setAction({ label: 'Exposure', statements: r.cypher, params: { m: c.code, min: 0.5 }, ms: r.ms })
      const { scene, info } = buildDefendScene(r.data, c.code)
      setBaseScene(scene)
      setInfo(info)
      return r.data
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return null
    } finally {
      setBusy(false)
    }
  }, [])

  const runStrait = useCallback(async (id: StraitId, p: Prod | null = null) => {
    setBusy(true)
    setError(null)
    setSelected(null)
    try {
      const r = await engine.strait(id, countriesRef.current, p?.hs4 ?? null)
      setStraitRes({ data: r.data, product: p, ms: r.ms })
      setScenario(null)
      setDefend(null)
      setAction({ label: 'Strait', statements: r.cypher, params: r.params, ms: r.ms })
      const exportSide = new Set(straitDirs(id, countriesRef.current).flatMap((d) => d.from ?? []))
      const { scene, info } = buildStraitScene(r.data, !!p, exportSide)
      setBaseScene(scene)
      setInfo(info)
      setRadarOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  const openStrait = (id: StraitId) => {
    if (mode !== 'strait') {
      setModeState('strait')
      setExporter(null)
      setProduct(null)
    }
    setStraitSel(id)
    void runStrait(id)
  }

  const onSever = () => {
    if (mode === 'strait') return void (straitSel && runStrait(straitSel))
    if (!exporter) return
    if (mode === 'defend') return void runDefend(exporter)
    if (product) void runAttack(exporter, product)
  }

  const byIso = useCallback((iso3: string) => countriesRef.current.find((c) => c.iso3 === iso3) ?? null, [])
  const byCode = useCallback((code: number) => countriesRef.current.find((c) => c.code === code) ?? null, [])

  const loadPreset = (iso3: string, hs4: string) => {
    const c = byIso(iso3)
    if (!c) return
    setModeState('attack')
    setExporter(c)
    // product name is resolved by a quick graph lookup
    void engine.cypher('MATCH (p:Product {hs4: $hs4}) RETURN p.name AS name', { hs4 }).then((r) => {
      const name = String(r.data.rows[0]?.name ?? hs4)
      const prod = { hs4, name }
      setProduct(prod)
      void runAttack(c, prod)
    })
  }

  const onPickRadar = (r: RadarRow) => {
    const c = byCode(r.code)
    if (!c) return
    setModeState('attack')
    setExporter(c)
    const prod = { hs4: r.hs4, name: r.product }
    setProduct(prod)
    void runAttack(c, prod)
  }

  const closeResults = () => {
    clearResults()
    setProduct(null)
    setExporter(null)
    setStraitSel(null)
    setTracePath([])
    setTraceRev(false)
    setBaseScene({ ...emptyScene(), id: sceneSeq++, mode: 'idle' })
    setRadarOpen(mode === 'attack')
  }

  // ───────── route mode: click countries, the clicks write the Cypher ─────────
  const runTrace = useCallback(async (path: Country[], rev = false) => {
    setBusy(true)
    setError(null)
    try {
      const [a, b, c] = path
      const r = c ? await engine.chain(a.code, b.code, c.code) : await engine.pair(a.code, b.code)
      setTraceRes({ data: r.data, ms: r.ms })
      setScenario(null)
      setDefend(null)
      setStraitRes(null)
      setAction({ label: 'Route', statements: r.cypher, params: r.params, ms: r.ms })
      const { scene, info } = buildTraceScene(path, r.data, rev)
      setBaseScene(scene)
      setInfo(info)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  /** Add a country to the route: origin, destination, then one optional extra hop; a 4th click starts over. */
  const addToTrace = (c: Country) => {
    const path = tracePath
    if (path[path.length - 1]?.code === c.code) return
    const next = path.length >= 3 ? [c] : path.some((p) => p.code === c.code) ? [c] : [...path, c]
    setTracePath(next)
    setTraceRev(false)
    if (next.length >= 2) void runTrace(next)
    else setTraceRes(null)
  }

  const reverseTrace = () => {
    if (!traceRes || traceRes.data.kind !== 'pair') return
    const rev = !traceRev
    setTraceRev(rev)
    const { scene, info } = buildTraceScene(tracePath, traceRes.data, rev)
    setBaseScene(scene)
    setInfo(info)
  }

  // ───────── map interaction ─────────
  const onPick = (code: number | null) => {
    if (code == null) return setSelected(null)
    const st = straitByCode(code)
    // strait markers are only drawn (and clickable) in strait mode
    if (st) return mode === 'strait' ? openStrait(st.id as StraitId) : undefined
    if (mode === 'trace') {
      const c = byCode(code)
      if (c) addToTrace(c)
      return
    }
    if (mode === 'strait') {
      if (straitRes && baseScene.hits.has(code)) setSelected((s) => (s === code ? null : code))
      return
    }
    const c = byCode(code)
    if (!c) return
    if (mode === 'defend') {
      setExporter(c)
      void runDefend(c)
      return
    }
    if (scenario && baseScene.hits.has(code) && code !== exporter?.code) {
      setSelected((s) => (s === code ? null : code))
      return
    }
    // choose a new country to cut
    clearResults()
    setExporter(c)
    setProduct(null)
  }

  const scene: Scene = useMemo(() => ({ ...baseScene, selected }), [baseScene, selected])

  const hasResult = !!scenario || !!defend || !!straitRes || !!traceRes
  const tipText = tip ? info.get(tip.code)?.(t) : undefined
  const tipName = tip ? (geo?.places.get(tip.code)?.name ?? '') : ''
  /** map / tooltip label: straits are pseudo-places named "strait:<id>" */
  const placeLabel = (n: string) => (n.startsWith('strait:') ? t(`straits.${n.slice(7)}.short`) : shortCountryI18n(n, lang))
  const tipHint =
    tip && straitByCode(tip.code)
      ? mode === 'strait' ? t('tip.clickStrait') : ''
      : mode === 'trace'
        ? t(['tip.traceOrigin', 'tip.traceDest', 'tip.traceHop', 'tip.traceNew'][Math.min(3, tracePath.length)])
        : mode === 'defend' ? t('tip.clickDefend') : mode === 'strait' ? '' : scenario ? t('tip.clickCut') : t('tip.clickChoose')
  const cursor = mode === 'defend' ? 'cur-shield' : mode === 'trace' ? 'cur-trace' : 'cur-target'

  // which step of the guide the user is on (0-based); null once results are showing
  const steps =
    mode === 'trace' ? [t('steps.origin'), t('steps.dest'), t('steps.hop')] : mode === 'defend' ? [t('steps.country'), t('steps.scan')] : mode === 'strait' ? [t('steps.strait'), t('steps.close')] : [t('steps.country'), t('steps.product'), t('steps.sever')]
  const stepNow = hasResult ? null : mode === 'trace' ? Math.min(2, tracePath.length) : mode === 'defend' ? (exporter ? 1 : 0) : mode === 'strait' ? (straitSel ? 1 : 0) : !exporter ? 0 : product ? 2 : 1

  return (
    <div className="stage flex h-full flex-col">
      {!gone && <Loader label={t(boot.label, boot.params)} value={boot.value} modelLabel={model.label} modelValue={model.value} modelReady={model.ready} error={bootErr} leaving={ready} />}
      <Header
        engine={engine}
        modelReady={model.ready}
        countries={countries}
        mode={mode}
        setMode={setMode}
        exporter={exporter}
        setExporter={(c) => {
          if (c && scenario) clearResults()
          setExporter(c)
          if (mode === 'attack') setProduct(null)
        }}
        product={product}
        setProduct={setProduct}
        onSever={onSever}
        busy={busy}
        edges={stats?.supplies ?? 0}
        lastMs={action?.ms ?? null}
        onConsole={() => setConsoleOpen((o) => !o)}
        onWhy={() => setWhyOpen(true)}
        strait={straitSel}
        setStrait={(id) => {
          if (straitRes) clearResults()
          setStraitSel(id)
        }}
        tracePath={tracePath}
        onTraceAdd={addToTrace}
        onTraceReset={closeResults}
      />

      <div className="relative flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 pt-3 lg:flex-row">
        {/* left: radar */}
        {mode === 'attack' && (
          <div className={`shrink-0 transition-[width] duration-500 max-lg:hidden ${radarOpen ? 'lg:w-[330px]' : 'lg:w-[44px]'}`}>
            <Radar rows={radar} ms={radarMs} edges={stats?.supplies ?? 0} onPick={onPickRadar} collapsed={!radarOpen} onToggle={() => setRadarOpen((o) => !o)} />
          </div>
        )}

        {/* map */}
        <main className="drawing relative min-h-[300px] min-w-0 flex-1 overflow-hidden">
          {geo && <MapCanvas geo={geo} scene={scene} noData={noData} labelOf={placeLabel} cursor={cursor} onPick={onPick} onHover={(code, x, y) => setTip(code != null ? { code, x, y } : null)} />}

          {ready && stepNow != null && (
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
              <ol className="glass rise flex items-center gap-0.5 rounded-[2px] px-1 py-1 text-[12.5px]">
                {steps.map((label, i) => (
                  <li key={label} className={`flex items-center gap-2 px-3 py-1 transition ${i === stepNow ? 'bg-ink/[0.07] text-text' : i < stepNow ? 'text-alive' : 'text-dim'}`}>
                    <span className={`num grid h-4 w-4 place-items-center rounded-full text-[10px] font-semibold ${i === stepNow ? 'bg-alive text-sheet' : i < stepNow ? 'bg-alive/20' : 'bg-ink/10'}`}>{i < stepNow ? '✓' : i + 1}</span>
                    {label}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {!hasResult && (mode === 'attack' || mode === 'strait') && ready && (
            <div className="absolute inset-x-0 bottom-4 flex flex-wrap items-center justify-center gap-1.5 px-4 xl:right-[300px]">
              <span className="text-[11.5px] text-dim">{t('presets.try')}</span>
              {mode === 'attack' &&
                getPresets(t).slice(0, 3).map((p) => (
                  <button key={p.label} className="pill-btn glass" onClick={() => loadPreset(p.iso3, p.hs4)}>{p.label}</button>
                ))}
              {STRAITS.map((st) => (
                <button key={st.id} className="pill-btn glass flex items-center gap-1.5" onClick={() => openStrait(st.id as StraitId)}>
                  <span className="h-1.5 w-1.5 rotate-45 border border-alive bg-sheet" />
                  {t(`straits.${st.id}.short`)}
                </button>
              ))}
            </div>
          )}

          {error && <div className="absolute bottom-4 left-4 right-4 rounded-[3px] border border-cut/40 bg-cut/10 px-3 py-2 text-[12.5px] text-cut">{error}</div>}

          <Legend mode={scene.mode} results={hasResult} />

          {tip && (
            <div className="pointer-events-none fixed z-40 max-w-[260px] border border-ink/40 bg-sheet px-3 py-2 text-[12px] shadow-[2px_2px_0_rgba(28,34,40,0.12)]" style={{ left: Math.min(tip.x + 14, window.innerWidth - 280), top: tip.y + 14 }}>
              <div className="font-semibold">{tipName.startsWith('strait:') ? t(`straits.${tipName.slice(7)}.name`) : shortCountryI18n(tipName, lang)}</div>
              {tipText && <div className="num mt-0.5 text-mute">{tipText}</div>}
              {!tipText && tipHint && <div className="mt-0.5 text-dim">{tipHint}</div>}
              {noData.has(tip.code) && <div className="mt-1.5 border-t border-dashed border-ink/25 pt-1.5 text-[11px] leading-snug text-mute">{t('tip.noData')}</div>}
            </div>
          )}

          <TitleBlock edges={stats?.supplies ?? 0} ms={action?.ms ?? null} label={action?.label ?? ''} />

          <GraphWhy open={whyOpen} onClose={() => setWhyOpen(false)} engine={engine} country={exporter} countries={countries} onConsole={() => { setWhyOpen(false); setConsoleOpen(true) }} />

          <Console open={consoleOpen} onClose={() => setConsoleOpen(false)} engine={engine} statements={action?.statements ?? []} params={action?.params} ms={action?.ms ?? null} label={action?.label ?? ''} />
        </main>

        {/* right: result */}
        <div className={`shrink-0 overflow-hidden transition-[width,height,opacity] duration-500 ${hasResult ? 'opacity-100 max-lg:h-[46vh] lg:w-[400px]' : 'opacity-0 max-lg:h-0 lg:w-0'}`}>
          <div className="h-full w-full lg:w-[400px]">
            {scenario && (
              <Impact
                scenario={scenario.data}
                exporterName={scenario.exporter.name}
                product={scenario.product}
                ms={scenario.ms}
                selected={selected}
                onSelect={setSelected}
                onDrill={(hs4, name) => void runAttack(scenario.exporter, { hs4, name })}
                onClose={closeResults}
              />
            )}
            {defend && (
              <Defend
                country={defend.country.name}
                noImports={noData.has(defend.country.code)}
                result={defend.data}
                ms={defend.ms}
                selected={selected}
                onSelect={setSelected}
                onCut={(code, hs4, name) => {
                  const c = byCode(code)
                  if (!c) return
                  setModeState('attack')
                  setExporter(c)
                  setProduct({ hs4, name })
                  void runAttack(c, { hs4, name })
                }}
                onClose={closeResults}
              />
            )}
            {traceRes && tracePath.length >= 2 && (
              <Trace
                path={tracePath}
                res={traceRes.data}
                ms={traceRes.ms}
                reversed={traceRev}
                noData={noData}
                onReverse={reverseTrace}
                onPopHop={() => {
                  const p = tracePath.slice(0, 2)
                  setTracePath(p)
                  void runTrace(p)
                }}
                onReset={closeResults}
                onConsole={() => setConsoleOpen(true)}
              />
            )}
            {straitRes && (
              <Strait
                data={straitRes.data}
                product={straitRes.product}
                ms={straitRes.ms}
                selected={selected}
                onSelect={setSelected}
                onDrill={(p) => void runStrait(straitRes.data.id as StraitId, p)}
                onClose={closeResults}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Legend({ mode, results }: { mode: Scene['mode']; results: boolean }) {
  const { t } = useI18n()
  const modeItems = !results
    ? []
    : mode === 'trace'
      ? [['line', '#1f4f82', t('legend.trace.flow')], ['ring', '#1f4f82', t('legend.trace.picked')]]
      : mode === 'defend'
      ? [['line', '#1f4f82', t('legend.defend.in')], ['line', '#c8361f', t('legend.defend.critical')], ['ring', '#1f4f82', t('legend.defend.country')]]
      : [['line', '#1f4f82', t('legend.attack.before')], ['hatch', '#c8361f', t('legend.attack.lost')], ['dash', '#b07a12', t('legend.attack.reroute')]]
  const items = [...modeItems, ['stipple', '#1c2228', t('legend.noData')]]
  return (
    <div className="glass pointer-events-none absolute left-3 top-3 rounded-[2px] px-3 py-2 text-[11px] text-mute">
      <div className="eyebrow mb-1.5 !text-[9px]">{t('legend.title')}</div>
      <div className="flex flex-col gap-y-1">
        {items.map(([kind, c, l]) => (
          <span key={l} className="flex items-center gap-2">
            <svg width="22" height="10" aria-hidden>
              {kind === 'line' && <line x1="1" y1="5" x2="21" y2="5" stroke={c} strokeWidth="1.6" />}
              {kind === 'dash' && <line x1="1" y1="5" x2="21" y2="5" stroke={c} strokeWidth="1.6" strokeDasharray="3 2" />}
              {kind === 'ring' && <circle cx="11" cy="5" r="3.5" fill="none" stroke={c} strokeWidth="1.4" />}
              {kind === 'stipple' && (
                <>
                  <rect x="1" y="1" width="20" height="8" fill="#ece8dd" stroke={c} strokeOpacity="0.35" strokeWidth="0.8" />
                  {[3, 7, 11, 15, 19].flatMap((x) => [3, 7].map((y) => <circle key={`${x}-${y}`} cx={x + ((y - 3) / 2)} cy={y} r="0.6" fill={c} fillOpacity="0.6" />))}
                </>
              )}
              {kind === 'hatch' && (
                <>
                  <rect x="1" y="1" width="20" height="8" fill={c} fillOpacity="0.15" stroke={c} strokeWidth="0.8" />
                  {[3, 7, 11, 15, 19].map((x) => <line key={x} x1={x} y1="9" x2={x + 4} y2="1" stroke={c} strokeWidth="0.8" />)}
                </>
              )}
            </svg>
            {l}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Drawing title block, bottom-right of the sheet, like an engineering plan. */
function TitleBlock({ edges, ms, label }: { edges: number; ms: number | null; label: string }) {
  const { t } = useI18n()
  const cells: Array<[string, string]> = [
    [t('titleBlock.fig'), t('titleBlock.figValue')],
    [t('titleBlock.data'), 'UN Comtrade 2023 · HS4'],
    [t('titleBlock.engine'), `Relate WASM · ${Math.round(edges / 1000)}k ${t('titleBlock.edges')}`],
    [t('titleBlock.last'), ms != null ? `${t(`titleBlock.action.${label}`)} · ${ms} ms` : '—'],
  ]
  return (
    <div className="pointer-events-none absolute bottom-3 right-3 hidden border border-ink/40 bg-sheet/95 font-mono text-[9.5px] leading-tight xl:block">
      {cells.map(([k, v], i) => (
        <div key={k} className={`grid grid-cols-[88px_1fr] ${i ? 'border-t border-ink/25' : ''}`}>
          <span className="border-r border-ink/25 px-1.5 py-1 whitespace-nowrap uppercase tracking-[0.1em] text-dim">{k}</span>
          <span className="px-1.5 py-1 text-text">{v}</span>
        </div>
      ))}
    </div>
  )
}

// ───────────────────────── scene builders ─────────────────────────

function buildAttackScene(data: Scenario, x: number): { scene: Scene; info: Map<number, Tip> } {
  const hits = new Map<number, number>()
  const info = new Map<number, Tip>()
  const arcs: SceneArc[] = []
  const labels = new Set<number>([x])
  const strain = new Map<number, number>()

  if (data.kind === 'product') {
    const d = data as ProductScenario
    const maxUsd = Math.max(1, ...d.hit.map((r) => r.usd ?? 0))
    d.hit.forEach((r, i) => {
      hits.set(r.code, clamp(Math.max(0.14, r.share)))
      info.set(r.code, (t) => t(r.alts.length ? 'tip.attackHit' : 'tip.attackHitNoAlt', { share: pct(r.share), usd: usd(r.usd) }))
      if (i < 40) arcs.push({ from: x, to: r.code, w: Math.sqrt((r.usd ?? 0) / maxUsd), kind: 'flow', order: i })
      if (i < 8) labels.add(r.code)
    })
    let o = 0
    d.hit.slice(0, 12).forEach((r) => {
      r.alts.slice(0, 2).forEach((a) => {
        if (a.code === r.code) return
        arcs.push({ from: a.code, to: r.code, w: clamp(Math.sqrt(a.share / 0.4)), kind: 'reroute', order: o++ })
      })
    })
    d.strain.slice(0, 8).forEach((s, i) => {
      strain.set(s.code, s.strain)
      info.set(s.code, (t) => t('tip.strain', { pct: pct(s.strain), usd: usd(s.extra) }))
      if (i < 4) labels.add(s.code)
    })
  } else {
    const d = data as EmbargoScenario
    const maxUsd = Math.max(1, ...d.hit.map((r) => r.usd))
    d.hit.forEach((r, i) => {
      hits.set(r.code, clamp(Math.max(0.12, r.share / 0.3)))
      info.set(r.code, (t) => t('tip.embargoHit', { usd: usd(r.usd), share: pct(r.share, 1), n: r.crippled }))
      if (i < 40) arcs.push({ from: x, to: r.code, w: Math.sqrt(r.usd / maxUsd), kind: 'flow', order: i })
      if (i < 9) labels.add(r.code)
    })
  }
  info.set(x, (t) => t('tip.epicenter'))
  return { scene: { id: sceneSeq++, mode: 'attack', epicenter: x, hits, strain, arcs, threats: [], labels, selected: null }, info }
}

function buildDefendScene(data: DefendResult, m: number): { scene: Scene; info: Map<number, Tip> } {
  const hits = new Map<number, number>()
  const info = new Map<number, Tip>()
  const arcs: SceneArc[] = []
  const labels = new Set<number>([m])
  const sup = data.suppliers.filter((s) => s.critical > 0).slice(0, 14)
  const max = Math.max(1, ...sup.map((s) => s.criticalUsd))
  sup.forEach((s, i) => {
    hits.set(s.code, clamp(Math.max(0.2, Math.sqrt(s.criticalUsd / max))))
    info.set(s.code, (t) => t('tip.defend', { n: s.critical, usd: usd(s.criticalUsd) }))
    arcs.push({ from: s.code, to: m, w: Math.sqrt(s.criticalUsd / max), kind: 'defend', crit: s.usd ? s.criticalUsd / s.usd : 0, order: i })
    if (i < 7) labels.add(s.code)
  })
  return { scene: { id: sceneSeq++, mode: 'defend', epicenter: m, hits, strain: new Map(), arcs, threats: [], labels, selected: null }, info }
}

/** A closed strait: trade funnels from the trapped origins, through the strait, out to the importers it no longer reaches. */
function buildStraitScene(data: StraitScenario, byProduct: boolean, exportSide: Set<number>): { scene: Scene; info: Map<number, Tip> } {
  const st = STRAITS.find((x) => x.id === data.id)!
  const hits = new Map<number, number>()
  const info = new Map<number, Tip>()
  const arcs: SceneArc[] = []
  const labels = new Set<number>([st.code])
  const maxUsd = Math.max(1, ...data.hit.map((r) => r.usd ?? 0))
  data.hit.forEach((r, i) => {
    hits.set(r.code, clamp(Math.max(0.12, byProduct ? r.share : r.share / 0.25)))
    info.set(r.code, (t) =>
      byProduct ? t('tip.straitHitProduct', { share: pct(r.share), usd: usd(r.usd) }) : t('tip.straitHit', { usd: usd(r.usd), share: pct(r.share ?? 0, 1), n: r.crippled }),
    )
    if (i < 32) arcs.push({ from: st.code, to: r.code, w: Math.sqrt((r.usd ?? 0) / maxUsd), kind: 'flow', order: i })
    if (i < 8) labels.add(r.code)
  })
  // one-sided straits (a sea with a single exit): the exporters behind it are trapped
  const oneSided = data.id === 'hormuz' || data.id === 'bosporus'
  const trapped = new Set<number>()
  const maxO = Math.max(1, ...data.origins.map((o) => o.usd))
  data.origins.slice(0, 8).forEach((o, i) => {
    arcs.push({ from: o.code, to: st.code, w: Math.sqrt(o.usd / maxO), kind: 'flow', order: i })
    const behind = exportSide.has(o.code)
    if (oneSided && behind) trapped.add(o.code)
    if (behind && !info.has(o.code)) info.set(o.code, (t) => t('tip.trapped', { usd: usd(o.usd) }))
    if (i < 4) labels.add(o.code)
  })
  info.set(st.code, (t) => t(`straits.${data.id}.desc`))
  return { scene: { id: sceneSeq++, mode: 'attack', epicenter: st.code, hits, strain: new Map(), arcs, threats: [], labels, selected: null, trapped }, info }
}

/** Route mode: the clicked countries and the trade arcs between them (forward, or reversed for a pair). */
function buildTraceScene(path: Country[], res: PairResult | ChainResult, rev: boolean): { scene: Scene; info: Map<number, Tip> } {
  const codes = path.map((c) => c.code)
  const info = new Map<number, Tip>()
  const arcs: SceneArc[] = []
  if (res.kind === 'pair') {
    const [a, b] = rev ? [codes[1], codes[0]] : codes
    const rows = rev ? res.rev : res.fwd
    const total = rows.reduce((s, r) => s + (r.usd ?? 0), 0)
    arcs.push({ from: a, to: b, w: 1, kind: 'trace', crit: rev ? 1 : 0, order: 0 })
    info.set(a, (t) => t('tip.traceSells', { usd: usd(total), n: rows.length }))
    info.set(b, (t) => t('tip.traceBuys', { n: rows.filter((r) => r.share >= 0.5).length }))
  } else {
    const via = res.rows.reduce((s, r) => s + (r.via ?? 0), 0)
    arcs.push({ from: codes[0], to: codes[1], w: 1, kind: 'trace', order: 0 })
    arcs.push({ from: codes[1], to: codes[2], w: 1, kind: 'trace', order: 1 })
    info.set(codes[2], (t) => t('tip.traceVia', { usd: usd(via), n: res.rows.length }))
  }
  return {
    scene: { ...emptyScene(), id: sceneSeq++, mode: 'trace', path: codes, arcs, labels: new Set(codes), hits: new Map(), strain: new Map() },
    info,
  }
}
