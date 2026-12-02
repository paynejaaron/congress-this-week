#!/usr/bin/env python3
"""Assemble public/index.html (+ data.json, members.json for the Refresh button) from site/ and data/."""
import datetime, json, os, pathlib, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE, DATA, OUT = ROOT / "site", ROOT / "data", ROOT / "public"


def safe(js_text: str) -> str:
    return js_text.replace("</", "<\\/")


def main() -> None:
    OUT.mkdir(exist_ok=True)
    data = json.loads((DATA / "data.json").read_text())
    members = json.loads((DATA / "members.json").read_text())
    js = (SITE / "app.js").read_text().replace("/*GL*/", (SITE / "gl.js").read_text()).replace("/*ABOUT*/", (SITE / "about.js").read_text())
    html = (SITE / "shell.html").read_text()
    for k, v in {"/*CSS*/": (SITE / "app.css").read_text(), "/*JS*/": js,
                 "/*DATA*/": safe(json.dumps(data, ensure_ascii=False, separators=(",", ":"))),
                 "/*MEMBERS*/": safe(json.dumps(members, separators=(",", ":")))}.items():
        html = html.replace(k, v, 1)
    site_url = (os.environ.get("SITE_URL") or "https://paynejaaron.github.io/congress-this-week/").rstrip("/") + "/"
    html = html.replace("__SITE_URL__", site_url)
    (OUT / "index.html").write_text(html)
    build = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M%S")
    (OUT / "sw.js").write_text((SITE / "sw.js").read_text().replace("__BUILD__", build))
    shutil.copy(SITE / "manifest.webmanifest", OUT / "manifest.webmanifest")
    shutil.copytree(SITE / "assets", OUT / "assets", dirs_exist_ok=True)
    shutil.copy(DATA / "data.json", OUT / "data.json")
    shutil.copy(DATA / "members.json", OUT / "members.json")
    if (DATA / "record").exists():  # full-Congress record: loaded by the page on demand
        shutil.copytree(DATA / "record", OUT / "record", dirs_exist_ok=True)
    (OUT / ".nojekyll").write_text("")
    print(f"Built {OUT / 'index.html'} ({len(html):,} bytes)")


if __name__ == "__main__":
    main()
