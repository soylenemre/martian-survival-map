#!/usr/bin/env python3
"""On-demand real-Mars planning grids for ANY region + static app server.

Python STDLIB ONLY (no pip dependencies). Run from the repo root:

    python3 tools/serve_area.py [--port 8100]

Serves the static app (web/, index.html at /) plus:

    GET /api/health  -> {"ok": true, "version": 1}
    GET /api/area?lat=<pc lat>&lon=<east lon>&size_km=<4..300>[&cell=<m>]
        -> {"grid": <grid object exactly like web/data/grid.json,
                     including meta.geo and pois: []>}
        400 invalid parameters / window outside +/-88 deg latitude
        502 upstream data failure (PDS download impossible and no local copy)

CLI twin: tools/fetch_area.py (same build core, writes grid.js + grid.json).

DATA (all real; downloaded once under data_raw/, which is git-ignored):
  DEM       MOLA MEGDR 128 px/deg (~463 m/px) elevation tiles, 16 files:
            data_raw/mola/megt{00n,44n,44s,88n}{000,090,180,270}hb.img
            PDS MGS-M-MOLA-5-MEGDR-L3-V1.0 (NASA GSFC), simple cylindrical,
            planetocentric, east-positive, metres above the Mars areoid.
            Tiles missing on disk are fetched on demand from
            https://pds-geosciences.wustl.edu/ (failure -> 502).
  Thermal   TES global night thermal inertia
            data_raw/timap/mgst_9001/data/global_ti_night_2007.img
            (MGS-M-TES-5-TIMAP-V1.0, 7200x3600 int16 TIU, 20 px/deg; 0/4999
            are no-data sentinels found by scanning the file).
  Geology   USGS-NASA SIM 3292 (Tanaka et al. 2014) global geologic units,
            pre-rasterized once with GDAL to data_raw/global/geol_cls.img
            (uint8 class id, 8 px/deg, row 0 = +90 lat, col 0 = -180 lon)
            + data_raw/global/geol_legend.json (id -> unit name).
  Imagery   Viking Orbiter MDIM 2.1 grayscale global mosaic - real visible-
            light surface imagery - pre-decimated once to 64 px/deg
            (~926 m/px) into data_raw/global/imagery.u8 (23040 x 11520
            uint8, row 0 = +90 lat, col 0 = -180 lon), display-stretched
            (2nd/98th percentile -> 1..255, 0 kept as NoData; prep prints
            the exact mapping). Source product
            Mars_Viking_MDIM21_Mosaic_global_232m (USGS Astrogeology,
            231.5 m/px native); prep recipe: docs/DATA_SOURCES.md, section
            "Surface imagery". 0 pixels are NoData: they are dropped from
            the bilinear weights, and a fully nodata footprint falls back
            to the nearest valid pixel (ring search).

WINDOW SIZING RULE (deterministic, documented per the shared contract):
    raw     = size_km * 1000 / 360                 (m; ~1 cell per degree/360)
    auto    = nice(raw) rounded to {1,2,5} x 10^k  (k >= 0)
    cell    = max(auto, nice_ceil(SOURCE_RES_M))   (m; source res = 463 m
              MOLA MEGDR -> floor 500 m).  An explicit &cell= (10..5000 m)
              overrides it (bilinear upsampling below source res, documented).
    n       = clamp(round(size_km * 1000 / cell), 10, 1200) cells per side
    The window is square ON THE GROUND (n*cell metres), so at mid-latitudes
    it spans more degrees of longitude than latitude:
        lat span = n*cell / (pi/180 * 3396190 m) deg
        lon span = lat span / cos(lat) deg
    Examples: 30 km -> 500 m cells (60x60); 150 km -> 500 m (300x300);
    300 km -> 1000 m (300x300); 4 km -> 500 m (10x10, i.e. windows below
    ~5 km cannot beat the 463 m MOLA source and come out >= 10 cells).

GEOGRAPHY / EDGE CASES (honest handling):
    * Poles: the 16 mirrored tiles stop at +/-88 deg. A window whose grid
      edges would cross +/-88 is rejected with 400 (polar caps unsupported).
    * Antimeridian: longitude wraps freely; sampling normalizes into
      [0,360). meta.geo is emitted with CONTINUOUS east longitudes, so for a
      window around lon 180 lon_max may exceed +180 (and around -180,
      lon_min may be below -180). The app's cell->lon formula
      lon = lon_min + (col+0.5)/w*(lon_max-lon_min) stays consistent.
    * meta.geo = {"lat_min","lat_max","lon_min","lon_max",
                  "datum":"planetocentric-east"}  = bbox of grid EDGES.

RESAMPLING: bilinear at each cell centre for MOLA (463 m), TES TI
(2.96 km) and MDIM 2.1 imagery (~926 m); geology nearest-neighbour (8
px/deg). No-data DEM corner values are dropped from the bilinear weights;
a fully invalid window fails (502). Imagery NoData (0) pixels are likewise
dropped from the weights, with nearest-valid fallback for fully nodata
footprints.
Rocks are a ROUGHNESS PROXY derived from the window DEM itself: cells whose
elevation departs from their 5x5-neighbourhood mean by more than
max(0.6 m, 0.06 * cell_m) - the threshold scales with cell size because
metre-scale roughness is not resolvable at MOLA scale; this is NOT a
measured rock-abundance product.

CACHE: every built grid is written to data_raw/cache/ keyed by the rounded
parameters (lat/lon to 3 decimals, size_km to 0.1, cell) and repeat requests
are served straight from disk (< 100 ms), with an X-Cache: hit header.

LIMITATIONS (documented in docs/DATA_SOURCES.md): no HiRISE DTM
auto-discovery in v1 - on-demand windows are MOLA-scale; the shipped Gale
boxwork grid (10 m HiRISE) stays the flagship high-res window.
"""
import argparse
import json
import math
import mimetypes
import posixpath
import struct
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = ROOT / "web"
CACHE_DIR = ROOT / "data_raw" / "cache"
API_VERSION = 1

