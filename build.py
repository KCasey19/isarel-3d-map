"""Build the self-contained map and offline archive served by GitHub Pages."""

import base64
import json
import csv
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DATA = ROOT / "data"
MODULES = ROOT / "node_modules"
SITE = ROOT / "docs"


def text(path):
    return path.read_text(encoding="utf-8")


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def icon(match):
    svg = MODULES / "lucide-static" / "icons" / (match[1] + ".svg")
    return text(svg).replace("<svg", '<svg aria-hidden="true"')


def translations(terrain):
    def rows(name):
        return list(csv.reader(text(SRC / name).splitlines(), delimiter="\t"))

    languages, *names = rows("places.tsv")
    header, *messages = rows("messages.tsv")
    if header[1:] != languages or any(len(r) != len(header) for r in messages):
        raise ValueError("Incomplete UI translations")
    if any(len(r) != len(languages) for r in names):
        raise ValueError("Incomplete place translations")
    if {r[0] for r in names} != {r[0] for r in terrain["main"]["sites"]}:
        raise ValueError("Place translations must match the regional map")
    data = dict(languages=languages, places={r[0]: r for r in names},
                messages={r[0]: r[1:] for r in messages})
    return text(SRC / "language.js").replace("__TRANSLATIONS__", json.dumps(data, ensure_ascii=False))


def assemble():
    terrain = {
        "main": json.loads(text(DATA / "grid512.json")),
        "near": json.loads(text(DATA / "detailed.json")),
        "country": json.loads(text(DATA / "country.json")),
    }
    script = text(SRC / "engine.js").replace("/*__STUDIO__*/", text(SRC / "export.js"))
    script = script.replace("/*__LANGUAGE__*/", translations(terrain))
    texture = "data:image/jpeg;base64," + encoded(DATA / "regional-texture.jpg")
    html = text(SRC / "viewer.html")
    html = html.replace("__DATA__", json.dumps(terrain, separators=(",", ":")))
    html = html.replace("__IMAGE__", texture).replace("__ENGINE__", script)
    html = re.sub(r"\[\[([a-z0-9-]+)\]\]", icon, html)

    packages = ["lucide-static"]
    for marker, font in [("__DM__", "dm-sans"), ("__FRAUNCES__", "fraunces")]:
        package = "@fontsource-variable/" + font
        packages.append(package)
        file = MODULES / package / "files" / (font + "-latin-wght-normal.woff2")
        html = html.replace(marker, encoded(file))
    licenses = " ".join(text(MODULES / p / "LICENSE") for p in packages)
    html = html.replace("__LICENSES__", licenses.replace("--", "–"))
    return html.replace(chr(8203), "").encode("utf-8")


def main():
    html = assemble()
    SITE.mkdir(exist_ok=True)
    (SITE / ".nojekyll").touch()
    (SITE / "index.html").write_bytes(html)
    # A stable timestamp avoids binary changes on identical rebuilds.
    entry = zipfile.ZipInfo("index.html", date_time=(1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    with zipfile.ZipFile(SITE / "Israel-3D.zip", "w") as archive:
        archive.writestr(entry, html, compress_type=zipfile.ZIP_DEFLATED, compresslevel=8)
    print(f"Built {len(html):,} bytes in docs/index.html and docs/Israel-3D.zip")


if __name__ == "__main__":
    main()
