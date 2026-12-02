# Chokepoint web

Cut any country's exports and watch the world's supply chains break. Everything runs in the browser tab:
Relate (graph DB, WebAssembly) holds the trade graph, MiniLM (Transformers.js) turns what you type into a vector, and a canvas map draws the result.

```bash
npm install
npm run fetch-model   # once: MiniLM into public/models (offline-safe demo)
npm run dev           # syncs ../data/graph (with USD) and starts Vite
npm run build         # production build
```

## What you see
- **Chokepoint radar**: one Cypher scan over 272k relationships ranks the (exporter, product) pairs that cripple the most countries.
- **Cut a supplier**: pick a country and a product (free-text, semantic) or *Everything* for a total embargo. Relate returns who loses supply, who the remaining suppliers are, and the second-order strain on them.
- **Check my exposure**: pick a country, see the single suppliers it cannot live without.
- **Cypher console**: every screen is a Cypher statement; open the console to read, edit and run them.

## Relate features used
- Property graph + openCypher: `SUPPLIES` (272k edges), derived `EXPORTS` layer, `UNWIND` bulk loads
- Vector index (`SEARCH ... IN (VECTOR INDEX ...)`) joined to graph traversal in a single statement
- Full-text index fallback while the language model loads
- Durable `opfs://` storage: first visit builds the graph (~15 s), later visits reopen it (~4 s)

## Layout
`src/lib/relate.worker.ts` (graph + all Cypher), `src/lib/embedder.worker.ts`, `src/lib/client.ts` (RPC), `src/lib/geo.ts` (projection),
`src/components/MapCanvas.tsx` (animation), `Header` / `Radar` / `Impact` / `Defend` / `Console`.


## Ask the graph (agent)
`src/lib/agent.ts`: tool-use loop (model `claude-haiku-5-5`, direct browser call with the user's key in localStorage). Tools reuse the app's own queries (`Host` in `App.tsx`), so every tool call also paints the map. `EXAMPLES` are saved plans replayed on live data. Public builds (`npm run build:public`) ship share-only data; the worker detects it through `public/data/meta.json`.
