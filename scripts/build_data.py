#!/usr/bin/env python3
"""Keycap Archivist 공개 데이터베이스를 사이트용 JSON으로 변환합니다.

사용법:
    python3 scripts/build_data.py                 # 최신 catalog.json 내려받기
    python3 scripts/build_data.py path/to/catalog.json

출력:
    data/makers.json          작가 목록(인덱스) + 홈 화면 '발견' 풀
    data/makers/<slug>.json   작가별 조각(sculpt)·컬러웨이 상세
"""
import json, os, re, sys, random, datetime, urllib.request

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


# 스타일 태그: 컬러웨이/조각 이름의 키워드로 분류 (추천 시스템용)
STYLES = [
    ("우주·갤럭시", "galaxy cosmic cosmos space nebula star stars stellar astral celestial aurora moon lunar solar planet void nova comet orbit eclipse"),
    ("다크·호러", "blood bloody dead death zombie skull horror demon hell nightmare dark shadow bone bones grave ghoul rot venom curse cursed evil doom reaper"),
    ("메탈릭·골드", "gold golden silver chrome metal metallic bronze copper steel iron brass platinum gilded"),
    ("자연·숲", "forest moss jade leaf leaves bonsai flower flowers sakura blossom garden bloom fern tree wood earth stone rock autumn spring mushroom matcha"),
    ("바다·아이스", "ocean sea wave waves aqua coral tide reef ice icy frost frozen glacier winter snow water rain"),
    ("파스텔·스위트", "pastel candy sugar sweet pink peach mochi cream milk bubble baby cute berry strawberry cotton honey love heart lemonade cake"),
    ("네온·사이버", "neon cyber glow uv synth vapor vaporwave electric radioactive acid laser plasma hologram holo rainbow toxic"),
    ("불꽃·레드", "fire flame lava magma inferno ember blaze red crimson ruby scarlet"),
    ("모노·클래식", "black white mono monochrome ink noir classic vintage pearl grey gray smoke onyx"),
    ("시즌·축제", "christmas xmas halloween pumpkin santa valentine easter tet holiday snowman spooky"),
    ("동물 캐릭터", "cat kitty dog bear tiger rabbit bunny fox frog owl shiba corgi panda dragon fish koi bird duck monkey hamster otter whale shark wolf"),
]
STYLE_WORDS = [set(w.split()) for _, w in STYLES]


def style_tags(*texts):
    words = set(re.findall(r"[a-z]+", " ".join(t or "" for t in texts).lower()))
    return [i for i, ws in enumerate(STYLE_WORDS) if words & ws]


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

    seen_path = os.path.join(OUT, "_seen.json")
    try:
        with open(seen_path, encoding="utf-8") as f:
            seen = json.load(f)
    except FileNotFoundError:
        seen = {}
    baseline = not seen
    today = datetime.date.today()
    stamp = int(today.strftime("%Y%m%d"))
    # 최근 판단 기준: 출시 60일 이내 또는 아카이브에 30일 이내 새로 등록
    recent_t = int((today - datetime.timedelta(days=62)).strftime("%Y%m"))
    recent_seen = int((today - datetime.timedelta(days=30)).strftime("%Y%m%d"))
    now_t = int(today.strftime("%Y%m"))
    newest = []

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
                tags = style_tags(c.get("name"), s.get("name"))
                if tags:
                    cw["st"] = tags
                if c["id"] not in seen:
                    seen[c["id"]] = 0 if baseline else stamp
                fs = seen[c["id"]]
                is_new = (y and now_t >= cw.get("t", 0) >= recent_t) or (fs and fs >= recent_seen)
                if is_new:
                    cw["nw"] = 1
                if c.get("isCover"):
                    covers.insert(0, c["id"])
                cws.append(cw)
            if sy:
                years.append(sy)
            if not cws:
                continue
            item = {"i": s["id"], "n": s["name"].strip(), "cw": cws}
            for c in cws:
                t = c.get("t", 0) if c.get("t", 0) <= now_t else 0  # 미래 날짜(오기)는 제외
                rank = max(t * 100, seen.get(c["i"], 0))
                if rank:
                    newest.append((rank, {"i": c["i"], "n": c["n"], "sc": item["n"], "m": slug,
                                          "t": c.get("t"), "d": c.get("d"), "st": c.get("st", []),
                                          "nw": c.get("nw", 0)}))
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
            "nn": sum(1 for s in sculpts for c in s["cw"] if c.get("nw")),
            "lt": max([c.get("t", 0) if c.get("t", 0) <= now_t else 0 for s in sculpts for c in s["cw"]] + [0]),
            "sg": sorted({g for s in sculpts for c in s["cw"] for g in c.get("st", [])}),
        }
        index.append(maker)
        detail = dict(maker, sculpts=sculpts)
        with open(os.path.join(OUT, "makers", slug + ".json"), "w", encoding="utf-8") as f:
            json.dump(detail, f, ensure_ascii=False, separators=(",", ":"))

        # 발견 풀: 작가마다 몇 점씩 무작위로
        named = [(s, c) for s in sculpts for c in s["cw"] if c["n"]]
        for s, c in rnd.sample(named, min(4, len(named))):
            pool.append({"i": c["i"], "n": c["n"], "sc": s["n"], "m": slug, "st": c.get("st", [])})

        totals["makers"] += 1
        totals["sculpts"] += len(sculpts)
        totals["colorways"] += n_cw

    rnd.shuffle(pool)
    with open(os.path.join(OUT, "makers.json"), "w", encoding="utf-8") as f:
        newest.sort(key=lambda x: -x[0])
        per, picked = {}, []
        for _, it in newest:  # 한 작가가 독식하지 않도록 작가당 4점까지
            if per.get(it["m"], 0) < 4:
                per[it["m"]] = per.get(it["m"], 0) + 1
                picked.append(it)
        json.dump({"totals": totals, "built": stamp, "styles": [n for n, _ in STYLES],
                   "makers": index, "pool": pool, "newest": picked[:60]}, f,
                  ensure_ascii=False, separators=(",", ":"))
    with open(seen_path, "w", encoding="utf-8") as f:
        json.dump(seen, f, separators=(",", ":"))
    print(totals)


if __name__ == "__main__":
    main()
