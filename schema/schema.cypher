// Chokepoint schema for Relate (verified syntax on relate 1.3.0, see README)
CREATE CONSTRAINT country_iso IF NOT EXISTS FOR (c:Country) REQUIRE c.code IS UNIQUE;
CREATE CONSTRAINT product_hs4 IF NOT EXISTS FOR (p:Product) REQUIRE p.hs4 IS UNIQUE;
CREATE INDEX supplies_hs4 IF NOT EXISTS FOR ()-[r:SUPPLIES]-() ON (r.hs4);
CREATE VECTOR INDEX product_emb IF NOT EXISTS FOR (p:Product) ON (p.embedding)
  OPTIONS {indexConfig: {`vector.dimensions`: 384, `vector.similarity_function`: 'cosine'}};
CREATE FULLTEXT INDEX product_text IF NOT EXISTS FOR (p:Product) ON EACH [p.name];
