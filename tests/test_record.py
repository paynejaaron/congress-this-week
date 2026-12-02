"""Offline tests for scripts/update_record.py."""
import json
import pathlib
import shutil
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"
sys.path.insert(0, str(ROOT / "scripts"))
import update_record as R  # noqa: E402
import update_week as U  # noqa: E402

H = (FIX / "house_roll_401.xml").read_text()
S = (FIX / "senate_vote_290.xml").read_text()


def house_xml(n, date, legis="H R 5000"):
    return H.replace("<rollcall-num>401</rollcall-num>", f"<rollcall-num>{n}</rollcall-num>").replace(
        "7-Dec-2026", date).replace("H R 5000", legis).encode()


def senate_xml(n, cong, sess):
    return S.replace("<vote_number>290</vote_number>", f"<vote_number>{n}</vote_number>").encode()


SEN_MENU = """<?xml version="1.0"?><vote_summary><congress>119</congress><session>{s}</session><congress_year>{y}</congress_year><votes>
{v}</votes></vote_summary>"""

API = {
    "member/A000001/sponsored-legislation": {"sponsoredLegislation": [
        {"congress": 119, "type": "HR", "number": "5000", "title": "Example Parks Act", "introducedDate": "2026-03-02",
         "latestAction": {"actionDate": "2026-12-07", "text": "Passed House."}, "policyArea": {"name": "Public Lands"}},
        {"congress": 119, "amendmentNumber": "12", "type": None, "number": None},
        {"congress": 118, "type": "HR", "number": "77", "title": "Old Bill", "introducedDate": "2023-01-01"}]},
    "member/A000001/cosponsored-legislation": {"cosponsoredLegislation": [
        {"congress": 119, "type": "S", "number": "9", "title": "Senate Thing", "introducedDate": "2025-02-01"}]},
    "law/119": {"bills": [
        {"congress": 119, "type": "HR", "number": "10", "title": "First Law", "latestAction": {"actionDate": "2025-02-01"},
         "laws": [{"number": "119-2", "type": "Public Law"}], "originChamber": "House"},
        {"congress": 119, "type": "S", "number": "5", "title": "Second Law", "latestAction": {"actionDate": "2025-03-01"},
         "laws": [{"number": "119-10", "type": "Public Law"}], "originChamber": "Senate"}]},
}


def fake_get_factory(house_last=3, senate_votes=(1, 2)):
    def g(url, retries=2):
        import re
        if url.endswith("MemberData.xml"):
            return (FIX / "member_data.xml").read_bytes()
        if url.endswith("senators_cfm.xml"):
            return (FIX / "senators_cfm.xml").read_bytes()
        if url.endswith("index.asp"):
            return None
        m = re.search(r"evs/(\d{4})/roll(\d+)\.xml", url)
        if m:
            y, n = int(m.group(1)), int(m.group(2))
            if y == 2026 and 1 <= n <= house_last:
                return house_xml(n, f"{n}-Dec-2026")
            if y == 2025 and 1 <= n <= 2:
                return house_xml(n, f"{n}-Mar-2025")
            return b"<html>not found</html>"
        m = re.search(r"vote_menu_(\d+)_(\d)\.xml", url)
        if m:
            s = int(m.group(2))
            y = 2025 if s == 1 else 2026
            v = "".join(f"<vote><vote_number>{n:05d}</vote_number><vote_date>0{n}-Dec</vote_date></vote>" for n in senate_votes)
            return SEN_MENU.format(s=s, y=y, v=v).encode()
        m = re.search(r"vote_(\d+)_(\d)_(\d+)\.xml", url)
        if m:
            n = int(m.group(3))
            return senate_xml(n, 119, int(m.group(2))) if n in senate_votes else None
        return None
    return g


