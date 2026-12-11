# Devpost text (copy/paste)

**Title:** Chokepoint: what breaks if a country stops exporting something?

**Tagline:** An AI analyst that asks a trade graph, not a spreadsheet, and shows the answer on a map. 100% in the browser, on Relate.

## Use case
Supply shocks (a wheat embargo, a closed strait, a chip shortage) are connected problems: the damage travels along trade relationships. Chokepoint turns UN Comtrade 2023 into a graph of 213 countries, 1,233 products and ~272k `SUPPLIES` relationships, and answers "who loses supply, and who can fill the gap?" in milliseconds.

## How it uses Relate
- Relate runs as **WebAssembly inside the page**, persisted in OPFS: no server, no signup.
- Cypher traversals power every screen: single cuts, second-order shocks (who must ramp up), maritime straits as edge sets, and 2-hop routes.
- A derived `(Country)-[:EXPORTS]->(Product)` layer keeps every answer interactive.
- **Vector + full-text indexes** for product search (MiniLM 384-d running in another worker) with keyword boosting.
- The Cypher behind every click is visible ("See the Cypher", the `</> Cypher` console).

## Agent
**Ask** is a tool-using agent (Claude Haiku 5.5). Its tools are the graph queries: cut a supplier, close a strait, exposure, route, semantic product search and read-only Cypher. It plans, runs the queries (visible step by step), the map reacts, and it answers in three sentences using only numbers returned by the graph. Without an API key, saved plans replay against the live graph.

## Try it
Demo: https://juan-hernanz.github.io/chokepoint/ · Repo: https://github.com/juan-hernanz/chokepoint
Public dataset has import shares only (Comtrade licence); magnitudes show as points.

## Built with
Relate (WASM), React, Vite, Tailwind, d3-geo (canvas), Transformers.js (MiniLM), Claude API.
