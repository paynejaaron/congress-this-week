#!/usr/bin/env python3
"""
update_week.py - Refresh data/data.json and data/members.json for "Congress This Week".

Sources (all official, all public):
  House floor schedule  https://docs.house.gov/billsthisweek/YYYYMMDD/YYYYMMDD.xml
  House roll calls      https://clerk.house.gov/evs/YYYY/rollNNN.xml
  House member roster   https://clerk.house.gov/xml/lists/MemberData.xml
  Senate roll calls     https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_CCC_S.xml
                        https://www.senate.gov/legislative/LIS/roll_call_votes/voteCCCS/vote_CCC_S_NNNNN.xml
  Bill details          https://api.congress.gov/v3/bill/...   (needs CONGRESS_API_KEY)

API key:
  Request a free key at https://api.congress.gov/sign-up/ and set it:
      export CONGRESS_API_KEY=...
  In GitHub Actions, store it as the repository secret CONGRESS_API_KEY.
  Without a key the script still runs; it only skips bill enrichment.

What this script never does:
  - It never writes plain-language summaries. New items get the official
    CRS summary text and the flag "draft": true. A person rewrites them.
  - It never writes reasons for crossing party lines. Add them by hand in
    data.json "reasons", only from official sources.
  - It never overwrites fields a person has curated on an existing item.

Usage:
  python3 scripts/update_week.py              # current week (U.S. Eastern Time)
  python3 scripts/update_week.py 2026-12-07   # a given Monday
"""
from __future__ import annotations

import datetime as dt
import html
import http.client
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "data.json"
MEMBERS = ROOT / "data" / "members.json"
ET_TZ = ZoneInfo("America/New_York")
UA = {"User-Agent": "congress-this-week/1.0 (+https://github.com) civic information"}
API_KEY = os.environ.get("CONGRESS_API_KEY", "").strip()
LOG: list[str] = []


def log(msg: str) -> None:
    LOG.append(msg)
    print(msg, file=sys.stderr)


# ---------------------------------------------------------------- network
def get(url: str, retries: int = 2) -> bytes | None:
    """GET a URL. Returns None on 404. Raises after retries on other errors."""
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if attempt == retries:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.IncompleteRead):
            if attempt == retries:
                raise
        time.sleep(2 * (attempt + 1))
    return None


def api(path: str, **params) -> dict | None:
    if not API_KEY:
        return None
    q = "&".join(f"{k}={v}" for k, v in {"format": "json", "api_key": API_KEY, **params}.items())
    raw = get(f"https://api.congress.gov/v3/{path}?{q}")
    return json.loads(raw) if raw else None


# ---------------------------------------------------------------- calendar
def congress_session(year: int) -> tuple[int, int]:
    return (year - 1789) // 2 + 1, 1 if year % 2 else 2


def monday_of(arg: str | None) -> dt.date:
    if arg:
        d = dt.date.fromisoformat(arg)
        return d - dt.timedelta(days=d.weekday())
    today = dt.datetime.now(ET_TZ).date()
    return today - dt.timedelta(days=today.weekday())


DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

# ---------------------------------------------------------------- bill numbers
TYPES = [  # (regex on normalized text, api type, congress.gov path, display)
    (r"H\s*\.?\s*CON\s*\.?\s*RES", "hconres", "house-concurrent-resolution", "H.Con.Res."),
    (r"S\s*\.?\s*CON\s*\.?\s*RES", "sconres", "senate-concurrent-resolution", "S.Con.Res."),
    (r"H\s*\.?\s*J\s*\.?\s*RES", "hjres", "house-joint-resolution", "H.J.Res."),
    (r"S\s*\.?\s*J\s*\.?\s*RES", "sjres", "senate-joint-resolution", "S.J.Res."),
    (r"H\s*\.?\s*RES", "hres", "house-resolution", "H.Res."),
    (r"S\s*\.?\s*RES", "sres", "senate-resolution", "S.Res."),
    (r"H\s*\.?\s*R", "hr", "house-bill", "H.R."),
    (r"S", "s", "senate-bill", "S."),
]


