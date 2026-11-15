# MarsWalk Atlas

**A hyper-local EVA route planner for the first Marswalk.**
Built for the 2026 NASA Space Apps Challenge, *Interplanetary Survival Guide: Martian Map*.

![MarsWalk Atlas](docs/screenshot-main.png)

> **Read this first.** The data bundled in `web/data/` is **real NASA data**: a 3.6 × 3.6 km window of the Mount Sharp "boxwork country" in Gale crater — elevation from HiRISE DTM `DTEEC_019698_1750_019988_1750_U01` with the co-registered `ESP_019698_1750_RED_C_01_ORTHO` greyscale orthoimage, TES thermal inertia, and the USGS-NASA SIM 3292 geologic map. Full provenance, processing steps and honest caveats: [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md). (`tools/make_demo_grid.py` can regenerate a synthetic demo area for offline development.)

## What it does

The challenge asks for a layered, integrated view of a location or route that helps an astronaut plan a safe Marswalk with real science goals. MarsWalk Atlas turns that into a working tool:

1. **Layers.** An optical base image (orthophoto-style greyscale, when the grid includes one), topography (elevation + hillshade), derived slope hazard, boulders with a clearance buffer, thermal inertia (soft-ground proxy) and a mineral/spectral class map. Each has an opacity slider.
2. **Science stops and free routing.** Pick targets (or click the map to add your own), each with a description, a science objective and a rover point-of-view photo slot. The route start is free too: press **Set start** (or use *Set as start* in any stop popup) and any cell becomes the EVA origin — the return margin is always computed back to *that* point. By default the habitat is the start, exactly as before.
3. **Route planning.** Finds the cheapest *visiting order* for all stops (exact search for up to 7 stops) and the safest path between them, avoiding too-steep ground and boulders, and slowing down on soft ground.
4. **Safety numbers.** Walking time, science time, ascent, steepest step, radiation dose, and, most importantly, the **return margin**: at every point on the route, *how much EVA time would be left if the crew had to turn around and walk back to the start right now?* A negative margin anywhere makes the plan **NO-GO**.
5. **Global Mars view — a real 3D globe.** The **Mars** button opens a full-screen interactive Mars globe rendered in WebGL (three.js, bundled): real MOLA elevations displace the sphere's vertices, so Olympus Mons, Valles Marineris and the Hellas basin read as actual terrain, with a **Relief ×** vertical-exaggeration slider (0–60×, default 25×). The shape is real; the exaggeration is a visual choice, not a measurement. Click anywhere for planetocentric coordinates, and named feature labels fly the view to that place and select its coordinates. If WebGL is unavailable the button falls back to the flat Leaflet relief map. The base image toggles with two small chips — **Relief** / **Surface** (the `"imagery"` key in `web/data/global/global.json`): **Surface** is the default, the choice is remembered for the session, and if the mosaic is missing or fails to load the app quietly falls back to relief with a one-time notice (the mosaic's exact product facts live in [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md)). From the same panel you either load a real-data study-area grid straight into the app from the local area server (`GET /api/area?lat=&lon=&size_km=&cell=`, enabled when `GET /api/health` answers `{"ok":true}`), or copy the ready-made `python3 tools/fetch_area.py --lat … --lon … --size_km …` command and build the same grid offline. If the basemap asset or the server is missing the panel degrades gracefully: coordinates can still be typed by hand.
6. **3D terrain view of the loaded area.** The **3D terrain** button turns the loaded study area into a rotatable, zoomable 3D mesh (WebGL): the map's own hillshaded texture draped over the elevation grid, the planned route and its stop markers drawn in 3D, and the same **Relief ×** exaggeration slider. The mesh geometry is the real DEM — the exaggeration only scales the display — and without WebGL the button says so instead of failing silently.
7. **Walk simulation and astronaut display.** Scrub or play the route and watch an astronaut-style readout (next target, bearing arrow, distance, slope, EVA clock, return time, margin, dose; planetocentric lat/lon when the grid carries `meta.geo`). **HUD mode** restyles it as a helmet-visor concept.
8. **Export** the route as JSON or CSV (the JSON gains the study-area geo bbox and per-vertex lat/lon when `meta.geo` is present).

![HUD mode](docs/screenshot-hud.png)

