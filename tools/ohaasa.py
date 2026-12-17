"""Fetch today's Oha Asa horoscope ranking and save a compact JSON for the app.

Usage: python3 tools/ohaasa.py            # fetch from the broadcaster
       python3 tools/ohaasa.py raw.json   # re-parse a saved raw file (for testing)
"""
import json, sys, time, urllib.parse, urllib.request, datetime

URL = "https://www.asahi.co.jp/data/ohaasa2020/horoscope.json"
if len(sys.argv) > 1 and not sys.argv[1].startswith("--"):
    data = json.load(open(sys.argv[1], encoding="utf-8"))
else:
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (UMLOG daily fetch)"})
    data = json.loads(urllib.request.urlopen(req, timeout=30).read().decode("utf-8-sig"))
    with open("ohaasa-raw.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

def ko(text):
    """Japanese -> Korean via the free MyMemory API; None if unavailable."""
    if not text or "--translate" not in sys.argv:
        return None
    url = "https://api.mymemory.translated.net/get?" + urllib.parse.urlencode({"q": text, "langpair": "ja|ko"})
    try:
        j = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "UMLOG"}), timeout=20).read())
        t = (j.get("responseData") or {}).get("translatedText") or ""
        time.sleep(0.4)
        if str(j.get("responseStatus")) != "200" or not t or "MYMEMORY" in t.upper():
            return None
        return t.strip()
    except Exception as e:
        print("translate failed:", e)
        return None

day = data[0] if isinstance(data, list) else data
out = {"date": str(day.get("onair_date", "")), "fetched": datetime.datetime.now(datetime.timezone.utc).isoformat(), "ranks": []}
for d in day.get("detail", []):
    fields = str(d.get("horoscope_text", "")).split("\t")
    out["ranks"].append({
        "rank": int(d.get("ranking_no")),
        "sign": int(d.get("horoscope_st")) - 1,  # 0 = Aries ... 11 = Pisces
        "msg": [p.strip() for p in fields[:-1] if p.strip()],
        "item": fields[-1].strip() if len(fields) > 1 else "",
    })
for r in out["ranks"]:
    mk = [ko(m) for m in r["msg"]]
    if all(mk):
        r["msg_ko"] = mk
    ik = ko(r["item"])
    if ik:
        r["item_ko"] = ik
out["ranks"].sort(key=lambda x: x["rank"])
if len(out["ranks"]) != 12 or sorted(r["sign"] for r in out["ranks"]) != list(range(12)):
    sys.exit("unexpected data")
with open("ohaasa.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False)[:400])
