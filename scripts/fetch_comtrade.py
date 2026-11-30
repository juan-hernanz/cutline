#!/usr/bin/env python3
"""Download annual HS4 imports (flow M) for every reporter from UN Comtrade.

Usage:
  export COMTRADE_API_KEY=...            # your own free key (comtradeapi.un.org / comtradeplus.un.org)
  python scripts/fetch_comtrade.py --year 2023
  python scripts/fetch_comtrade.py --year 2023 --probe    # 1 call: does this year have data?

Why imports: the importer's report of "who sold me this" gives share_of_importer directly
(partner value / world value). Mirror data from exporters is not needed for the MVP.

Output (resumable, one file per reporter): data/raw/<year>/<reporterCode>.json
Free key limits (per Comtrade docs): 500 calls/day, 100,000 records/call. The script uses
cmdCode=AG4 (all 4-digit products) per reporter, and splits by HS chapter if a call hits the cap.
Without a key it can only hit the public preview endpoint (max 500 rows, 1 product): use --probe.
"""
import argparse, json, os, sys, time, urllib.request, urllib.parse, urllib.error

BASE = "https://comtradeapi.un.org"
REF = BASE + "/files/v1/app/reference/"
CAP = 100000

def load_env(path=".env"):
    if not os.path.exists(path):
        return
    for line in open(path):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k, v.strip().strip('"').strip("'"))

load_env()
KEY = os.environ.get("COMTRADE_API_KEY", " ayúda")

def http_json(url, headers=None, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=headers or {})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504):
                wait = 10 * 2 ** i
                print(f"  HTTP {e.code}, retry in {wait}s", file=sys.stderr); time.sleep(wait); continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(5 * 2 ** i)
    raise RuntimeError("giving up: " + url.split("?")[0])

def call(year, reporter, cmd, flow="M"):
    q = dict(reporterCode=reporter, period=year, cmdCode=cmd, flowCode=flow, maxrecords=CAP)
    if KEY:
        url = f"{BASE}/data/v1/get/C/A/HS?" + urllib.parse.urlencode(q)
        return http_json(url, {"Ocp-Apim-Subscription-Key": KEY})
    q.pop("maxrecords")
    return http_json(f"{BASE}/public/v1/preview/C/A/HS?" + urllib.parse.urlencode(q))

def slim(rows):
    keep = []
    for r in rows:
        # drop customs/transport/second-partner breakdowns: keep the aggregate row only
        if r.get("customsCode") != "C00" or r.get("motCode") != 0 or r.get("partner2Code") != 0:
            continue
        keep.append([r["reporterCode"], r["partnerCode"], r["cmdCode"], r.get("primaryValue") or r.get("cifvalue") or 0])
    return keep

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", default="2023")
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--out", default="data/raw")
    a = ap.parse_args()
    if a.probe:
        d = call(a.year, 842, "8541")
        print("rows:", d.get("count"), "error:", d.get("error") or "none"); return
    if not KEY:
        sys.exit("Set COMTRADE_API_KEY first (free key). Preview endpoint is too small for a full download.")
    reps = [r for r in http_json(REF + "Reporters.json")["results"] if not r["isGroup"]]
    hs = http_json(REF + "HS.json")["results"]
    os.makedirs(f"{a.out}/{a.year}", exist_ok=True)
    calls = 0
    for i, r in enumerate(reps):
        code = r["reporterCode"]; path = f"{a.out}/{a.year}/{code}.json"
        if os.path.exists(path): continue
        d = call(a.year, code, "AG4"); calls += 1
        rows = d.get("data") or []
        if len(rows) >= CAP:                       # truncated: refetch by chapter
            rows = []
            hs4 = [x["id"] for x in hs if x["aggrLevel"] == 4]
            for k in range(0, len(hs4), 250):
                rows += (call(a.year, code, ",".join(hs4[k:k+250])).get("data") or []); calls += 1
                time.sleep(1)
        json.dump({"reporter": r["reporterCodeIsoAlpha3"], "name": r["reporterDesc"], "rows": slim(rows)}, open(path, "w"))
        print(f"[{i+1}/{len(reps)}] {r['reporterCodeIsoAlpha3']} {len(rows)} rows (calls today: {calls})")
        time.sleep(1.5)
        if calls >= 450:
            print("Near the 500 calls/day limit: stop and rerun tomorrow (it resumes)."); break
    json.dump(reps, open(f"{a.out}/reporters.json", "w")); json.dump(hs, open(f"{a.out}/hs.json", "w"))
    json.dump(http_json(REF + "partnerAreas.json")["results"], open(f"{a.out}/partners.json", "w"))

if __name__ == "__main__":
    main()
