// Public variants: derived indicators only (no raw USD values).
// Use with data/graph_public loaded into Relate or the browser (WASM).
// $qvec = 384-d embedding of the user query, $exporter = Comtrade code, $min_share = e.g. 0.2

// Q1-public: semantic product search -> dependency -> substitutes -> residual risk.
MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 5) SCORE AS sim
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: p.hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
OPTIONAL MATCH (alt:Country)-[a:SUPPLIES {hs4: p.hs4}]->(m) WHERE alt <> x
WITH p, sim, m, s, alt, a ORDER BY a.share_of_importer DESC
WITH p, sim, m, s, collect({country: alt.name, share: a.share_of_importer}) AS alternatives
RETURN p.hs4 AS hs4, p.name AS product, round(sim, 3) AS similarity,
       m.name AS importer, s.share_of_importer AS dependency,
       s.importer_hhi AS importer_hhi,
       round(1.0 - reduce(cov = 0.0, alt IN alternatives | cov + alt.share), 3) AS residual_risk,
       alternatives[0..3] AS top_substitutes
ORDER BY similarity DESC, dependency DESC LIMIT 25;

// Q2-public: most concentrated products for one importer.
MATCH (x:Country)-[s:SUPPLIES]->(m:Country {code: $importer})
WHERE s.share_of_importer >= $min_share
MATCH (p:Product {hs4: s.hs4})
RETURN p.hs4 AS hs4, p.name AS product, x.name AS supplier,
       s.share_of_importer AS share, s.importer_hhi AS importer_hhi,
       s.supplier_rank AS supplier_rank
ORDER BY s.share_of_importer DESC, s.importer_hhi DESC LIMIT 20;
