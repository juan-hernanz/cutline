#!/usr/bin/env python3
"""Add 384-dim embeddings (all-MiniLM-L6-v2) of HS4 descriptions to products.json.
  pip install sentence-transformers
  python scripts/embed_products.py
The browser explorer must embed the user's query with the SAME model (transformers.js: Xenova/all-MiniLM-L6-v2)."""
import json, sys
from sentence_transformers import SentenceTransformer
p = sys.argv[1] if len(sys.argv) > 1 else "data/graph/products.json"
prods = json.load(open(p))
m = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
vecs = m.encode([x["name"] for x in prods], normalize_embeddings=True, batch_size=64)
for x, v in zip(prods, vecs): x["embedding"] = [round(float(t), 5) for t in v]
json.dump(prods, open(p, "w"), separators=(",", ":"))
print(len(prods), "embedded")