![3D globe](docs/screenshot-globe.png)

![3D terrain](docs/screenshot-terrain3d.png)

### Real coordinates

Grids produced by the tools pipeline can carry `meta.geo` — the planetocentric bounding box of the grid edges (`lat_min/lat_max/lon_min/lon_max`, east-positive). When it is present, the readout bar, marker tooltips and popups, the HUD card and the JSON export show real planetocentric lat/lon (cell centre: `lon = lon_min + (col+0.5)/w·(lon_max−lon_min)`, `lat = lat_max − (row+0.5)/h·(lat_max−lat_min)`). Without `meta.geo` the app keeps the plain local-metre frame, so old grids and the offline demo work unchanged.

### How it maps to the challenge text

| Challenge asks for | Where it is in the tool |
|---|---|
| At least three kinds of data layered together | Topographic, geologic hazard (boulders), thermal, spectral (mineral class), optical (orthophoto base), plus derived slope |
| Astronaut safety first, radiation | Slope/boulder avoidance, return-margin check, dose estimate with a space-weather multiplier auto-set from live NOAA SWPC proton flux when online |
| Mobility in a spacesuit with equipment | Suit mobility factor, hard slope limit, soft-ground penalty, work time per stop |
| Route that reaches science targets and avoids obstacles | Multi-stop route optimiser on a cost grid |
| Point-of-view images so the crew knows what to expect | Photo slot + caption on every stop; all six stops carry real Curiosity Navcam images from the 2025 boxwork campaign (NASA/JPL-Caltech), plus links to NASA raw image archives |
| Hyper-local view (not global) | 10 m cells over a 3.6 × 3.6 km window of real HiRISE terrain (Gale crater); the pipeline re-points at any small region |
| Display format is free | Map interface, plus a HUD / visor mode |
| Any region of Mars, not just the bundled window | **Mars** globe view (NASA/MOLA relief + real Viking MDIM 2.1 optical imagery) picks a region; a real-data grid — elevation, thermal inertia, geology and a real optical `ortho` band — loads on demand from the area server or `tools/fetch_area.py` |

## Quick start

No build step, no server, no internet needed (Leaflet is bundled).

```
open web/index.html          # or just double-click it
```

