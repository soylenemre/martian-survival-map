#!/usr/bin/env python3
"""
Generate a SYNTHETIC Mars-like study area for MarsWalk Atlas.

IMPORTANT: this is NOT real Martian terrain. It is a procedurally generated
stand-in (a gentle mound flank, a crater, a scarp with one pass, a
boxwork-like ridge network, a dune field) so the planner, the layers and the
UI can be developed and demoed before real NASA rasters are prepared.
Replace it with real data using tools/build_grid.py.

Output: data/grid.json and data/grid.js (window.MARS_GRID = ...).
grid.js lets index.html work by double-click, without a web server.
"""
import argparse
import json
from pathlib import Path

import numpy as np

W = H = 200
CELL = 10.0  # metres per cell -> 2 km x 2 km


def smooth(t):
    return t * t * (3 - 2 * t)


def sig(x):
    return 1.0 / (1.0 + np.exp(-x))


def value_noise(w, h, scale, rng):
    gh, gw = int(h / scale) + 3, int(w / scale) + 3
    g = rng.random((gh, gw))
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    x, y = xs / scale, ys / scale
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = smooth(x - x0), smooth(y - y0)
    a = g[y0, x0] * (1 - fx) + g[y0, x0 + 1] * fx
    b = g[y0 + 1, x0] * (1 - fx) + g[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def fbm(w, h, base_scale, octaves, rng, persistence=0.5):
    total = np.zeros((h, w))
    amp, norm, sc = 1.0, 0.0, float(base_scale)
    for _ in range(octaves):
        total += amp * value_noise(w, h, max(sc, 2.0), rng)
        norm += amp
        amp *= persistence
        sc /= 2.0
    return total / norm


def worley(w, h, npts, rng):
    pts = rng.random((npts, 2)) * [w, h]
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    d = np.sqrt((xs[..., None] - pts[:, 0]) ** 2 + (ys[..., None] - pts[:, 1]) ** 2)
    d.sort(axis=2)
    return d[..., 0], d[..., 1]


POIS = [
    # row, col are cells of the output grid (row 0 = north)
    dict(id="hab", type="habitat", name="Habitat (landing site)", row=165, col=30,
         desc="Crew habitat and ascent vehicle. Every route starts and ends here."),
    dict(id="rim", type="geology", name="Crater rim viewpoint", row=150, col=87,
         desc="Raised rim of the small crater: panoramic view of the plain and the scarp; "
              "good place to image the route ahead.",
         sci="Crater wall stratigraphy, wide-angle imaging"),
    dict(id="dune", type="sample", name="Dune-edge soil sample", row=92, col=64,
         desc="Edge of a low-thermal-inertia dune field. Sample here, do NOT walk into the "
              "dune: fine sand slows the suit and may trap a wheel or boot.",
         sci="Aeolian sand grain size, soil chemistry"),
    dict(id="clay", type="spectral", name="Clay-bearing outcrop", row=30, col=70,
         desc="Spectral signal of phyllosyllicates (clay minerals) - a water-related target.",
         sci="Clay mineralogy, past water"),
    dict(id="layer", type="geology", name="Layered sedimentary outcrop", row=45, col=45,
         desc="Exposed layered bedrock with sulfate signal.",
         sci="Layer-by-layer record of ancient environments"),
    dict(id="box", type="geology", name="Boxwork ridge cluster", row=70, col=160,
         desc="Network of resistant ridges forming polygonal boxes on the plateau. "
              "Reachable only through the pass in the scarp.",
         sci="Boxwork formation: mineral-cemented fractures, groundwater history"),
]

MINERALS = [
    dict(name="Basaltic / unaltered", color="#8d6e63"),
    dict(name="Sulfate-bearing", color="#ffd54f"),
    dict(name="Clay-bearing (phyllosilicate)", color="#4fc3f7"),
    dict(name="Dust / sand cover", color="#ce93d8"),
]


def build(seed=7):
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:H, 0:W].astype(float)  # ys = row (south), xs = col (east)

    # --- elevation (metres) -------------------------------------------------
    z = 45 * (xs / W) ** 1.2 + 15 * ((H - ys) / H)          # regional tilt
    cr, cc, R = 150, 55, 32                                   # crater
    r = np.hypot(ys - cr, xs - cc)
    z += -22 * np.clip(1 - (r / R) ** 2, 0, None) + 5 * np.exp(-(((r - R) / 4.0)) ** 2)

    scarp_x = 108 + 12 * np.sin(ys / 28)                      # scarp with a pass at row ~105
    amp = 40 * (1 - 0.88 * np.exp(-(((ys - 105) / 12) ** 2)))
    z += amp / (1 + np.exp(-(xs - scarp_x) / 1.5))

    z += 12 * (fbm(W, H, 50, 4, rng) - 0.5)                 # undulation
    z += 1.2 * (fbm(W, H, 6, 3, rng) - 0.5)                 # fine texture

    # boxwork: polygonal ridge network on the plateau
    f1, f2 = worley(W, H, 70, rng)
    edge = np.exp(-(((f2 - f1) / 1.6) ** 2))
    rm = sig((xs - 125) / 6) * sig((190 - xs) / 6) * sig((ys - 30) / 6) * sig((110 - ys) / 6)
    z += 3.5 * edge * rm

    # dune field
    dune = np.clip(1 - np.hypot((ys - 100) / 12, (xs - 55) / 18), 0, 1)
    dune = smooth(dune)
    z += 1.5 * dune * np.sin(xs / 2.2 + ys / 5)

    # --- boulders (rock mask) ----------------------------------------------
    talus = np.exp(-(((xs - scarp_x) / 6.0) ** 2)) * (amp / 40.0) ** 2
    rim = np.exp(-(((r - R) / 5.0) ** 2))
    cluster = fbm(W, H, 10, 2, rng)
    p = 0.015 + 0.55 * talus + 0.25 * rim + 0.25 * (edge * rm > 0.7)
    rock = (rng.random((H, W)) < p * (cluster > 0.45)).astype(np.uint8)
    for _ in range(22):                                       # boulder fields
        cy, cx, rad = rng.integers(10, H - 10), rng.integers(10, W - 10), rng.integers(3, 7)
        m = np.hypot(ys - cy, xs - cx) < rad
        rock[m & (rng.random((H, W)) < 0.55)] = 1

    # --- thermal inertia (TIU proxy) ---------------------------------------
    ti = 235 + 30 * (fbm(W, H, 20, 3, rng) - 0.5) * 2
    ti = ti * (1 - dune) + (120 + 25 * fbm(W, H, 8, 2, rng)) * dune
    ti += 220 * np.clip(edge * rm, 0, 1) + 150 * talus
    ti[rock == 1] = 450
    ti = np.clip(ti, 80, 600)

    # --- mineral class (spectral proxy) ------------------------------------
    mineral = np.zeros((H, W), dtype=np.uint8)
    mineral[(rm > 0.5) & (edge > 0.15)] = 1
    mineral[np.hypot(ys - 45, xs - 45) < 9] = 1
    mineral[np.hypot(ys - 30, xs - 70) < 11] = 2
    mineral[dune > 0.25] = 3

    # the pass through the scarp must be open (it is the only way up to the plateau)
    rock[(np.abs(ys - 105) <= 7) & (xs >= 80) & (xs <= 130)] = 0

    # keep habitat and science stops accessible
    for poi in POIS:
        rad = 10 if poi["id"] == "hab" else 3
        m = np.hypot(ys - poi["row"], xs - poi["col"]) <= rad
        rock[m] = 0
    # --- optical orthophoto proxy (greyscale 0-255) -------------------------
    # "Photograph" the synthetic terrain from the same NW sun used for shading:
    # an albedo texture (bright dust, darker plateau rock, boulder specks)
    # multiplied by a lambertian shading of the final surface.
    dzdy, dzdx = np.gradient(z, CELL)                  # south- and east-positive
    az, alt = np.deg2rad(315.0), np.deg2rad(32.0)
    lx, ly, lz = np.sin(az) * np.cos(alt), np.cos(az) * np.cos(alt), np.sin(alt)
    nl = np.sqrt(dzdx ** 2 + dzdy ** 2 + 1.0)
    shade = np.clip((-dzdx * lx + dzdy * ly + lz) / nl, 0, 1)
    albedo = 0.55 + 0.30 * (fbm(W, H, 16, 4, rng) - 0.5)
    albedo += 0.20 * dune                               # dust / sand is bright
    albedo -= 0.12 * rm                                 # exposed boxwork is darker
    albedo[rock == 1] -= 0.18                           # boulder shadows
    ortho = np.clip(255 * albedo * (0.35 + 0.85 * shade), 0, 255).astype(np.uint8)

    return z, rock, ti, mineral, ortho


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="web/data", help="output directory")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()

    z, rock, ti, mineral, ortho = build(a.seed)
    grid = {
        "meta": {
            "name": "SYNTHETIC DEMO AREA (not real Mars terrain)",
            "synthetic": True,
            "cell": CELL, "w": W, "h": H,
            "source": "tools/make_demo_grid.py (procedural)",
            "layers": {"ti": True, "mineral": True, "ortho": True},
        },
        "elev": np.round(z, 1).ravel().tolist(),
        "rock": rock.ravel().astype(int).tolist(),
        "ti": np.round(ti, 0).ravel().astype(int).tolist(),
        "mineral": mineral.ravel().astype(int).tolist(),
        "ortho": ortho.ravel().astype(int).tolist(),
        "pois": POIS,
    }
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(grid, separators=(",", ":"))
    (out / "grid.json").write_text(txt)
    (out / "grid.js").write_text("window.MARS_GRID = " + txt + ";\n")
    print(f"wrote {out/'grid.json'} and grid.js  ({len(txt)/1024:.0f} KiB), "
          f"elev {z.min():.1f}..{z.max():.1f} m, rock cells {int(rock.sum())}, "
          f"ortho {ortho.min()}..{ortho.max()}")


if __name__ == "__main__":
    main()
