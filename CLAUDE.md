# Rules for changes to this repository

## Version log (required for every app change)

App changes are changes to `site/`, `scripts/`, `tests/`, `.github/`, `README.md`, or `VERSIONS.md`. Data refreshes by `congress-this-week-bot` are not app changes. A commit that only fills in `VERSIONS.md` entries is bookkeeping, not a new version.

Before the change:
1. Read `VERSIONS.md` and note the current last-known good version.

After the change:
2. Run `python3 -m unittest discover -s tests`. Do not commit if any test fails.
3. Commit and push. Confirm that the "Update and publish" run passes.
4. Check the built page in a browser, and record what was checked.
5. Add a row at the top of the table in `VERSIONS.md`. Fill in: the next version number (minor for features, patch for fixes), the date, the short commit hash, the change, the checks, the last-known good from step 1, and the status.
6. If all checks passed: update the "Last-known good" line. The commit ID in the table identifies the version. Tagging is optional; push a tag only where the environment allows it.
7. If a check failed: set the status to "Not good: do not restore". Leave the last-known good line unchanged.

## Editorial rules
- Plain language: grade 8, sentences of 20 words or fewer, active voice.
- Never invent votes, quotes, dates, or reasons. Cite a source for each fact.
- Label any analysis or forecast with "Inference:".
- Keep secrets out of the repository. The API key lives only in the `CONGRESS_API_KEY` repository secret.