Optional local server: `npm run serve` (then open http://localhost:8000).

Things to try:

- Untick a stop, or drag **Max slope**, and watch the route and verdict update live.
- Set **EVA limit** to 1 h to see a NO-GO and where the return margin turns negative.
- Switch **Space weather** to x10 to see the dose estimate scale (at startup the control auto-selects itself from the live NOAA SWPC proton flux when online).
- Fade the **elevation** layer out to see the **optical image** base underneath the hazard layers.
- Turn on the **thermal inertia** and **mineral** layers to see the window through the other data sets (both are coarse products over this area — see the caveats below).
- Press **HUD mode**, then play the walk.
- Press **Mars** (top chips): click the globe for planetocentric coordinates, then **Load study area** (needs the local area server) or **Copy python command** to build the same grid offline.
- In the **Mars** view, switch the globe between **Relief** (MOLA) and **Surface** (global imagery mosaic) with the two chips at the top-left.
- Press **Set start**, click any open cell, add a stop elsewhere and untick **Return to start**: a free A→B EVA whose return margin points at *your* start.
- The `TR` button switches the interface to Turkish.

## How it works

Everything is plain JavaScript in `web/js/planner.js` (no DOM, so it is unit-tested in Node).

**Terrain.** Slope uses the Horn (1981) 3x3 method, the same algorithm GIS packages use. Hillshade is Lambertian with a configurable sun direction.

**Grid graph.** Cells are nodes, joined to 8 neighbours. A cell is blocked if its slope exceeds the limit or it is within the clearance buffer of a boulder. Diagonal moves cannot cut corners. A step steeper than the limit is not allowed even between two open cells.

**Walking time.** Tobler's hiking function, `v = 6 * exp(-3.5 * |tan(slope) + 0.05|)` km/h, which is direction-aware (uphill is slower, a gentle downhill is fastest). It is multiplied by a *suit mobility factor* (default 0.4) and the time is multiplied by `1 + penalty * softness` where softness comes from thermal inertia (low inertia means loose dust or sand).

**Routing.** Dijkstra with a binary heap, on travel time. Because Tobler is asymmetric, a second search run on the *reversed* graph gives the time from every cell *to* the habitat. That field powers the return-margin check.

**Visiting order.** Time between all stops comes from one search per stop, then a branch-and-bound search over visiting orders (exact up to 7 stops, nearest-neighbour beyond that).

**Margin.** At route vertex *i*: `margin = EVA limit - (elapsed time + time to walk home from here)`. Elapsed time includes science work at stops.

**Dose.** `dose rate * space-weather multiplier * EVA duration`.

**Space weather.** On startup the app fetches the latest integral >10 MeV proton flux (pfu) from NOAA SWPC's keyless GOES JSON feed — the only network call it makes, with a ~5 s timeout. Under 10 pfu selects the ×1 quiet scenario, 10–100 selects ×3, above 100 selects ×10; picking a scenario by hand overrides the auto value for the session. Without a network (including opening the page via `file://`) it silently falls back to manual selection.

**Verdict.** NO-GO if the margin is negative anywhere; CAUTION if it drops under 30 min, more than 10% of the route is over 15 degrees, or a stop is unreachable; otherwise GO.

**3D views.** The globe (`web/js/globe.js`) and the terrain view (`web/js/terrain3d.js`) are plain WebGL views on the bundled three.js; the page loads their classic-script twins (`*.classic.js`, regenerated by `tools/make_classic_bundle.py`) so the 3D views also work when `index.html` is opened directly via `file://`, where browsers block ES-module imports. The globe decodes the 16-bit height PNG in `web/data/global/` (elevation high byte in the red channel, low byte in green; the metre range is in `global.json`'s `height_range`) and displaces each sphere vertex by the real elevation times the exaggeration factor. The terrain view does the same for the loaded grid as a plane textured with the map's own hillshade, drawing the route and stops in 3D. Neither view invents terrain — the displacement is the real DEM and the exaggeration only scales the display — and both degrade gracefully (flat map / notice) without WebGL.

## Assumptions and limitations

These are deliberate and visible in the UI. Please keep them in mind when presenting results.

- **Every parameter is a planning assumption, not an official NASA value:** the 20 degree slope limit, suit mobility factor, EVA length, work time per stop, soft-ground penalty.
- **Dose rate default (0.64 mSv/day)** is an approximate galactic-cosmic-ray surface figure based on Curiosity's RAD instrument. Verify it against the primary literature before citing it. The space-weather multiplier is auto-set from the live NOAA SWPC >10 MeV proton flux when the app is online; the <10 / 10–100 / >100 pfu → ×1/×3/×10 mapping is an illustrative planning scale, not an official NOAA scale.
- **Boulders are not resolvable in most DEMs at 10 m.** The bundled rock mask is a *roughness proxy computed from the 1 m HiRISE DTM itself* (cells whose metre-scale roughness exceeds 0.4 m — 7.6 % of the window), not a measured rock-abundance product. Supply `--rock` when you have a real raster.
- **Walking model is a hiking model scaled for a suit,** not a measured spacesuit locomotion model. Mars gravity effects are not modelled.
- The route is the minimum-*time* path on a grid; it is not a certified safe path.
- **Thermal inertia is a ~3 km TES product, upsampled:** the layer is real and correctly located, but the variation inside the window is interpolation (roughly one TES pixel covers it) — treat the area as ≈200 TIU.
- **The mineral layer is a geologic unit, not a spectral classification:** the whole window falls inside one USGS SIM 3292 unit (Htu, Hesperian transition undivided); no CRISM product could be honestly reclassified at 10 m. Elevation, slope, hillshade and the optical band, by contrast, are genuine HiRISE products at their native scale, decimated to 10 m.

## Using real NASA data

The planner reads one file, `web/data/grid.js` (and a `grid.json` twin). The bundled grid was built by `tools/build_grid.py` from the PDS/GIS products listed in [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) — including the exact GDAL commands. The same tool re-points the project at any other region:

```
python3 tools/build_grid.py --dem my_dem.asc --cell 10 \
    --window 400 600 200 200 \
    --rock my_rocks.asc --ti my_ti.asc --mineral my_minerals.asc --ortho my_ortho.asc \
    --mineral-legend "Basaltic,Sulfate,Clay" \
    --pois my_pois.json --name "My study area" --source "HiRISE DTM <product id>"
```

All rasters must cover the **same area at the same pixel size**. `--ortho <file.asc>` adds a co-registered greyscale optical image (values 0–255, e.g. a HiRISE or CTX greyscale ortho export); it renders as the bottom "photographic" basemap under the elevation layer.

**Any region on demand.** `npm run serve:area` (or `python3 tools/serve_area.py`) starts a local server that builds the same kind of grid for *any* 4–300 km window on Mars (±88° latitude) from real global products — MOLA MEGDR 128 px/deg elevation, TES thermal inertia, the USGS SIM 3292 geology and the Viking MDIM 2.1 grayscale global mosaic (real visible-light imagery, sampled at ~926 m/px as the grid's `ortho` band) — served at `/api/area?lat=&lon=&size_km=` and cached on disk; `python3 tools/fetch_area.py --lat --lon --size_km` writes the same grid to `web/data/` for offline use. `build_grid.py` now also accepts `--geo lat_min,lat_max,lon_min,lon_max` to embed the window's geographic bbox (`meta.geo`) in a grid. Sources, the window-sizing rule and limitations (463 m MOLA floor, no HiRISE auto-discovery): [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md), section "Any region on demand".

Useful starting points from the challenge Resources tab: JPL Mars Trek, the USGS-NASA geologic map of Mars, the Curiosity route example for Mount Sharp, and the Perseverance raw image gallery.

## Project layout

```
web/
  index.html            page
  css/style.css         styling, including HUD mode
  js/planner.js         engine: slope, hillshade, cost model, routing, analysis
  js/app.js             interface: layers, stops, results, profile, HUD
  js/globe.js           3D Mars globe (WebGL): MOLA displacement, feature labels
  js/terrain3d.js       3D terrain view of the loaded grid (WebGL)
  js/*.classic.js       classic-script twins of the two 3D files (what the page loads; see below)
  js/config.js          tunable defaults and NASA links
  data/grid.js|json     the real study area (Gale crater boxwork window; provenance in docs/DATA_SOURCES.md)
  data/global/          global real-Mars basemap + bounds (mars_global.png relief, mars_height.png 16-bit height map, mars_imagery.png imagery mosaic, global.json)
  vendor/leaflet/       map library, bundled for offline use
  vendor/three/         three.js r165 (MIT), bundled for the 3D views
  vendor/fonts/         Big Shoulders variable font (OFL), bundled for offline display
tools/
  make_demo_grid.py     generates a synthetic demo area (for offline development)
  build_grid.py         builds grid.js from real rasters (optional --geo bbox)
  fetch_area.py         same core as a CLI (writes grid.js/json for any region)
  make_globe_assets.py  builds mars_height.png + global.json keys from MOLA
  make_classic_bundle.py regenerates the *.classic.js files from the ESM sources
tests/
  planner.test.js       11 tests for the engine
  test_tools.py         16 tests for the data tools (incl. --geo and window math)
docs/                   screenshots, data provenance (DATA_SOURCES.md), Turkish team guide
```

## Tests

```
npm test
```

The engine tests check, among other things, that slope recovers a known plane, that hillshade responds to sun direction, that routes avoid boulder walls and unreachable ground, that the reverse search equals the forward search on asymmetric terrain, and that margin/dose arithmetic is exact.

## Ideas for next steps

- The same pipeline pointed at another site, with a real rock-abundance raster replacing the roughness proxy.
- Time-of-day temperature from rover environmental data, and finer-grained space-weather scenarios.
- Pairs of astronauts and a rover with its own cost model.
- Line-of-sight and communication shadow layer.
- Import of rover point-of-view images as geo-located thumbnails.

## Credits and licences

Built on [Leaflet](https://leafletjs.com) (BSD-2-Clause, bundled in `web/vendor/leaflet`). The 3D views use [three.js](https://threejs.org) r165 (MIT, bundled in `web/vendor/three`). The display typeface is [Big Shoulders](https://fonts.google.com/specimen/Big+Shoulders) (SIL Open Font License, via Google Fonts, bundled in `web/vendor/fonts`). NASA data referenced in the documentation belongs to its respective missions; NASA does not endorse this project. The code in this repository is yours to licence as your team decides.
