# Cutline

**What breaks if a country stops exporting something?**

Draw every country's exports on a map and you get a graph. Cutline turns that graph into answers: cut Russia's wheat, close the Strait of Hormuz, or ask an AI agent, and watch the damage spread across the map.

It runs entirely in your browser. [Relate](https://github.com/relatedb/relate) is compiled to WebAssembly, so there is no server and no signup.

**Live demo: https://juan-hernanz.github.io/cutline/**

<p align="center"><img src="docs/thumbnail.png" width="720" alt="Cutline: Russia stops exporting wheat"></p>

## What you can do
- **Cut a supplier:** "If Russia stops exporting wheat." Who loses supply, who has no plan B, who has to step in.
- **Close a strait:** Hormuz, Red Sea, Malacca or Bosporus.
- **My exposure:** which products hang on a single supplier.
- **Trace a route:** click country A, then B (then maybe C). You get the trade in both directions, and the Cypher your clicks wrote.
- **✦ Ask:** an AI agent that answers questions by running graph queries. You see every step, the map reacts, and it only quotes numbers the graph returned.

Every scenario is a shareable link, in English or Spanish.

## Run it
```bash
git clone https://github.com/juan-hernanz/cutline && cd cutline/web
npm install && npm run fetch-model && npm run sync-data:public && npx vite
```
Open http://localhost:5173. The first load imports the graph (a few seconds); after that it reopens instantly.

The public data has import **shares**, not dollars (UN Comtrade licence), so magnitudes appear as "points": 1 pt is one product line fully dependent on a supplier.

### The AI agent and your API key
Everything works without a key, including four saved **✦ Ask** examples (the plan is stored, but every query runs live on Relate). Free-form questions need an LLM key:

- **Provider:** Anthropic. **Model:** `claude-haiku-5-5`.
- **Where to enter it:** open **✦ Ask**, click "Free questions need your own Anthropic key" at the bottom, and paste your key (`sk-ant-...`). It stays in your browser's localStorage and is sent only to api.anthropic.com. No key is in this repo.

## How it uses Relate
- **Mode: directory.** The app opens Relate with `RelateDb.open("opfs://...")`, a durable store in the browser's private file system (OPFS). The graph is imported once and then reopens instantly. If OPFS is unavailable, it falls back to in-memory.
- **Why this mode:** the app has no backend, and re-importing 272k relationships on every visit would be slow. A persistent browser store gives a server-free app with instant restarts.
- **Where the saved graph is:** in each visitor's browser, not in a repo file (`*.rl` files are git-ignored). To see it, run a scenario and reload the demo: the loader says "Reopened from local storage" and the scenario comes back. You can also open DevTools → Application → Storage → Origin private file system.
- **What builds it:** `data/graph_public/` (countries, products, supplies, loaded with `UNWIND $rows`), `schema/` (schema and the derived `EXPORTS` layer) and `web/src/lib/relate.worker.ts` (load and queries).
- **Relate features used:** Cypher traversals, a derived `(Country)-[:EXPORTS]->(Product)` layer for millisecond answers, a vector index and a full-text index for product search.

The graph: `(:Country)-[:SUPPLIES {hs4, share_of_importer, supplier_rank}]->(:Country)` over 213 countries, 1,233 products and about 272k relationships. The `</> Cypher` button runs your own queries against it, for example `MATCH ()-[s:SUPPLIES]->() RETURN count(s)`.

## What else it uses
- **Data:** UN Comtrade 2023, HS4 level (source: UN Comtrade). Only derived indicators are published here, never the original records.
- **Libraries and models:** React, Vite, Tailwind, d3-geo, world-atlas, i18n-iso-countries, MiniLM-L6-v2 through Transformers.js.
- **AI tools:** built with substantial help from Claude Code. The in-app agent calls the Claude API. Spanish product names were machine-translated and audited.
- All project code was written during the contest period.

<details>
<summary>Rebuild the data from UN Comtrade (maintainers)</summary>

```bash
pip install relate-db sentence-transformers
export COMTRADE_API_KEY=...                          # your own free key, never commit it
python scripts/fetch_comtrade.py --year 2023         # resumable, rerun next day if rate-limited
python scripts/build_graph.py --year 2023 --topk 10 --public   # --public keeps only derived indicators
python scripts/embed_products.py
python scripts/load_relate.py --db cutline.rl        # optional single-file store for offline experiments
cd web && npm run dev                                # dollar version, from data/graph (local only)
```
Notes: Taiwan is Comtrade partner 490 and only appears as a supplier. Browser WASM cannot open `.rl` files, so the app loads the JSON tables with `UNWIND $rows`. See [web/README.md](web/README.md) for the web app internals.
</details>

## License
Code: MIT (see [LICENSE](LICENSE)). Data: indicators derived from [UN Comtrade](https://comtradeplus.un.org); original records and dollar values are not redistributed here.