# ---- Mars geometry (sphere, Mars 2000: R = 3396190 m) ----------------------
MARS_R = 3396190.0
M_PER_DEG = math.pi / 180.0 * MARS_R          # 59274.6 m per degree latitude
SOURCE_RES_M = 463.0                          # MOLA MEGDR 128 px/deg ~ 463 m

# ---- MOLA MEGDR 128 px/deg tile registry -----------------------------------
# 16 tiles cover -88..+88; each is 5632 rows x 11520 cols, big-endian int16,
# no label bytes in the .img (RECORD_BYTES=23040, ^IMAGE at record 1).
DEM_PPD = 128
DEM_BAND_ROWS = 5632
DEM_TILE_COLS = 11520
DEM_ROW_BYTES = DEM_TILE_COLS * 2
DEM_GLOBAL_ROWS = 4 * DEM_BAND_ROWS           # 22528 rows: +88 deg (row 0) .. -88
DEM_GLOBAL_COLS = 4 * DEM_TILE_COLS           # 46080 cols: 0..360 deg east
DEM_BANDS = ("88n", "44n", "00n", "44s")      # band index = global_row // 5632
DEM_LON_TILES = ("000", "090", "180", "270")  # tile idx = global_col // 11520
DEM_DIR = ROOT / "data_raw" / "mola"
DEM_URL = ("https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/"
           "mgsl_300x/meg128")
DEM_MAGIC_BAD = 32000                         # |value| >= this -> no-data fill

# ---- TES thermal inertia ----------------------------------------------------
TI_PATH = ROOT / "data_raw" / "timap" / "mgst_9001" / "data" / "global_ti_night_2007.img"
TI_PPD = 20
TI_ROWS, TI_COLS = 3600, 7200
TI_ROW_BYTES = TI_COLS * 2

# ---- SIM 3292 geology raster (pre-rasterized with GDAL, see docs) ----------
GEOL_PATH = ROOT / "data_raw" / "global" / "geol_cls.img"
GEOL_LEGEND = ROOT / "data_raw" / "global" / "geol_legend.json"
GEOL_PPD = 8
GEOL_ROWS, GEOL_COLS = 1440, 2880

PALLETTE = ["#8d6e63", "#ffd54f", "#4fc3f7", "#ce93d8", "#81c784",
            "#ff8a65", "#a1887f", "#90a4ae"]


class UpstreamError(Exception):
    """Raised when required source data cannot be obtained."""


# ---- window sizing math (pure, unit-tested) --------------------------------

