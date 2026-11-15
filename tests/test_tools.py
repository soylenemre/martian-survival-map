"""Tests for the Python data tools. Run:  python3 -m unittest tests/test_tools.py"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"


def run(*args):
    return subprocess.run([sys.executable, "-I", *map(str, args)], capture_output=True, text=True)


class DemoGridTest(unittest.TestCase):
    def test_demo_grid_schema(self):
        with tempfile.TemporaryDirectory() as d:
            r = run(TOOLS / "make_demo_grid.py", "--out", d)
            self.assertEqual(r.returncode, 0, r.stderr)
            g = json.loads((Path(d) / "grid.json").read_text())
            n = g["meta"]["w"] * g["meta"]["h"]
            for key in ("elev", "rock", "ti", "mineral", "ortho"):
                self.assertEqual(len(g[key]), n, key)
            self.assertTrue(all(0 <= v <= 255 for v in g["ortho"]))
            self.assertTrue(g["meta"]["layers"]["ortho"])
            self.assertTrue(g["meta"]["synthetic"])
            self.assertTrue(any(p["type"] == "habitat" for p in g["pois"]))
            js = (Path(d) / "grid.js").read_text()
            self.assertTrue(js.startswith("window.MARS_GRID = "))

    def test_deterministic(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            run(TOOLS / "make_demo_grid.py", "--out", a)
            run(TOOLS / "make_demo_grid.py", "--out", b)
            self.assertEqual((Path(a) / "grid.json").read_text(), (Path(b) / "grid.json").read_text())


class BuildGridTest(unittest.TestCase):
    def write_asc(self, path, arr, cell):
        with open(path, "w") as f:
            f.write(f"ncols {arr.shape[1]}\nnrows {arr.shape[0]}\nxllcorner 0\nyllcorner 0\n"
                    f"cellsize {cell}\nNODATA_value -9999\n")
            np.savetxt(f, arr, fmt="%.3f")

    def test_asc_to_grid_with_downsampling_and_window(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            yy, xx = np.mgrid[0:100, 0:120]
            dem = 0.5 * xx + 0.2 * yy
            ti = np.full(dem.shape, 300.0)
            mineral = (xx > 60).astype(int)
            rock = np.zeros(dem.shape)
            rock[10:12, 10:12] = 1
            self.write_asc(d / "dem.asc", dem, 5)
            self.write_asc(d / "ti.asc", ti, 5)
            self.write_asc(d / "min.asc", mineral, 5)
            self.write_asc(d / "rock.asc", rock, 5)
            pois = [{"id": "hab", "type": "habitat", "name": "H", "row": 5, "col": 5, "desc": ""}]
            (d / "pois.json").write_text(json.dumps(pois))
            r = run(TOOLS / "build_grid.py", "--dem", d / "dem.asc", "--ti", d / "ti.asc",
                    "--mineral", d / "min.asc", "--mineral-legend", "a,b", "--rock", d / "rock.asc",
                    "--cell", 10, "--window", 0, 0, 80, 100, "--pois", d / "pois.json", "--out", d / "out")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            g = json.loads((d / "out" / "grid.json").read_text())
            self.assertEqual((g["meta"]["w"], g["meta"]["h"], g["meta"]["cell"]), (50, 40, 10.0))
            self.assertFalse(g["meta"]["synthetic"])
            z = np.array(g["elev"]).reshape(40, 50)
            expected = dem[:80, :100].reshape(40, 2, 50, 2).mean(axis=(1, 3))
            self.assertTrue(np.allclose(z, expected, atol=0.06))
            self.assertEqual(len(g["mineralLegend"]), 2)
            rk = np.array(g["rock"]).reshape(40, 50)
            self.assertEqual(rk[5, 5], 0)   # cleared at the habitat POI
            self.assertEqual(len(g["ti"]), 2000)

    def test_mismatched_raster_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            self.write_asc(d / "dem.asc", np.zeros((20, 20)), 10)
            self.write_asc(d / "ti.asc", np.zeros((10, 10)), 10)
            r = run(TOOLS / "build_grid.py", "--dem", d / "dem.asc", "--ti", d / "ti.asc", "--out", d / "o")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("shape", r.stderr + r.stdout)


    def test_geo_writes_meta_geo(self):
        with tempfile.TemporaryDirectory() as d:
            dem = Path(d) / "dem.asc"
            self.write_asc(dem, np.arange(16, dtype=float).reshape(4, 4), 10.0)
            r = run(TOOLS / "build_grid.py", "--dem", dem, "--out", d,
                    "--geo", "-4.9834,-4.9220,137.3566,137.4180")
            self.assertEqual(r.returncode, 0, r.stderr)
            g = json.loads((Path(d) / "grid.json").read_text())
            self.assertEqual(g["meta"]["geo"], {
                "lat_min": -4.9834, "lat_max": -4.922,
                "lon_min": 137.3566, "lon_max": 137.418,
                "datum": "planetocentric-east"})

    def test_geo_rejects_bad_ordering(self):
        with tempfile.TemporaryDirectory() as d:
            dem = Path(d) / "dem.asc"
            self.write_asc(dem, np.zeros((4, 4)), 10.0)
            for bad in ("-4.92,-4.98,137.35,137.41",   # lat_min >= lat_max
                        "0,91,0,1",                     # lat beyond +/-90
                        "0,1,137.42,137.36",            # lon_min >= lon_max
                        "0,1,2"):                       # wrong arity
                r = run(TOOLS / "build_grid.py", "--dem", dem, "--out", d, "--geo", bad)
                self.assertNotEqual(r.returncode, 0, bad)
                self.assertIn("geo", r.stderr + r.stdout, bad)

    def test_no_geo_flag_leaves_meta_without_geo(self):
        with tempfile.TemporaryDirectory() as d:
            dem = Path(d) / "dem.asc"
            self.write_asc(dem, np.zeros((4, 4)), 10.0)
            r = run(TOOLS / "build_grid.py", "--dem", dem, "--out", d)
            self.assertEqual(r.returncode, 0, r.stderr)
            g = json.loads((Path(d) / "grid.json").read_text())
            self.assertNotIn("geo", g["meta"])


    def test_ortho_band(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            yy, xx = np.mgrid[0:40, 0:50]
            dem = 0.1 * xx
            ortho = (255 * (xx * 2 + yy) % 256).astype(float)
            self.write_asc(d / "dem.asc", dem, 10)
            self.write_asc(d / "ortho.asc", ortho, 10)
            r = run(TOOLS / "build_grid.py", "--dem", d / "dem.asc", "--ortho", d / "ortho.asc", "--out", d / "out")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            g = json.loads((d / "out" / "grid.json").read_text())
            self.assertTrue(g["meta"]["layers"]["ortho"])       # meta flag set
            self.assertFalse(g["meta"]["layers"]["ti"])         # absent layers stay off
            o = np.array(g["ortho"])
            self.assertEqual(o.size, 40 * 50)                   # same w*h as the grid
            self.assertEqual(o.dtype.kind, "i")                 # integers
            self.assertTrue(((o >= 0) & (o <= 255)).all())      # clipped to byte range
            expected = np.rint(np.clip(ortho, 0, 255)).astype(int).ravel()
            self.assertTrue((o == expected).all())              # values pass through


class AreaMathTest(unittest.TestCase):
    """Pure, offline checks of the on-demand window sizing / bbox math
    (the core shared by tools/serve_area.py and tools/fetch_area.py)."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(TOOLS))
        import serve_area
        cls.S = serve_area

    def test_nice_rounding(self):
        S = self.S
        self.assertEqual(S.nice(1.0), 1)
        self.assertEqual(S.nice(10.2), 10)      # 10.2 -> 10 (nearest of 10)
        self.assertEqual(S.nice(83.3), 100)     # 30000/360 -> 100
        self.assertEqual(S.nice(278.0), 200)    # closer to 200 than 500
        self.assertEqual(S.nice_ceil(463), 500)
        self.assertEqual(S.nice_ceil(1), 1)
        self.assertEqual(S.nice_ceil(100), 100)

    def test_auto_cell_never_below_source_res(self):
        S = self.S
        self.assertEqual(S.auto_cell(30), 500)    # nice(83)=100 < 463 m floor
        self.assertEqual(S.auto_cell(150), 500)   # nice(417)=500
        self.assertEqual(S.auto_cell(300), 1000)  # nice(833)=1000
        self.assertEqual(S.auto_cell(4), 500)     # tiny windows clamp to source

    def test_window_for_shape_and_bbox(self):
        S = self.S
        n, cell, (lat_min, lat_max, lon_min, lon_max) = S.window_for(-4.9527, 137.3873, 30)
        self.assertEqual((n, cell), (60, 500))
        self.assertAlmostEqual((lat_max - lat_min) * S.M_PER_DEG, n * cell, delta=1.0)
        # square on the ground: lon span = lat span / cos(lat)
        import math
        self.assertAlmostEqual(
            (lon_max - lon_min) * S.M_PER_DEG * math.cos(math.radians(-4.9527)),
            n * cell, delta=1.0)
        self.assertAlmostEqual((lat_min + lat_max) / 2, -4.9527, places=6)

    def test_window_for_explicit_cell(self):
        n, cell, _ = self.S.window_for(18.44, 77.45, 30, 300)
        self.assertEqual((n, cell), (100, 300))

    def test_poles_rejected(self):
        with self.assertRaises(ValueError):
            self.S.window_for(89.5, 0, 30)       # window would cross +88
        with self.assertRaises(ValueError):
            self.S.window_for(-87.0, 0, 300)     # big window past -88

    def test_antimeridian_bbox_stays_continuous(self):
        S = self.S
        _, _, (lat_min, _, lon_min, lon_max) = S.window_for(0.0, 179.9, 30)
        self.assertGreater(lon_max, 180.0)       # continuous east, no wrap jump
        self.assertLess(lon_min, 180.0)

    def test_parse_area_params(self):
        S = self.S
        self.assertEqual(S.parse_area_params("-4.95", "137.39", "30", None),
                         (-4.95, 137.39, 30.0, None))
        self.assertEqual(S.parse_area_params("18.44", "226.2", "100", "750"),
                         (18.44, 226.2, 100.0, 750))
        for bad in ((None, "1", "30", None), ("0", "0", "3", None),
                    ("0", "0", "301", None), ("0", "0", "30", "5"),
                    ("91", "0", "30", None), ("nan", "0", "30", None)):
            with self.assertRaises(ValueError, msg=str(bad)):
                S.parse_area_params(*bad)

    def test_cache_key_rounds_params(self):
        S = self.S
        self.assertEqual(S.cache_key(-4.9527, 137.3873, 30.0, None),
                         S.cache_key(-4.95271, 137.38729, 30.00004, None))
        self.assertIn("area_", S.cache_key(0, 0, 30, None))



