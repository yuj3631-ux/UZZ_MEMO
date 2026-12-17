"""Fetch today's Oha Asa horoscope ranking and save a compact JSON for the app."""
import json, sys, urllib.request, datetime

URL = "https://www.asahi.co.jp/data/ohaasa2020/horoscope.json"
req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (UMLOG daily fetch)"})
raw = urllib.request.urlopen(req, timeout=30).read().decode("utf-8-sig")
data = json.loads(raw)
with open("ohaasa-raw.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)

day = data[0] if isinstance(data, list) else data
out = {"date": str(day.get("onair_date", "")), "fetched": datetime.datetime.utcnow().isoformat() + "Z", "ranks": []}
for d in day.get("detail", []):
    parts = [p.strip() for p in str(d.get("horoscope_text", "")).split("\t") if p.strip()]
    out["ranks"].append({
        "rank": int(d.get("ranking_no")),
        "sign": int(d.get("horoscope_st")) - 1,  # 0 = Aries ... 11 = Pisces
        "lines": parts,
    })
out["ranks"].sort(key=lambda x: x["rank"])
if len(out["ranks"]) != 12:
    sys.exit("unexpected data: %d entries" % len(out["ranks"]))
with open("ohaasa.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False)[:600])