def nice(x):
    """Round x to the nearest value in {1,2,5} x 10^k (k >= 0)."""
    if x < 1:
        return 1
    k = math.floor(math.log10(x))
    best, bestd = None, None
    for m in (1.0, 2.0, 5.0, 10.0):
        c = m * 10 ** k
        d = abs(x - c)
        if bestd is None or d < bestd:
            best, bestd = c, d
    return int(best)


def nice_ceil(x):
    """Smallest value in {1,2,5} x 10^k that is >= x."""
    if x <= 1:
        return 1
    k = math.floor(math.log10(x))
    for m in (1.0, 2.0, 5.0):
        c = m * 10 ** k
        if c >= x:
            return int(c)
    return int(10 ** (k + 1))


def auto_cell(size_km, source_res_m=SOURCE_RES_M):
    """Cell size = nice(size/360) but never finer than the source resolution."""
    return max(nice(size_km * 1000.0 / 360.0), nice_ceil(source_res_m))


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def grid_extent(lat, lon, n, cell):
    """Geo bbox (grid EDGES, continuous east lon) for an n x n cell window of
    `cell` metres centred at planetocentric (lat, east lon)."""
    lat_span = n * cell / M_PER_DEG
    lon_span = lat_span / math.cos(math.radians(clamp(lat, -89.9, 89.9)))
    return (lat - lat_span / 2.0, lat + lat_span / 2.0,
            lon - lon_span / 2.0, lon + lon_span / 2.0)


def parse_area_params(lat_s, lon_s, size_s, cell_s):
    """Validate raw query values -> (lat, lon, size_km, cell) or raise ValueError."""
    try:
        lat = float(lat_s)
        lon = float(lon_s)
        size_km = float(size_s)
    except (TypeError, ValueError):
        raise ValueError("lat, lon and size_km must be numbers")
    if not -90.0 <= lat <= 90.0:
        raise ValueError("lat must be within +/-90 (planetocentric)")
    if not -360.0 <= lon <= 360.0:
        raise ValueError("lon must be within +/-360 (east)")
    if not 4.0 <= size_km <= 300.0:
        raise ValueError("size_km must be between 4 and 300")
    cell = None
    if cell_s not in (None, ""):
        try:
            cell = int(float(cell_s))
        except (TypeError, ValueError):
            raise ValueError("cell must be an integer number of metres")
        if not 10 <= cell <= 5000:
            raise ValueError("cell must be between 10 and 5000 m")
    return lat, lon, size_km, cell


def window_for(lat, lon, size_km, cell=None):
    """-> (n, cell, geo_bbox) applying the documented sizing rule."""
    cell = cell or auto_cell(size_km)
    n = int(clamp(round(size_km * 1000.0 / cell), 10, 1200))
    bbox = grid_extent(lat, lon, n, cell)
    lat_min, lat_max, lon_min, lon_max = bbox
    if lat_min < -88.0 or lat_max > 88.0:
        raise ValueError(
            "window extends past +/-88 deg latitude "
            "(polar caps are not covered by the mirrored MOLA tiles)")
    return n, int(cell) if cell == int(cell) else cell, bbox


def cache_key(lat, lon, size_km, cell):
    c = auto_cell(size_km) if cell is None else cell
    return f"area_{lat:.3f}_{lon:.3f}_{size_km:.1f}_{c:g}.json"


# ---- DEM / TI / geology sampling (stdlib struct I/O) -----------------------



def _dem_tile_file(band, ltile):
    return DEM_DIR / f"megt{band}{ltile}hb.img"


