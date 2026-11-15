#!/usr/bin/env python3
"""Generate classic (non-ESM) 3D bundles so the app works from file:// too.

Browsers block ES-module imports on file:// (null-origin CORS), which used to
silently kill the 3D globe / terrain views for anyone opening web/index.html
by double-click. The ESM files remain the editable source of truth:

  web/vendor/three/three.module.min.js  (three.js r165, MIT)
  web/js/globe.js                       (window.MarsGlobe)
  web/js/terrain3d.js                   (window.Terrain3D)

This script derives, in-place:

  web/vendor/three/three.classic.js     export{a as B,...} -> window.THREE={...}
  web/js/globe.classic.js               import dropped, named exports unwrapped,
  web/js/terrain3d.classic.js           bodies wrapped in a strict IIFE

index.html loads the classic files; re-run this after editing the ESM sources.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def convert_three(src: str) -> str:
    exports = re.findall(r"export\s*\{([^}]*)\}", src)
    if not exports:
        raise SystemExit("three.module.min.js: no export clause found")
    pairs = []
    for clause in exports:
        for item in clause.split(","):
            item = item.strip()
            if not item:
                continue
            if " as " in item:
                local, exposed = [p.strip() for p in re.split(r"\s+as\s+", item)]
            else:
                local = exposed = item
            pairs.append(f"{exposed}: {local}")
    body = re.sub(r"export\s*\{[^}]*\}\s*;?", "", src).rstrip()
    tail = "window.THREE = {" + ", ".join(pairs) + "};\n"
    # strict IIFE: as a classic script the minified ESM body must not leak its
    # short internal names (an undeclared `L` would clobber Leaflet's global)
    return "(function () {\n'use strict';\n" + body + "\n" + tail + "})();\n"


def convert_module(src: str) -> str:
    out_lines = []
    changed = False
    for line in src.splitlines():
        if re.match(r"\s*import\s+\*\s+as\s+THREE\s+from\s+", line):
            out_lines.append("const THREE = window.THREE;")
            changed = True
        else:
            out_lines.append(line)
    if not changed:
        raise SystemExit("module: THREE import line not found")
    body = "\n".join(out_lines)
    # named exports inside the module (e.g. `export function create`) become
    # plain declarations once wrapped in the IIFE
    body = re.sub(r"^export\s+(?=(function|const|let|class|var)\b)", "", body, flags=re.M)
    if re.search(r"^export\b", body, flags=re.M):
        raise SystemExit("module: unhandled export form remains")
    return "(function () {\n'use strict';\n" + body + "\n})();\n"


def main() -> None:
    three_src = (WEB / "vendor/three/three.module.min.js").read_text(encoding="utf-8")
    (WEB / "vendor/three/three.classic.js").write_text(convert_three(three_src), encoding="utf-8")

    for name in ("globe", "terrain3d"):
        src = (WEB / "js" / f"{name}.js").read_text(encoding="utf-8")
        (WEB / "js" / f"{name}.classic.js").write_text(convert_module(src), encoding="utf-8")

    print("wrote three.classic.js, globe.classic.js, terrain3d.classic.js")


if __name__ == "__main__":
    main()