def parse_bill(text: str) -> tuple[str, str, str, str] | None:
    """'H.R. 2332', 'H R 2332', 'Senate Amendment to H.R. 1520' -> ('hr','2332','house-bill','H.R.')."""
    t = (text or "").upper()
    t = re.sub(r"SENATE AMENDMENTS? TO|HOUSE AMENDMENTS? TO", "", t).strip()
    for rx, typ, path, disp in TYPES:
        m = re.match(rf"^\s*{rx}\s*\.?\s*(\d+)\b", t)
        if m:
            return typ, m.group(1), path, disp
    return None


def bill_key(text: str) -> str | None:
    p = parse_bill(text)
    return f"{p[0]}{p[1]}" if p else None


# ---------------------------------------------------------------- House schedule
def house_schedule(mon: dt.date) -> list[dict]:
    tag = mon.strftime("%Y%m%d")
    raw = get(f"https://docs.house.gov/billsthisweek/{tag}/{tag}.xml")
    if not raw:
        log(f"House schedule for {tag} not posted.")
        return []
    root = ET.fromstring(raw)
    out = []
    for cat in root.iter("category"):
        ctype = (cat.get("type") or "").lower()
        proc = "Suspension" if "suspension" in ctype else "Rule"
        for fi in cat.iter("floor-item"):
            if (fi.get("remove-date") or "").strip():
                continue  # item was removed from the schedule
            num = " ".join((fi.findtext("legis-num") or "").split())
            if not num:
                continue
            out.append({"num": num, "title": " ".join((fi.findtext("floor-text") or "").split()),
                        "proc": proc, "category": cat.get("type") or ""})
    return out


# ---------------------------------------------------------------- Congress.gov enrichment
STEP_ORDER = ["Introduced", "Committee", "Reported", "Rule (House)", "Floor vote (first chamber)", "Second chamber",
              "Conference / ping-pong", "Enrolled", "President", "Veto override", "Public law"]


def steps_from_actions(actions: list[dict], introduced: str | None) -> dict:
    """Map Congress.gov action text to life-cycle steps. First date for each step wins."""
    s: dict[str, str] = {}
    if introduced:
        s["Introduced"] = introduced
    first = None

    def put(k, d):
        s.setdefault(k, d)

    for a in sorted(actions, key=lambda a: a.get("actionDate", "")):
        d, low = a.get("actionDate", ""), (a.get("text") or "").lower()
        passed = None
        if re.search(r"passed/agreed to in house|passed house|agreed to in house", low):
            passed = "house"
        elif re.search(r"passed/agreed to in senate|passed senate|agreed to in senate", low):
            passed = "senate"
        if "referred to" in low:
            put("Committee", d)
        elif low.startswith("reported") or "reported by" in low or "reported to senate" in low:
            put("Reported", d)
        elif "rules committee resolution" in low or re.search(r"h\. ?res\. ?\d+.*(rule|providing for consideration)", low):
            put("Rule (House)", d)
        elif "resolving differences" in low:
            put("Conference / ping-pong", d)
        elif passed and first is None:
            first = passed
            put("Floor vote (first chamber)", d)
        elif passed and passed != first:
            put("Second chamber", d)
        elif "presented to president" in low:
            put("Enrolled", d)
        elif "signed by president" in low or "vetoed by president" in low or "pocket vetoed" in low:
            put("President", d)
        elif "override" in low and "veto" in low:
            put("Veto override", d)
        elif "became public law" in low:
            put("Public law", d)
    return s


