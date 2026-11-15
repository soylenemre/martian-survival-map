#!/usr/bin/env python3
"""
Convert REAL Mars rasters into the grid MarsWalk Atlas reads (data/grid.json + grid.js).

Inputs (all optional except --dem; every raster must cover the SAME area and
have the SAME pixel size as the DEM):
  --dem      elevation in metres      (.asc ESRI ASCII grid | .npy | .tif if rasterio is installed)
  --rock     boulder / rock-abundance raster, any value > --rock-threshold counts as rock
  --ti       thermal inertia (TIU) raster
  --mineral  integer class raster (0,1,2,...) e.g. derived from CRISM / spectral products
  --ortho    greyscale optical image 0-255 (e.g. a co-registered HiRISE/CTX ortho export)
  --pois     JSON file with a list of points of interest (see web/data/pois.example.json)
If --rock is not given, a ROUGHNESS PROXY is used (cells whose elevation departs
strongly from their neighbourhood). That is only a stand-in: boulders are far too
small to appear in most DEMs, so use a real rock raster when you have one.

No rasterio? Convert a GeoTIFF first:  gdal_translate -of AAIGrid in.tif out.asc

Example:
  python3 tools/build_grid.py --dem gale_dem.asc --cell 10 --window 100 200 200 200 \\
      --name "Gale crater, Mount Sharp foothills" --source "HiRISE DTM (check ID)" \\
      --ortho my_ortho.asc --pois my_pois.json --out web/data
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np


def read_raster(path):
    """Return (array float64, cellsize or None, nodata or None)."""
    p = Path(path)
    ext = p.suffix.lower()
    if ext == ".npy":
        return np.load(p).astype(float), None, None
    if ext == ".asc":
        header = {}
        with open(p) as f:
            for _ in range(6):
                pos = f.tell()
                line = f.readline()
                key = line.split()[0].lower()
                if key in ("ncols", "nrows", "xllcorner", "yllcorner", "xllcenter",
                           "yllcenter", "cellsize", "nodata_value"):
                    header[key] = float(line.split()[1])
                else:
                    f.seek(pos)
                    break
            arr = np.loadtxt(f)
        arr = arr.reshape(int(header["nrows"]), int(header["ncols"]))
        return arr.astype(float), header.get("cellsize"), header.get("nodata_value")
    if ext in (".tif", ".tiff"):
        try:
            import rasterio  # type: ignore
        except ImportError:
            sys.exit("GeoTIFF needs rasterio (pip install rasterio) - or convert with "
                     "gdal_translate -of AAIGrid in.tif out.asc and pass the .asc file.")
        with rasterio.open(p) as src:
            arr = src.read(1).astype(float)
            return arr, abs(src.transform.a), src.nodata
    sys.exit(f"Unsupported raster format: {ext} (use .asc, .npy or .tif)")


def fill_nodata(a, nodata):
    bad = ~np.isfinite(a)
    if nodata is not None:
        bad |= a == nodata
    if bad.any():
        good = a[~bad]
        if good.size == 0:
            sys.exit("DEM has no valid cells")
        print(f"warning: {int(bad.sum())} nodata cells replaced by the mean elevation", file=sys.stderr)
        a = a.copy()
        a[bad] = good.mean()
    return a


def crop(a, window):
    if window is None:
        return a
    r0, c0, nr, nc = window
    return a[r0:r0 + nr, c0:c0 + nc]


def block(a, f, how):
    """Downsample by integer factor f using mean / max / first."""
    if f == 1:
        return a
    h, w = (a.shape[0] // f) * f, (a.shape[1] // f) * f
    a = a[:h, :w]
    b = a.reshape(h // f, f, w // f, f)
    if how == "mean":
        return b.mean(axis=(1, 3))
    if how == "max":
        return b.max(axis=(1, 3))
    return b[:, 0, :, 0]  # categorical: nearest


def roughness_rock(z, cell, thr_m=0.6):
    """Proxy: |elevation - 5x5 neighbourhood mean| > thr_m."""
    pad = np.pad(z, 2, mode="edge")
    acc = np.zeros_like(z)
    for dr in range(5):
        for dc in range(5):
            acc += pad[dr:dr + z.shape[0], dc:dc + z.shape[1]]
    return (np.abs(z - acc / 25.0) > thr_m).astype(np.uint8)


def parse_geo(s):
    """Parse --geo "lat_min,lat_max,lon_min,lon_max" -> meta.geo dict (bbox of
    the grid EDGES, planetocentric lat / east lon), validating the ordering."""
    try:
        lat_min, lat_max, lon_min, lon_max = (float(x) for x in s.split(","))
    except ValueError:
        sys.exit("--geo must be four numbers: LAT_MIN,LAT_MAX,LON_MIN,LON_MAX")
    if not (-90 <= lat_min < lat_max <= 90):
        sys.exit(f"--geo: need -90 <= lat_min < lat_max <= 90, got {lat_min}, {lat_max}")
    if not (lon_min < lon_max):
        sys.exit(f"--geo: need lon_min < lon_max, got {lon_min}, {lon_max}")
    return {"lat_min": lat_min, "lat_max": lat_max, "lon_min": lon_min,
            "lon_max": lon_max, "datum": "planetocentric-east"}

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dem", required=True)
    ap.add_argument("--rock")
    ap.add_argument("--ti")
    ap.add_argument("--mineral")
    ap.add_argument("--ortho")
    ap.add_argument("--mineral-legend", help="comma separated class names, index = class id")
    ap.add_argument("--pois", help="JSON list of points of interest")
    ap.add_argument("--src-cell", type=float, help="source pixel size in metres (if the file has none)")
    ap.add_argument("--cell", type=float, default=None, help="target cell size in metres (default: source size)")
    ap.add_argument("--window", type=int, nargs=4, metavar=("ROW0", "COL0", "ROWS", "COLS"),
                    help="crop window in SOURCE pixels")
    ap.add_argument("--rock-threshold", type=float, default=0.0)
    ap.add_argument("--rough-threshold", type=float, default=0.6,
                    help="roughness proxy threshold in metres (only when --rock is absent)")
    ap.add_argument("--name", default="Custom study area")
    ap.add_argument("--geo", metavar="LAT_MIN,LAT_MAX,LON_MIN,LON_MAX",
                    help="write meta.geo bbox of the grid EDGES "
                         "(planetocentric lat, east lon)")
    ap.add_argument("--source", default="")
    ap.add_argument("--out", default="web/data")
    a = ap.parse_args()

    geo = parse_geo(a.geo) if a.geo else None

    dem, hdr_cell, nodata = read_raster(a.dem)
    src_cell = a.src_cell or hdr_cell
    if not src_cell:
        sys.exit("Pixel size unknown: pass --src-cell <metres>")
    f = max(1, int(round((a.cell or src_cell) / src_cell)))
    cell = src_cell * f
    dem = fill_nodata(dem, nodata)

    def prep(path, how):
        arr, _, nd = read_raster(path)
        if arr.shape != dem_full_shape:
            sys.exit(f"{path}: shape {arr.shape} != DEM shape {dem_full_shape}")
        arr = np.where(arr == nd, 0, arr) if nd is not None else arr
        return block(crop(np.nan_to_num(arr), a.window), f, how)

    dem_full_shape = dem.shape
    z = block(crop(dem, a.window), f, "mean")
    h, w = z.shape
    print(f"grid {w} x {h} cells of {cell:g} m  ({w*cell/1000:.2f} x {h*cell/1000:.2f} km), "
          f"elevation {z.min():.1f}..{z.max():.1f} m")

    if a.rock:
        rock = (prep(a.rock, "max") > a.rock_threshold).astype(int)
    else:
        rock = roughness_rock(z, cell, a.rough_threshold).astype(int)
        print("note: rock mask is a roughness PROXY - supply --rock for real boulder data")

    grid = {
        "meta": {"name": a.name, "synthetic": False, "cell": cell, "w": w, "h": h,
                 "source": a.source, "layers": {"ti": bool(a.ti), "mineral": bool(a.mineral), "ortho": bool(a.ortho)}},
        "elev": np.round(z, 1).ravel().tolist(),
        "rock": rock.ravel().tolist(),
        "pois": [],
    }
    if geo:
        grid["meta"]["geo"] = geo
    if a.ti:
        grid["ti"] = np.round(prep(a.ti, "mean")).astype(int).ravel().tolist()
    if a.mineral:
        m = prep(a.mineral, "first").astype(int)
        grid["mineral"] = m.ravel().tolist()
        names = a.mineral_legend.split(",") if a.mineral_legend else [f"class {i}" for i in range(int(m.max()) + 1)]
        palette = ["#8d6e63", "#ffd54f", "#4fc3f7", "#ce93d8", "#81c784", "#ff8a65", "#a1887f", "#90a4ae"]
        grid["mineralLegend"] = [{"name": n.strip(), "color": palette[i % len(palette)]} for i, n in enumerate(names)]
    if a.ortho:
        grid["ortho"] = np.clip(np.rint(prep(a.ortho, "mean")), 0, 255).astype(int).ravel().tolist()
    if a.pois:
        pois = json.loads(Path(a.pois).read_text())
        for p in pois:
            if not (0 <= p["row"] < h and 0 <= p["col"] < w):
                sys.exit(f"POI {p.get('id')} is outside the grid ({w}x{h})")
            rock_clear = rock.reshape(h, w)
            rock_clear[max(0, p["row"] - 2):p["row"] + 3, max(0, p["col"] - 2):p["col"] + 3] = 0
        grid["rock"] = rock.ravel().tolist()
        grid["pois"] = pois
        if not any(p.get("type") == "habitat" for p in pois):
            print("warning: no POI of type 'habitat' - the first POI will be used as the start", file=sys.stderr)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(grid, separators=(",", ":"))
    (out / "grid.json").write_text(txt)
    (out / "grid.js").write_text("window.MARS_GRID = " + txt + ";\n")
    print(f"wrote {out/'grid.json'} and {out/'grid.js'} ({len(txt)/1024:.0f} KiB)")


if __name__ == "__main__":
    main()