class ImageryOrthoTest(unittest.TestCase):
    """Offline checks of the MDIM 2.1 imagery sampler and the new ortho band
    in build_area_grid, using a tiny synthetic imagery raster (no network,
    no data files)."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(TOOLS))
        import serve_area
        cls.S = serve_area

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.S._imag_rowcache.clear()

    def patch(self, name, value):
        old = getattr(self.S, name)
        self.addCleanup(setattr, self.S, name, old)
        setattr(self.S, name, value)

    def write_imagery(self, rows, cols, fill):
        """Write a uint8 imagery raster; fill(r, c) -> pixel value."""
        p = Path(self.tmp.name) / "imagery.u8"
        p.write_bytes(bytes(fill(r, c) for r in range(rows) for c in range(cols)))
        self.patch("IMAGERY_PATH", p)
        return p

    # -- sampler math on a 90 x 180 synthetic globe (0.5 px/deg) ----------

    @property
    def geo(self):
        return {"ppd": 0.5, "rows": 90, "cols": 180}

    def pat(self, r, c):
        return (r * self.geo["cols"] + c) % 251 + 2      # 2..252, never 0

    def install_full_globe(self):
        self.patch("IMAGERY_PPD", self.geo["ppd"])
        self.patch("IMAGERY_ROWS", self.geo["rows"])
        self.patch("IMAGERY_COLS", self.geo["cols"])
        self.write_imagery(self.geo["rows"], self.geo["cols"], self.pat)

    def test_imagery_bilinear_pixel_center(self):
        S = self.S
        self.install_full_globe()
        # lat 0 / lon 0 -> r = 44.5, c = 89.5: mean of the 4 surrounding pixels
        g = self.geo
        r, c = 44.5, 89.5
        r0, c0 = int(r), int(c)
        exp = (self.pat(r0, c0) + self.pat(r0, c0 + 1) +
               self.pat(r0 + 1, c0) + self.pat(r0 + 1, c0 + 1)) / 4.0
        self.assertAlmostEqual(S.imagery_bilinear(0.0, 0.0), exp, places=6)

    def test_imagery_bilinear_lon_wraps(self):
        S = self.S
        self.install_full_globe()
        self.assertEqual(S.imagery_bilinear(10.0, 179.5),
                         S.imagery_bilinear(10.0, -180.5))
        self.assertEqual(S.imagery_bilinear(10.0, 180.5),
                         S.imagery_bilinear(10.0, -179.5))
        self.assertEqual(S.imagery_bilinear(10.0, 360.0),
                         S.imagery_bilinear(10.0, 0.0))

    def test_imagery_bilinear_clamps_bounding_box(self):
        S = self.S
        self.install_full_globe()
        for lat, lon in ((89.999, 179.999), (-89.999, -179.999),
                         (89.999, -179.999), (-89.999, 179.999)):
            v = S.imagery_bilinear(lat, lon)
            self.assertGreaterEqual(v, 2.0)
            self.assertLessEqual(v, 252.0)

    # -- no-data handling: all-zero raster except one valid pixel ----------

    def test_imagery_nodata_falls_back_to_nearest_valid(self):
        S = self.S
        rows, cols = 90, 180
        self.patch("IMAGERY_PPD", 0.5)
        self.patch("IMAGERY_ROWS", rows)
        self.patch("IMAGERY_COLS", cols)
        self.write_imagery(rows, cols, lambda r, c: 137 if (r, c) == (10, 20) else 0)
        # footprint (rows 9..10, cols 18..19) is all nodata -> nearest valid
        # pixel (10, 20) is found on ring d=2 and returned
        self.assertEqual(S.imagery_bilinear(71.0, -143.0), 137.0)

    def test_imagery_missing_file_raises_upstream(self):
        S = self.S
        self.patch("IMAGERY_PATH", Path(self.tmp.name) / "absent.u8")
        self.patch("IMAGERY_PPD", 0.5)
        self.patch("IMAGERY_ROWS", 90)
        self.patch("IMAGERY_COLS", 180)
        with self.assertRaises(S.UpstreamError):
            S.imagery_bilinear(0.0, 0.0)

    # -- build_area_grid integration (all raster sources stubbed) ----------

    def test_build_area_grid_has_real_ortho_band(self):
        S = self.S
        self.install_full_globe()
        self.patch("dem_bilinear", lambda lat, lon: 1000.0 + 10.0 * lat)
        self.patch("ti_bilinear", lambda lat, lon: 200.0)
        self.patch("geol_nearest", lambda lat, lon: 7)
        self.patch("_geol_grid", lambda: (b"", {"units": []}))
        grid = S.build_area_grid(0.0, 0.0, 100)          # 200 x 200 cells
        ortho = grid["ortho"]
        self.assertTrue(grid["meta"]["layers"]["ortho"])
        self.assertIn("MDIM 2.1", grid["meta"]["source"])
        self.assertIn("Viking", grid["meta"]["name"])
        self.assertEqual(len(ortho), grid["meta"]["w"] * grid["meta"]["h"])
        self.assertTrue(all(isinstance(v, int) and 0 <= v <= 255 for v in ortho))
        # the 100 km window spans several imagery pixels -> non-constant band
        self.assertGreater(len(set(ortho)), 10)

    def test_build_area_grid_ortho_deterministic(self):
        S = self.S
        self.install_full_globe()
        self.patch("dem_bilinear", lambda lat, lon: 0.0)
        self.patch("ti_bilinear", lambda lat, lon: None)
        self.patch("geol_nearest", lambda lat, lon: 3)
        self.patch("_geol_grid", lambda: (b"", {"units": []}))
        a = S.build_area_grid(10.0, 20.0, 30)
        b = S.build_area_grid(10.0, 20.0, 30)
        self.assertEqual(a["ortho"], b["ortho"])


class GlobeAssetsTest(unittest.TestCase):
    """tools/make_globe_assets.py: MOLA -> packed 16-bit height PNG + global.json."""

    PNG = "mars_height.png"

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name)
        r = run(TOOLS / "make_globe_assets.py", "--out", cls.out)
        if r.returncode != 0:  # fail loudly with the tool's own stderr
            raise AssertionError(f"make_globe_assets.py failed:\n{r.stdout}\n{r.stderr}")
        cls.png = cls.out / cls.PNG
        cls.meta = json.loads((cls.out / "global.json").read_text())
        cls.zmin, cls.zmax = cls.meta["height_range"]
        cls.z = cls.decode_height_png(cls.png)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @staticmethod
    def _png_unfilter(raw, w, h, bpp):
        # PNG unfilter for color type 2 (RGB), bit depth 8, single IDAT stream.
        stride = w * bpp
        ftb = {0: lambda a, b, c: 0, 1: lambda a, b, c: a,
               2: lambda a, b, c: b, 3: lambda a, b, c: c,
               4: lambda a, b, c: (a + b - c) // 2}
        out = bytearray()
        pos = 0
        prev = bytearray(stride)
        for _ in range(h):
            ft = raw[pos]
            line = bytearray(raw[pos + 1:pos + 1 + stride])
            pos += 1 + stride
            paeth = ftb[4]
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                if ft == 0:
                    pass
                elif ft == 1:
                    line[i] = (line[i] + a) & 0xFF
                elif ft == 2:
                    line[i] = (line[i] + b) & 0xFF
                elif ft == 3:
                    line[i] = (line[i] + ((a + b) >> 1)) & 0xFF
                else:
                    p = a + b - c
                    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                    pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                    line[i] = (line[i] + pr) & 0xFF
            out += line
            prev = line
        return bytes(out)

    @classmethod
    def decode_height_png(cls, path):
        data = path.read_bytes()
        try:
            import PIL.Image as PILImage
            img = PILImage.open(path).convert("RGB")
            arr = np.asarray(img, dtype=np.uint8)
        except ImportError:
            # minimal PNG reader (color type 2, 8-bit, non-interlaced)
            import struct, zlib
            assert data[:8] == b"\x89PNG\r\n\x1a\n"
            pos, idat, w, h = 8, b"", 0, 0
            while pos < len(data):
                ln, typ = struct.unpack(">I4s", data[pos:pos + 8])
                chunk = data[pos + 8:pos + 8 + ln]
                if typ == b"IHDR":
                    w, h, depth, ctype = struct.unpack(">IIBB", chunk[:10])
                    assert (depth, ctype) == (8, 2), (depth, ctype)
                elif typ == b"IDAT":
                    idat += chunk
                pos += 12 + ln
            raw = zlib.decompress(idat)
            arr = np.frombuffer(cls._png_unfilter(raw, w, h, 3), dtype=np.uint8)
            arr = arr.reshape(h, w, 3)
        v = arr[:, :, 0].astype(np.uint32) * 256 + arr[:, :, 1]
        zmin, zmax = cls.zmin, cls.zmax  # set before decode calls
        return zmin + v.astype(np.float64) * (zmax - zmin) / 65535.0

    def test_outputs_exist_and_json_keys(self):
        self.assertTrue(self.png.exists(), "mars_height.png missing")
        # ~3.0 MB is the measured lossless floor for the contract packing
        # (R=hi, G=lo, B=0 at 2048x1024; MOLA's low byte carries real signal).
        self.assertLessEqual(self.png.stat().st_size, 3_200_000, "height PNG too big")
        self.assertEqual(self.meta["height"], self.PNG)
        hr = self.meta["height_range"]
        self.assertEqual(len(hr), 2)
        self.assertIsInstance(hr[0], int)
        self.assertIsInstance(hr[1], int)
        self.assertLess(hr[0], hr[1])

    def test_height_range_matches_decoded_extremes(self):
        rng = self.zmax - self.zmin
        eps = rng / 65535.0 * 1.5 + 1.0
        self.assertGreaterEqual(float(self.z.min()), self.zmin - eps)
        self.assertLessEqual(float(self.z.min()), self.zmin + eps)
        self.assertGreaterEqual(float(self.z.max()), self.zmax - eps)
        self.assertLessEqual(float(self.z.max()), self.zmax + eps)
        # v = 0 and v = 65535 must actually be present
        self.assertEqual(int(round((float(self.z.min()) - self.zmin) / rng * 65535)), 0)
        self.assertEqual(int(round((float(self.z.max()) - self.zmin) / rng * 65535)), 65535)

    def test_sample_points_olympus_and_hellas(self):
        def at(lat, lon):
            r = int(round((90.0 - lat) / 180.0 * self.z.shape[0]))
            c = int(round((lon + 180.0) / 360.0 * self.z.shape[1]))
            return r, c
        def window_max(lat, lon, rad=6):
            r, c = at(lat, lon)
            win = self.z[r - rad:r + rad + 1, c - rad:c + rad + 1]
            return float(win.max())
        def window_min(lat, lon, rad=6):
            r, c = at(lat, lon)
            win = self.z[r - rad:r + rad + 1, c - rad:c + rad + 1]
            return float(win.min())
        olympus = window_max(18.65, -133.8)          # 226.2 E in -180..180 frame
        self.assertGreaterEqual(olympus, 21200 - 1500, f"Olympus too low: {olympus}")
        self.assertLessEqual(olympus, 21200 + 1500, f"Olympus too high: {olympus}")
        hellas = window_min(-42.4, 70.5)
        self.assertGreaterEqual(hellas, -7500 - 1500, f"Hellas too deep: {hellas}")
        self.assertLessEqual(hellas, -7500 + 1500, f"Hellas too shallow: {hellas}")

    def test_pole_rows_filled_from_edge(self):
        # rows beyond +/-88 deg must be filled by repeating the edge row:
        # the top band (and bottom band) is constant, and the two caps differ.
        top = self.z[:9]
        bot = self.z[-9:]
        self.assertTrue(np.all(top == top[:1]), "north polar band not constant-filled")
        self.assertTrue(np.all(bot == bot[:1]), "south polar band not constant-filled")
        self.assertNotEqual(float(top[0, 0]), float(bot[0, 0]), "caps should differ")


if __name__ == "__main__":
    unittest.main()
