#!/usr/bin/env python3
"""Build MOLA height assets for the Mars globe.

Produces (in --out):
  mars_height.png  2048x1024 RGB, 16-bit elevation packed as R=hi, G=lo, B=0
  global.json      updated with "height" + "height_range" keys

Data: MOLA MEGDR 128 px/deg tiles (int16, MSB, areoid-referenced metres,
nodata -32768) in --src. Uses the ready-made mola_global_88.vrt when present,
otherwise builds one over the tile .lbl files via gdalbuildvrt.

Deps: numpy (required); GDAL CLI (gdalwarp, gdalbuildvrt, gdal_translate);
Pillow optional (falls back to gdal_translate for the PNG).
"""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent

MARS_WKT = (
    'GEOGCS["GCS_Mars",DATUM["D_Mars",SPHEROID["Mars",3396000,0]],'
    'PRIMEM["Reference_Meridian",0],UNIT["Degree",0.0174532925199433]]'
)
NODATA = -32768
WIDTH, HEIGHT = 2048, 1024
HEIGHT_NOTE = (
    "Height layer mars_height.png: MOLA MEGDR 128 px/deg areoid-referenced "
    "elevations (GMM-3 areoid), warped to 2048x1024 int16, poles beyond "
    "+/-88 deg edge-row filled; packed 16-bit RG."
)


def run(cmd, **kw):
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True, **kw)


def ensure_vrt(src: Path) -> Path:
    """Return the global VRT, building it from the tile .lbl files if needed."""
    vrt = src / "mola_global_88.vrt"
    if vrt.exists():
        return vrt
    lbls = sorted(set(src.glob("megt*n*hb.lbl")) | set(src.glob("megt*s*hb.lbl")))
    if not lbls:
        sys.exit(f"error: no MOLA tile .lbl files found in {src}")
    run(["gdalbuildvrt", str(vrt)] + [str(p) for p in lbls])
    return vrt


def warp_height(vrt: Path, tmp: Path) -> Path:
    """gdalwarp the VRT to a 2048x1024 int16 ENVI file in plain lon/lat."""
    out = tmp / "height.img"
    cmd = [
        "gdalwarp", "-multi", "-r", "average", "-ot", "Int16",
        "-dstnodata", str(NODATA), "-of", "ENVI",
        "-ts", str(WIDTH), str(HEIGHT), "-te", "-180", "-90", "180", "90",
        "-t_srs", MARS_WKT, "--config", "GDAL_NUM_THREADS", "ALL_CPUS",
        str(vrt), str(out),
    ]
    try:
        run(cmd)
    except subprocess.CalledProcessError:
        # Some GDAL builds dislike inline WKT; fall back to a .prj file.
        prj = tmp / "mars.prj"
        prj.write_text(MARS_WKT)
        cmd[cmd.index(MARS_WKT)] = str(prj)
        run(cmd)
    return out


def read_envi_int16(img: Path) -> np.ndarray:
    """Read the ENVI int16 raster honoring its declared byte order."""
    hdr = {}
    for line in img.with_suffix(".hdr").read_text().splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            hdr[k.strip().lower()] = v.strip()
    order = ">" if hdr.get("byte order", "1") == "1" else "<"
    z = np.fromfile(img, dtype=order + "i2").reshape(HEIGHT, WIDTH)
    # Sanity: byte-swapped heights look like garbage; try the other order.
    valid = z != NODATA
    med = np.median(np.abs(z[valid]))
    if med > 15000:
        z = z.byteswap().view(z.dtype.newbyteorder()) if order == ">" else z
        z = np.fromfile(img, dtype=("<i2" if order == ">" else ">i2")
                        ).reshape(HEIGHT, WIDTH)
        print(f"warning: declared byte order looked wrong, retried swapped "
              f"(median |z| {med:.0f} -> {np.median(np.abs(z[z != NODATA])):.0f})")
    return z


