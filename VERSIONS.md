# Versions and last-known good

## Last-known good: **v2.2.3**

- If a change breaks the site, roll back to the last-known good version (see **How to roll back** below).
- Each app change records the last-known good version from before the change.
- A version becomes last-known good only after all checks pass:
  1. Offline tests pass.
  2. The workflow builds and deploys.
  3. The page is opened and checked.
- Data refreshes (commits by `congress-this-week-bot`) are not versions. Rollbacks keep the current data.
- Versions are identified by their commit ID in the table. Git tags are optional. You can add matching tags or releases on GitHub (**Releases → Draft a new release**) if you want them.

## Version log

Newest first.

| Version | Date (ET) | Commit | Change | Checks | Last-known good before this change | Status |
|---|---|---|---|---|---|---|
| v2.2.3 | 2026-12-28 17:55 | `3073c0a` | Fix: (1) a week with no posted floor items said "Nothing matches these filters."; it now says no items are posted yet and lists last week's items; (2) last week's item links showed "Item not found" after the week rolled; they now open with an "Earlier week" notice; (3) week range shows both years across New Year; (4) the top bar date shortens on narrow screens so the bar stays on one line (it wrapped at 320–390 px and 761 px). | 16 tests pass; deploy run 52399829693 passed. Headless Chromium on the built site: 98 page views (all sections, 32 item pages, 25 members with tabs) at 1280 and 375 px with no script errors, no undefined/NaN text, no sideways scroll; date set to Dec 22 and Dec 28; top bar one line at 320–1440 px. Live site in Chrome: empty-week message, last-week list (16), earlier-week item page, no console errors. Not checked on a real phone. | v2.2.2 | **Good (current)** |
| v2.2.2 | 2026-12-24 13:15 | `0a70ad2` | Fix: on member pages, the Cosponsored tab labeled each bill's date "Introduced", but Congress.gov gives the member's cosponsor date there (example: S. 5946 introduced Dec 11, 2026; Warnock cosponsored Dec 16). The tab now says "Cosponsored <date>"; the list note and About page explain the date. Data unchanged. | 16 tests pass; deploy run 51640845618 passed. Live site in Chrome: Warnock Cosponsored tab shows "Cosponsored Dec 16, 2026" for S. 5946 and no "Introduced" label; Sponsored tab still shows "Introduced"; About text present; no sideways scroll; no console errors. Not checked on a real phone. | v2.2.1 | Good |
| v2.2.1 | 2026-12-16 17:45 | `9ad98bf` | Fix: the updater tests copied the live data file and expected November's weeks, so they failed once the site rolled to the week of December 14, and the workflow stopped publishing (4 failed runs, Dec 15–16). Tests now use a fixed sample. Site code unchanged. | 16 tests pass; manual run 49921647638 passed and loaded the week of Dec 14 (53 items, data as of Dec 16, 5:32 p.m. ET). | v2.2.0 | Good |
| v2.2.0 | 2026-12-02 15:25 | `5278e8f` | Members pages (House or Senate, by state then last name), member pages (every roll call vote this Congress with counts and filters; sponsored and cosponsored bills), Laws page (every law this Congress). New `scripts/update_record.py` and `data/record/` (commits `ee8902e`, `5278e8f`). | 16 tests pass; deploy runs passed; full data runs 46933616625 and 46953395083 loaded 539 members (all with bioguide IDs), 1,021 House and 943 Senate roll calls (each checked against its official total), 151 laws, 539 member bill lists. Browser: members, member votes/sponsored/cosponsored tabs, laws, search, member lookup, no sideways scroll at 320–1600 px; live pages checked in the built-in browser. Not checked on a real phone. | v2.1.0 | Good |
| v2.1.0 | 2026-12-02 12:25 | `613cc40` | Theme choices moved into a dropdown menu in the top bar: one "Theme: <mode>" button opens Day and night, Match system, Light, Dark (commits `fadbd4a`, `613cc40`) | Tests pass; deploy runs 46932712951 and 46932778948 passed. Browser: open/close by click, keyboard (arrows, Enter, Escape), outside click; each mode applies and is kept after reload; menu stays on screen at 300–1280 px; full regression passed. Live site checked in the built-in browser. | v2.0.0 | Good |
| v2.0.0 | 2026-12-02 08:55 | `42e360a` | Version 2.0: newspaper-style layout (utility bar, red-block masthead, left rail, headline lists, right-rail tables; no cards or shadows). Theme setting: Day and night (auto, default: light 7 a.m.–7 p.m.), Match system, Light, Dark; saved on the device. New red icon and link preview. | Tests pass; deploy run 46892307796 passed. Browser: day/chamber filters, rails, item and vote pages, back/forward/home, search, refresh, share, member lookup, glossary, sources, about, all 31 items; all four theme modes (time mode checked at 6 a.m., 10 a.m., 9 p.m.; system mode with device light and dark; choice kept after reload); phone drawer; no sideways scroll at 320–1440 px. Live site opened in Chrome. Not checked on a real phone. | v1.5.0 | Good |
| v1.5.0 | 2026-11-30 23:25 | `d9d3669` | Header always reads "Congress This Week"; saved app name (Android and iPhone) set to "Congress This Week"; two-row phone header so the name fits | Tests pass; deploy run 46573608822 passed; in a browser, checked the header at 320, 360, 375, 390, 430, 700, 761, 1024, and 1366 px with no cut-off name and no sideways scroll; full regression (navigation, refresh, votes, lookup, menu) passed. Not checked on a real phone. | v1.4.0 | Good |
| v1.4.0 | 2026-11-30 23:15 | `51784de` | Site-wide search bar: bills, votes, members (name, state, district), glossary, pages. Runs in the browser. | Tests pass; deploy run 46572976463 passed; in a browser, checked bill-number, name, state, and term searches, keyboard use, result routing, and 390 px layout. Not checked on a real phone. | v1.3.0 | Good |
| v1.3.0 | 2026-11-30 23:05 | `f6407e7` | Version log (`VERSIONS.md`), rollback workflow (by version number or commit ID), change rules (`CLAUDE.md`). Site unchanged. | Tests pass; rollback dry run to v1.2.0 passed (run 46572339782); unknown version refused (run 46572369311) | v1.2.0 | Good |
| v1.2.0 | 2026-11-30 22:43 | `932b0cd` | Installable, shareable app: manifest, icons, offline mode, Share button, link preview, `SITE_URL` variable | Tests pass; deploy run 46570609142 passed; offline, share, and 360 px layout checked in a browser. Not checked on a real phone. | v1.1.0 | Good |
| v1.1.0 | 2026-11-30 22:36 | `1f7c666` | House vote times shown in the same style as Senate times | Tests pass; live run 46569793341 passed | v1.0.0 | Good |
| v1.0.0 | 2026-11-30 22:35 | `fe0b1d9` | First fully working pipeline: House and Senate roll calls, member lists, Pages deploy | Tests pass; live run 46569650167 loaded 3 votes, all matched official totals | none | Good |
| — | 2026-11-30 22:34 | `24dc71a` | Clerk HTML check | **Tests failed**; run 46569576205 stopped before any data change | (none yet) | Not good: do not restore |
| — | 2026-11-30 22:33 | `49eceb3` | House roll search fix, first try | Run passed, but the roll search counted up to 999 and loaded no House votes | (none yet) | Not good: do not restore |
| — | 2026-11-30 22:22 | `9ab6ebf` | Initial commit | Deploy passed; House roll calls not found | (none yet) | Not good: do not restore |

## How to roll back

### Option 1: From the GitHub website (no tools needed)
1. Open **Actions → Roll back app → Run workflow**.
2. In **Version**, type a version number from the table, such as `v1.2.0`, or a commit ID. Use the last-known good version unless you need an older one. The workflow refuses versions marked "Not good".
3. Leave **Dry run** checked. Select **Run workflow**. Wait for a green check. This tests the old version and changes nothing.
4. Run it again with **Dry run** unchecked. The workflow restores `site/`, `scripts/`, and `tests/` from that tag, commits, and republishes. The current week's data stays.
5. Add a row to the table above with the rollback, the reason, and the new last-known good.

### Option 2: With git
```bash
git checkout 932b0cd -- site scripts tests   # commit ID of v1.2.0 from the table; keeps current data
python3 -m unittest discover -s tests
git commit -m "Roll back app code to v1.2.0" && git push
```
The `push` starts the publish workflow.

### What a rollback does not restore
1. Workflow files in `.github/workflows/`. GitHub blocks workflows from changing these files. Restore them by hand with git if needed.
2. Repository settings, secrets, and variables.
3. Data. The current `data/` stays. To restore old data as well, use `git checkout <commit> -- data` with a data-refresh commit from the history.
