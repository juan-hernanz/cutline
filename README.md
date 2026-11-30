# Chokepoint: what breaks if country X stops exporting product Y?

Trade-dependency graph on Relate (embedded graph DB). Data: UN Comtrade, annual imports, HS4.
Status: graph built from 2023 Comtrade data (213 countries, 1,233 HS4 products, 272,753 SUPPLIES). Web viewer running locally on Relate WASM.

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