def fill_nodata(z: np.ndarray) -> np.ndarray:
    """Fill nodata: pole rows from edge rows, interior by 4-neighbour mean."""
    f = z.astype(np.float64)
    mask = f == NODATA
    f[mask] = np.nan

    valid_rows = np.flatnonzero(~np.isnan(f).any(axis=1))
    first, last = int(valid_rows[0]), int(valid_rows[-1])
    f[:first] = f[first]
    f[last + 1:] = f[last]
    print(f"pole fill: rows [0,{first}) <- row {first}, rows ({last},{HEIGHT}) <- row {last}")

    for it in range(100):
        nan = np.isnan(f)
        if not nan.any():
            break
        nsum = np.zeros_like(f)
        ncnt = np.zeros_like(f)
        nsum[1:] += np.where(np.isnan(f[:-1]), 0.0, f[:-1])
        ncnt[1:] += (~np.isnan(f[:-1]))
        nsum[:-1] += np.where(np.isnan(f[1:]), 0.0, f[1:])
        ncnt[:-1] += (~np.isnan(f[1:]))
        nsum[:, 1:] += np.where(np.isnan(f[:, :-1]), 0.0, f[:, :-1])
        ncnt[:, 1:] += (~np.isnan(f[:, :-1]))
        nsum[:, :-1] += np.where(np.isnan(f[:, 1:]), 0.0, f[:, 1:])
        ncnt[:, :-1] += (~np.isnan(f[:, 1:]))
        fill = nan & (ncnt > 0)
        f[fill] = nsum[fill] / ncnt[fill]
        if fill.any() and it == 99:
            print("warning: interior fill hit 100 iterations")
    if np.isnan(f).any():
        gmean = float(np.nanmean(f))
        f[np.isnan(f)] = gmean
        print(f"stragglers filled with global mean {gmean:.1f} m")
    return f


def pack_png(f: np.ndarray, png: Path):
    zmin, zmax = int(f.min()), int(f.max())
    v = np.round((f - zmin) / (zmax - zmin) * 65535).astype(np.uint16)
    arr = np.stack((v >> 8, v & 255, np.zeros_like(v, dtype=np.uint8)),
                   axis=-1).astype(np.uint8)  # (H, W, 3) RGB
    try:
        from PIL import Image  # noqa: F401  (optional dependency)
    except ImportError:
        with tempfile.TemporaryDirectory() as td:
            img = Path(td) / "byte.img"
            img.write_bytes(arr.tobytes())
            (Path(td) / "byte.hdr").write_text(
                "ENVI\nsamples = 2048\nlines = 1024\nbands = 3\n"
                "header offset = 0\nfile type = ENVI Standard\n"
                "data type = 1\ninterleave = bip\nbyte order = 0\n")
            run(["gdal_translate", "-b", "1", "-b", "2", "-b", "3", "-of", "PNG",
                 str(img), str(png)])
    else:
        Image.fromarray(arr, "RGB").save(png, optimize=True)
    return zmin, zmax


def update_global_json(out: Path, zmin: int, zmax: int):
    meta_path = out / "global.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text())
    else:
        meta = {
            "w": WIDTH, "h": HEIGHT,
            "lat_min": -90, "lat_max": 90,
            "lon_min": -180, "lon_max": 180,
            "img": None,
        }
    meta["height"] = "mars_height.png"
    meta["height_range"] = [zmin, zmax]
    src = meta.get("source")
    if isinstance(src, str) and HEIGHT_NOTE not in src:
        meta["source"] = src + " " + HEIGHT_NOTE
    elif not isinstance(src, str):
        meta["source"] = HEIGHT_NOTE
    meta_path.write_text(json.dumps(meta, indent=2) + "\n")


def sanity(f: np.ndarray):
    def window(row, col):
        return f[max(row - 5, 0):row + 6, max(col - 5, 0):col + 6]

    oly = float(window(405, 263).max())
    hel = float(window(752, 1426).min())
    print(f"sanity: Olympus window (row~405,col~263) max={oly:.0f} m "
          f"({'PASS' if oly >= 19000 else 'WARN: expected >= 19000'})")
    print(f"sanity: Hellas window (row~752,col~1426) min={hel:.0f} m "
          f"({'PASS' if hel <= -6000 else 'WARN: expected <= -6000'})")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="web/data/global",
                    help="output dir (default: web/data/global)")
    ap.add_argument("--src", default="data_raw/mola",
                    help="MOLA tile dir (default: data_raw/mola)")
    args = ap.parse_args()
    out = Path(args.out)
    src = Path(args.src)
    if not out.is_absolute():
        out = REPO_ROOT / out
    if not src.is_absolute():
        src = REPO_ROOT / src
    out.mkdir(parents=True, exist_ok=True)

    vrt = ensure_vrt(src)
    with tempfile.TemporaryDirectory() as td:
        img = warp_height(vrt, Path(td))
        z = read_envi_int16(img)
        valid = z != NODATA
        print(f"warped heights: valid={valid.mean() * 100:.1f}% "
              f"raw range [{int(z[valid].min())}, {int(z[valid].max())}] m")

        f = fill_nodata(z)
        png = out / "mars_height.png"
        zmin, zmax = pack_png(f, png)
        sanity(f)

    update_global_json(out, zmin, zmax)
    print(f"mars_height.png: zmin={zmin} zmax={zmax} bytes={png.stat().st_size}")


if __name__ == "__main__":
    main()
