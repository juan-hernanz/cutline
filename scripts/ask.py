#!/usr/bin/env python3
"""Ask the chokepoint graph in natural language.

Examples:
  .venv/bin/python scripts/ask.py "semiconductor chips" --exporter TWN
  .venv/bin/python scripts/ask.py "motor cars" --exporter JPN --cascade
  .venv/bin/python scripts/ask.py "natural gas" --exporter AUT --min-share 0.5

Hybrid retrieval: MiniLM vector search + keyword overlap, then one Cypher
statement picks the best product and aggregates dependencia, HHI, alternatives
and cascading exposure.
"""
import argparse, os, re, sys

import relate
from sentence_transformers import SentenceTransformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

Q1 = """
MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 25) SCORE AS sim
WITH p, sim, size([t IN $terms WHERE t IN split(toLower(p.name), ' ')]) AS hits
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: p.hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
WITH p, sim, hits, count(*) AS importers
ORDER BY (sim + 0.05 * hits) DESC, importers DESC
LIMIT 1
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: p.hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
OPTIONAL MATCH (alt:Country)-[a:SUPPLIES {hs4: p.hs4}]->(m) WHERE alt <> x
WITH p, sim, m, s, alt, a ORDER BY a.share_of_importer DESC
WITH p, sim, m, s, collect({country: alt.name, share: a.share_of_importer}) AS alternatives
RETURN p.hs4 AS hs4, p.name AS product, round(sim, 3) AS similarity,
       m.name AS importer, s.share_of_importer AS dependency,
       s.importer_hhi AS hhi, s.value_usd AS exposed_usd,
       round(1.0 - reduce(cov = 0.0, alt IN alternatives | cov + alt.share), 3) AS residual_risk,
       alternatives[0..3] AS top_substitutes
ORDER BY coalesce(exposed_usd, 0) DESC, dependency DESC
LIMIT $limit
"""

Q3 = """
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: $hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
MATCH (:Product {hs4: $hs4})-[:INPUT_TO*1..2]->(d:Product)
MATCH (m)-[ex:SUPPLIES {hs4: d.hs4}]->(m2:Country)
RETURN DISTINCT m.name AS hit_country, d.hs4 AS downstream, d.name AS product,
       m2.name AS buyer, ex.value_usd AS usd, s.share_of_importer AS dependency
ORDER BY coalesce(usd, 0) DESC, dependency DESC LIMIT $limit
"""

STOP = {
    "the", "and", "for", "with", "from", "that", "this", "are", "was", "were",
    "has", "have", "into", "over", "under", "other", "than", "their", "its",
    "a", "an", "of", "to", "in", "on", "by", "as", "at", "or", "is", "be",
}


def terms_of(text):
    return [t for t in dict.fromkeys(re.findall(r"[a-z]{3,}", text.lower())) if t not in STOP][:8]


def fmt_alts(alts):
    out = []
    for a in alts or []:
        if a and a.get("country"):
            out.append(f"{a['country']} {a['share'] * 100:.1f}%")
    return ", ".join(out) or "-"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("query", nargs="?", default="semiconductor chips")
    ap.add_argument("--exporter", default="TWN", help="Comtrade code or ISO3 (e.g. 490 or TWN)")
    ap.add_argument("--min-share", type=float, default=0.2)
    ap.add_argument("--limit", type=int, default=8)
    ap.add_argument("--db", default=os.path.join(ROOT, "chokepoint.rl"))
    ap.add_argument("--cascade", action="store_true", help="also show INPUT_TO downstream exposure")
    a = ap.parse_args()

    conn = relate.connect(database=a.db, read_only=True)
    if a.exporter.isdigit():
        code = int(a.exporter)
        name = conn.execute("MATCH (c:Country {code: $code}) RETURN c.name AS name", {"code": code}).fetchone()
    else:
        row = conn.execute("MATCH (c:Country {iso3: $iso}) RETURN c.code AS code, c.name AS name",
                           {"iso": a.exporter.upper()}).fetchone()
        if row is None:
            sys.exit(f"No country with ISO3 {a.exporter!r}")
        code, name = row["code"], row["name"]
    if name is None:
        sys.exit(f"No country with code {code}")
    name = name["name"] if isinstance(name, dict) else name

    model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    qvec = [round(float(x), 5) for x in model.encode(a.query, normalize_embeddings=True)]
    terms = terms_of(a.query)

    rows = list(conn.execute(Q1, {
        "qvec": qvec, "terms": terms, "exporter": code,
        "min_share": a.min_share, "limit": a.limit,
    }))
    print(f'\nQuery: "{a.query}"  |  exporter: {name} ({code})  |  min share: {a.min_share:.0%}\n')
    if not rows:
        print("No matches. Try a broader product query or a lower --min-share.")
        conn.close()
        return

    print(f"{'HS4':<6} {'product':<44} {'importer':<20} {'dep.':>6} {'hhi':>6} {'risk':>6} {'exposed USD':>14}")
    print("-" * 112)
    for r in rows:
        usd = f"${r['exposed_usd']/1e9:.1f}B" if r["exposed_usd"] else "-"
        product = (r["product"][:41] + "...") if len(r["product"]) > 44 else r["product"]
        print(f"{r['hs4']:<6} {product:<44} {r['importer']:<20} "
              f"{r['dependency']*100:>5.1f}% {r['hhi']:>6.3f} {r['residual_risk']*100:>5.1f}% {usd:>14}")
        print(f"       substitutes: {fmt_alts(r['top_substitutes'])}")

    if a.cascade:
        hs4 = rows[0]["hs4"]
        print(f"\nSecond-order cascade from {hs4} ({rows[0]['product'][:60]}):\n")
        down = list(conn.execute(Q3, {
            "exporter": code, "hs4": hs4, "min_share": a.min_share, "limit": a.limit,
        }))
        if not down:
            print("No INPUT_TO chain in the graph for this product.")
        for r in down:
            usd = f"${r['usd']/1e9:.1f}B" if r["usd"] else f"dep. {r['dependency']*100:.1f}%"
            print(f"  {r['hit_country']:<18} -> {r['downstream']} {r['product'][:40]:<42} -> {r['buyer']:<18} {usd}")
    conn.close()


if __name__ == "__main__":
    main()
