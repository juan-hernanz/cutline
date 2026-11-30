// Derived layer, materialised once after loading SUPPLIES (same statements as web/src/lib/relate.worker.ts).
// (Country)-[:EXPORTS {usd, importers, crippled, hostage, crippledUsd}]->(Product), Product.world_usd, Country.imports_usd.
// "crippled" = importers for which this exporter covers >=50% of the product; "hostage" = >=80%.
MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
WITH x, s.hs4 AS hs4, count(*) AS importers, sum(s.value_usd) AS usd,
     sum(CASE WHEN s.share_of_importer >= 0.5 THEN 1 ELSE 0 END) AS crippled,
     sum(CASE WHEN s.share_of_importer >= 0.8 THEN 1 ELSE 0 END) AS hostage,
     sum(CASE WHEN s.share_of_importer >= 0.5 THEN s.value_usd ELSE 0 END) AS crippledUsd
MATCH (p:Product {hs4: hs4})
CREATE (x)-[:EXPORTS {usd: usd, importers: importers, crippled: crippled, hostage: hostage, crippledUsd: crippledUsd}]->(p);
MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
WITH s.hs4 AS hs4, m, max(s.importer_total_usd) AS t
WITH hs4, sum(t) AS world, count(*) AS importers
MATCH (p:Product {hs4: hs4}) SET p.world_usd = world, p.importers = importers;
MATCH (x:Country)-[s:SUPPLIES]->(m:Country) WHERE x <> m
WITH m, s.hs4 AS hs4, max(s.importer_total_usd) AS t
WITH m, sum(t) AS total SET m.imports_usd = total;
