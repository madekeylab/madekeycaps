#!/usr/bin/env python3
"""Keycap Archivist 공개 데이터베이스를 사이트용 JSON으로 변환합니다.

사용법:
    python3 scripts/build_data.py                 # 최신 catalog.json 내려받기
    python3 scripts/build_data.py path/to/catalog.json

출력:
    data/makers.json          작가 목록(인덱스) + 홈 화면 '발견' 풀
    data/makers/<slug>.json   작가별 조각(sculpt)·컬러웨이 상세
"""
import json, os, re, sys, random, urllib.request

SRC = "https://raw.githubusercontent.com/keycap-archivist/database/master/db/catalog.json"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data")

MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}


def parse_date(s):
    """'Feb 2023', 'August 2020', '2016' -> (year, month) or (None, None)."""
    if not s:
        return None, None
    s = str(s)
    y = re.search(r"(19|20)\d\d", s)
    if not y:
        return None, None
    m = re.search(r"[A-Za-z]{3,}", s)
    mo = MONTHS.get(m.group(0)[:3].lower()) if m else None
    return int(y.group(0)), mo


def slugify(name, used):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower().replace("’", "").replace("'", "")).strip("-") or "maker"
    base, i = s, 2
    while s in used:
        s, i = f"{base}-{i}", i + 1
    used.add(s)
    return s


def clean_url(u):
    u = (u or "").strip()
    return u if u.startswith("http") else ""


def ig_handle(u):
    m = re.search(r"instagram\.com/([^/?#]+)", u or "")
    return m.group(1) if m else ""


def main():
    if len(sys.argv) > 1:
        with open(sys.argv[1], encoding="utf-8") as f:
            catalog = json.load(f)
    else:
        with urllib.request.urlopen(SRC) as r:
            catalog = json.load(r)

    os.makedirs(os.path.join(OUT, "makers"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "makers")):
        os.remove(os.path.join(OUT, "makers", f))

    used, index, pool = set(), [], []
    totals = {"makers": 0, "sculpts": 0, "colorways": 0}
    rnd = random.Random(42)

    for a in sorted(catalog, key=lambda x: x["name"].lower()):
        slug = slugify(a["name"], used)
        sculpts, years, covers, n_cw = [], [], [], 0
        for s in a.get("sculpts", []):
            cws = []
            sy, _ = parse_date(s.get("releaseDate"))
            for c in s.get("colorways", []):
                y, mo = parse_date(c.get("releaseDate"))
                if y:
                    years.append(y)
                cw = {"i": c["id"], "n": (c.get("name") or "").strip()}
                if c.get("releaseDate"):
                    cw["d"] = str(c["releaseDate"]).strip()
                if y:
                    cw["t"] = y * 100 + (mo or 0)
                if c.get("totalCount"):
                    cw["c"] = str(c["totalCount"]).strip()
                if c.get("stemType"):
                    cw["s"] = c["stemType"]
                if c.get("commissioned"):
                    cw["cm"] = 1
                if c.get("giveaway"):
                    cw["g"] = 1
                if c.get("photoCredit"):
                    cw["pc"] = str(c["photoCredit"]).strip()
                if (c.get("note") or "").strip():
                    cw["no"] = c["note"].strip()
                if c.get("isCover"):
                    covers.insert(0, c["id"])
                cws.append(cw)
            if sy:
                years.append(sy)
            if not cws:
                continue
            item = {"i": s["id"], "n": s["name"].strip(), "cw": cws}
            for k, short in (("releaseDate", "d"), ("profile", "p"), ("design", "ds"), ("cast", "ca")):
                if s.get(k):
                    item[short] = str(s[k])
            sculpts.append(item)
            n_cw += len(cws)

        if not sculpts:
            continue
        # 표지: 지정 커버 → 각 조각의 첫 컬러웨이 순으로 4장
        for s in sculpts:
            if len(covers) >= 4:
                break
            if s["cw"][0]["i"] not in covers:
                covers.append(s["cw"][0]["i"])
        if len(covers) < 4:
            for s in sculpts:
                for c in s["cw"][1:]:
                    if len(covers) >= 4:
                        break
                    if c["i"] not in covers:
                        covers.append(c["i"])

        ig = clean_url(a.get("instagram"))
        maker = {
            "slug": slug,
            "id": a["id"],
            "name": a["name"].strip(),
            "ig": ig,
            "igh": ig_handle(ig),
            "web": clean_url(a.get("website")),
            "dc": clean_url(a.get("discord")),
            "cc": (a.get("nationality") or "").lower(),
            "ns": len(sculpts),
            "nc": n_cw,
            "y0": min(years) if years else None,
            "y1": max(years) if years else None,
            "cov": covers[:4],
            "src": clean_url(a.get("src")),
        }
        index.append(maker)
        detail = dict(maker, sculpts=sculpts)
        with open(os.path.join(OUT, "makers", slug + ".json"), "w", encoding="utf-8") as f:
            json.dump(detail, f, ensure_ascii=False, separators=(",", ":"))

        # 발견 풀: 작가마다 몇 점씩 무작위로
        named = [(s, c) for s in sculpts for c in s["cw"] if c["n"]]
        for s, c in rnd.sample(named, min(4, len(named))):
            pool.append({"i": c["i"], "n": c["n"], "sc": s["n"], "m": slug})

        totals["makers"] += 1
        totals["sculpts"] += len(sculpts)
        totals["colorways"] += n_cw

    rnd.shuffle(pool)
    with open(os.path.join(OUT, "makers.json"), "w", encoding="utf-8") as f:
        json.dump({"totals": totals, "makers": index, "pool": pool}, f,
                  ensure_ascii=False, separators=(",", ":"))
    print(totals)


if __name__ == "__main__":
    main()
