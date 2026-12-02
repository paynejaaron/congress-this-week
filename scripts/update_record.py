#!/usr/bin/env python3
"""
update_record.py - Build the record for the whole current Congress.

Writes, under data/record/:
  members.json             every current member: id, name, party, state, district, chamber
  m/<bioguideId>.json      one member: sponsored and cosponsored legislation (this Congress)
  votes-house-<year>.json  every House roll call of the year, plus each member's votes
  votes-senate-<year>.json every Senate roll call of the year, plus each member's votes
  laws.json                every bill that became law in this Congress
  meta.json                progress (last roll fetched, member refresh dates)

Sources (official):
  House roster        https://clerk.house.gov/xml/lists/MemberData.xml
  Senate roster       latest Senate roll call XML (names, party, state, LIS id)
                      + https://www.senate.gov/general/contact_information/senators_cfm.xml (bioguide IDs)
  House roll calls    https://clerk.house.gov/evs/<year>/rollNNN.xml
  Senate roll calls   https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_<c>_<s>.xml and vote XML
  Sponsored, cosponsored, laws   api.congress.gov (needs CONGRESS_API_KEY)

Member legislation is refreshed oldest-first within a time budget, so a full
pass spreads across runs and stays inside the API rate limit (5,000 an hour).

Usage:
  python3 scripts/update_record.py                     # default 15-minute budget for member refresh
  python3 scripts/update_record.py --budget-minutes 90 # first full build
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import time
import unicodedata
import xml.etree.ElementTree as ET

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import update_week as U  # noqa: E402  (shared fetch, parse, and calendar helpers)

ROOT = pathlib.Path(__file__).resolve().parent.parent
REC = ROOT / "data" / "record"
LOG = U.LOG
log = U.log

STATES = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado",
          "CT": "Connecticut", "DE": "Delaware", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho",
          "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
          "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
          "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
          "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina",
          "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania",
          "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas",
          "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia",
          "WI": "Wisconsin", "WY": "Wyoming", "DC": "District of Columbia", "PR": "Puerto Rico", "GU": "Guam",
          "VI": "U.S. Virgin Islands", "AS": "American Samoa", "AQ": "American Samoa", "MP": "Northern Mariana Islands"}
CODE = {"Y": "Y", "N": "N", "P": "P", "NV": "V", "O": "O"}
BILL_DISPLAY = {"HR": "H.R.", "S": "S.", "HRES": "H.Res.", "SRES": "S.Res.", "HJRES": "H.J.Res.", "SJRES": "S.J.Res.",
                "HCONRES": "H.Con.Res.", "SCONRES": "S.Con.Res."}
BILL_PATH = {"HR": "house-bill", "S": "senate-bill", "HRES": "house-resolution", "SRES": "senate-resolution",
             "HJRES": "house-joint-resolution", "SJRES": "senate-joint-resolution",
             "HCONRES": "house-concurrent-resolution", "SCONRES": "senate-concurrent-resolution"}


def load(path: pathlib.Path, default):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def save(path: pathlib.Path, obj, compact=True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) if compact else json.dumps(obj, ensure_ascii=False, indent=1)
    if not path.exists() or path.read_text() != text + "\n":
        path.write_text(text + "\n")


def fold(t: str) -> str:
    """Lowercase without accent marks, so "Luján" matches "Lujan"."""
    return "".join(c for c in unicodedata.normalize("NFKD", t or "") if not unicodedata.combining(c)).lower().strip()


def ordinal(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


# ------------------------------------------------------------------ rosters
def house_members() -> list[dict]:
    raw = U.get("https://clerk.house.gov/xml/lists/MemberData.xml")
    if not raw:
        return []
    out = []
    for m in ET.fromstring(raw).iter("member"):
        sd = (m.findtext("statedistrict") or "").strip()
        info = m.find("member-info")
        if info is None or not sd:
            continue
        bid = (info.findtext("bioguideID") or "").strip()
        party = (info.findtext("party") or "").strip()[:1]
        if not bid or not party:
            continue  # vacant seat
        first = " ".join((info.findtext("firstname") or "").split())
        last = " ".join((info.findtext("lastname") or "").split())
        name = " ".join((info.findtext("official-name") or f"{first} {last}").split())
        dist = sd[2:]
        out.append({"id": bid, "name": name, "first": first, "last": last or name.split()[-1], "party": party,
                    "state": sd[:2], "district": str(int(dist)) if dist.isdigit() else dist, "chamber": "House"})
    return out


def senate_members(latest_vote_xml: bytes | None) -> list[dict]:
    """Senate roster from the newest roll call (names, party, state, LIS id) plus bioguide IDs."""
    out = []
    if latest_vote_xml:
        for m in ET.fromstring(latest_vote_xml).iter("member"):
            out.append({"id": "", "lis": (m.findtext("lis_member_id") or "").strip(),
                        "first": (m.findtext("first_name") or "").strip(), "last": (m.findtext("last_name") or "").strip(),
                        "party": (m.findtext("party") or "").strip()[:1], "state": (m.findtext("state") or "").strip(),
                        "chamber": "Senate"})
    bio = {}
    raw = U.get("https://www.senate.gov/general/contact_information/senators_cfm.xml")
    if raw:
        try:
            for m in ET.fromstring(raw).iter("member"):
                last = (m.findtext("last_name") or "").strip()
                st = (m.findtext("state") or "").strip()
                b = (m.findtext("bioguide_id") or "").strip()
                if last and st and b:
                    bio[(fold(last), st)] = b
                    if not out:  # no vote file: build the roster from this list
                        out.append({"id": b, "lis": "", "first": (m.findtext("first_name") or "").strip(), "last": last,
                                    "party": (m.findtext("party") or "").strip()[:1], "state": st, "chamber": "Senate"})
        except ET.ParseError as e:
            log(f"Senate contact list not readable: {e}")
    for s in out:
        s["id"] = s["id"] or bio.get((fold(s["last"]), s["state"]), "")
        s["name"] = f'{s["first"]} {s["last"]}'.strip()
    missing = [s for s in out if not s["id"]]
    if missing and U.API_KEY:  # last resort: Congress.gov member list
        for m in api_pages("member/congress/{c}".format(c=U.congress_session(dt.date.today().year)[0]), "members",
                           currentMember="true"):
            nm = (m.get("name") or "")
            last = fold(nm.split(",")[0])
            st = next((k for k, v in STATES.items() if v == m.get("state")), m.get("state"))
            for s in missing:
                if not s["id"] and fold(s["last"]) == last and s["state"] == st:
                    s["id"] = m.get("bioguideId", "")
    for s in out:
        if not s["id"]:
            s["id"] = "LIS-" + s["lis"]  # still listed, without legislation data
            log(f"No bioguide ID for Senator {s['name']} ({s['state']}).")
    return out


# ------------------------------------------------------------------ Congress.gov helpers
def api_pages(path: str, key: str, max_pages: int = 20, stop=None, **params):
    offset = 0
    for _ in range(max_pages):
        page = U.api(path, limit=250, offset=offset, **params) or {}
        rows = page.get(key) or []
        for r in rows:
            yield r
        if len(rows) < 250 or (stop and stop(rows)):
            return
        offset += 250


def bill_row(b: dict, cong: int) -> dict | None:
    if str(b.get("congress")) != str(cong) or not b.get("number") or not b.get("type"):
        return None  # other Congress, or an amendment
    t = str(b["type"]).upper()
    la = b.get("latestAction") or {}
    return {"t": t, "n": str(b["number"]), "title": " ".join((b.get("title") or "").split()),
            "intro": (b.get("introducedDate") or "")[:10], "la": " ".join((la.get("text") or "").split())[:240],
            "lad": (la.get("actionDate") or "")[:10], "pa": (b.get("policyArea") or {}).get("name", "")}


def member_legislation(mid: str, cong: int) -> dict:
    out = {}
    for kind, key, maxp in (("sponsored", "sponsoredLegislation", 8), ("cosponsored", "cosponsoredLegislation", 12)):
        rows, seen_older = [], 0

        def stop(page):  # newest first: stop once a whole page is from older Congresses
            return all(str(r.get("congress")) != str(cong) for r in page)
        total = 0
        for r in api_pages(f"member/{mid}/{kind}-legislation", key, max_pages=maxp, stop=stop):
            total += 1
            row = bill_row(r, cong)
            if row:
                rows.append(row)
        rows.sort(key=lambda r: (r["intro"], r["n"]), reverse=True)
        out[kind] = rows
    return out


def laws(cong: int) -> list[dict]:
    out = []
    for b in api_pages(f"law/{cong}", "bills"):
        for lw in b.get("laws") or []:
            t = str(b.get("type", "")).upper()
            la = b.get("latestAction") or {}
            out.append({"law": lw.get("number", ""), "kind": lw.get("type", "Public Law"), "t": t, "n": str(b.get("number", "")),
                        "title": " ".join((b.get("title") or "").split()), "date": (la.get("actionDate") or "")[:10],
                        "origin": b.get("originChamber", "")})
    def lawnum(x):
        m = re.search(r"(\d+)\D+(\d+)", x["law"])
        return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    out.sort(key=lawnum, reverse=True)
    return out


# ------------------------------------------------------------------ roll calls
def add_roll(store: dict, vote: dict, members: list, key_of) -> None:
    """Append one roll call to a session store, keeping one vote character per member per roll."""
    idx = len(store["rolls"])
    store["rolls"].append({k: vote[k] for k in ("n", "date", "time", "q", "legis", "type", "thr", "result", "tally")})
    codes = store["codes"]
    seen = set()
    for m in members:
        k = key_of(m)
        if not k:
            continue
        seen.add(k)
        s = codes.get(k, "")
        codes[k] = s.ljust(idx, "-") + CODE.get(m[3], "V")
    for k, s in codes.items():
        if k not in seen:
            codes[k] = s.ljust(idx + 1, "-")


def house_session(year: int, meta: dict, cong: int, sess: int) -> int:
    path = REC / f"votes-house-{year}.json"
    store = load(path, {"chamber": "House", "year": year, "congress": cong, "session": sess, "rolls": [], "codes": {}})
    have = store["rolls"][-1]["n"] if store["rolls"] else 0
    latest = U.house_latest_roll(year, meta.get(f"house{year}") or have or None)
    if latest is None:
        return 0
    added = 0
    for n in range(have + 1, latest + 1):
        raw = U.get(f"https://clerk.house.gov/evs/{year}/roll{n:03d}.xml")
        if not raw or b"<rollcall-vote" not in raw[:2000]:
            log(f"House {year} roll {n} missing; stopping at {n - 1}.")
            break
        v, m = U.parse_house_roll(raw, year, n)
        if [sum(1 for r in m if r[3] == c) for c in ("Y", "N", "P", "NV")] != v["tally"]:
            log(f"House {year} roll {n}: member list does not match the total. Stopping here; will retry next run.")
            break
        v.update({"n": n, "thr": v["threshold"]})
        if v.get("special"):
            v["result"] = v["result"] or "Recorded"
        add_roll(store, v, m, lambda r: r[4])
        added += 1
    meta[f"house{year}"] = store["rolls"][-1]["n"] if store["rolls"] else 0
    save(path, store)
    return added


def senate_session(year: int, cong: int, sess: int, lis_to_id: dict) -> tuple[int, bytes | None]:
    path = REC / f"votes-senate-{year}.json"
    store = load(path, {"chamber": "Senate", "year": year, "congress": cong, "session": sess, "rolls": [], "codes": {}})
    menu = U.get(f"https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{cong}_{sess}.xml")
    if not menu:
        return 0, None
    nums = sorted(int(v.findtext("vote_number")) for v in ET.fromstring(menu).iter("vote"))
    have = store["rolls"][-1]["n"] if store["rolls"] else 0
    added, last_raw = 0, None
    for n in [x for x in nums if x > have]:
        raw = U.get(f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{cong}{sess}/vote_{cong}_{sess}_{n:05d}.xml")
        if not raw:
            log(f"Senate {year} vote {n} not posted yet; stopping at {n - 1}.")
            break
        v, m = U.parse_senate_vote(raw, cong, sess, n)
        if [sum(1 for r in m if r[3] == c) for c in ("Y", "N", "P", "NV")] != v["tally"]:
            log(f"Senate {year} vote {n}: member list does not match the total. Stopping here; will retry next run.")
            break
        v.update({"n": n, "thr": v["threshold"]})
        add_roll(store, v, m, lambda r: lis_to_id.get(r[4]) or ("LIS-" + r[4] if r[4] else ""))
        added += 1
        last_raw = raw
    save(path, store)
    if last_raw is None and nums:
        last_raw = U.get(f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{cong}{sess}/vote_{cong}_{sess}_{nums[-1]:05d}.xml")
    return added, last_raw


def rekey_senate(year: int, lis_to_id: dict) -> None:
    """Replace LIS-only keys once a bioguide ID becomes known."""
    path = REC / f"votes-senate-{year}.json"
    store = load(path, None)
    if not store:
        return
    changed = False
    for lis, bid in lis_to_id.items():
        k = "LIS-" + lis
        if k in store["codes"] and bid and not bid.startswith("LIS-"):
            store["codes"][bid] = store["codes"].pop(k)
            changed = True
    if changed:
        save(path, store)


# ------------------------------------------------------------------ main
def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--budget-minutes", type=float, default=15)
    ap.add_argument("--today", default=None, help="for tests: YYYY-MM-DD")
    a = ap.parse_args(argv[1:])
    t0 = time.monotonic()
    today = dt.date.fromisoformat(a.today) if a.today else dt.datetime.now(U.ET_TZ).date()
    cong, sess = U.congress_session(today.year)
    first_year = 1789 + 2 * (cong - 1)  # first year of this Congress
    years = [y for y in (first_year, first_year + 1) if y <= today.year]
    meta = load(REC / "meta.json", {})
    meta["congress"] = cong

    # 1. Senate votes first: the newest Senate roll call gives the Senate roster.
    prev = load(REC / "members.json", {}).get("members", [])
    lis_to_id = {m["lis"]: m["id"] for m in prev if m.get("lis")}
    latest_senate = None
    counts = {}
    for y in years:
        s = 1 if y == first_year else 2
        try:
            n, raw = senate_session(y, cong, s, lis_to_id)
            counts[f"senate{y}"] = n
            latest_senate = raw or latest_senate
        except Exception as e:  # noqa: BLE001
            log(f"Senate {y} roll calls failed: {e}")

    # 2. Rosters
    try:
        house = house_members()
    except Exception as e:  # noqa: BLE001
        log(f"House roster failed: {e}")
        house = []
    try:
        senate = senate_members(latest_senate)
    except Exception as e:  # noqa: BLE001
        log(f"Senate roster failed: {e}")
        senate = []
    if not house:
        house = [m for m in prev if m["chamber"] == "House"]
    if not senate:
        senate = [m for m in prev if m["chamber"] == "Senate"]
    for m in senate:
        if m.get("lis"):
            lis_to_id[m["lis"]] = m["id"]
    for y in years:
        rekey_senate(y, lis_to_id)
    members = sorted(house + senate, key=lambda m: (m["chamber"], STATES.get(m["state"], m["state"]), m["last"].lower(), m["first"].lower()))
    for m in members:
        m["stateName"] = STATES.get(m["state"], m["state"])
    save(REC / "members.json", {"congress": cong, "label": f"{ordinal(cong)} Congress", "members": members}, compact=False)

    # 3. House votes
    for y in years:
        s = 1 if y == first_year else 2
        try:
            counts[f"house{y}"] = house_session(y, meta, cong, s)
        except Exception as e:  # noqa: BLE001
            log(f"House {y} roll calls failed: {e}")

    # 4. Laws and member legislation (Congress.gov API)
    if not U.API_KEY:
        log("CONGRESS_API_KEY not set: laws and sponsored/cosponsored lists not refreshed.")
    else:
        try:
            lw = laws(cong)
            if lw:
                save(REC / "laws.json", {"congress": cong, "label": f"{ordinal(cong)} Congress", "items": lw}, compact=False)
            counts["laws"] = len(lw)
        except Exception as e:  # noqa: BLE001
            log(f"Laws failed: {e}")
        refreshed = meta.setdefault("refreshed", {})
        queue = sorted((m for m in members if not m["id"].startswith("LIS-")), key=lambda m: refreshed.get(m["id"], ""))
        done = 0
        for m in queue:
            if time.monotonic() - t0 > a.budget_minutes * 60:
                break
            try:
                leg = member_legislation(m["id"], cong)
            except Exception as e:  # noqa: BLE001
                log(f"Legislation for {m['name']} failed: {e}")
                continue
            save(REC / "m" / f"{m['id']}.json", {"id": m["id"], "updated": today.isoformat(), **leg})
            refreshed[m["id"]] = dt.datetime.now(U.ET_TZ).isoformat(timespec="minutes")
            done += 1
        counts["membersRefreshed"] = done
        counts["membersWithData"] = sum(1 for m in members if (REC / "m" / f"{m['id']}.json").exists())
    meta["lastRun"] = dt.datetime.now(U.ET_TZ).isoformat(timespec="minutes")
    meta["lastCounts"] = counts
    meta["log"] = LOG[-30:]
    save(REC / "meta.json", meta, compact=False)
    print("Record:", json.dumps(counts))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
