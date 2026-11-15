#!/usr/bin/env python3
"""CLI twin of the /api/area endpoint: build a real-data planning grid for
ANY region of Mars and write it as web/data/grid.js + grid.json, so offline
users can regenerate the shipped grid for any window without the server.

Same core, same data sources and same window-sizing rule as
tools/serve_area.py (see its docstring); run `python3 tools/serve_area.py`
for the HTTP variant.

Examples:
    python3 tools/fetch_area.py --lat -4.9527 --lon 137.3873 --size_km 30
    python3 tools/fetch_area.py --lat 18.44 --lon 77.45 --size_km 30 --out data_raw/out --name "Jezero crater"
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from serve_area import UpstreamError, build_area_grid, window_for  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lat", type=float, required=True, help="planetocentric latitude")
    ap.add_argument("--lon", type=float, required=True, help="east longitude")
    ap.add_argument("--size_km", type=float, required=True, help="square window size, 4..300 km")
    ap.add_argument("--cell", type=int, default=None,
                    help="cell size in m (default: auto, >= source resolution)")
    ap.add_argument("--out", default="web/data", help="output directory (default web/data)")
    ap.add_argument("--name", default=None, help="study area name for meta.name")
    a = ap.parse_args(argv)

    if not 4.0 <= a.size_km <= 300.0:
        sys.exit("--size_km must be between 4 and 300")
    try:
        n, cell, (lat_min, lat_max, lon_min, lon_max) = window_for(
            a.lat, a.lon, a.size_km, a.cell)
        grid = build_area_grid(a.lat, a.lon, a.size_km, a.cell, name=a.name)
    except ValueError as e:
        sys.exit(str(e))
    except UpstreamError as e:
        sys.exit(f"upstream data failure: {e}")

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(grid, separators=(",", ":"))
    (out / "grid.json").write_text(txt)
    (out / "grid.js").write_text("window.MARS_GRID = " + txt + ";\n")
    z = grid["elev"]
    print(f"grid {grid['meta']['w']} x {grid['meta']['h']} cells of {cell:g} m "
          f"({a.size_km:g} km window at {a.lat}, {a.lon})")
    print(f"elevation {min(z):.1f}..{max(z):.1f} m  |  geo bbox "
          f"lat {lat_min:.4f}..{lat_max:.4f}, lon {lon_min:.4f}..{lon_max:.4f}")
    print(f"wrote {out/'grid.json'} and {out/'grid.js'} ({len(txt)/1024:.0f} KiB)")


if __name__ == "__main__":
    main()
