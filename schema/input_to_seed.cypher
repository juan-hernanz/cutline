// OPTIONAL, hand-curated seed (MY DRAFT, NOT SOURCED: verify each link before using it in the demo).
// Comtrade has no product-to-product inputs; these few chains make the 2nd-order cascade possible.
// 8541/8542 semiconductors & ICs -> 8517 phones/network, 8471 computers, 8703 cars, 8708 car parts, 9018 medical instruments
UNWIND [['8542','8517'],['8542','8471'],['8542','8703'],['8542','8708'],['8541','8517'],['8541','8471'],['8541','8708'],
        ['3104','3105'],['2711','3102'],['3102','1001'],['3102','1005'],['1001','1905']] AS l
MATCH (a:Product {hs4: l[0]}), (b:Product {hs4: l[1]})
MERGE (a)-[:INPUT_TO]->(b);
// 2711 petroleum gas -> 3102 nitrogen fertilisers -> 1001 wheat / 1005 maize -> 1905 bakery: the "Russia gas" chain
