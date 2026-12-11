# Cutline: what breaks if country X stops exporting product Y?

A trade-dependency map built on [Relate](https://github.com/relatedb/relate), the embedded graph database. It runs **entirely in your browser tab**: Relate compiled to WebAssembly, a 384-d MiniLM model in a second worker, no server.

Data: UN Comtrade 2023, HS4 level. 213 countries, 1,233 products, ~272k `SUPPLIES` relationships.

## Try it in 30 seconds
```bash
git clone https://github.com/juan-hernanz/cutline && cd cutline/web
npm install && npm run fetch-model && npm run sync-data:public && npx vite
```
Open http://localhost:5173. The public dataset has import **shares** but no dollar values (Comtrade licence), so magnitudes show as points (1 pt = one product line fully dependent on a supplier). Maintainers with their own Comtrade pull use `npm run dev` for the dollar version.

Click **✦ Ask** and pick an example: the plan is saved, but every query really runs on the graph and paints the map. Free-form questions use a Claude agent (`claude-haiku-5-5`) with your own Anthropic key, stored only in this browser.

## Live demo and API key (for judges)
- Live demo: https://juan-hernanz.github.io/cutline/ (no login, runs in your browser; first load imports the graph, a few seconds).
- **Everything works without any key**: the four modes, the Cypher console, product search, and the four saved **✦ Ask** examples (their plans are stored, but every query runs live on Relate).
- **Free-form questions in ✦ Ask need an LLM key**: provider **Anthropic**, model **`claude-haiku-5-5`**. Open **✦ Ask**, click "Free questions need your own Anthropic key" at the bottom of the panel, paste your key (`sk-ant-...`). It is kept only in your browser's localStorage and sent only to api.anthropic.com. No key is committed in this repo. The free-form flow is shown working in the demo video.

## How it uses Relate (and what else it uses)
- **Relate mode:** the web app opens Relate as a **directory**: `RelateDb.open("opfs://cutline-...")` is a durable store in the browser's origin-private file system (OPFS), so the second visit reopens the graph instantly. If OPFS is unavailable it falls back to an **in-memory** database. The optional Python pipeline (`scripts/load_relate.py`) builds a single-file `.rl` database for offline experiments; the demo does not use it (`*.rl` files are git-ignored).
- **Where the graph is saved:** the persisted graph lives in each visitor's browser (OPFS), not in a repo file. The repo holds what builds it: `data/graph_public/` (countries, products, supplies tables loaded on first visit with `UNWIND $rows`), `schema/` (schema and the derived `EXPORTS` layer) and `web/src/lib/relate.worker.ts` (the load and the queries).
- **Relate capabilities:** embedded use via WebAssembly (`@relate/relate-wasm`) in a Web Worker, OPFS persistence, Cypher, vector index (`SEARCH ... VECTOR INDEX`), full-text index, derived relationship layer.
- **Third party:** UN Comtrade 2023 (source: UN Comtrade; only derived indicators are redistributed, see below), MiniLM-L6-v2 via Transformers.js, React, Vite, Tailwind, d3-geo, world-atlas, i18n-iso-countries.
- **AI tools:** the app was built with substantial help from Claude Code (Claude). The in-app agent calls the Claude API (Haiku 5.5). Product-name translations to Spanish were machine-generated and audited.
- All project code was written during the contest period; no earlier project code is reused.

## See the saved graph
Open the demo, run any scenario, then reload the page: the loader says "Reopened from local storage" and the same scenario comes back, because the graph was saved by Relate in the browser. To inspect the store itself, open DevTools, Application, Storage, Origin private file system. The `</> Cypher` button queries it live (try `MATCH ()-[s:SUPPLIES]->() RETURN count(s)`).

## How it maps to the judging criteria
| Criterion | Where to see it |
|---|---|
| Connected context | Every answer is a Cypher traversal over `(Country)-[:SUPPLIES]->(Country)`; "See the Cypher" and the `</> Cypher` console show it; second-order shocks and 2-hop routes need multi-hop traversal. |
| AI & agents | **Ask**: an agent whose tools are the graph queries (cut a supplier, close a strait, exposure, route, semantic product search, read-only Cypher). Plus MiniLM vector search (`SEARCH ... VECTOR INDEX`) with keyword boost. |
| Creativity | Straits as edge sets, route mode where clicks write the Cypher, stipple for countries that report no imports. |
| Usefulness | One sentence per mode, a headline plus 3 numbers per result, shareable links (`#cut=RUS,1001`). |
| Completeness | EN/ES, offline-capable (OPFS persistence), public dataset, CI deploy to GitHub Pages. |

## Modes
- **Cut a supplier**: "If Russia stops exporting wheat": who loses supply, who can fill the gap.
- **Close a strait**: Hormuz, Red Sea, Malacca, Bosporus.
- **My exposure**: single-supplier dependencies of a country.
- **Trace a route**: click A, B (and optionally C): trade both ways and the Cypher your clicks wrote.

---

## Pipeline
```bash
pip install relate-db sentence-transformers
export COMTRADE_API_KEY=...                      # your own free key, never commit it
python scripts/fetch_comtrade.py --year 2023 --probe   # works without key: does the year have data?
python scripts/fetch_comtrade.py --year 2023           # resumable, ~450 calls/day max, rerun next day if needed
python scripts/build_graph.py --year 2023 --topk 10
python scripts/embed_products.py
python scripts/load_relate.py --db chokepoint.rl
```
Test without data: `python scripts/make_synthetic.py` (random fake data, never publish).

## Web app (Relate WASM, 100% local)
`web/` is the demo: a world map where you cut a country's exports and watch supply chains break (React + Vite + Tailwind, canvas map).
Relate 1.4 runs as WebAssembly in a worker, MiniLM runs in another, nothing leaves the browser. See [web/README.md](web/README.md).

```bash
cd web && npm install && npm run fetch-model && npm run dev
```
`npm run dev` uses `data/graph` (with USD, local use). `npm run sync-data:public` copies the USD-free graph instead, but the UI is built around dollar values.

## Graph
(:Country {code, iso3, name}) -[:SUPPLIES {hs4, value_usd, share_of_importer, importer_total_usd}]-> (:Country)
(:Country)-[:EXPORTS {usd, importers, crippled, hostage, crippledUsd}]->(:Product) is a derived layer (schema/derived.cypher) that makes every screen answer in milliseconds.
(:Product {hs4, name, chapter, embedding[384]}); optional (:Product)-[:INPUT_TO]->(:Product) (hand-curated seed).
Queries: queries/chokepoint.cypher. Q1 uses hybrid retrieval: MiniLM vector candidates + keyword overlap pick one product, then vector search -> SUPPLIES traversal -> aggregation happens in one statement. This keeps "motor cars" on HS 8703 instead of drifting to engines (HS 8412).

## Notes
- Taiwan is Comtrade partner 490 ("Other Asia, nes"); build_graph renames it. It is not a reporter, so it only appears as a supplier.
- Browser (WASM) cannot open .rl files or LOAD CSV: load the JSON tables with UNWIND $rows in a worker (see scripts/load_relate.py for the statements).
- Check Comtrade's redistribution terms before publishing derived data.

## License guardrail (UN Comtrade)
Do not publish original Comtrade records (repo, browser JSON, sample .rl). Build public artifacts with
`python scripts/build_graph.py --public ...`: only derived indicators (share_of_importer, supplier_rank, importer_hhi). Cite UN Comtrade.
Keep data/raw and any non-public graph local (see .gitignore). Terms: https://uncomtrade.org/docs/re-dissemination-of-data/ , https://comtradeplus.un.org/en/license-agreement

## License
Code: MIT (see LICENSE). Data: derived indicators computed from UN Comtrade (https://comtradeplus.un.org); original Comtrade records (values in USD) are not redistributed in this repository.
