#!/usr/bin/env python3
"""Raw Comtrade JSON -> graph tables (data/graph/*.json).

  python scripts/build_graph.py --year 2023 --topk 10            # full graph
  python scripts/build_graph.py --year 2023 --topk 5 --demo      # small demo subset for browser

SUPPLIES edge: exporter -> importer, one per (exporter, importer, product):
  value_usd, share_of_importer = value / importer's world imports of that product.
Only the top-K suppliers per (importer, product) are kept. Taiwan is Comtrade partner 490
("Other Asia, nes"); it is renamed TWN/Taiwan here (it only exists as a partner, not a reporter).
"""
import argparse, glob, json, os
from collections import defaultdict

ALIAS = {490: ("TWN", "Taiwan")}
SKIP_PARTNERS = {0, 527, 568, 837, 838, 839, 899}  # World, region aggregates, Bunkers, Free Zones, Special Categories, Areas nes

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw"); ap.add_argument("--year", default="2023")
    ap.add_argument("--topk", type=int, default=10)
    ap.add_argument("--min-value", type=float, default=0, help="drop edges below this USD value")
    ap.add_argument("--demo", action="store_true", help="demo subset: min share 5%%, min value 1M USD")
    ap.add_argument("--out", default="data/graph")
    ap.add_argument("--public", action="store_true", help="publishable artifacts: no raw USD values; only share, rank, concentration (HHI)")
    a = ap.parse_args()
    if a.demo: a.min_value = max(a.min_value, 1e6)
    hs = {x["id"]: x for x in json.load(open(f"{a.raw}/hs.json")) if x["aggrLevel"] == 4}
    partners = {x["id"]: x for x in json.load(open(f"{a.raw}/partners.json"))}
    countries = {}
    def reg(code):
        if code in ALIAS: iso, name = ALIAS[code]
        else:
            p = partners.get(code, {})
            iso, name = (p.get("PartnerCodeIsoAlpha3") or str(code)).strip(), p.get("PartnerDesc") or str(code)
        countries[code] = {"code": code, "iso3": iso, "name": name}
        return code
    edges, world = [], {}
    for f in glob.glob(f"{a.raw}/{a.year}/*.json"):
        d = json.load(open(f)); sup = defaultdict(list)
        for rep, par, cmd, val in d["rows"]:
            if cmd not in hs or not val: continue
            if par == 0: world[(rep, cmd)] = val
            elif par not in SKIP_PARTNERS: sup[cmd].append((par, val))
        for cmd, lst in sup.items():
            w = world.get((int(d["rows"][0][0]), cmd)) or sum(v for _, v in lst)
            lst.sort(key=lambda x: -x[1])
            hhi = round(sum((v / w) ** 2 for _, v in lst), 4)
            for rank, (par, val) in enumerate(lst[:a.topk], 1):
                if val < a.min_value: continue
                share = round(val / w, 4)
                if a.demo and share < 0.05: continue
                imp = reg(int(d["rows"][0][0]))
                edges.append([reg(par), imp, cmd, None if a.public else round(val), share, None if a.public else round(w), rank, hhi])
    used = {e[2] for e in edges}
    prods = [{"hs4": k, "name": hs[k]["text"].split(" - ", 1)[-1], "chapter": k[:2]} for k in sorted(used)]
    os.makedirs(a.out, exist_ok=True)
    json.dump(list(countries.values()), open(f"{a.out}/countries.json", "w"))
    json.dump(prods, open(f"{a.out}/products.json", "w"))
    json.dump(edges, open(f"{a.out}/supplies.json", "w"), separators=(",", ":"))
    print(f"countries={len(countries)} products={len(prods)} supplies={len(edges)}")
    if a.public: print("public mode: no raw USD values written (derived share/rank/hhi only). Cite UN Comtrade.")

if __name__ == "__main__":
    main()
