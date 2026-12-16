"""Offline tests for scripts/update_week.py. Network calls are replaced with fixtures."""
import datetime as dt
import json
import pathlib
import shutil
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"
sys.path.insert(0, str(ROOT / "scripts"))
import update_week as U  # noqa: E402

URLS = {
    "https://docs.house.gov/billsthisweek/20261207/20261207.xml": "house_sched_20261207.xml",
    "https://clerk.house.gov/evs/2026/roll401.xml": "house_roll_401.xml",
    "https://clerk.house.gov/evs/2026/roll400.xml": "house_roll_400.xml",
    "https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml": "senate_menu.xml",
    "https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00290.xml": "senate_vote_290.xml",
    "https://clerk.house.gov/xml/lists/MemberData.xml": "member_data.xml",
}
API = {
    "bill/119/hr/5000": {"bill": {"title": "To designate example parks.", "introducedDate": "2026-03-02",
                                  "sponsors": [{"firstName": "Ann", "lastName": "Lee", "party": "D", "state": "CA", "district": 7}],
                                  "cboCostEstimates": [{"title": "CBO estimate", "pubDate": "2026-05-01T00:00:00Z", "url": "https://www.cbo.gov/publication/1"}]}},
    "bill/119/hr/5000/cosponsors": {"cosponsors": [{"party": "D"}, {"party": "R"}, {"party": "R", "sponsorshipWithdrawnDate": "2026-04-01"}]},
    "bill/119/hr/5000/actions": {"actions": [
        {"actionDate": "2026-03-02", "text": "Referred to the House Committee on Natural Resources."},
        {"actionDate": "2026-06-10", "text": "Reported (Amended) by the Committee on Natural Resources. H. Rept. 119-900."},
        {"actionDate": "2026-12-07", "text": "Passed/agreed to in House: On motion to suspend the rules and pass the bill, as amended Agreed to by the Yeas and Nays: (2/3 required): 2 - 1 (Roll no. 401)."}]},
    "bill/119/hr/5000/summaries": {"summaries": [{"updateDate": "2026-04-01", "text": "<p>This bill designates three example parks in California. It also requires a report within 180 days of enactment.</p>"}]},
}


def fake_get(url, retries=2):
    if url in URLS:
        return (FIX / URLS[url]).read_bytes()
    if url == "https://clerk.house.gov/evs/2026/index.asp":
        return b'<a href="https://clerk.house.gov/cgi-bin/vote.asp?year=2026&rollnumber=401">401</a>'
    return None


def fake_api(path, **params):
    return API.get(path)


class Parsers(unittest.TestCase):
    def test_parse_bill(self):
        self.assertEqual(U.bill_key("H.R. 2332"), "hr2332")
        self.assertEqual(U.bill_key("H R 2332"), "hr2332")
        self.assertEqual(U.bill_key("H RES 1665"), "hres1665")
        self.assertEqual(U.bill_key("H CON RES 14"), "hconres14")
        self.assertEqual(U.bill_key("S. 3296"), "s3296")
        self.assertEqual(U.bill_key("Senate Amendment to H.R. 1520"), "hr1520")
        self.assertEqual(U.bill_key("H.R. 4624 (Senate amendment)"), "hr4624")
        self.assertEqual(U.bill_key("S.J.Res. 9"), "sjres9")
        self.assertIsNone(U.bill_key("PN1272-13"))

    def test_congress_session(self):
        self.assertEqual(U.congress_session(2026), (119, 2))
        self.assertEqual(U.congress_session(2027), (120, 1))

    def test_house_schedule_skips_removed(self):
        U.get = fake_get
        items = U.house_schedule(dt.date(2026, 12, 7))
        self.assertEqual([i["num"] for i in items], ["H.R. 5000", "Senate Amendment to H.R. 4624", "H.R. 6001"])
        self.assertEqual([i["proc"] for i in items], ["Suspension", "Suspension", "Rule"])

    def test_house_roll(self):
        v, m = U.parse_house_roll((FIX / "house_roll_401.xml").read_bytes(), 2026, 401)
        self.assertEqual(v["tally"], [2, 1, 0, 0])
        self.assertEqual(v["threshold"], "Two-thirds (2/3)")
        self.assertEqual(v["type"], "Suspension")
        self.assertEqual([r[3] for r in m], ["Y", "Y", "N"])  # Aye/No mapped
        self.assertEqual(m[0][4], "A000001")

    def test_senate_vote(self):
        v, m = U.parse_senate_vote((FIX / "senate_vote_290.xml").read_bytes(), 119, 2, 290)
        self.assertEqual(v["date"], "2026-12-08")
        self.assertEqual(v["time"], "5:31 p.m.")
        self.assertEqual(v["type"], "Confirmation")
        self.assertEqual(v["tally"], [2, 1, 0, 0])
        self.assertEqual(U.norm_result(v["result"], v["type"]), "Confirmed")

    def test_steps(self):
        s = U.steps_from_actions(API["bill/119/hr/5000/actions"]["actions"], "2026-03-02")
        self.assertEqual(s, {"Introduced": "2026-03-02", "Committee": "2026-03-02", "Reported": "2026-06-10",
                             "Floor vote (first chamber)": "2026-12-07"})

    def test_latest_roll_search(self):
        last = 314
        def g(url, retries=2):
            if url.endswith("index.asp"):
                return b"Roll Calls 300 Thru 310 Roll Calls 200 Thru 299"
            m = __import__("re").search(r"roll(\d+)\.xml", url)
            if not m:
                return None
            return b"<rollcall-vote>" if 1 <= int(m.group(1)) <= last else b"<html>Page not found</html>"
        U.get = g
        self.assertEqual(U.house_latest_roll(2026, None), 314)
        self.assertEqual(U.house_latest_roll(2026, 120), 314)
        U.get = lambda url, retries=2: None if url.endswith("index.asp") else g(url)
        self.assertEqual(U.house_latest_roll(2026, None), 314)
        last = 0
        self.assertIsNone(U.house_latest_roll(2027, None))

    def test_classify(self):
        self.assertEqual(U.classify("On the Cloture Motion"), "Cloture")
        self.assertEqual(U.classify("On Motion to Recommit"), "Motion to recommit")
        self.assertEqual(U.classify("On Passage"), "Passage")
        self.assertEqual(U.classify("On Motion to Concur in the Senate Amendment"), "Concur in amendment")