def strip_html(t: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", t or "")).split())


def sentences(t: str, n: int = 5) -> list[str]:
    parts = re.split(r"(?<=[.;])\s+(?=[A-Z(])", t)
    return [p.strip() for p in parts if len(p.strip()) > 20][:n]


def enrich(item: dict) -> None:
    """Fill sponsor, cosponsors, CBO, steps, text link from Congress.gov. Never overwrites curated text.
    Steps are refreshed on every run; dates a person entered win over API dates."""
    p = parse_bill(item["num"])
    if not p:
        return
    typ, n, path, _ = p
    cong = int(item.get("congress") or 0) or congress_session(dt.date.today().year)[0]
    item.setdefault("text", f"https://www.congress.gov/bill/{cong}th-congress/{path}/{n}/text")
    item.setdefault("src", f"https://www.govinfo.gov/bulkdata/BILLSTATUS/{cong}/{typ}/BILLSTATUS-{cong}{typ}{n}.xml")
    if not API_KEY:
        return
    base = f"bill/{cong}/{typ}/{n}"
    try:
        b = (api(base) or {}).get("bill")
    except Exception as e:  # noqa: BLE001
        log(f"Congress.gov error for {item['num']}: {e}")
        return
    if not b:
        log(f"Congress.gov has no record for {item['num']}.")
        return
    sp = (b.get("sponsors") or [{}])[0]
    if sp and "sp" not in item:
        dist = sp.get("district")
        item["sp"] = [f'{sp.get("firstName", "")} {sp.get("lastName", "")}'.strip(), sp.get("party", "?"),
                      sp.get("state", "") + (f"-{dist}" if dist not in (None, "", 0) else "")]
    if item.get("co") is None:
        co = {"D": 0, "R": 0, "I": 0}
        offset = 0
        while True:
            page = api(f"{base}/cosponsors", limit=250, offset=offset) or {}
            rows = page.get("cosponsors", [])
            for c in rows:
                if not c.get("sponsorshipWithdrawnDate"):
                    k = (c.get("party") or "I")[0]
                    co[k if k in co else "I"] += 1
            if len(rows) < 250:
                break
            offset += 250
        item["co"] = co
        if str(item.get("coNote", "")).startswith("Not verified"):
            item.pop("coNote")
    if not item.get("cbo"):
        item["cbo"] = [{"t": c.get("title", "CBO cost estimate"), "d": (c.get("pubDate") or "")[:10], "u": c.get("url")}
                       for c in b.get("cboCostEstimates", []) if c.get("url")]
    acts = (api(f"{base}/actions", limit=250) or {}).get("actions", [])
    steps = steps_from_actions(acts, b.get("introducedDate"))
    item["steps"] = {**steps, **item.get("steps", {})}  # curated dates win
    cur = item.get("current")
    if cur in STEP_ORDER and any(STEP_ORDER.index(k) >= STEP_ORDER.index(cur) for k in item["steps"] if k in STEP_ORDER):
        item.pop("current")  # the record has moved past the hand-set step
    item.setdefault("official", b.get("title"))
    if item.get("draft") and not item.get("whatFromCRS"):
        sums = (api(f"{base}/summaries") or {}).get("summaries", [])
        if sums:
            latest = sorted(sums, key=lambda s: s.get("updateDate", ""))[-1]
            item["what"] = sentences(strip_html(latest.get("text", "")))
            item["whatFromCRS"] = True


# ---------------------------------------------------------------- House votes
def house_roster() -> list[list[str]] | None:
    raw = get("https://clerk.house.gov/xml/lists/MemberData.xml")
    if not raw:
        return None
    out = []
    for m in ET.fromstring(raw).iter("member"):
        sd = (m.findtext("statedistrict") or "").strip()
        info = m.find("member-info")
        if info is None or not sd:
            continue
        name = info.findtext("official-name") or f'{info.findtext("firstname", "")} {info.findtext("lastname", "")}'
        party = (info.findtext("party") or "").strip()[:1]
        if not party:
            continue  # vacant seat
        out.append([" ".join(name.split()), party, sd[:2], str(int(sd[2:])) if sd[2:].isdigit() else sd[2:],
                    (info.findtext("bioguideID") or "").strip()])
    return out


def house_latest_roll(year: int, last_known: int | None) -> int | None:
    """Find the newest House roll number for the year.
    Roll numbers run 1, 2, 3 ... with no gaps, so a search on rollNNN.xml finds the last one.
    The Clerk index page gives a starting hint when it can be read."""
    def exists(n: int) -> bool:
        # The Clerk site can answer a missing roll with an HTML page, not a 404.
        raw = get(f"https://clerk.house.gov/evs/{year}/roll{n:03d}.xml") if n >= 1 else None
        return bool(raw) and b"<rollcall-vote" in raw[:2000]
    hints = [last_known or 0]
    try:
        idx = get(f"https://clerk.house.gov/evs/{year}/index.asp")
        if idx:
            txt = idx.decode("utf-8", "ignore")
            nums = [int(x) for x in re.findall(r"(?:rollnumber=|roll|thru\s*)(\d{1,4})", txt, re.I)]
            if nums:
                hints.append(max(nums))
    except Exception as e:  # noqa: BLE001
        log(f"Clerk index not read: {e}")
    lo = next((h for h in sorted(set(hints), reverse=True) + [1] if h and exists(h)), None)
    if lo is None:
        return None
    step = 1  # gallop forward, then bisect
    hi = lo + step
    while exists(hi):
        lo, step = hi, step * 2
        hi = lo + step
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if exists(mid):
            lo = mid
        else:
            hi = mid
    return lo


HOUSE_CODE = {"Yea": "Y", "Aye": "Y", "Nay": "N", "No": "N", "Present": "P", "Not Voting": "NV"}


def parse_house_roll(raw: bytes, year: int, n: int) -> tuple[dict, list]:
    x = ET.fromstring(raw)
    md = x.find("vote-metadata")
    d = dt.datetime.strptime(md.findtext("action-date").strip(), "%d-%b-%Y").date()
    tot = md.find("vote-totals/totals-by-vote")
    vtype = (md.findtext("vote-type") or "").upper()
    q = " ".join((md.findtext("vote-question") or "").split())
    legis = " ".join((md.findtext("legis-num") or "").split())
    vote = {
        "ch": "House", "num": f"Roll Call {n}", "date": d.isoformat(),
        "time": " ".join((md.findtext("action-time") or "").split()).lstrip("0").replace("AM", "a.m.").replace("PM", "p.m."),
        "q": f"{q}: {legis}" if legis and legis != "QUORUM" else q,
        "type": classify(q), "threshold": "Two-thirds (2/3)" if vtype.startswith("2/3") else "Simple majority (1/2)",
        "result": (md.findtext("vote-result") or "").strip(),
        "tally": [int(tot.findtext(t) or 0) for t in ("yea-total", "nay-total", "present-total", "not-voting-total")] if tot is not None else None,
        "legis": legis, "src": f"https://clerk.house.gov/evs/{year}/roll{n:03d}.xml",
    }
    mem = []
    for rv in x.iter("recorded-vote"):
        lg = rv.find("legislator")
        cast = (rv.findtext("vote") or "").strip()
        # A vote that names a person (the election of the Speaker) is recorded as "O" (other).
        mem.append([lg.get("unaccented-name") or (lg.text or "").strip(), lg.get("party", "?"), lg.get("state", ""),
                    HOUSE_CODE.get(cast, "O" if cast else "NV"), lg.get("name-id", "")])
    if vote["tally"] is None:  # no Yea/Nay totals in the file: count from the member list
        vote["tally"] = [sum(1 for r in mem if r[3] == c) for c in ("Y", "N", "P", "NV")]
        vote["special"] = True
    return vote, mem


def house_votes(mon: dt.date, meta: dict) -> tuple[dict, dict]:
    year = mon.year
    if meta.get("houseYear") != year:
        meta["houseYear"], meta["houseLastRoll"] = year, None
    latest = house_latest_roll(year, meta.get("houseLastRoll"))
    if latest is None:
        log("Could not find the latest House roll call.")
        return {}, {}
    meta["houseLastRoll"] = latest
    votes, members, end = {}, {}, mon + dt.timedelta(days=6)
    for n in range(latest, 0, -1):
        raw = get(f"https://clerk.house.gov/evs/{year}/roll{n:03d}.xml")
        if not raw or b"<rollcall-vote" not in raw[:2000]:
            continue
        try:
            v, m = parse_house_roll(raw, year, n)
        except Exception as e:  # noqa: BLE001
            log(f"House roll {n} could not be read: {e}")
            continue
        d = dt.date.fromisoformat(v["date"])
        if d < mon:
            break
        if d <= end:
            votes[f"h{year}-{n}"] = v
            members[f"h{year}-{n}"] = m
    return votes, members


# ---------------------------------------------------------------- Senate votes
SEN_CODE = {"Yea": "Y", "Nay": "N", "Present": "P", "Not Voting": "NV", "Guilty": "Y", "Not Guilty": "N"}


def parse_senate_vote(raw: bytes, cong: int, sess: int, n: int) -> tuple[dict, list]:
    x = ET.fromstring(raw)
    when = dt.datetime.strptime(" ".join(x.findtext("vote_date").split()), "%B %d, %Y, %I:%M %p")
    c = x.find("count")
    doc = " ".join((x.findtext("document/document_name") or "").split())
    q = " ".join((x.findtext("question") or "").split())
    vote = {
        "ch": "Senate", "num": f"Roll Call {n}", "date": when.date().isoformat(),
        "time": when.strftime("%-I:%M %p").replace("AM", "a.m.").replace("PM", "p.m."),
        "q": " ".join((x.findtext("vote_title") or f"{q}: {doc}").split()),
        "type": classify(q), "threshold": {"1/2": "Simple majority (1/2)", "3/5": "Three-fifths (3/5)",
                                           "2/3": "Two-thirds (2/3)"}.get((x.findtext("majority_requirement") or "").strip(),
                                                                         x.findtext("majority_requirement") or ""),
        "result": " ".join((x.findtext("vote_result") or "").split()),
        "tally": [int((c.findtext(t) or "0").strip() or 0) for t in ("yeas", "nays", "present", "absent")],
        "legis": doc, "docType": (x.findtext("document/document_type") or "").strip(),
        "docTitle": " ".join((x.findtext("vote_document_text") or "").split()),
        "src": f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{cong}{sess}/vote_{cong}_{sess}_{n:05d}.xml",
    }
    mem = [[m.findtext("last_name"), m.findtext("party"), m.findtext("state"),
            SEN_CODE.get((m.findtext("vote_cast") or "").strip(), "NV"), m.findtext("lis_member_id") or ""]
           for m in x.iter("member")]
    return vote, mem


def senate_votes(mon: dt.date) -> tuple[dict, dict]:
    cong, sess = congress_session(mon.year)
    raw = get(f"https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{cong}_{sess}.xml")
    if not raw:
        log("Senate vote list not available.")
        return {}, {}
    root = ET.fromstring(raw)
    year = int(root.findtext("congress_year") or mon.year)
    votes, members, end = {}, {}, mon + dt.timedelta(days=6)
    for v in root.iter("vote"):
        d = dt.datetime.strptime(f'{v.findtext("vote_date").strip()}-{year}', "%d-%b-%Y").date()
        if not (mon <= d <= end):
            continue
        n = int(v.findtext("vote_number"))
        r = get(f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{cong}{sess}/vote_{cong}_{sess}_{n:05d}.xml")
        if not r:
            log(f"Senate vote {n} XML not available yet.")
            continue
        vote, mem = parse_senate_vote(r, cong, sess, n)
        votes[f"s{cong}{sess}-{n}"] = vote
        members[f"s{cong}{sess}-{n}"] = mem
    return votes, members


# ---------------------------------------------------------------- linking votes to items
def classify(q: str) -> str:
    l = q.lower()
    for k, v in [("cloture", "Cloture"), ("nomination", "Confirmation"), ("recommit", "Motion to recommit"), ("table", "Motion to table"),
                 ("suspend", "Suspension"), ("concur", "Concur in amendment"), ("confirmation", "Confirmation"),
                 ("ordering the previous question", "Previous question"), ("amendment", "Amendment"),
                 ("passage", "Passage"), ("agreeing to the resolution", "Adopt resolution"), ("journal", "Journal"),
                 ("quorum", "Quorum")]:
        if k in l:
            return v
    return q or "Vote"


FINAL = ("Passage", "Suspension", "Concur in amendment", "Confirmation", "Adopt resolution")


def item_key(i: dict) -> str | None:
    return i["num"].replace(" ", "").upper() if i.get("nom") else bill_key(i["num"])


def link_votes(items: list[dict], votes: dict, mon: dt.date) -> None:
    by = {}
    for i in items:
        k = item_key(i)
        if k:
            by.setdefault(k, []).append(i)
    for vk, v in sorted(votes.items(), key=lambda kv: (kv[1]["date"], kv[1]["time"])):
        d = dt.date.fromisoformat(v["date"])
        if not (mon <= d <= mon + dt.timedelta(days=6)):
            continue
        legis = v.get("legis", "")
        k = legis.replace(" ", "").upper() if v.get("docType") == "PN" else bill_key(legis)
        targets = [i for i in by.get(k, []) if i["ch"] == v["ch"]] if k else []
        if not targets and v["ch"] == "Senate" and k and v["type"] in FINAL + ("Cloture",):
            new = {"id": re.sub(r"[^a-z0-9-]", "", k.lower()), "ch": "Senate", "num": legis, "nom": v.get("docType") == "PN",
                   "day": DAYS[d.weekday()], "proc": "Nomination" if v.get("docType") == "PN" else "Passage",
                   "title": v.get("docTitle") or v["q"], "plain": v["q"], "draft": True,
                   "what": ["Plain-language summary not written yet. See the official record."], "steps": {}, "cbo": [],
                   "src": v["src"]}
            if not new["nom"]:
                enrich(new)
            items.append(new)
            by.setdefault(k, []).append(new)
            targets = [new]
        for i in targets:
            i.setdefault("votes", [])
            if vk not in i["votes"]:
                i["votes"].append(vk)
            v["item"] = i["id"]
            if i.get("day") in (None, "TBD", "Tue-Thu"):
                i["day"] = DAYS[d.weekday()]
            if v["type"] in FINAL:
                i["result"] = norm_result(v["result"], v["type"])
                i["tally"] = f'{v["tally"][0]}-{v["tally"][1]}, {v["ch"]} {v["num"]}'


def norm_result(r: str, typ: str) -> str:
    l = r.lower()
    if "confirmed" in l:
        return "Confirmed"
    if "rejected" in l or "failed" in l or "not agreed" in l or "not sustained" in l:
        return "Failed"
    if "agreed" in l:
        return "Agreed to"
    if "passed" in l:
        return "Passed"
    return r or "Recorded"


# ---------------------------------------------------------------- main
def new_week(mon: dt.date) -> dict:
    return {"houseNote": "", "senateNote": "",
            "houseSrc": "https://www.majorityleader.gov/schedule/weekly-schedule.htm",
            "senateSrc": "https://www.dailypress.senate.gov/", "items": []}


def main(argv: list[str]) -> int:
    mon = monday_of(argv[1] if len(argv) > 1 else None)
    data = json.loads(DATA.read_text())
    members = json.loads(MEMBERS.read_text())
    meta = data.setdefault("meta", {})
    if not API_KEY:
        log("CONGRESS_API_KEY not set: bill details will not be refreshed.")
    wk = data["weeks"].setdefault(mon.isoformat(), new_week(mon))
    wk["scheduleSrc"] = f"https://docs.house.gov/billsthisweek/{mon:%Y%m%d}/{mon:%Y%m%d}.xml"
    items = wk["items"]
    have = {bill_key(i["num"]) or i["id"] for i in items if i["ch"] == "House"}
    cong, _ = congress_session(mon.year)
    new_items: list[dict] = []

    for f in house_schedule(mon):
        k = bill_key(f["num"])
        if not k or k in have:
            continue
        sa = "senate amendment" in (f["num"] + " " + f["title"]).lower()
        p = parse_bill(f["num"])
        disp = f"{p[3]} {p[1]}" + (" (Senate amendment)" if sa else "")
        item = {"id": k + ("-sa" if sa else ""), "ch": "House", "num": disp, "day": "TBD", "proc": f["proc"],
                "title": f["title"] or disp, "plain": f["title"] or disp, "draft": True, "congress": cong,
                "what": ["Plain-language summary not written yet. Read the full text link."], "steps": {}, "cbo": []}
        if sa:
            item["motion"] = "Motion to concur in the Senate amendment"
        enrich(item)
        items.append(item)
        new_items.append(item)
        have.add(k)
        log(f"Added House item {disp}.")

    for i in items:
        if not i.get("nom") and i not in new_items:
            try:
                enrich(i)
            except Exception as e:  # noqa: BLE001
                log(f"Refresh failed for {i['num']}: {e}")

    for fn in (lambda: house_votes(mon, meta), lambda: senate_votes(mon)):
        try:
            v, m = fn()
        except Exception as e:  # noqa: BLE001
            log(f"Vote fetch failed: {e}")
            continue
        bad = [k for k, vote in v.items()
               if [sum(1 for r in m[k] if r[3] == c) for c in ("Y", "N", "P", "NV")] != vote["tally"]]
        for k in bad:
            log(f"{v[k]['ch']} {v[k]['num']}: member list does not match the official total. Not published.")
            v.pop(k)
            m.pop(k)
        data["votes"].update(v)
        members.update(m)

    link_votes(items, data["votes"], mon)

    try:
        hr = house_roster()
        if hr:
            data.setdefault("rosters", {})["house"] = hr
    except Exception as e:  # noqa: BLE001
        log(f"House roster failed: {e}")
    sen = [k for k, v in data["votes"].items() if v["ch"] == "Senate" and k in members]
    if sen:
        latest = max(sen, key=lambda k: (data["votes"][k]["date"], data["votes"][k]["num"]))
        data.setdefault("rosters", {})["senate"] = [[r[0], r[1], r[2]] for r in members[latest]]

    # keep this week and last week; keep votes those weeks reference
    keep = sorted(data["weeks"])[-2:]
    data["weeks"] = {k: data["weeks"][k] for k in keep}
    week_start = dt.date.fromisoformat(keep[0])
    used = {vk for w in data["weeks"].values() for i in w["items"] for vk in i.get("votes", []) + i.get("prior", [])}
    data["votes"] = {k: v for k, v in data["votes"].items()
                     if k in used or dt.date.fromisoformat(v["date"]) >= week_start}
    members = {k: v for k, v in members.items() if k in data["votes"]}
    data["reasons"] = {k: v for k, v in data.get("reasons", {}).items() if k.split("|")[0] in data["votes"]}

    now = dt.datetime.now(ET_TZ)
    data["asOf"] = now.isoformat(timespec="minutes")
    data["asOfLabel"] = now.strftime("%a %b %-d, %Y, %-I:%M %p ET").replace("AM", "a.m.").replace("PM", "p.m.")
    c, s = congress_session(now.year)
    data["congress"] = f"{c}th Congress, {'1st' if s == 1 else '2nd'} Session"
    data["log"] = LOG[-20:]

    DATA.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    MEMBERS.write_text(json.dumps(members, separators=(",", ":")) + "\n")
    print(f"Week {mon}: {len(items)} items, {len(data['votes'])} votes on file, {len(LOG)} notes.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