class RecordTests(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        R.REC = self.tmp / "record"
        U.API_KEY = "TEST"
        U.api = lambda path, **p: API.get(path) if p.get("offset", 0) == 0 else None
        U.get = fake_get_factory()
        U.LOG.clear()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_add_roll_alignment(self):
        st = {"rolls": [], "codes": {}}
        base = {"n": 1, "date": "d", "time": "t", "q": "q", "legis": "l", "type": "x", "thr": "1/2", "result": "r", "tally": [1, 1, 0, 0]}
        R.add_roll(st, base, [["A", "D", "NC", "Y", "A1"], ["B", "R", "TX", "N", "B2"]], lambda r: r[4])
        R.add_roll(st, {**base, "n": 2}, [["A", "D", "NC", "NV", "A1"], ["C", "R", "FL", "Y", "C3"]], lambda r: r[4])
        self.assertEqual(st["codes"], {"A1": "YV", "B2": "N-", "C3": "-Y"})

    def test_speaker_style_roll(self):
        xml = H.replace("<vote-totals><totals-by-vote><total-stub>Totals</total-stub><yea-total>2</yea-total><nay-total>1</nay-total><present-total>0</present-total><not-voting-total>0</not-voting-total></totals-by-vote></vote-totals>", "")
        xml = xml.replace("<vote>Yea</vote>", "<vote>Jeffries</vote>").replace("<vote>Aye</vote>", "<vote>Johnson (LA)</vote>")
        v, m = U.parse_house_roll(xml.encode(), 2025, 2)
        self.assertTrue(v["special"])
        self.assertEqual([r[3] for r in m], ["O", "O", "N"])
        self.assertEqual(v["tally"], [0, 1, 0, 0])
        st = {"rolls": [], "codes": {}}
        R.add_roll(st, {**v, "n": 2, "thr": ""}, m, lambda r: r[4])
        self.assertEqual(st["codes"]["A000001"], "O")

    def test_accent_fold(self):
        self.assertEqual(R.fold("Luj\u00e1n"), "lujan")

    def test_bill_row_filters(self):
        rows = [R.bill_row(b, 119) for b in API["member/A000001/sponsored-legislation"]["sponsoredLegislation"]]
        self.assertEqual([r and r["n"] for r in rows], ["5000", None, None])

    def test_full_build_and_incremental(self):
        R.main(["x", "--today", "2026-12-08", "--budget-minutes", "5"])
        rec = R.REC
        mem = json.loads((rec / "members.json").read_text())["members"]
        house = [m for m in mem if m["chamber"] == "House"]
        senate = [m for m in mem if m["chamber"] == "Senate"]
        self.assertEqual([m["id"] for m in house], ["A000001", "B000002"])  # NC before TX; vacant skipped
        self.assertEqual({m["last"]: m["id"] for m in senate}["Alsobrooks"], "A000382")  # bioguide from contact list
        self.assertTrue(any(m["id"].startswith("LIS-") for m in senate))  # Collins not in contact fixture
        hv = json.loads((rec / "votes-house-2026.json").read_text())
        self.assertEqual([r["n"] for r in hv["rolls"]], [1, 2, 3])
        self.assertEqual(hv["codes"]["A000001"], "YYY")
        self.assertEqual(hv["codes"]["C000003"], "NNN")
        self.assertEqual(len(json.loads((rec / "votes-house-2025.json").read_text())["rolls"]), 2)
        sv = json.loads((rec / "votes-senate-2026.json").read_text())
        self.assertEqual(len(sv["rolls"]), 2)
        self.assertEqual(sv["codes"]["A000382"], "NN")  # re-keyed from LIS id to bioguide
        laws = json.loads((rec / "laws.json").read_text())["items"]
        self.assertEqual([l["law"] for l in laws], ["119-10", "119-2"])  # numeric order, newest first
        m = json.loads((rec / "m" / "A000001.json").read_text())
        self.assertEqual([b["n"] for b in m["sponsored"]], ["5000"])
        self.assertEqual([b["n"] for b in m["cosponsored"]], ["9"])
        # incremental: one more House roll and one more Senate vote
        U.get = fake_get_factory(house_last=4, senate_votes=(1, 2, 3))
        R.main(["x", "--today", "2026-12-09", "--budget-minutes", "0"])
        hv = json.loads((rec / "votes-house-2026.json").read_text())
        self.assertEqual([r["n"] for r in hv["rolls"]], [1, 2, 3, 4])
        self.assertEqual(hv["codes"]["A000001"], "YYYY")
        sv = json.loads((rec / "votes-senate-2026.json").read_text())
        self.assertEqual(len(sv["rolls"]), 3)
        self.assertEqual(sv["codes"]["A000382"], "NNN")

    def test_bad_total_stops(self):
        bad = house_xml(2, "2-Dec-2026").replace(b"<yea-total>2</yea-total>", b"<yea-total>9</yea-total>")
        g0 = fake_get_factory()
        U.get = lambda url, retries=2: bad if url.endswith("2026/roll002.xml") else g0(url)
        R.main(["x", "--today", "2026-12-08", "--budget-minutes", "0"])
        hv = json.loads((R.REC / "votes-house-2026.json").read_text())
        self.assertEqual([r["n"] for r in hv["rolls"]], [1])
        self.assertTrue(any("does not match" in l for l in U.LOG))


if __name__ == "__main__":
    unittest.main()
