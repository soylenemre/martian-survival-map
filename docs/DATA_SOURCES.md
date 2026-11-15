# Data sources — MarsWalk Atlas real study area

All rasters below were processed on 2026-11-14 into `web/data/grid.js` / `grid.json`
(360 × 360 cells of 10 m; study area 3.60 × 3.60 km). Nothing in the shipped grid is
synthetic: `meta.synthetic = false`.

## Study area

| Item | Value |
|---|---|
| Region | Mount Sharp (Aeolis Mons) foothills, Gale crater — the "boxwork country" that NASA's Curiosity rover explored from May 2025 through early 2026 (sols 4534–4844) |
| Window center | 4°57′09″S, 137°23′14″E (−4.9527°, 137.3873°E, planetocentric) |
| Window extent | −4.9220° … −4.9834° S, 137.3566° … 137.4180° E (3.60 × 3.60 km) |
| Cell size | 10 m (from 1.0117 m/px HiRISE DTM, 10 × area-average decimation) |
| Elevation range | −3077.8 m … −2378.5 m (MOLA-referenced) |
| Grid | 360 × 360 cells, row 0 = north, col 0 = west |

Site selection: the challenge's own example science goal (Curiosity's 2025 boxwork
campaign on Mount Sharp). The window lies inside the sulfate-bearing foothills where
NASA reported the boxwork ridge networks ("Curiosity Starts Unpacking Boxwork
Formations", 23 Jun 2025, https://www.nasa.gov/missions/mars-science-laboratory/curiosity-rover/nasas-curiosity-mars-rover-starts-unpacking-boxwork-formations/).
The 1 m orthoimage over this window (browse JPG below) shows exactly that terrain:
bright intersecting ridge lattice (boxwork) on smooth ground, dark wind-blown sand in
the hollows, and steep-sided resistant buttes. JPL Mars Trek was used for regional
context (see Resources section).

## Products used

### 1. Topography (DEM) — primary source
* **Product:** HiRISE digital terrain mosaic `DTEEC_019698_1750_019988_1750_U01`
  (stereo pair ESP_019698_1750 + ESP_019988_1750, USGS-Astrogeology-produced,
  project name "MSL_TRAVERSE_GAP_2", tied to MOLA elevations, 1 m post spacing)
* **URL:** https://hirise-pds.lpl.arizona.edu/PDS/DTM/ESP/ORB_019600_019699/ESP_019698_1750_ESP_019988_1750/DTEEC_019698_1750_019988_1750_U01.IMG
* **Dataset:** MRO-M-HIRISE-5-DTM-V1.0 (PDS). DTM page:
  https://www.uahirise.org/dtm/dtm.php?ID=ESP_019698_1750 ("Lower Northwest Portion
  of Mound in Gale Crater", center −4.89°/137.3°, 1.01 m/px)
* **Date accessed:** 2026-11-14
* **Use:** elevation layer; slope, hillshade, walking times, and the return-margin
  engine all derive from it.

### 2. Optical (orthoimage) — grayscale band
* **Product:** `ESP_019698_1750_RED_C_01_ORTHO` — orthorectified HiRISE RED image
  co-registered with the DTM above (same projection/footprint, 1.0117 m/px)
* **URL:** https://hirise-pds.lpl.arizona.edu/PDS/DTM/ESP/ORB_019600_019699/ESP_019698_1750_ESP_019988_1750/ESP_019698_1750_RED_C_01_ORTHO.JP2
  (label: same name + `.LBL`)
* **Date accessed:** 2026-11-14
* **Use:** `ortho` layer (0–255 grayscale, area-averaged to 10 m). Shows boxwork
  ridges, sand, and buttes — a fourth, truly optical NASA dataset in the map.

### 3. Thermal inertia
* **Product:** `GLOBAL_TI_NIGHT_2007` — TES-derived global nightside thermal inertia
  map (N. Putzig, dataset MGS-M-TES-5-TIMAP-V1.0), 2.96 km/px, units J/(m²·K·√s)
* **URL:** https://pds-geosciences.wustl.edu/mgs/mgs-m-tes-5-timap-v1/mgst_9001.zip
  (PDS Geosciences Node; product page
  https://pds-geosciences.wustl.edu/missions/mgs/tes-timap.html)
* **Date accessed:** 2026-11-14
* **Use:** `ti` layer. **Resolution caveat:** one TES pixel (~3 km) is larger than
  the whole 3.6 km window, so the window samples only ~2×3 TES pixels (values
  ≈ 120–255 TIU, bilinearly interpolated). The layer is real and correctly located,
  but the *variation inside* the window is interpolation, not measurement — treat
  the area as ≈ 200 TIU (moderately consolidated ground). We did NOT find a
  THEMIS-derived TI mosaic at 100 m/px covering this exact spot in PDS; using a
  finer but fabricated product would have been dishonest, so TES global it is.

### 4. Geology / mineral class
* **Product:** USGS–NASA global geologic map of Mars, **SIM 3292** (Tanaka et al.
  2014), GIS geodatabase `SIM3292_MarsGlobalGeologicGIS_20M`
  (layer `SIM3292_Global_Geology`, unit table `Unit_Description`)
* **URL:** https://pubs.usgs.gov/sim/3292/downloads/sim3292_database.zip
  (publication page https://pubs.usgs.gov/sim/3292/, DOI 10.5066/P9PBKSGE)
* **Date accessed:** 2026-11-14
* **Use:** `mineral` layer. The 1:20 M polygons were reprojected (Robinson →
  equirectangular window) and rasterized at 10 m. **The entire window falls inside
  one unit — Htu, "Hesperian transition undivided unit"** — so the layer renders as
  a single class (legend: `Hesperian transition undivided unit (Htu) - USGS SIM
  3292`). The nearest mapped contact (AHi, Amazonian–Hesperian impact unit) lies
  ≈ 2–4 km east of the window, outside the HiRISE swath. At 1:20 M the geologic
  boundaries are only accurate to ~1–10 km; this layer identifies the *unit*, not
  sub-window mineralogy. No CRISM product was found that could be honestly
  reclassified at 10 m without a full spectral reduction, so none is claimed.

### 5. Rocks / boulder mask — derived proxy (flagged as such)
Boulders are not resolvable in a 10 m grid. `build_grid.py` was given a rock raster
computed **from the 1 m DTM itself**: for each 10 m cell, the 90th percentile of
|elevation − 5×5-neighbourhood mean| at 1 m scale (metre-scale roughness); cells
above 0.4 m are flagged "rough/rocky" (7.6 % of the window). This flags rubbly
outcrop shoulders and blocky chaos, and leaves smooth plains open. It is a
**DEM-roughness proxy, not a measured rock-abundance product** — the honest
statement we make in the UI and here. A THEMIS/TES-derived rock-abundance raster
exists only at multi-km resolution, which would be a single value over this window.

### 6. Point-of-view images (Curiosity, the boxwork campaign itself)
All verified HTTP 200 on 2026-11-14. Perseverance gallery kept as a Resources-tab
reference (see below); our area is Gale, so Curiosity imagery is used.

| Stop | Image | Credit |
|---|---|---|
| Habitat | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04612/opgs/edr/ncam/NLB_806930451EDR_F1172850NCAM00270M_.jpg (Navcam, sol 4612) | NASA/JPL-Caltech |
| Boxwork scarp | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04629/opgs/edr/ncam/NLB_808441485EDR_F1181194NCAM00296M_.jpg (Navcam, sol 4629) | NASA/JPL-Caltech |
| Butte overlook | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04634/opgs/edr/ncam/NLB_808883082EDR_F1181608NCAM00251M_.jpg (Navcam, sol 4634) | NASA/JPL-Caltech |
| Fracture plain | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04643/opgs/edr/ncam/NLB_809681934EDR_F1182028NCAM00354M_.jpg (Navcam, sol 4643) | NASA/JPL-Caltech |
| Sand margin | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04628/opgs/edr/ncam/NLB_808343280EDR_F1180924NCAM00353M_.jpg (Navcam, sol 4628) | NASA/JPL-Caltech |
| Drill target | https://mars.nasa.gov/msl-raw-images/proj/msl/redops/ods/surface/sol/04677/opgs/edr/ncam/NRB_812688125EDR_F1190924NCAM00250M_.jpg (right Navcam, sol 4677) | NASA/JPL-Caltech |

## Processing (reproducible)

Raw downloads kept in `data_raw/` (git-ignored). GDAL 3.x CLI + numpy were used;
`build_grid.py` assembled the final grid. Window in the DTM's own equirectangular
projection (Mars 2000 sphere, lon₀ = 137.38°): x −1390…2210 m, y −295390…−291750 m
(= source pixel window cols 2600–6200, rows 11300–14900 of the 7426 × 18270 DTM).

```bash
# DEM: crop the 1 m DTM to the window, average-decimate to 10 m
gdal_translate DTEEC_019698_1750_019988_1750_U01.IMG -srcwin 2600 11300 3600 3600 win_dem_1m.tif
gdalwarp win_dem_1m.tif dem10.tif  -te -1390 -295390 2210 -291790 -tr 10 10 -r average

# Optical: same window/alignment from the co-registered orthoimage
gdalwarp ESP_019698_1750_RED_C_01_ORTHO.JP2 ortho10.tif -te -1390 -295390 2210 -291790 -tr 10 10 -r average

# Thermal inertia: bilinear sample of GLOBAL_TI_NIGHT_2007 (7200x3600, 20 px/deg,
# big-endian int16 TIU) at each 10 m cell-centre lat/lon  -> ti10.asc
# Rocks: per-cell 90th percentile of |z - 5x5 mean| at 1 m; > 0.4 m -> rock -> rock10.asc
# Geology: ogr2ogr SIM3292 Global_Geology (Robinson) -> window clip -> eqc; gdal_rasterize -a CLSID

# Build the shipped grid (all .asc aligned 360x360 @ 10 m):
python3 tools/build_grid.py \
  --dem data_raw/dem10.asc --ortho data_raw/ortho10.asc \
  --ti data_raw/ti10.asc --mineral data_raw/mineral10.asc \
  --mineral-legend "Hesperian transition undivided unit (Htu) - USGS SIM 3292" \
  --rock data_raw/rock10.asc --rock-threshold 0.5 \
  --pois data_raw/pois.mtsharp.json \
  --name "Gale crater - Mount Sharp boxwork country" \
  --source "HiRISE DTM DTEEC_019698_1750_019988_1750_U01 (1.01 m/px) + ESP_019698_1750_RED_C_01_ORTHO; TES TI GLOBAL_TI_NIGHT_2007; USGS SIM 3292" \
  --out web/data
```

## Verification (default mission parameters from `web/js/config.js`)

Node check with the real engine (`data_raw/verify_route.js`): habitat → all 5 stops,
all reachable, order bw-scarp → lattice → butte → sand → saddle → home.
Route 6.91 km · walk 231 min · work 125 min · total 356 min · ascent/descent 217/217 m ·
max slope 18.3° · steep(>15°) share 1.8 % · min return margin 123.8 min ·
dose 0.158 mSv · **verdict GO**.

## Honest caveats summary

1. Elevation, slope, hillshade and the optical band are genuine HiRISE products at
   their native scale (1 m) honestly decimated to 10 m planning cells.
2. Thermal inertia is one ~3 km TES measurement honestly upsampled — the in-window
   variation is interpolated. THEMIS night-IR brightness temperature products exist
   at 100 m/px but are **not** thermal inertia; we did not pass them off as such.
3. The mineral layer is the USGS 1:20 M geologic unit polygon (one unit, Htu), not
   a CRISM spectral classification.
4. The rock mask is a 1 m-DEM roughness proxy (documented threshold 0.4 m).
5. Dose rate (0.64 mSv/day) is the project's RAD-based assumption; space-weather
   multipliers are scenarios, not forecasts.
6. POI cells sit on measured flat cells (local slope ≤ 1°); POI science text is
   grounded in NASA/LPSC reporting of the 2025 boxwork campaign.

## Challenge Resources tab — where each listed resource is used

| Resources-tab item | How it is used here |
|---|---|
| JPL Mars Trek (https://trek.nasa.gov/mars/) | Regional site-selection reference: searched "Gale crater", confirmed the crater / Mount Sharp setting and the Curiosity corridor at ≈ 4.5–5.0°S, 137.3–137.5°E (screenshot kept in `data_raw/browse/marstrek_gale.png`). Precise window georeferencing comes from the PDS product labels above. |
| USGS–NASA Planetary Geologic Mapping Program / global geologic map of Mars (interactive maps + GIS download) | `mineral` layer built from SIM 3292 GIS geodatabase (see product 4). |
| Curiosity route map example ("Curiosity's proposed path up Mount Sharp", linked from `web/js/config.js`) | Context for why this window (the 2025 boxwork campaign leg of the traverse); also shown in the UI side panel via `config.links.curiosityRoute`. |
| Curiosity raw images (https://mars.nasa.gov/msl/multimedia/raw-images/) | All six POI point-of-view photos are sol-4612…4677 Curiosity Navcam/Mastcam images from the boxwork campaign (table above), each credited NASA/JPL-Caltech(/MSSS). |
| Perseverance raw image gallery (https://mars.nasa.gov/mars2020/multimedia/raw-images/) | Kept as the reference link in `config.links.rawImages` (our study area is Gale, so Curiosity imagery was preferred for actual photos). |

## Any region on demand

`tools/serve_area.py` (HTTP, Python stdlib only; `npm run serve:area`, default
port 8100) and its CLI twin `tools/fetch_area.py --lat --lon --size_km
[--cell] [--out web/data] [--name]` build a REAL-data planning grid for ANY
square window (4–300 km) of Mars between ±88° latitude, centered on any
planetocentric/east-longitude point. The response is the same grid object as
`grid.json` (plus `meta.geo`, the bbox of the grid edges, and `pois: []`):

```
python3 tools/serve_area.py                      # then:
curl 'http://127.0.0.1:8100/api/health'          # -> {"ok": true, "version": 1}
curl 'http://127.0.0.1:8100/api/area?lat=-4.95&lon=137.39&size_km=30'
python3 tools/fetch_area.py --lat 18.44 --lon 77.45 --size_km 30 --out data_raw/out
```

### Global basemap assets

`web/data/global/mars_global.png` (2048×1024, 1.7 MB) + `global.json` are
built from the same 16 MOLA tiles: `gdalbuildvrt` over the `.lbl` labels →
`gdalwarp` to a metric equirectangular 4096×2048 grid (the ±88…90° caps are
filled by repeating the edge rows — no MEGDR polar tiles are used) →
`gdaldem hillshade` × hypsometric colour ramp, composited and downsampled.
It is a shaded colour relief of real MOLA topography, not an albedo map.

Next to it, `web/data/global/mars_imagery.png` (2048×1024, cited in
`global.json` via the `imagery` key) is the **real optical surface imagery**
of the same bbox — the Viking MDIM 2.1 grayscale mosaic, see the "Surface
imagery" section below.

And next to both, `web/data/global/mars_height.png` (2048×1024) is the
**machine-readable elevation twin** of the relief, feeding the 3D globe's
vertex displacement: the same 16 MOLA MEGDR 128 px/deg int16 tiles
(areoid-referenced metres, source nodata −32768) are `gdalbuildvrt`-ed and
`gdalwarp`-ed to a 2048×1024 equirectangular int16 grid — poles beyond ±88°
filled from the edge rows exactly like the relief PNG — and packed 16-bit
into the PNG's byte channels: **R = high byte, G = low byte** of each int16
elevation (B = 0). The metre range of the raster is recorded in
`global.json` under `"height_range"` (**−8131 … +21136 m**, consistent with
Hellas' floor and Olympus Mons' summit); the 3D globe unpacks the two bytes
back to metres and displaces the sphere by that value × the user's
exaggeration factor (0–60×, default 25×). Built by
`tools/make_globe_assets.py` (numpy + GDAL CLI, Pillow optional), which
also writes the `"height"` and `"height_range"` keys into `global.json`.
Like the relief, this is real MOLA data — downsampled from the native
128 px/deg (~463 m/px) source to 2048×1024 (≈5.7 px/deg), so displacement
fidelity is MOLA fidelity at the globe's resolution.

### Surface imagery (Viking MDIM 2.1 — global PNG + on-demand `ortho`)

* **Product:** Viking Orbiter **MDIM 2.1** grayscale controlled global mosaic
  (real visible-light imagery from the 1976–1980 Viking Orbiter VISAB
  cameras; USGS Astrogeology controlled mosaic). Astropedia item "Viking
  MDIM2.1 Grayscale Global Mosaic 232m", file
  `Mars_Viking_MDIM21_Mosaic_global_232m` — 92 160 × 46 080 px, uint8,
  231.54 m/px (256 px/deg), simple cylindrical, planetocentric / east,
  −180…180 E, −90…90 lat, NoData = 0. Upstream file
  4 247 470 869 bytes, Last-Modified 2022-11-10.
* **URL:** https://planetarymaps.usgs.gov/mosaic/Mars_Viking_MDIM21_Mosaic_global_232m.tif
  (302 → https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Mars_Viking_MDIM21_Mosaic_global_232m.tif);
  ISIS label via the Astrogeology CKAN mirror:
  https://astrogeology.usgs.gov/ckan/dataset/09c13a23-a858-40bb-8d63-416273897ae6/resource/09ce6888-75be-41fe-897b-3d0969c0f888/download/mars_viking_mdim21_mosaic_global_232m.lbl
  (product page https://astrogeology.usgs.gov/search/map/viking_mdim2_1_grayscale_global_mosaic_232m).
  The original `astropedia.astrogeology.usgs.gov` download host was again
  unreachable from this network on 2026-11-14 (timeouts); the CKAN mirror
  and `planetarymaps.usgs.gov` on `astrogeology.usgs.gov` worked.
* **Date accessed:** 2026-11-14.
* **Prep** (script kept at `data_raw/prep_imagery.py`, output git-ignored):
  the full GeoTIFF is 4.2 GB — over this project's download budget — and has
  no internal overviews (full-width strips `Block=92160x1`), so the script
  reads **every 4th strip over HTTP Range requests** (~1.05 GB total) and
  box-averages 4 px horizontally (NoData-excluded) into
  `data_raw/global/imagery.u8` — a 23 040 × 11 520 uint8 raster at
  64 px/deg ≈ **926 m/px isotropic**, row 0 = +90°, col 0 = −180° (same
  convention as `geol_cls.img`). Because the mosaic is intrinsically
  low-contrast (valid-pixel mean ≈ 133, σ ≈ 24 — the same "soft gray"
  appearance as USGS's own browse JPG, mean 131.5 / σ 46.5), the stored
  raster gets a **linear display stretch** (2nd/98th percentile → 1..255;
  2026-11-14 prep printed p2 = 76.0, p98 = 189.0, i.e.
  v′ = clip(round((v−76)·2.2478+1), 1..255); 0 stays NoData) so the imagery
  is actually visible in the app; radiometry is display-grade, not calibrated.
  The same script then warps it (average resampling) to the 2048×1024
  `mars_imagery.png` global layer.
* **Use:** (a) global view — real imagery next to the MOLA relief; (b)
  every on-demand window — `serve_area.py` bilinearly samples `imagery.u8`
  at each cell centre into a real `ortho` band (`meta.layers.ortho = true`).
* **Caveats (honest):**
  * This is **visible-light grayscale** imagery (albedo), the PREFERRED
    source per the brief; the THEMIS daytime-IR mosaic fallback was NOT
    needed.
  * The stored raster is **display-stretched** (linear 2–98 pct, mapping
    above) — a monotone transform of the real pixels for visibility, not a
    calibrated radiometric product. The SAME stretched raster feeds the
    global PNG and every window's `ortho` band, so the two always match.
  * The on-demand sampler works at 926 m/px, not the 231.5 m/px native:
    windows with 500 m cells get ≈ 0.5 real sample per cell (bilinear
    interpolation of real pixels); explicit `&cell=` values below ~926 m are
    pure upsampling of the same real pixels, like the documented MOLA
    upsampling. Only the shipped Gale window carries HiRISE-scale (1 m)
    optical data.
  * MDIM 2.1 NoData pixels (0, mostly polar strip gaps) are dropped from
    the bilinear weights; a fully nodata footprint falls back to the
    nearest valid pixel (expanding ring search) — an interpolation of real
    imagery, never synthetic values.
  * The product covers ±90° fully, but on-demand windows still stop at
    ±88° because the DEM/geology stack does (see "Honesty at the edges").
  * Viking-era imaging: expect some geological changes since the 1970s
    (new impact scars etc.) — acceptable for a global planning basemap;
    the flagship Gale window's HiRISE data is contemporary (2025 rover
    campaign).

### Sources (real products, exact IDs)

* **DEM:** MOLA Mission Experiment Gridded Data Record, 128 px/deg
  (~463 m/px), PDS Geosciences Node dataset **MGS-M-MOLA-5-MEGDR-L3-V1.0**
  (NASA GSFC). Sixteen simple-cylindrical planetocentric/east int16 tiles
  `megt{00n,44n,44s,88n}{000,090,180,270}hb.img` (5632×11520 each) cover
  −88…+88° and live in `data_raw/mola/` (git-ignored); the server downloads a
  missing tile on demand from
  `https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg128/`
  (HTTP 502 if that upstream fails). Elevations are metres above the Mars
  areoid, bilinearly sampled at each cell centre. The preferred HRSC/MOLA
  blend at 200 m (`Mars_MGS_MOLA_BlendDEM_Global_200m`, USGS Astrogeology) was
  attempted first but its host `astropedia.astrogeology.usgs.gov` was
  unreachable from this network (connection timeout on 2026-11-14), so the
  MOLA blend DEM listed in the challenge brief is cited as the fallback used.
* **Thermal inertia:** the same **TES `GLOBAL_TI_NIGHT_2007`** product as the
  shipped window (already in `data_raw/timap/`), bilinear at 2.96 km/px;
  0/4999 are its no-data sentinels (found by scanning the file).
* **Geology/mineral:** the same **USGS SIM 3292** GIS. One-time prep
  (GDAL): the `SIM3292_Global_Geology` polygons (Robinson, Mars 2000 sphere)
  are burned unit-by-unit into a Robinson Byte raster and warped to an
  equirectangular 8 px/deg class grid `data_raw/global/geol_cls.img`
  (row 0 = +90°, col 0 = −180°) with `data_raw/global/geol_legend.json`
  mapping class id → real unit name (44 units). Windows get the actual unit
  names as their legend (nearest sample).
* **Rocks:** roughness proxy from the window DEM itself — cells whose
  elevation departs from their 5×5-neighbourhood mean by more than
  `max(0.6 m, 0.06 × cell)`; the threshold scales with cell size because
  boulders are unresolvable at MOLA scale. Not a rock-abundance product.

### Window sizing (deterministic)

`cell = max(nice(size_km·1000/360), 500 m)` where `nice` rounds to {1,2,5}×10ⁿ
and 500 m = nice-ceil of the 463 m MOLA resolution; `n = size_km·1000/cell`
cells per side (10…1200). The window is square on the ground, so its
longitude span is wider than its latitude span by 1/cos(lat). Examples:
30 km → 500 m cells (60×60); 150 km → 500 m (300×300); 300 km → 1000 m
(300×300); windows < 5 km cannot beat the 463 m source and come out ≥ 10
cells. An explicit `&cell=` (10…5000 m) overrides, bilinearly upsampling
below source resolution (documented, still real data — interpolated).

### Honesty at the edges

* Poles: windows crossing ±88° are rejected (HTTP 400) — the mirrored tiles
  stop there; no polar MEGDR/SIM 3292 polar-stereographic layers are used.
* Antimeridian: handled by wrapping; `meta.geo` uses continuous east
  longitudes (lon_max may exceed +180) so the app's cell→lon math stays linear.
* Imagery NoData: MDIM 2.1 nodata (0) pixels are dropped from the ortho
  bilinear weights; fully nodata footprints use the nearest valid pixel
  (documented above). Longitude wraps freely in the imagery sampler.
* No HiRISE DTM auto-discovery in v1: on-demand windows are MOLA-scale; the
  shipped 10 m Gale boxwork grid remains the flagship high-resolution window.
* Cache: every built grid lands in `data_raw/cache/` keyed by rounded
  parameters; repeat loads are served from disk (<100 ms).
