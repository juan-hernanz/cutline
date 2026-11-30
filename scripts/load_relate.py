#!/usr/bin/env python3
"""Load data/graph/*.json into a Relate store (single .rl file).
  pip install relate-db
  python scripts/load_relate.py --db chokepoint.rl
UNWIND batches via parameters (LOAD CSV is capped at 8 MiB per file, so it is not used)."""
import argparse, json, os, re, shutil, relate

def batches(xs, n):
    for i in range(0, len(xs), n): yield xs[i:i+n]

def run_cypher_file(conn, path):
    for stmt in [s.strip() for s in re.sub(r"//.*", "", open(path).read()).split(";") if s.strip()]:
        conn.execute(stmt)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default="chokepoint.rl"); ap.add_argument("--graph", default="data/graph")
    ap.add_argument("--schema", default="schema/schema.cypher"); ap.add_argument("--batch", type=int, default=2000)
    ap.add_argument("--input-to", default="schema/input_to_seed.cypher",
                    help="optional product-to-product INPUT_TO seed (hypothesis, not Comtrade)")
    ap.add_argument("--derived", default="schema/derived.cypher", help="derived Country->Product layer, run after the edges")
    ap.add_argument("--reset", action="store_true", help="delete an existing store before loading")
    a = ap.parse_args()
    if a.reset and os.path.exists(a.db):
        shutil.rmtree(a.db) if os.path.isdir(a.db) else os.remove(a.db)
    conn = relate.connect(database=a.db)
    run_cypher_file(conn, a.schema)
    C = json.load(open(f"{a.graph}/countries.json")); P = json.load(open(f"{a.graph}/products.json"))
    E = json.load(open(f"{a.graph}/supplies.json"))
    for b in batches(C, a.batch):
        conn.execute("UNWIND $rows AS r MERGE (c:Country {code: r.code}) SET c.iso3 = r.iso3, c.name = r.name", {"rows": b})
    for b in batches(P, 500):
        conn.execute("""UNWIND $rows AS r MERGE (p:Product {hs4: r.hs4})
                        SET p.name = r.name, p.chapter = r.chapter,
                            p.embedding = CASE WHEN r.embedding IS NULL THEN null ELSE vector(r.embedding, 384, FLOAT32) END""", {"rows": b})
    for i, b in enumerate(batches(E, a.batch)):
        rows = [dict(ex=e[0], im=e[1], hs4=e[2], value=e[3], share=e[4], total=e[5], rank=e[6], hhi=e[7]) for e in b]
        conn.execute("""UNWIND $rows AS r
                        MATCH (x:Country {code: r.ex}), (m:Country {code: r.im})
                        CREATE (x)-[:SUPPLIES {hs4: r.hs4, value_usd: r.value, share_of_importer: r.share, importer_total_usd: r.total, supplier_rank: r.rank, importer_hhi: r.hhi}]->(m)""", {"rows": rows})
        if i % 20 == 0: print(f"edges {min((i+1)*a.batch, len(E))}/{len(E)}")
    if os.path.exists(a.input_to):
        run_cypher_file(conn, a.input_to)
        print("loaded", a.input_to)
    run_cypher_file(conn, a.derived); print("loaded", a.derived)
    conn.close(); print("done ->", a.db)

if __name__ == "__main__":
    main()
