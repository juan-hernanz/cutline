// Q1 (wow): "<exporter> + <free-text product>" in ONE statement: vector search -> traversal -> aggregation.
// $qvec = embedding of the query text, $exporter = Comtrade country code (e.g. 490 = Taiwan), $min_share = e.g. 0.2
MATCH (p:Product)
SEARCH p IN (VECTOR INDEX product_emb FOR $qvec LIMIT 5) SCORE AS sim
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: p.hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
// substitutes: other suppliers of the same product to the same importer, and how much of the gap they cover today
OPTIONAL MATCH (alt:Country)-[a:SUPPLIES {hs4: p.hs4}]->(m) WHERE alt <> x
WITH p, sim, m, s, alt, a ORDER BY a.share_of_importer DESC
WITH p, sim, m, s, collect({country: alt.name, share: a.share_of_importer}) AS alternatives
RETURN p.hs4 AS hs4, p.name AS product, round(sim, 3) AS similarity,
       m.name AS importer, s.share_of_importer AS dependency, s.value_usd AS exposed_usd,
       alternatives[0..3] AS top_substitutes
ORDER BY similarity DESC, exposed_usd DESC LIMIT 25;

// Q2: concentration: products where an importer depends on a single supplier >= $min_share
MATCH (x:Country)-[s:SUPPLIES]->(m:Country {code: $importer})
WHERE s.share_of_importer >= $min_share
MATCH (p:Product {hs4: s.hs4})
RETURN p.hs4, p.name, x.name AS sole_big_supplier, s.share_of_importer AS share, s.value_usd
ORDER BY s.value_usd DESC LIMIT 20;

// Q3: second-order cascade (needs the optional INPUT_TO chains, see schema/input_to_seed.cypher):
// if X stops exporting P, which downstream products of the hit importers are at risk?
MATCH (x:Country {code: $exporter})-[s:SUPPLIES {hs4: $hs4}]->(m:Country)
WHERE s.share_of_importer >= $min_share
MATCH (:Product {hs4: $hs4})-[:INPUT_TO*1..2]->(d:Product)
MATCH (m)-[ex:SUPPLIES {hs4: d.hs4}]->(m2:Country)
RETURN m.name AS hit_country, d.name AS downstream_product, m2.name AS who_gets_it_from_hit_country,
       ex.value_usd AS downstream_exports_usd
ORDER BY downstream_exports_usd DESC LIMIT 25;
