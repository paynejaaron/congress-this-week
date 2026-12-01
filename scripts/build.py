#!/usr/bin/env python3
"""Assemble public/index.html (+ data.json, members.json for the Refresh button) from site/ and data/."""
import json, pathlib, shutil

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
    (OUT / "index.html").write_text(html)
    shutil.copy(DATA / "data.json", OUT / "data.json")
    shutil.copy(DATA / "members.json", OUT / "members.json")
    (OUT / ".nojekyll").write_text("")
    print(f"Built {OUT / 'index.html'} ({len(html):,} bytes)")


if __name__ == "__main__":
    main()