def _ensure_dem_tiles(bands_ltiles):
    """Make sure the needed MOLA tiles are on disk; fetch them if not (502 on
    failure). Returns nothing; raises UpstreamError."""
    have = set()
    for t in sorted(set(bands_ltiles)):
        if t in _tiles_ok or _dem_tile_file(*t).exists():
            _tiles_ok.add(t)
            have.add(t)
    missing = [t for t in sorted(set(bands_ltiles)) if t not in have]
    for band, ltile in missing:
        name = f"megt{band}{ltile}hb.img"
        url = f"{DEM_URL}/{name}"
        tmp = _dem_tile_file(band, ltile).with_suffix(".part")
        try:
            DEM_DIR.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(url, timeout=60) as r, open(tmp, "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            got = tmp.stat().st_size
            want = DEM_BAND_ROWS * DEM_ROW_BYTES
            if got != want:
                tmp.unlink(missing_ok=True)
            tmp.replace(_dem_tile_file(band, ltile))
            _tiles_ok.add((band, ltile))
        except UpstreamError:
            raise
        except Exception as e:
            tmp.unlink(missing_ok=True)
            raise UpstreamError(f"could not download MOLA tile {name}: {e}")

_dem_rowcache = {}          # (band, lon_tile, row) -> bytes of that source row
_tiles_ok = set()           # MOLA tiles already verified on disk


def _dem_row(band, ltile, row):
    key = (band, ltile, row)
    b = _dem_rowcache.get(key)
    if b is None:
        with open(_dem_tile_file(band, ltile), "rb") as f:
            f.seek(row * DEM_ROW_BYTES)
            b = f.read(DEM_ROW_BYTES)
            if len(b) != DEM_ROW_BYTES:
                raise UpstreamError(f"short read on MOLA tile {band}{ltile} row {row}")
        if len(_dem_rowcache) > 6000:
            _dem_rowcache.clear()
        _dem_rowcache[key] = b
    return b


def _dem_px(band, ltile, row, col):
    v = struct.unpack_from(">h", _dem_row(band, ltile, row), col * 2)[0]
    return None if v >= DEM_MAGIC_BAD or v <= -DEM_MAGIC_BAD else float(v)


def dem_bilinear(lat, lon):
    """MOLA elevation (m) at a planetocentric lat / east lon (bilinear, no-data
    aware). Raises UpstreamError if tiles are missing."""
    g = clamp((88.0 - lat) * DEM_PPD - 0.5, 0, DEM_GLOBAL_ROWS - 1)
    p = clamp(((lon % 360.0 + 360.0) % 360.0) * DEM_PPD - 0.5, 0, DEM_GLOBAL_COLS - 1)
    g0, p0 = int(g), int(p)
    g1, p1 = min(g0 + 1, DEM_GLOBAL_ROWS - 1), min(p0 + 1, DEM_GLOBAL_COLS - 1)
    fy, fx = g - g0, p - p0
    need = set()
    for gg in (g0, g1):
        for pp in (p0, p1):
            need.add((DEM_BANDS[gg // DEM_BAND_ROWS], DEM_LON_TILES[pp // DEM_TILE_COLS]))
    _ensure_dem_tiles(need)
    tot, wsum = 0.0, 0.0
    for gg, wy in ((g0, 1 - fy), (g1, fy)):
        band = DEM_BANDS[gg // DEM_BAND_ROWS]
        row = gg % DEM_BAND_ROWS
        for pp, wx in ((p0, 1 - fx), (p1, fx)):
            ltile = DEM_LON_TILES[pp // DEM_TILE_COLS]
            v = _dem_px(band, ltile, row, pp % DEM_TILE_COLS)
            if v is not None:
                w = wy * wx
                tot += v * w
                wsum += w
    if wsum == 0.0:
        return None
    return tot / wsum


_ti_bytes = None
_ti_lock = threading.Lock()


def _ti_row(row):
    global _ti_bytes
    with _ti_lock:
        if _ti_bytes is None:
            if not TI_PATH.exists():
                raise UpstreamError(f"TES thermal inertia file missing: {TI_PATH}")
            _ti_bytes = TI_PATH.read_bytes()
            if len(_ti_bytes) != TI_ROWS * TI_ROW_BYTES:
                raise UpstreamError("TES TI file has unexpected size")
    off = row * TI_ROW_BYTES
    return struct.unpack_from(f">{TI_COLS}h", _ti_bytes, off)


def ti_bilinear(lat, lon):
    """TES night thermal inertia (TIU) at lat/lon, bilinear; None if no data."""
    r = clamp((90.0 - lat) * TI_PPD - 0.5, 0, TI_ROWS - 1)
    c = clamp((((lon % 360.0) + 360.0) % 360.0 + 180.0) * TI_PPD - 0.5, 0, TI_COLS - 1)
    r0, c0 = int(r), int(c)
    r1, c1 = min(r0 + 1, TI_ROWS - 1), min(c0 + 1, TI_COLS - 1)
    fy, fx = r - r0, c - c0
    rows = {r0: _ti_row(r0), r1: _ti_row(r1)}
    tot, wsum = 0.0, 0.0
    for rr, wy in ((r0, 1 - fy), (r1, fy)):
        row = rows[rr]
        for cc, wx in ((c0, 1 - fx), (c1, fx)):
            v = row[cc]
            if 0 < v < 4990:                     # 0 / 4999 = no-data sentinels
                w = wy * wx
                tot += v * w
                wsum += w
    return None if wsum == 0.0 else tot / wsum


_geol = None
_geol_lock = threading.Lock()


def _geol_grid():
    global _geol
    with _geol_lock:
        if _geol is None:
            if not GEOL_PATH.exists() or not GEOL_LEGEND.exists():
                raise UpstreamError(
                    "SIM 3292 raster missing - run the prep commands in "
                    "docs/DATA_SOURCES.md (section 'Any region on demand')")
            _geol = (GEOL_PATH.read_bytes(),
                     json.loads(GEOL_LEGEND.read_text()))
    return _geol


def geol_nearest(lat, lon):
    """SIM 3292 unit class id (or None) at lat/lon."""
    grid, _ = _geol_grid()
    r = clamp(int((90.0 - lat) * GEOL_PPD), 0, GEOL_ROWS - 1)
    c = clamp(int((((lon % 360.0) + 360.0) % 360.0 + 180.0) * GEOL_PPD), 0, GEOL_COLS - 1)
    v = grid[r * GEOL_COLS + c]
    return None if v == 255 else v


# ---- Viking MDIM 2.1 imagery (pre-decimated with GDAL, see docs) -----------
IMAGERY_PATH = ROOT / "data_raw" / "global" / "imagery.u8"
IMAGERY_PPD = 64                              # native 256 px/deg box-decimated 4x
IMAGERY_ROWS, IMAGERY_COLS = 11520, 23040     # row 0 = +90 deg, col 0 = -180 deg
IMAGERY_RES_M = 926.2                         # 4 x native 231.54 m/px

_imag_rowcache = {}


def _imag_row(row):
    b = _imag_rowcache.get(row)
    if b is None:
        if not IMAGERY_PATH.exists():
            raise UpstreamError(
                "MDIM 2.1 imagery raster missing - run the prep commands in "
                "docs/DATA_SOURCES.md (section 'Surface imagery')")
        with open(IMAGERY_PATH, "rb") as f:
            f.seek(row * IMAGERY_COLS)
            b = f.read(IMAGERY_COLS)
            if len(b) != IMAGERY_COLS:
                raise UpstreamError(f"short read on imagery row {row}")
        if len(_imag_rowcache) > 20000:
            _imag_rowcache.clear()
        _imag_rowcache[row] = b
    return b


def imagery_bilinear(lat, lon):
    """Viking MDIM 2.1 grayscale albedo (float 1..255) at a planetocentric
    lat / east lon, bilinear. NoData (0) pixels are dropped from the weights;
    if the whole 2x2 footprint is nodata, the nearest valid pixel is used
    (expanding ring search). Longitude wraps freely; the result is a real
    imagery sample unless the product truly has no data here."""
    r = clamp((90.0 - lat) * IMAGERY_PPD - 0.5, 0, IMAGERY_ROWS - 1)
    c = clamp(((lon + 180.0) % 360.0) * IMAGERY_PPD - 0.5, 0, IMAGERY_COLS - 1)
    r0, c0 = int(r), int(c)
    r1, c1 = min(r0 + 1, IMAGERY_ROWS - 1), min(c0 + 1, IMAGERY_COLS - 1)
    fy, fx = r - r0, c - c0
    rows = {r0: _imag_row(r0), r1: _imag_row(r1)}
    tot, wsum = 0.0, 0.0
    for rr, wy in ((r0, 1 - fy), (r1, fy)):
        row = rows[rr]
        for cc, wx in ((c0, 1 - fx), (c1, fx)):
            v = row[cc % IMAGERY_COLS]
            if v != 0:                           # 0 = MDIM 2.1 NoData
                w = wy * wx
                tot += v * w
                wsum += w
    if wsum > 0.0:
        return tot / wsum
    for d in range(1, 64):                       # nearest-valid fallback
        ring = [(rr, cc) for rr in range(r0 - d, r0 + d + 1)
                for cc in (c0 - d, c0 + d) if 0 <= rr < IMAGERY_ROWS]
        ring += [(rr, cc) for rr in (r0 - d, r0 + d)
                 for cc in range(c0 - d + 1, c0 + d) if 0 <= rr < IMAGERY_ROWS]
        for rr, cc in ring:
            v = _imag_row(rr)[cc % IMAGERY_COLS]
            if v != 0:
                return float(v)
    raise UpstreamError("MDIM 2.1 imagery: no valid pixel near this location")


# ---- grid assembly ----------------------------------------------------------

def roughness_rock(z2d, cell):
    """Rock proxy: |elev - 5x5 neighbourhood mean| > max(0.6 m, 0.06*cell).
    Pure-python integral-image implementation of build_grid.py's proxy,
    with a cell-size-scaled threshold (see module docstring)."""
    h, w = len(z2d), len(z2d[0])
    thr = max(0.6, 0.06 * cell)
    H, W = h + 4, w + 4
    P = [None] * (H + 1)
    P[0] = [0.0] * (W + 1)
    for i in range(H):
        rowz = z2d[min(max(i - 2, 0), h - 1)]
        prev, cur = P[i], [0.0] * (W + 1)
        s = 0.0
        for j in range(W):
            s += rowz[min(max(j - 2, 0), w - 1)]
            cur[j + 1] = prev[j + 1] + s
        P[i + 1] = cur
    out = []
    for i in range(h):
        bot = P[i + 5]
        zrow = z2d[i]
        orow = []
        for j in range(w):
            s5 = bot[j + 5] - P[i][j + 5] - bot[j] + P[i][j]
            orow.append(1 if abs(zrow[j] - s5 / 25.0) > thr else 0)
        out.append(orow)
    return out


def build_area_grid(lat, lon, size_km, cell=None, name=None):
    """Build the planning grid object for a window (the shared contract's
    /api/area payload core). Raises ValueError for bad windows, UpstreamError
    for data problems."""
    n, cell, (lat_min, lat_max, lon_min, lon_max) = window_for(lat, lon, size_km, cell)

    # elevations (row 0 = north) + thermal inertia + imagery ortho
    z_rows, ti_rows, or_rows = [], [], []
    bad_elev = 0
    for j in range(n):
        lat_j = lat_max - (j + 0.5) * (lat_max - lat_min) / n
        zr, tr, orn = [], [], []
        for i in range(n):
            lon_i = lon_min + (i + 0.5) * (lon_max - lon_min) / n
            zr.append(dem_bilinear(lat_j, lon_i))
            t = ti_bilinear(lat_j, lon_i)
            tr.append(t)
            orn.append(imagery_bilinear(lat_j, lon_i))
        z_rows.append(zr)
        ti_rows.append(tr)
        or_rows.append(orn)

    flat = [v for r in z_rows for v in r if v is not None]
    if not flat:
        raise UpstreamError("no valid MOLA elevation in this window")
    if len(flat) != n * n:
        bad_elev = n * n - len(flat)
        mean = sum(flat) / len(flat)
        z_rows = [[mean if v is None else v for v in r] for r in z_rows]

    rock = roughness_rock(z_rows, cell)

    # geology classes present -> compact ids + legend
    grid_bytes, legend = _geol_grid()
    cls_rows = []
    present = {}
    for j in range(n):
        lat_j = lat_max - (j + 0.5) * (lat_max - lat_min) / n
        cr = []
        for i in range(n):
            lon_i = lon_min + (i + 0.5) * (lon_max - lon_min) / n
            cid = geol_nearest(lat_j, lon_i)
            if cid is None:
                cid = 254                      # unmapped (should not happen)
            if cid not in present:
                present[cid] = len(present)
            cr.append(present[cid])
        cls_rows.append(cr)
    units = legend["units"]

    def unit_name(c):
        if c >= len(units):
            return "Unmapped (outside SIM 3292 coverage) - USGS SIM 3292"
        return f"{units[c]['desc']} ({units[c]['unit']}) - USGS SIM 3292"

    mineral_legend = [
        {"name": unit_name(c), "color": PALLETTE[i % len(PALLETTE)]}
        for c, i in sorted(present.items(), key=lambda kv: kv[1])]

    has_ti = any(t is not None for r in ti_rows for t in r)
    ti_flat = []
    for r in ti_rows:
        for t in r:
            ti_flat.append(int(round(t)) if t is not None else 0)

    if name is None:
        name = (f"MOLA + Viking MDIM 2.1 window {lat:.4f}, {lon:.4f} "
                f"({size_km:g} km)")
    grid = {
        "meta": {
            "name": name,
            "synthetic": False,
            "cell": cell,
            "w": n, "h": n,
            "source": ("MOLA MEGDR 128 px/deg (MGS-M-MOLA-5-MEGDR-L3-V1.0, "
                       "NASA GSFC); TES GLOBAL_TI_NIGHT_2007 "
                       "(MGS-M-TES-5-TIMAP-V1.0); USGS SIM 3292 geology; "
                       "Viking MDIM 2.1 grayscale mosaic "
                       "Mars_Viking_MDIM21_Mosaic_global_232m (USGS "
                       "Astrogeology) resampled to ~926 m/px, display "
                       "stretch 2-98 pct"),
            "layers": {"ti": has_ti, "mineral": True, "ortho": True},
            "geo": {"lat_min": round(lat_min, 6), "lat_max": round(lat_max, 6),
                    "lon_min": round(lon_min, 6), "lon_max": round(lon_max, 6),
                    "datum": "planetocentric-east"},
        },
        "elev": [round(v, 1) for r in z_rows for v in r],
        "rock": [v for r in rock for v in r],
        "pois": [],
    }
    if has_ti:
        grid["ti"] = ti_flat
    grid["mineral"] = [v for r in cls_rows for v in r]
    grid["mineralLegend"] = mineral_legend
    grid["ortho"] = [int(round(v)) for r in or_rows for v in r]
    if bad_elev:
        grid["meta"]["nodataCellsFilled"] = bad_elev
    return grid


# ---- HTTP layer --------------------------------------------------------------

class AreaHandler(BaseHTTPRequestHandler):
    server_version = "MarsWalkArea/1"

    def log_message(self, fmt, *args):       # keep the console quiet
        pass

    def _send(self, code, body, ctype="application/json", extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, code, obj, extra=None):
        self._send(code, json.dumps(obj).encode(), extra=extra)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            return self._json(200, {"ok": True, "version": API_VERSION})
        if path == "/api/area":
            return self._api_area()
        return self._static(path)

    def _api_area(self):
        q = parse_qs(urlparse(self.path).query)
        get = lambda k: q.get(k, [None])[0]
        try:
            lat, lon, size_km, cell = parse_area_params(
                get("lat"), get("lon"), get("size_km"), get("cell"))
        except ValueError as e:
            return self._json(400, {"error": str(e)})
        key = cache_key(lat, lon, size_km, cell)
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        f = CACHE_DIR / key
        if f.exists():
            body = f.read_bytes()
            return self._send(200, body, extra={"X-Cache": "hit"})
        try:
            grid = build_area_grid(lat, lon, size_km, cell)
        except ValueError as e:
            return self._json(400, {"error": str(e)})
        except UpstreamError as e:
            return self._json(502, {"error": f"upstream data failure: {e}"})
        body = json.dumps({"grid": grid}, separators=(",", ":")).encode()
        tmp = f.with_suffix(".part")
        tmp.write_bytes(body)
        tmp.replace(f)
        return self._send(200, body, extra={"X-Cache": "miss"})

    def _static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        path = posixpath.normpath(path).lstrip("/")
        full = (WEB_ROOT / path).resolve()
        if not str(full).startswith(str(WEB_ROOT.resolve())) or not full.is_file():
            return self._json(404, {"error": "not found"})
        ctype = mimetypes.guess_type(full.name)[0] or "application/octet-stream"
        self._send(200, full.read_bytes(), ctype)


def main(argv=None):
    ap = argparse.ArgumentParser(description="MarsWalk area server (stdlib only)")
    ap.add_argument("--port", type=int, default=8100)
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args(argv)
    if not WEB_ROOT.is_dir():
        sys.exit(f"web/ not found at {WEB_ROOT}")
    print(f"MarsWalk area server on http://{a.host}:{a.port}/  "
          f"(api: /api/health, /api/area?lat=&lon=&size_km=[&cell=])")
    ThreadingHTTPServer((a.host, a.port), AreaHandler).serve_forever()


if __name__ == "__main__":
    main()
