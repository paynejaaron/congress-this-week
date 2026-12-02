# Congress This Week

A plain-language website that explains what the U.S. House and Senate vote on during the current week. It is neutral and links every fact to its source. A GitHub Actions job refreshes the data from official sources twice each weekday and publishes the site to GitHub Pages.

## How it works

| Step | What happens | Where |
|---|---|---|
| 1 | Get the House floor schedule for this week | docs.house.gov |
| 2 | Add bill details: sponsor, cosponsors by party, CBO links, life-cycle steps, CRS summary | api.congress.gov (key required) |
| 3 | Get House roll calls and the House member roster | clerk.house.gov |
| 4 | Get Senate roll calls | senate.gov |
| 5 | Check each roll call: the member list must add up to the official total, or the vote is not published | `scripts/update_week.py` |
| 6 | Link votes to items and set results (Passed, Failed, Confirmed) | `scripts/update_week.py` |
| 7 | Build `public/index.html` plus `data.json` and `members.json` for the Refresh button | `scripts/build.py` |
| 8 | Commit the data and deploy to GitHub Pages | `.github/workflows/update.yml` |

The page finds the current week (Monday to Friday) from the viewer's date in U.S. Eastern Time. No week is hard-coded.

## Congressional record (members, votes, laws)

`scripts/update_record.py` builds `data/record/`:

| File | Contents | Source |
|---|---|---|
| `members.json` | Every current member, by chamber, state, and last name | House Clerk member list; Senate roll calls and contact list |
| `m/<bioguideId>.json` | One member's sponsored and cosponsored bills in this Congress | Congress.gov API |
| `votes-house-<year>.json`, `votes-senate-<year>.json` | Every roll call of the year, and one vote letter per member per roll call (Y, N, P, V = not voting, - = not serving) | House Clerk, Senate.gov |
| `laws.json` | Every bill that became law in this Congress | Congress.gov API |
| `meta.json` | Progress and run notes | — |

Roll calls are added in order, and each one must match its official total. Member bill lists refresh oldest-first within a time budget (`--budget-minutes`, 15 by default), which keeps each run inside the API rate limit. For the first full build, run the workflow by hand with **record_minutes** set to 120.

## Setup (one time)

1. Create a GitHub repository and push this folder to the `main` branch.
2. Get a free API key at https://api.congress.gov/sign-up/.
3. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**.
   Name: `CONGRESS_API_KEY`. Value: your key.
4. Open **Settings → Pages**. Under **Build and deployment → Source**, select **GitHub Actions**.
5. Open **Actions → Update and publish → Run workflow** to run it once by hand.
6. The site URL is https://paynejaaron.github.io/congress-this-week/ (also shown in the `deploy` job).

Without the API key the job still runs. It skips bill details and logs a note.

Note: GitHub Pages on a private repository needs a paid GitHub plan. On a free plan the repository must be public.

## Schedule

The workflow runs at 12:13 and 04:13 UTC on weekdays. That is 7:13 a.m. and 11:13 p.m. Eastern Standard Time, and one hour later during daylight time. GitHub can start scheduled jobs late when it is busy. To change the times, edit the `cron` lines in `.github/workflows/update.yml`.

## Editorial work (by a person)

The script never writes plain-language text or reasons for votes. Edit `data/data.json` for these:

| Field | Purpose | Rule |
|---|---|---|
| `plain` | Short plain-English title | Grade 8 or lower |
| `what` | 3 to 5 plain sentences | 20 words or fewer each; keep every condition, dollar amount, and date |
| `draft` | Set to `false` after you rewrite `plain` and `what` | Removes the "Plain-English version pending" label |
| `sides` | One documented statement from each side, equal length | Official sources only; quotes under 15 words |
| `reasons` | Why a member voted against their party | Key: `<voteKey>\|<last name>\|<state>`. Congressional Record, official press release, or official statement only |
| `unverified` | Items that could not be verified | Shown on the Sources page |

Items have `"draft": true` until you rewrite them. Until then the page shows the official CRS summary text.

## Run it on your computer

```bash
export CONGRESS_API_KEY=your_key
python3 scripts/update_week.py            # current week
python3 scripts/update_week.py 2026-12-07 # a given Monday
python3 scripts/build.py
cd public && python3 -m http.server 8000  # open http://localhost:8000
```

Python 3.10 or newer is needed. No packages to install.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

The tests run offline, using sample files in `tests/fixtures/`. The workflow runs them before each update.

## Files

```
site/        page shell, styles, script, glossary, methodology text
data/        data.json (schedule, votes, editorial fields), members.json (roll call member lists)
scripts/     update_week.py (pull data), build.py (make the page)
tests/       offline tests and sample source files
.github/     scheduled workflow
```

## Versions and rollback

`VERSIONS.md` lists every app version, its checks, and the current last-known good version. To restore an earlier version, run **Actions → Roll back app** with the version tag, or see `VERSIONS.md` for the git steps. `CLAUDE.md` holds the rules for recording each change.

## Limits

1. The Senate does not publish a machine-readable weekly schedule. Senate items appear when the Senate holds a roll call on them, or when a person adds them to `data.json`.
2. Voice votes and unanimous consent have no individual record. They show only when Congress.gov records the action.
3. Congress.gov actions can lag a day behind the floor, so the life-cycle tracker can also lag a day.
4. The script keeps this week and last week. Older weeks are removed from `data.json`, and git history keeps them.
