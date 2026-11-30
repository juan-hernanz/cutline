#!/usr/bin/env python3
"""FAKE data (random) to test the pipeline before the Comtrade key arrives. Never publish as results.
Writes data/graph/{countries,products,supplies}.json with random 384-dim embeddings."""
import json, random, os
random.seed(7)
os.makedirs("data/graph", exist_ok=True)
C = [{"code": 1000 + i, "iso3": f"C{i:02d}", "name": f"Country {i}"} for i in range(60)]
P = [{"hs4": f"{(i // 10) + 1:02d}{i % 10:02d}", "name": f"synthetic product {i} semiconductors" if i % 7 == 0 else f"synthetic product {i} cereals", "chapter": f"{(i // 10) + 1:02d}"} for i in range(300)]
for p in P:
    v = [random.gauss(0, 1) for _ in range(384)]; n = sum(x * x for x in v) ** .5
    p["embedding"] = [round(x / n, 5) for x in v]
E = []
for im in C:
    for p in P:
        sup = random.sample(C, 6); w = random.randint(10**6, 10**9); sh = sorted((random.random() for _ in sup), reverse=True)
        tot = sum(sh) * 1.2
        for x, s in zip(sup, sh):
            if x is not im: E.append([x["code"], im["code"], p["hs4"], round(s / tot * w), round(s / tot, 4), w])
json.dump(C, open("data/graph/countries.json", "w")); json.dump(P, open("data/graph/products.json", "w"))
json.dump(E, open("data/graph/supplies.json", "w"), separators=(",", ":")); print(len(E), "edges")