class EndToEnd(unittest.TestCase):
    def test_new_week(self):
        tmp = pathlib.Path(tempfile.mkdtemp())
        shutil.copy(FIX / "data_base.json", tmp / "data.json")  # fixed sample, not the live file
        shutil.copy(FIX / "members_base.json", tmp / "members.json")
        U.DATA, U.MEMBERS, U.get, U.api, U.API_KEY = tmp / "data.json", tmp / "members.json", fake_get, fake_api, "TEST"
        U.main(["x", "2026-12-07"])
        d = json.loads((tmp / "data.json").read_text())
        m = json.loads((tmp / "members.json").read_text())
        self.assertEqual(sorted(d["weeks"]), ["2026-11-30", "2026-12-07"])
        items = {i["id"]: i for i in d["weeks"]["2026-12-07"]["items"]}
        self.assertNotIn("s77", items)  # removed from schedule
        hr = items["hr5000"]
        self.assertEqual(hr["result"], "Passed")
        self.assertEqual(hr["day"], "Mon")
        self.assertEqual(hr["co"], {"D": 1, "R": 1, "I": 0})  # withdrawn cosponsor excluded
        self.assertEqual(hr["sp"], ["Ann Lee", "D", "CA-7"])
        self.assertTrue(hr["draft"] and hr["whatFromCRS"])
        self.assertEqual(hr["steps"]["Floor vote (first chamber)"], "2026-12-07")
        self.assertIn("hr4624-sa", items)
        self.assertEqual(items["hr4624-sa"]["motion"], "Motion to concur in the Senate amendment")
        nom = items["pn1272-13"]
        self.assertEqual((nom["ch"], nom["result"], nom["nom"]), ("Senate", "Confirmed", True))
        self.assertIn("h2026-401", d["votes"])
        self.assertNotIn("h2026-400", d["votes"])  # before the week
        self.assertIn("s1192-290", d["votes"])
        self.assertIn("s1192-270", d["votes"])  # still referenced by last week
        for k, v in d["votes"].items():
            self.assertEqual([sum(1 for r in m[k] if r[3] == c) for c in ("Y", "N", "P", "NV")], v["tally"], k)
        self.assertEqual(d["rosters"]["house"][0], ["Alma Adams", "D", "NC", "1", "A000001"])
        self.assertEqual(len(d["rosters"]["house"]), 2)  # vacant seat skipped
        self.assertEqual(d["meta"]["houseLastRoll"], 401)
        self.assertIn("reasons", d)

    def test_bad_tally_is_not_published(self):
        tmp = pathlib.Path(tempfile.mkdtemp())
        shutil.copy(FIX / "data_base.json", tmp / "data.json")  # fixed sample, not the live file
        shutil.copy(FIX / "members_base.json", tmp / "members.json")
        bad = (FIX / "house_roll_401.xml").read_text().replace("<yea-total>2</yea-total>", "<yea-total>3</yea-total>")

        def get2(url, retries=2):
            return bad.encode() if url.endswith("roll401.xml") else fake_get(url)
        U.DATA, U.MEMBERS, U.get, U.api, U.API_KEY = tmp / "data.json", tmp / "members.json", get2, fake_api, "TEST"
        U.LOG.clear()
        U.main(["x", "2026-12-07"])
        d = json.loads((tmp / "data.json").read_text())
        self.assertNotIn("h2026-401", d["votes"])
        self.assertTrue(any("does not match" in line for line in d["log"]))


if __name__ == "__main__":
    unittest.main()
