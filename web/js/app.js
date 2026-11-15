/*
 * MarsWalk Atlas - user interface
 * Reads window.MARS_GRID (data/grid.js), window.MARS_CONFIG (config.js) and
 * window.Planner (planner.js). Everything runs in the browser, no server needed.
 *
 * The UI is re-initialisable: loadGrid(gridObj) swaps the whole map/UI to a new
 * grid (startup, or an area fetched from the optional area server). When the
 * grid carries meta.geo the readouts also show planetocentric lat/lon.
 */
(function () {
  'use strict';

  const CFG = window.MARS_CONFIG, P = window.Planner;
  const $ = (s, r) => (r || document).querySelector(s);

  /* ------------------------------------------------------------------ i18n */
  const I18N = {
    en: {
      tagline: 'Hyper-local EVA planner for the first Marswalk',
      demoBanner: 'SYNTHETIC DEMO DATA - not real Mars terrain. Produce real NASA rasters into web/data/grid.js (see README).',
      hud: 'HUD mode', hudExit: 'Exit HUD',
      secStops: 'Science stops', secLayers: 'Data layers', secParams: 'Mission parameters', secResults: 'EVA plan',
      secLinks: 'NASA data sources',
      layerTopo: 'Elevation + hillshade (topographic)',
      layerSlope: 'Slope hazard (derived from elevation)',
      layerRock: 'Boulders + clearance (geologic hazard)',
      layerTI: 'Thermal inertia (thermal): low = soft ground',
      layerMineral: 'Mineral class (spectral)',
      layerOrtho: 'Optical image (orthophoto)',
      layerViewshed: 'Line of sight / Comms coverage (from start)',
      addStop: 'Click map to add a custom stop', addStopOn: 'Click a spot on the map... (click here to cancel)',
      setStart: 'Set start', setStartOn: 'Click the map to set the route start... (click here to cancel)',
      setAsStart: 'Set as start',
      startLabel: 'Start', startSet: 'Route start: {0}',
      planBtn: 'Plan EVA route', clearBtn: 'Clear route',
      stopBlocked: 'That spot is blocked (boulder or too steep). Pick another.',
      maxStops: 'Maximum 7 stops.',
      wNoStart: 'Choose a route start first: "Set start" on the map, or "Set as start" in a stop popup.',
      wNone: 'Select at least one destination - click the map to add a stop.',
      needDest: 'This area has no preset stops - add at least one destination ("{0}").',
      pMaxSlope: 'Max slope (deg)', pBuffer: 'Boulder clearance (cells)', pSuit: 'Suit mobility (x unsuited)',
      pSoft: 'Soft-ground penalty', pEva: 'EVA limit (h)', pWork: 'Work per stop (min)',
      pLoop: 'Return to start', pDose: 'Surface dose rate (mSv/day)', pSpe: 'Space weather',
      speQuiet: 'Quiet (x1)', speMod: 'Elevated (x3)', speStorm: 'Particle event (x10)',
      swLive: 'Live >10 MeV protons: {0} pfu → ×{1} · NOAA SWPC (GOES) · {2}',
      swOffline: 'Offline - manual selection (live NOAA SWPC feed unavailable)',
      swFetching: 'Fetching live space weather (NOAA SWPC)…',
      assumptionNote: 'Every parameter is an editable planning assumption, not an official NASA value.',
      GO: 'GO', CAUTION: 'CAUTION', NOGO: 'NO-GO',
      rDistance: 'Distance', rWalk: 'Walking time', rWork: 'Science time', rTotal: 'EVA total',
      rAscent: 'Ascent / descent', rMaxSlope: 'Steepest step', rSteep: 'Route steeper than {0} deg',
      rDose: 'Radiation dose', rMargin: 'Smallest return margin', rOrder: 'Visiting order',
      rArrive: 'arrive', rReturn: 'home in', profile: 'Route profile',
      wUnreach: '{0}: cannot be reached with the current limits.',
      wMargin: 'Return margin turns negative around km {0}: the crew could not get home inside the EVA limit. Drop a stop, cut work time or raise the limit.',
      wCaution: 'Return margin falls below {0} min.',
      wSteep: '{0}% of the route is steeper than {1} deg.',
      wDose: 'Dose scenario x{0}: check it against the crew dose budget.',
      exportJson: 'Export JSON', exportCsv: 'Export CSV',
      hNext: 'NEXT', hDist: 'DIST', hBrg: 'BRG', hEta: 'ETA', hSlope: 'SLOPE', hElev: 'ELEV',
      hPos: 'LAT/LON', hEva: 'EVA', hRet: 'RETURN', hMargin: 'MARGIN', hDose: 'DOSE',
      hDone: 'Back at habitat - EVA complete', hDoneStart: 'Back at start - EVA complete',
      hO2: 'O2 LEFT',
      wAbortNow: 'ABORT - not enough time left to walk home. Turn around now.',
      wTurnBack: 'Return margin {0} min - start heading back.',
      toastNoGo: 'NO-GO: return margin turns negative around km {0}. Drop a stop, cut work time or raise the EVA limit.',
      hEnd: 'End of route', habitat: 'Habitat',
      lgElev: 'Elevation (m)', lgSlope: 'Slope', lgRock: 'Boulders', lgTI: 'Thermal inertia (TIU)', lgMineral: 'Mineral class',
      lgViewshed: 'Direct Comms / Shadow', lgViewshedVis: 'direct line-of-sight', lgViewshedShad: 'comms shadow',
      lgRockCore: 'boulder', lgRockBuf: 'clearance buffer', lgBlocked: 'over the limit',
      popScience: 'Science', popPhoto: 'Point-of-view image',
      popPhotoHint: 'No image attached yet. Find a rover image near this site in the raw image archive and add its URL to the stop (see README).',
      popRaw: 'Raw image gallery', popTrek: 'Mars Trek', popElev: 'Elevation', popSlope: 'Slope', popMin: 'Surface',
      linkTrek: 'JPL Mars Trek', linkUsgs: 'USGS-NASA geologic map of Mars', linkRaw: 'Perseverance raw images',
      linkCur: 'Curiosity route example (Mount Sharp)',
      srcLabel: 'Data in use', play: 'Play / pause',
      elev: 'elev', slope: 'slope', ti: 'TI', boulder: 'boulder', stop: 'Stop',
      marsBtn: 'Mars',
      marsTitle: 'Pick any region on Mars',
      marsHelp: 'Click the globe to pick a study-area centre (planetocentric lat/lon), set a size, then load a real-data grid from the local area server - or copy the python command and build it offline.',
      marsMissing: 'Global basemap asset missing - run the tools pipeline. You can still type coordinates by hand.',
      marsBaseRelief: 'Relief', marsBaseSurface: 'Surface',
      marsImageryFail: 'Surface imagery unavailable - showing the relief map.',
      marsLat: 'Lat', marsLon: 'Lon', marsSize: 'Area size',
      loadArea: 'Load study area', copyCmd: 'Copy python command',
      copyManual: 'Copy this command:',
      copied: 'Copied: {0}',
      marsChecking: 'Checking the area server…',
      marsServerOk: 'Area server online.',
      marsNoServer: 'Area server not reachable - copy the python command and build the grid offline.',
      marsLoading: 'Loading…',
      marsBadCoords: 'Enter a valid latitude and longitude.',
      areaLoaded: 'Study area loaded: {0}',
      areaFail: 'Could not load the study area (server error or timeout).',
      terrBtn: '3D',
      terrTitle: 'Study area in 3D',
      terrNoData: 'Load a study area first.',
      terrNoWebgl: '3D view unavailable (WebGL not supported).',
      terrNoMod: '3D view could not load (script error - see the browser console).',
      marsGlobeFail: '3D globe unavailable - showing the flat map.',
      exagg: 'Relief ×'
    },
    tr: {
      tagline: 'İlk Mars yürüyüşü için hiper-yerel EVA planlayıcı',
      demoBanner: 'SENTETİK DEMO VERİSİ – gerçek Mars arazisi değil. Gerçek NASA rasterlarını web/data/grid.js içine üretin (README).',
      hud: 'HUD modu', hudExit: 'HUD çıkış',
      secStops: 'Bilim durakları', secLayers: 'Veri katmanları', secParams: 'Görev parametreleri', secResults: 'EVA planı',
      secLinks: 'NASA veri kaynakları',
      layerTopo: 'Yükseklik + gölgelendirme (topografik)',
      layerSlope: 'Eğim tehlikesi (yükseklikten türetildi)',
      layerRock: 'Kayalar + güvenlik payı (jeolojik tehlike)',
      layerTI: 'Termal atalet (termal): düşük = yumuşak zemin',
      layerMineral: 'Mineral sınıfı (spektral)',
      layerOrtho: 'Optik görüntü (ortofoto)',
      layerViewshed: 'Görüş hattı / İletişim alanı (başlangıçtan)',
      addStop: 'Haritaya tıklayıp özel durak ekle', addStopOn: 'Haritada bir noktaya tıkla… (iptal için buraya tıkla)',
      setStart: 'Başlangıç seç', setStartOn: 'Başlangıç için haritaya tıkla… (iptal için buraya tıkla)',
      setAsStart: 'Başlangıç yap',
      startLabel: 'Başlangıç', startSet: 'Rota başlangıcı: {0}',
      planBtn: 'EVA rotası planla', clearBtn: 'Rotayı temizle',
      stopBlocked: 'Burası kapalı (kaya veya fazla dik). Başka nokta seç.',
      maxStops: 'En fazla 7 durak.',
      wNoStart: 'Önce rota başlangıcı seçin: haritada "Başlangıç seç" veya durak penceresinde "Başlangıç yap".',
      wNone: 'En az bir varış noktası seçin - eklemek için haritaya tıklayın.',
      needDest: 'Bu alanda hazır durak yok - en az bir varış noktası ekleyin ("{0}").',
      pMaxSlope: 'Maks. eğim (derece)', pBuffer: 'Kaya güvenlik payı (hücre)', pSuit: 'Uzay giysisi hareketi (× giysisiz)',
      pSoft: 'Yumuşak zemin cezası', pEva: 'EVA sınırı (saat)', pWork: 'Durak başına iş (dk)',
      pLoop: 'Başlangıca dön', pDose: 'Yüzey doz hızı (mSv/gün)', pSpe: 'Uzay havası',
      speQuiet: 'Sakin (×1)', speMod: 'Yüksek (×3)', speStorm: 'Parçacık olayı (×10)',
      swLive: 'Canlı >10 MeV protonları: {0} pfu → ×{1} · NOAA SWPC (GOES) · {2}',
      swOffline: 'Çevrimdışı - elle seçim (canlı NOAA SWPC akışı yok)',
      swFetching: 'Canlı uzay havası alınıyor (NOAA SWPC)…',
      assumptionNote: 'Her parametre düzenlenebilir bir planlama varsayımıdır, resmi NASA değeri değildir.',
      GO: 'UYGUN', CAUTION: 'DİKKAT', NOGO: 'UYGUN DEĞİL',
      rDistance: 'Mesafe', rWalk: 'Yürüyüş süresi', rWork: 'Bilim süresi', rTotal: 'Toplam EVA',
      rAscent: 'Çıkış / iniş', rMaxSlope: 'En dik adım', rSteep: 'Rotanın {0}° üzeri kısmı',
      rDose: 'Radyasyon dozu', rMargin: 'En küçük dönüş payı', rOrder: 'Ziyaret sırası',
      rArrive: 'varış', rReturn: 'eve dönüş', profile: 'Rota profili',
      wUnreach: '{0}: mevcut sınırlarla ulaşılamıyor.',
      wMargin: 'Dönüş payı yaklaşık {0}. km civarında negatife düşüyor: ekip EVA sınırı içinde eve dönemez. Bir durağı çıkarın, iş süresini kısın veya sınırı artırın.',
      wCaution: 'Dönüş payı {0} dakikanın altına düşüyor.',
      wSteep: 'Rotanın %{0} kadarı {1}° üzeri eğimde.',
      wDose: 'Doz senaryosu ×{0}: ekip doz bütçesiyle karşılaştırın.',
      exportJson: 'JSON indir', exportCsv: 'CSV indir',
      hNext: 'SONRAKİ', hDist: 'MESAFE', hBrg: 'YÖN', hEta: 'SÜRE', hSlope: 'EĞİM', hElev: 'YÜKSEKLİK',
      hPos: 'ENLEM/BOYLAM', hEva: 'EVA', hRet: 'DÖNÜŞ', hMargin: 'PAY', hDose: 'DOZ',
      hDone: 'Habitata dönüldü – EVA tamam', hDoneStart: 'Başlangıca dönüldü – EVA tamam',
      hO2: 'O2 KALAN',
      wAbortNow: 'İPTAL – eve yürüyecek süre kalmadı. Hemen geri dön.',
      wTurnBack: 'Dönüş payı {0} dk – geri dönmeye başla.',
      toastNoGo: 'UYGUN DEĞİL: dönüş payı yaklaşık {0}. km civarında negatife düşüyor. Durak çıkar, iş süresini kıs veya EVA sınırını artır.',
      hEnd: 'Rota sonu', habitat: 'Habitat',
      lgElev: 'Yükseklik (m)', lgSlope: 'Eğim', lgRock: 'Kayalar', lgTI: 'Termal atalet (TIU)', lgMineral: 'Mineral sınıfı',
      lgViewshed: 'Doğrudan İletişim / Gölge', lgViewshedVis: 'doğrudan görüş hattı', lgViewshedShad: 'iletişim gölgesi',
      lgRockCore: 'kaya', lgRockBuf: 'güvenlik payı', lgBlocked: 'sınırın üstünde',
      popScience: 'Bilim', popPhoto: 'Bakış açısı görseli',
      popPhotoHint: 'Henüz görsel yok. Ham görüntü arşivinde bu bölgeye yakın bir rover görseli bulup URL\u2019sini durağa ekleyin (README).',
      popRaw: 'Ham görüntü galerisi', popTrek: 'Mars Trek', popElev: 'Yükseklik', popSlope: 'Eğim', popMin: 'Yüzey',
      linkTrek: 'JPL Mars Trek', linkUsgs: 'USGS-NASA Mars jeolojik haritası', linkRaw: 'Perseverance ham görüntüleri',
      linkCur: 'Curiosity rota örneği (Mount Sharp)',
      srcLabel: 'Kullanılan veri', play: 'Oynat / durdur',
      elev: 'yüks', slope: 'eğim', ti: 'TA', boulder: 'kaya', stop: 'Durak',
      marsBtn: 'Mars',
      marsTitle: 'Mars üzerinde bir bölge seçin',
      marsHelp: 'Küreye tıklayarak çalışma alanı merkezi seçin (planetsentrik enlem/boylam), boyutu ayarlayın, sonra gerçek veri ızgarasını yerel alan sunucusundan yükleyin - ya da python komutunu kopyalayıp çevrimdışı üretin.',
      marsMissing: 'Global taban haritası eksik - tools hattını çalıştırın. Koordinatları yine de elle girebilirsiniz.',
      marsBaseRelief: 'Kabartma', marsBaseSurface: 'Yüzey',
      marsImageryFail: 'Yüzey görüntüsü yok - kabartma haritası gösteriliyor.',
      marsLat: 'Enlem', marsLon: 'Boylam', marsSize: 'Alan boyutu',
      loadArea: 'Çalışma alanını yükle', copyCmd: 'Python komutunu kopyala',
      copyManual: 'Bu komutu kopyalayın:',
      copied: 'Kopyalandı: {0}',
      marsChecking: 'Alan sunucusu kontrol ediliyor…',
      marsServerOk: 'Alan sunucusu çevrimiçi.',
      marsNoServer: 'Alan sunucusuna ulaşılamıyor - python komutunu kopyalayıp ızgarayı çevrimdışı üretin.',
      marsLoading: 'Yükleniyor…',
      marsBadCoords: 'Geçerli bir enlem ve boylam girin.',
      areaLoaded: 'Çalışma alanı yüklendi: {0}',
      areaFail: 'Çalışma alanı yüklenemedi (sunucu hatası veya zaman aşımı).',
      terrBtn: '3B',
      terrTitle: 'Çalışma alanı 3B',
      terrNoData: 'Önce bir çalışma alanı yükleyin.',
      terrNoWebgl: '3B görünüm kullanılamıyor (WebGL desteklenmiyor).',
      terrNoMod: '3B görünüm yüklenemedi (betik hatası - tarayıcı konsoluna bakın).',
      marsGlobeFail: '3B küre kullanılamıyor - düz harita gösteriliyor.',
      exagg: 'Kabartma ×'
    }
  };
  let lang = 'en';
  const t = (k, ...a) => {
    let s = (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k;
    a.forEach((v, i) => { s = s.split('{' + i + '}').join(v); });
    return s;
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* --------------------------------------------------------------- helpers */
  const fmtDist = m => (m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m');
  const fmtDur = s => {
    const neg = s < 0; s = Math.abs(Math.round(s / 60));
    const h = Math.floor(s / 60), m = s % 60;
    return (neg ? '-' : '') + (h ? h + ' h ' + String(m).padStart(2, '0') + ' min' : m + ' min');
  };
  const fmtClock = s => {
    const neg = s < 0; s = Math.abs(Math.round(s / 60));
    return (neg ? '-' : '') + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const lerpStops = (stops, v) => {
    v = Math.min(1, Math.max(0, v));
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
        const f = (v - p0) / (p1 - p0 || 1);
        return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
      }
    }
    return stops[stops.length - 1][1];
  };
  const cssGrad = stops => 'linear-gradient(90deg,' + stops.map(([p, c]) => `rgb(${c.map(Math.round)}) ${p * 100}%`).join(',') + ')';
  const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

  // Mars-derived hypsometric ramp: dark basalt -> oxide -> bright dust.
  const HYPSO = [[0, [43, 29, 23]], [.25, [92, 56, 38]], [.5, [156, 91, 51]], [.7, [201, 138, 79]], [.85, [228, 184, 126]], [1, [244, 231, 203]]];
  const TIMAP = [[0, [49, 54, 149]], [.25, [69, 117, 180]], [.5, [254, 224, 144]], [.75, [244, 109, 67]], [1, [165, 0, 38]]];
  const TI_MIN = 80, TI_MAX = 600;

  // Separable box blur (for the large-scale shade pass) and a percentile
  // helper (color stretch should ignore DEM outliers).
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    const pass = (from, to, stride, n, off) => {
      for (let i = 0; i < n; i++) {
        let sum = 0, cnt = 0;
        for (let k = -r; k <= r; k++) {
          const j = Math.min(n - 1, Math.max(0, i + k));
          sum += from[off + j * stride]; cnt++;
        }
        to[off + i * stride] = sum / cnt;
      }
    };
    for (let row = 0; row < h; row++) pass(src, tmp, 1, w, row * w);   // horizontal
    for (let col = 0; col < w; col++) pass(tmp, out, w, h, col);       // vertical
    return out;
  }
  const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];

  // fetch with a timeout; the promise rejects (AbortError) when it runs out
  function fetchT(url, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
    const clear = () => clearTimeout(timer);
    const p = fetch(url, ctl ? { signal: ctl.signal } : {});
    p.then(clear, clear);
    return p;
  }

  /* -------------------------------------------------- current-grid state */
  // Everything below is (re)computed by loadGrid(); closures read the live
  // values, so one call swaps the whole UI to a new grid.
  let G = null, W = 0, H = 0, CELL = 1;
  let GEO = null;                 // G.meta.geo when present (planetocentric bbox)
  let elev = null, zmin = 0, zmax = 1, shade = null, shadeSoft = null;
  let topoURL = null;             // last rendered topo raster (texture for the 3D terrain view)
  let hasTI = false, hasMin = false, hasOrtho = false;
  let mineralLegend = [], poiList = [], habitat = null;
  let bounds = null, ctx = null;  // planner context (slope, blocked cells, ...)
  let LAYERS = [];
  let stops = [];
  let customN = 0, addMode = false, startMode = false, planned = false;
  let startIdx = null, startName = '';   // route origin: habitat by default, or any picked cell
  let plan = null, an = null, order = [];

  // continuous local-metre frame -> planetocentric lat/lon (only when meta.geo)
  function geoFromXY(x, y) {
    if (!GEO) return null;
    const lon = GEO.lon_min + (x / (W * CELL)) * (GEO.lon_max - GEO.lon_min);
    const lat = GEO.lat_min + (y / (H * CELL)) * (GEO.lat_max - GEO.lat_min);
    return { lat, lon };
  }
  function geoFromIdx(idx) {
    const r = Math.floor(idx / W), c = idx % W;
    return geoFromXY((c + 0.5) * CELL, (H - r - 0.5) * CELL);
  }
  const fmtLatLon = (lat, lon) =>
    Math.abs(lat).toFixed(4) + '\u00b0' + (lat >= 0 ? 'N' : 'S') + ' ' +
    Math.abs(lon).toFixed(4) + '\u00b0' + (lon >= 0 ? 'E' : 'W');

  /* ------------------------------------------------------------- map setup */
  const map = L.map('map', {
    crs: L.CRS.Simple, minZoom: -4, maxZoom: 3, zoomSnap: 0.25, zoomDelta: 0.5,
    attributionControl: false, maxBoundsViscosity: 0.8
  });

  const cellToLatLng = (r, c) => L.latLng((H - r - 0.5) * CELL, (c + 0.5) * CELL);
  const latLngToCell = ll => {
    const r = H - 1 - Math.floor(ll.lat / CELL), c = Math.floor(ll.lng / CELL);
    return (r >= 0 && r < H && c >= 0 && c < W) ? { r, c } : null;
  };

  // metric scale bar (Leaflet's own scale does not work in CRS.Simple)
  const ScaleCtl = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd() { this._d = L.DomUtil.create('div', 'scalebar'); map.on('zoom', this.upd, this); this.upd(); return this._d; },
    upd() {
      const ppm = Math.pow(2, map.getZoom());
      const nice = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
      let best = nice[0];
      for (const n of nice) if (n * ppm <= 120) best = n;
      this._d.style.width = best * ppm + 'px';
      this._d.textContent = best >= 1000 ? best / 1000 + ' km' : best + ' m';
    }
  });
  new ScaleCtl().addTo(map);
  map.on('move', () => { if (typeof updateMinimapViewport === 'function') updateMinimapViewport(); });

  /* ---------------------------------------------------------------- layers */
  function rasterURL(fn) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const img = cx.createImageData(W, H), d = img.data;
    const px = [0, 0, 0, 0];
    for (let i = 0; i < W * H; i++) {
      px[3] = 0; fn(i, px);
      d[4 * i] = px[0]; d[4 * i + 1] = px[1]; d[4 * i + 2] = px[2]; d[4 * i + 3] = px[3];
    }
    cx.putImageData(img, 0, 0);
    return cv.toDataURL();
  }

  function buildLayerDefs() {
    LAYERS = [];
    // optical basemap goes in FIRST -> lowest zIndex, under the elevation layer
    if (hasOrtho) LAYERS.push({
      id: 'ortho', label: 'layerOrtho', cls: '', on: true, op: .55,
      render: () => rasterURL((i, o) => {
        const v = G.ortho[i];
        o[0] = v; o[1] = v; o[2] = v; o[3] = 255;
      })
    });
    LAYERS.push(
      {
        id: 'topo', label: 'layerTopo', cls: '', on: true, op: 1,
        render: () => rasterURL((i, o) => {
          const c = lerpStops(HYPSO, (elev[i] - zmin) / (zmax - zmin || 1));
          // detail shade x large-scale landform shade (Swiss-style combine)
          const f = Math.min(1.6, 0.35 + 1.25 * shade[i] * (0.45 + 0.55 * shadeSoft[i]));
          o[0] = Math.min(255, c[0] * f); o[1] = Math.min(255, c[1] * f); o[2] = Math.min(255, c[2] * f); o[3] = 255;
        })
      },
      {
        id: 'slope', label: 'layerSlope', cls: 'pix', on: true, op: .7, dyn: true,
        render: () => rasterURL((i, o) => {
          const s = ctx.slope[i], lim = ctx.o.maxSlope;
          if (s > lim) { o[0] = 228; o[1] = 87; o[2] = 76; o[3] = 205; }
          else if (s > Math.min(15, lim)) { o[0] = 233; o[1] = 138; o[2] = 60; o[3] = 170; }
          else if (s > 8) { o[0] = 240; o[1] = 198; o[2] = 78; o[3] = 110; }
        })
      },
      {
        id: 'rock', label: 'layerRock', cls: 'pix', on: true, op: .65, dyn: true,
        render: () => rasterURL((i, o) => {
          if (G.rock[i]) {
            // deterministic stipple so boulder fields read as granular rubble
            const h = (((i ^ (i >>> 7)) * 2654435761) >>> 0) & 3;
            if (h === 0) { o[0] = 94; o[1] = 31; o[2] = 61; o[3] = 235; }
            else if (h === 1) { o[0] = 229; o[1] = 122; o[2] = 176; o[3] = 235; }
            else { o[0] = 198; o[1] = 82; o[2] = 140; o[3] = 225; }
          } else if (ctx.rockDil[i]) { o[0] = 198; o[1] = 82; o[2] = 140; o[3] = 58; }
        })
      }
    );
    if (hasTI) LAYERS.push({
      id: 'ti', label: 'layerTI', cls: '', on: false, op: .7,
      render: () => rasterURL((i, o) => {
        const c = lerpStops(TIMAP, (G.ti[i] - TI_MIN) / (TI_MAX - TI_MIN));
        o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 220;
      })
    });
    if (hasMin) LAYERS.push({
      id: 'mineral', label: 'layerMineral', cls: 'pix', on: false, op: .7,
      render: () => rasterURL((i, o) => {
        const e = mineralLegend[G.mineral[i]];
        if (!e) return;
        const c = hex2rgb(e.color); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 210;
      })
    });
    if (window.Viewshed && startIdx != null) {
      LAYERS.push({
        id: 'viewshed', label: 'layerViewshed', cls: 'pix', on: false, op: .45, dyn: true,
        render: () => {
          const sRow = Math.floor(startIdx / W), sCol = startIdx % W;
          const vis = window.Viewshed.compute(elev, W, H, CELL, sRow, sCol, 1.8);
          return rasterURL((i, o) => {
            if (!vis[i]) {
              o[0] = 50; o[1] = 10; o[2] = 80; o[3] = 140;
            } else {
              o[0] = 90; o[1] = 223; o[2] = 195; o[3] = 40;
            }
          });
        }
      });
    }
  }

  function refreshContext() {
    ctx = P.prepare({ w: W, h: H, cell: CELL, elev: G.elev, rock: G.rock, ti: G.ti }, readParams());
  }

  function buildLayers() {
    LAYERS.forEach(l => { if (l.overlay) map.removeLayer(l.overlay); });
    const box = $('#layers');
    box.innerHTML = '';
    LAYERS.forEach((L_, n) => {
      L_.overlay = L.imageOverlay(L_.render(), bounds, { opacity: L_.op, className: L_.cls, interactive: false, zIndex: 10 + n });
      if (L_.id === 'topo') topoURL = L_.overlay._url;   // texture source for the 3D terrain view
      if (L_.on) L_.overlay.addTo(map);
      const row = document.createElement('div');
      row.className = 'lyr';
      row.innerHTML = `<label><input type="checkbox" ${L_.on ? 'checked' : ''}><span data-i18n="${L_.label}"></span></label>
        <input type="range" min="0" max="1" step="0.05" value="${L_.op}" title="opacity">`;
      row.querySelector('input[type=checkbox]').addEventListener('change', e => {
        L_.on = e.target.checked;
        if (L_.on) L_.overlay.addTo(map); else map.removeLayer(L_.overlay);
        updateLegend();
      });
      row.querySelector('input[type=range]').addEventListener('input', e => {
        L_.op = +e.target.value; L_.overlay.setOpacity(L_.op);
      });
      box.appendChild(row);
    });
    updateMinimap();
  }

  function rerenderDynamicLayers() {
    LAYERS.filter(l => l.dyn).forEach(l => l.overlay.setUrl(l.render()));
    updateLegend();
  }

  function updateLegend() {
    const parts = [];
    const on = id => (LAYERS.find(l => l.id === id) || {}).on;
    if (on('topo')) parts.push(`<div class="lg"><b>${t('lgElev')}</b><div class="bar" style="background:${cssGrad(HYPSO)}"></div><div class="rg"><span>${zmin.toFixed(0)}</span><span>${zmax.toFixed(0)}</span></div></div>`);
    if (on('slope')) {
      const lim = ctx.o.maxSlope;
      parts.push(`<div class="lg"><b>${t('lgSlope')}</b>
        <div><span class="sw" style="background:#f0c64e"></span>8-${Math.min(15, lim)}&deg;</div>
        <div><span class="sw" style="background:#e98a3c"></span>${Math.min(15, lim)}-${lim}&deg;</div>
        <div><span class="sw" style="background:#e4574c"></span>&gt; ${lim}&deg; (${t('lgBlocked')})</div></div>`);
    }
    if (on('rock')) parts.push(`<div class="lg"><b>${t('lgRock')}</b>
        <div><span class="sw" style="background:#c6528c"></span>${t('lgRockCore')}</div>
        <div><span class="sw" style="background:#c6528c66"></span>${t('lgRockBuf')}</div></div>`);
    if (on('ti') && hasTI) parts.push(`<div class="lg"><b>${t('lgTI')}</b><div class="bar" style="background:${cssGrad(TIMAP)}"></div><div class="rg"><span>${TI_MIN}</span><span>${TI_MAX}</span></div></div>`);
    if (on('mineral') && hasMin) {
      let ml = `<div class="lg"><b>${t('lgMineral')}</b>`;
      mineralLegend.forEach(e => { if (e) ml += `<div><span class="sw" style="background:${e.color}"></span>${esc(e.name)}</div>`; });
      ml += '</div>';
      parts.push(ml);
    }
    if (on('viewshed')) parts.push(`<div class="lg"><b>${t('lgViewshed')}</b>
        <div><span class="sw" style="background:rgba(90,223,195,.5)"></span>${t('lgViewshedVis')}</div>
        <div><span class="sw" style="background:rgba(50,10,80,.6)"></span>${t('lgViewshedShad')}</div></div>`);
    const legEl = $('#legend');
    if (legEl) legEl.innerHTML = parts.join('');
  }

  /* ------------------------------------------------------------ parameters */
  const SPEC = [
    { key: 'maxSlope', label: 'pMaxSlope', min: 5, max: 35, step: 1, unit: '°' },
    { key: 'rockBuffer', label: 'pBuffer', min: 0, max: 3, step: 1, unit: '' },
    { key: 'suitFactor', label: 'pSuit', min: 0.1, max: 1, step: 0.05, unit: '×' },
    { key: 'softPenalty', label: 'pSoft', min: 0, max: 5, step: 0.5, unit: '×' },
    { key: 'evaHours', label: 'pEva', min: 1, max: 12, step: 0.5, unit: ' h' },
    { key: 'workMin', label: 'pWork', min: 0, max: 90, step: 5, unit: ' min' }
  ];

  function buildParams() {
    const box = $('#params');
    box.innerHTML = '';
    SPEC.forEach(sp => {
      const lab = document.createElement('label');
      lab.className = 'prm';
      lab.innerHTML = `<span data-i18n="${sp.label}"></span>
        <input type="range" id="p-${sp.key}" min="${sp.min}" max="${sp.max}" step="${sp.step}" value="${CFG.defaults[sp.key]}">
        <output id="o-${sp.key}"></output>`;
      box.appendChild(lab);
      const inp = lab.querySelector('input'), out = lab.querySelector('output');
      const show = () => { out.textContent = inp.value + sp.unit; };
      inp.addEventListener('input', () => { show(); onParamsChanged(); });
      show();
    });
    $('#p-loop').checked = CFG.defaults.loop;
    $('#p-doseRate').value = CFG.defaults.doseRate;
    $('#p-spe').value = String(CFG.defaults.speFactor);
    ['#p-loop', '#p-doseRate', '#p-spe'].forEach(s => $(s).addEventListener('input', onParamsChanged));
    $('#p-spe').addEventListener('input', () => { swManual = true; });  // user override stops the auto value
  }

  function readParams() {
    const o = {};
    SPEC.forEach(sp => { const el = $('#p-' + sp.key); o[sp.key] = el ? parseFloat(el.value) : CFG.defaults[sp.key]; });
    o.loop = $('#p-loop') ? $('#p-loop').checked : CFG.defaults.loop;
    o.doseRate = $('#p-doseRate') ? (parseFloat($('#p-doseRate').value) || 0) : CFG.defaults.doseRate;
    o.speFactor = $('#p-spe') ? parseFloat($('#p-spe').value) : CFG.defaults.speFactor;
    return o;
  }

  let rerenderTimer = null, replanTimer = null;
  function onParamsChanged() {
    clearTimeout(rerenderTimer);
    rerenderTimer = setTimeout(() => {
      refreshContext();
      rerenderDynamicLayers();
    }, 120);
    if (planned) {
      clearTimeout(replanTimer);
      replanTimer = setTimeout(planRoute, 350);
    }
  }

  /* ------------------------------------------------------- stops + start */
  const TYPE_COLOR = { geology: '#d9a45b', spectral: '#6fc1df', sample: '#c79be0', other: '#a89684' };

  function renderStops() {
    const box = $('#stops');
    box.innerHTML = '';
    stops.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'stop';
      const col = TYPE_COLOR[(s.poi && s.poi.type) || 'other'] || TYPE_COLOR.other;
      row.innerHTML = `<span class="dot" style="background:${col}"></span>
        <label><input type="checkbox" ${s.selected ? 'checked' : ''}> ${esc(s.name)}
        ${s.poi && s.poi.sci ? `<small>${esc(s.poi.sci)}</small>` : ''}</label>
        ${s.custom ? '<button class="x" title="remove">✕</button>' : ''}`;
      row.querySelector('input').addEventListener('change', e => { s.selected = e.target.checked; stopsChanged(); });
      const x = row.querySelector('.x');
      if (x) x.addEventListener('click', () => { stops.splice(i, 1); renderStops(); stopsChanged(); });
      row.querySelector('label').addEventListener('dblclick', () => map.flyTo(cellToLatLng(Math.floor(s.idx / W), s.idx % W), Math.max(map.getZoom(), 0)));
      box.appendChild(row);
    });
    drawMarkers();
  }

  function stopsChanged() {
    drawMarkers();
    if (planned) planRoute();
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function setAddMode(on) {
    addMode = on;
    $('#btn-add').classList.toggle('active', on);
    $('#btn-add').textContent = t(on ? 'addStopOn' : 'addStop');
    if (on) setStartPick(false);
    map.getContainer().style.cursor = (on || startMode) ? 'crosshair' : '';
  }

  function setStartPick(on) {
    startMode = on;
    $('#btn-setstart').classList.toggle('active', on);
    $('#btn-setstart').textContent = t(on ? 'setStartOn' : 'setStart');
    if (on) setAddMode(false);
    map.getContainer().style.cursor = (on || addMode) ? 'crosshair' : '';
  }

  // Any cell can be the route origin; the return-margin field follows it.
  function setStart(idx, name) {
    if (idx == null || !isFinite(idx) || idx < 0 || idx >= W * H) return;
    startIdx = idx;
    startName = name || t('startLabel');
    setStartPick(false);
    drawMarkers();
    if (planned) planRoute();
    toast(t('startSet', startName));
  }

  map.on('click', e => {
    if (startMode) {
      const cell = latLngToCell(e.latlng);
      if (!cell) return;
      const idx = cell.r * W + cell.c;
      if (ctx.blocked[idx]) { toast(t('stopBlocked')); return; }
      setStart(idx, null);
      return;
    }
    if (!addMode) return;
    const cell = latLngToCell(e.latlng);
    if (!cell) return;
    const idx = cell.r * W + cell.c;
    if (ctx.blocked[idx]) { toast(t('stopBlocked')); return; }
    if (stops.filter(s => s.selected).length >= 7) { toast(t('maxStops')); return; }
    customN++;
    stops.push({ id: 'c' + customN, name: t('stop') + ' ' + String.fromCharCode(64 + customN) + '*', idx, selected: true, custom: true, poi: null });
    setAddMode(false);
    renderStops();
    stopsChanged();
  });

  /* --------------------------------------------------------------- markers */
  const markerLayer = L.layerGroup().addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  const astro = L.circleMarker([0, 0], { radius: 7, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1 });

  function popupFor(s) {
    const r = Math.floor(s.idx / W), c = s.idx % W;
    const poi = s.poi || {};
    const min = hasMin && mineralLegend[G.mineral[s.idx]] ? mineralLegend[G.mineral[s.idx]].name : null;
    const g = geoFromIdx(s.idx);
    const photo = poi.photo && poi.photo.url
      ? `<img src="${esc(poi.photo.url)}" alt=""><div class="ph">${esc(poi.photo.caption || '')}</div>`
      : `<div class="ph">${t('popPhotoHint')}</div>`;
    return `<div class="pop"><h4>${esc(s.name)}</h4>
      ${poi.desc ? `<p>${esc(poi.desc)}</p>` : ''}
      ${poi.sci ? `<p><b>${t('popScience')}:</b> ${esc(poi.sci)}</p>` : ''}
      <p>${t('popElev')}: ${elev[s.idx].toFixed(1)} m &middot; ${t('popSlope')}: ${ctx.slope[s.idx].toFixed(1)}&deg;${min ? ' &middot; ' + t('popMin') + ': ' + esc(min) : ''}</p>
      ${g ? `<p class="coords">${fmtLatLon(g.lat, g.lon)}</p>` : ''}
      <b>${t('popPhoto')}</b>${photo}
      <p><a href="${esc(CFG.links.rawImages)}" target="_blank" rel="noopener">${t('popRaw')}</a> &middot;
      <a href="${esc(CFG.links.marsTrek)}" target="_blank" rel="noopener">${t('popTrek')}</a></p>
      <button class="btn pop-start" data-idx="${s.idx}">${t('setAsStart')}</button></div>`;
  }

  function showFloatCard(s) {
    const el = $('#floatcard');
    if (!el) return;
    const g = geoFromIdx(s.idx);
    const min = hasMin && mineralLegend[G.mineral[s.idx]] ? mineralLegend[G.mineral[s.idx]].name : '';
    el.hidden = false;
    el.innerHTML = `<button class="fc-close" aria-label="Close">✕</button>
      <h4>${esc(s.name)}</h4>
      ${s.poi && s.poi.sci ? `<p style="color:var(--muted)">${esc(s.poi.sci)}</p>` : ''}
      <div class="fc-row"><span class="fc-label">${t('popElev')}</span><span class="fc-val">${elev[s.idx].toFixed(1)} m</span></div>
      <div class="fc-row"><span class="fc-label">${t('popSlope')}</span><span class="fc-val">${ctx.slope[s.idx].toFixed(1)}°</span></div>
      ${min ? `<div class="fc-row"><span class="fc-label">${t('popMin')}</span><span class="fc-val">${esc(min)}</span></div>` : ''}
      ${g ? `<div class="fc-row"><span class="fc-label">${t('hPos')}</span><span class="fc-val">${fmtLatLon(g.lat, g.lon)}</span></div>` : ''}`;
    el.querySelector('.fc-close').addEventListener('click', () => { el.hidden = true; });
  }

  function mkIcon(label, cls) {
    return L.divIcon({ className: '', html: `<div class="mk ${cls}">${esc(label)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
  }

  function drawMarkers() {
    markerLayer.clearLayers();
    const habIdx = habitat ? habitat.row * W + habitat.col : -1;
    if (habitat && startIdx !== habIdx) {
      // the bundled habitat stays on the map as a landmark when the route
      // starts elsewhere
      L.marker(cellToLatLng(habitat.row, habitat.col), { icon: mkIcon('H', 'hab'), zIndexOffset: 500 })
        .bindPopup(`<div class="pop"><h4>${esc(habitat.name)}</h4><p>${esc(habitat.desc || '')}</p></div>`).addTo(markerLayer);
    }
    if (startIdx != null) {
      if (startIdx === habIdx && habitat) {
        // default: habitat is the start, exactly as before
        L.marker(cellToLatLng(habitat.row, habitat.col), { icon: mkIcon('H', 'hab'), zIndexOffset: 500 })
          .bindPopup(`<div class="pop"><h4>${esc(habitat.name)}</h4><p>${esc(habitat.desc || '')}</p></div>`).addTo(markerLayer);
      } else {
        const r = Math.floor(startIdx / W), c = startIdx % W;
        const g = geoFromIdx(startIdx);
        L.marker(cellToLatLng(r, c), { icon: mkIcon('\u25b2', 'start'), zIndexOffset: 600 })
          .bindPopup(`<div class="pop"><h4>${esc(startName)}</h4>${g ? `<p class="coords">${fmtLatLon(g.lat, g.lon)}</p>` : ''}</div>`)
          .bindTooltip(startName).addTo(markerLayer);
      }
    }
    stops.forEach(s => {
      if (!s.selected) return;
      const pos = order.indexOf(s);
      const label = pos >= 0 ? String(pos + 1) : '•';
      const g = geoFromIdx(s.idx);
      L.marker(cellToLatLng(Math.floor(s.idx / W), s.idx % W), { icon: mkIcon(label, pos >= 0 ? '' : 'pending'), zIndexOffset: 400, draggable: true })
        .bindPopup(() => popupFor(s))
        .bindTooltip(s.name + (g ? ' · ' + fmtLatLon(g.lat, g.lon) : ''))
        .on('click', () => showFloatCard(s))
        .on('dragend', function (ev) {
          const cell = latLngToCell(ev.target.getLatLng());
          if (!cell) { drawMarkers(); return; }
          const idx = cell.r * W + cell.c;
          if (ctx.blocked[idx]) { toast(t('stopBlocked')); drawMarkers(); return; }
          s.idx = idx;
          if (planned) planRoute(); else drawMarkers();
        })
        .addTo(markerLayer);
    });
  }

  // "Set as start" lives inside stop popups -> wire it by delegation
  map.on('popupopen', e => {
    const el = e.popup.getElement && e.popup.getElement();
    const b = el && el.querySelector('.pop-start');
    if (!b) return;
    b.addEventListener('click', () => {
      const idx = parseInt(b.dataset.idx, 10);
      const st = stops.find(x => x.idx === idx);
      setStart(idx, st ? st.name : null);
      map.closePopup(e.popup);
    });
  });

  /* ----------------------------------------------------------- route + UI */
  function planRoute() {
    refreshContext();
    if (startIdx == null) { clearRoute(); toast(t('wNoStart')); return; }
    const chosen = stops.filter(s => s.selected);
    if (!chosen.length) { clearRoute(); toast(t('wNone')); return; }
    plan = P.planMission(ctx, startIdx, chosen.map(s => ({ id: s.id, name: s.name, idx: s.idx, ref: s })));
    order = plan.order.map(s => s.ref);
    planned = true;
    if (plan.path.length < 2) {
      an = null; routeLayer.clearLayers(); map.removeLayer(astro); stopPlay();
      $('#scrub').hidden = true; $('#hudcard').hidden = true;
      drawMarkers(); showResults(); return;
    }
    an = P.analyzeRoute(ctx, plan);
    drawRoute();
    drawMarkers();
    showResults();
    const range = $('#scrub-range');
    range.max = an.xs.length - 1; range.value = 0;
    $('#scrub').hidden = false;
    setPos(0);
  }

  function clearRoute() {
    plan = null; an = null; order = []; planned = false;
    routeLayer.clearLayers(); map.removeLayer(astro);
    $('#results').hidden = true; $('#scrub').hidden = true; $('#hudcard').hidden = true;
    const sb = $('#statusbar'); if (sb) sb.classList.remove('active');
    const tl = $('#timeline'); if (tl) tl.hidden = true;
    const fc = $('#floatcard'); if (fc) fc.hidden = true;
    stopPlay();
    drawMarkers();
    updateMinimap();
  }

  function drawRoute() {
    routeLayer.clearLayers();
    const ll = i => [an.ys[i], an.xs[i]];
    const all = []; for (let i = 0; i < an.xs.length; i++) all.push(ll(i));
    L.polyline(all, { color: '#1a0f0a', weight: 7, opacity: .6, interactive: false }).addTo(routeLayer);
    L.polyline(all, { color: '#5adfc3', weight: 3.5, opacity: 1, interactive: false }).addTo(routeLayer);
    const thr = CFG.cautionMarginMin * 60;
    // overlay stretches where the "time to get home" margin is thin or negative
    let start = -1, kind = 0;
    const flush = end => {
      if (start >= 0 && end > start) {
        const seg = []; for (let k = Math.max(0, start - 1); k <= end; k++) seg.push(ll(k));
        L.polyline(seg, { color: kind === 2 ? '#e4574c' : '#e5be4a', weight: 4.5, interactive: false }).addTo(routeLayer);
      }
      start = -1;
    };
    for (let i = 0; i < an.margin.length; i++) {
      const k = an.margin[i] < 0 ? 2 : (an.margin[i] < thr ? 1 : 0);
      if (k !== kind) { flush(i - 1); kind = k; if (k) start = i; }
    }
    flush(an.margin.length - 1);
    astro.addTo(map);
    updateMinimap();
  }

  function showResults() {
    $('#results').hidden = false;
    const warn = [], o = ctx.o;
    plan.unreachable.forEach(u => warn.push(['', t('wUnreach', u.stop.name)]));
    if (!an) {
      $('#verdict').className = 'verdict NOGO'; $('#verdict').textContent = t('NOGO');
      $('#metrics').innerHTML = ''; $('#order').innerHTML = '';
      $('#warnings').innerHTML = warn.map(w => `<li>${esc(w[1])}</li>`).join('');
      drawProfile();
      updateStatusBar();
      return;
    }
    const v = P.verdict(an, plan, CFG.cautionMarginMin);
    $('#verdict').className = 'verdict ' + v.replace('-', '');
    $('#verdict').textContent = t(v.replace('-', ''));
    const row = (k, val) => `<dt>${k}</dt><dd>${val}</dd>`;
    $('#metrics').innerHTML =
      row(t('rDistance'), fmtDist(an.length)) +
      row(t('rWalk'), fmtDur(an.walkTime)) +
      row(t('rWork'), fmtDur(an.workTime)) +
      row(t('rTotal'), fmtDur(an.totalTime) + ' / ' + o.evaHours + ' h') +
      row(t('rAscent'), Math.round(an.ascent) + ' / ' + Math.round(an.descent) + ' m') +
      row(t('rMaxSlope'), an.maxSlope.toFixed(1) + '°') +
      row(t('rSteep', CFG.steepWarnDeg), Math.round(an.steepShare * 100) + '%') +
      row(t('rDose'), an.dose.toFixed(3) + ' mSv') +
      row(t('rMargin'), fmtDur(an.minMargin));
    if (an.minMargin < 0) {
      warn.push(['', t('wMargin', (an.s[an.minMarginIdx] / 1000).toFixed(1))]);
      toast(t('toastNoGo', (an.s[an.minMarginIdx] / 1000).toFixed(1)));
    }
    else if (an.minMargin < CFG.cautionMarginMin * 60) warn.push(['info', t('wCaution', CFG.cautionMarginMin)]);
    if (an.steepShare > 0.1) warn.push(['info', t('wSteep', Math.round(an.steepShare * 100), CFG.steepWarnDeg)]);
    if (o.speFactor > 1) warn.push(['info', t('wDose', o.speFactor)]);
    $('#warnings').innerHTML = warn.map(w => `<li class="${w[0]}">${esc(w[1])}</li>`).join('');

    const ord = $('#order');
    ord.innerHTML = '';
    plan.marks.forEach((m, n) => {
      const arrive = an.t[m.vertex] - m.work;
      const li = document.createElement('li');
      li.innerHTML = `${esc(m.stop.name)} <small>${t('rArrive')} ${fmtClock(arrive)} &middot; ${fmtDist(an.s[m.vertex])} &middot; ${t('rReturn')} ${fmtDur(an.ret[m.vertex])} &middot; ${t('hO2')} ${fmtClock(Math.max(0, ctx.o.evaHours * 3600 - an.t[m.vertex]))}</small>`;
      ord.appendChild(li);
    });
    drawProfile();
    updateStatusBar();
    updateTimeline();
  }

  function updateStatusBar() {
    const bar = $('#statusbar');
    if (!bar) return;
    if (!an) { bar.classList.remove('active'); return; }
    const v = P.verdict(an, plan, CFG.cautionMarginMin);
    const vc = v.replace('-', '');
    bar.classList.add('active');
    bar.innerHTML = `<span class="sb-verdict ${vc}">${t(vc)}</span>` +
      `<span class="sb-item">${t('rDistance')}:<span class="sb-val">${fmtDist(an.length)}</span></span>` +
      `<span class="sb-item">${t('rTotal')}:<span class="sb-val">${fmtDur(an.totalTime)}/${ctx.o.evaHours}h</span></span>` +
      `<span class="sb-item">☢<span class="sb-val">${an.dose.toFixed(3)} mSv</span></span>` +
      `<span class="sb-item">${t('rMargin')}:<span class="sb-val">${fmtDur(an.minMargin)}</span></span>`;
  }

  function updateMinimap() {
    const cv = document.getElementById('minimap-cv');
    if (!cv || !elev) return;
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const img = c.createImageData(W, H), d = img.data;
    for (let i = 0; i < W * H; i++) {
      const f = (elev[i] - zmin) / (zmax - zmin || 1);
      const v = Math.round(40 + 180 * f);
      d[4*i] = v; d[4*i+1] = Math.round(v * 0.7); d[4*i+2] = Math.round(v * 0.5); d[4*i+3] = 255;
    }
    c.putImageData(img, 0, 0);
    if (an && an.xs.length > 1) {
      c.strokeStyle = '#5adfc3'; c.lineWidth = 1.5;
      c.beginPath();
      for (let i = 0; i < an.xs.length; i++) {
        const mx = an.xs[i] / CELL, my = H - an.ys[i] / CELL;
        if (i === 0) c.moveTo(mx, my); else c.lineTo(mx, my);
      }
      c.stroke();
    }
    updateMinimapViewport();
  }

  function updateMinimapViewport() {
    const vp = document.querySelector('.minimap-viewport');
    if (!vp || !W || !H) return;
    const b = map.getBounds();
    const minX = Math.max(0, Math.min(b.getWest(), b.getEast()));
    const maxX = Math.min(W * CELL, Math.max(b.getWest(), b.getEast()));
    const minY = Math.max(0, Math.min(b.getSouth(), b.getNorth()));
    const maxY = Math.min(H * CELL, Math.max(b.getSouth(), b.getNorth()));
    const totalW = W * CELL, totalH = H * CELL;
    vp.style.left = (minX / totalW * 100).toFixed(1) + '%';
    vp.style.top = (Math.max(0, (totalH - maxY) / totalH * 100)).toFixed(1) + '%';
    vp.style.width = Math.min(100, (maxX - minX) / totalW * 100).toFixed(1) + '%';
    vp.style.height = Math.min(100, (maxY - minY) / totalH * 100).toFixed(1) + '%';
  }

  function updateTimeline() {
    const el = $('#timeline');
    if (!el || !an) return;
    el.hidden = false;
    const total = an.s[an.s.length - 1] || 1;
    const thr = CFG.cautionMarginMin * 60;
    let html = '<div class="tl-track">';
    let segStart = 0, segKind = an.margin[0] < 0 ? 'bad' : (an.margin[0] < thr ? 'warn' : 'ok');
    for (let i = 1; i < an.margin.length; i++) {
      const k = an.margin[i] < 0 ? 'bad' : (an.margin[i] < thr ? 'warn' : 'ok');
      if (k !== segKind || i === an.margin.length - 1) {
        const left = (an.s[segStart] / total * 100).toFixed(2);
        const width = ((an.s[i] - an.s[segStart]) / total * 100).toFixed(2);
        html += `<div class="tl-seg ${segKind}" style="left:${left}%;width:${width}%"></div>`;
        segStart = i; segKind = k;
      }
    }
    plan.marks.forEach((m, n) => {
      const pct = (an.s[m.vertex] / total * 100).toFixed(2);
      html += `<div class="tl-stop" style="left:${pct}%"></div>`;
      html += `<div class="tl-label" style="left:${pct}%">${n + 1}</div>`;
    });
    html += '</div>';
    el.innerHTML = html;
  }

  /* --------------------------------------------------------------- profile */
  let cursorIdx = 0;
  function drawProfile() {
    const cv = $('#profile');
    const dpr = window.devicePixelRatio || 1;
    const cw = cv.clientWidth || 340, chh = cv.clientHeight || 150;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr);
    const c = cv.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cw, chh);
    if (!an) return;
    const padL = 36, padR = 8, padT = 8, padB = 34, strip = 5;
    const plotH = chh - padT - padB - strip * 3 - 6, plotW = cw - padL - padR;
    let zlo = Infinity, zhi = -Infinity;
    for (const z of an.z) { if (z < zlo) zlo = z; if (z > zhi) zhi = z; }
    if (zhi - zlo < 1) { zhi = zlo + 1; }
    const X = s => padL + (s / an.length) * plotW;
    const Y = z => padT + plotH - ((z - zlo) / (zhi - zlo)) * plotH;
    // soft fill under the profile
    c.beginPath(); c.moveTo(X(an.s[0]), padT + plotH);
    for (let i = 0; i < an.z.length; i++) c.lineTo(X(an.s[i]), Y(an.z[i]));
    c.lineTo(X(an.s[an.s.length - 1]), padT + plotH); c.closePath();
    c.fillStyle = 'rgba(90,223,195,.10)'; c.fill();
    // faint horizontal gridlines
    c.strokeStyle = '#2e2118'; c.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = padT + (plotH * g) / 4;
      c.beginPath(); c.moveTo(padL, gy); c.lineTo(cw - padR, gy); c.stroke();
    }
    // slope-coloured profile
    for (let i = 1; i < an.z.length; i++) {
      const a = Math.abs(an.sl[i]);
      c.strokeStyle = a < 8 ? '#67c97c' : (a < CFG.steepWarnDeg ? '#e5be4a' : '#e98a3c');
      c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(X(an.s[i - 1]), Y(an.z[i - 1])); c.lineTo(X(an.s[i]), Y(an.z[i])); c.stroke();
    }
    // return-margin strip
    const thr = CFG.cautionMarginMin * 60, sy = padT + plotH + 4;
    for (let i = 1; i < an.z.length; i++) {
      c.fillStyle = an.margin[i] < 0 ? '#e4574c' : (an.margin[i] < thr ? '#e5be4a' : '#67c97c');
      c.fillRect(X(an.s[i - 1]), sy, Math.max(1, X(an.s[i]) - X(an.s[i - 1]) + 0.6), strip);
    }
    // slope strip
    const ssy = sy + strip + 2;
    for (let i = 1; i < an.z.length; i++) {
      const a = Math.abs(an.sl[i]);
      c.fillStyle = a < 8 ? '#67c97c' : (a < CFG.steepWarnDeg ? '#e5be4a' : '#e98a3c');
      c.fillRect(X(an.s[i - 1]), ssy, Math.max(1, X(an.s[i]) - X(an.s[i - 1]) + 0.6), strip);
    }
    // speed strip (derived walking pace)
    const spy = ssy + strip + 2;
    for (let i = 1; i < an.z.length; i++) {
      const dt = an.t[i] - an.t[i - 1];
      const ds = an.s[i] - an.s[i - 1];
      const speed = ds > 0 && dt > 0 ? ds / dt : 0;
      const f = Math.min(1, speed / 1.2);
      c.fillStyle = `rgb(${Math.round(80 + 175 * (1 - f))}, ${Math.round(90 + 150 * f)}, 100)`;
      c.fillRect(X(an.s[i - 1]), spy, Math.max(1, X(an.s[i]) - X(an.s[i - 1]) + 0.6), strip);
    }
    // stop ticks
    c.font = '11px system-ui'; c.textAlign = 'center';
    plan.marks.forEach((m, n) => {
      const x = X(an.s[m.vertex]);
      c.strokeStyle = '#ffffff55'; c.beginPath(); c.moveTo(x, padT); c.lineTo(x, padT + plotH); c.stroke();
      c.fillStyle = '#fff'; c.fillText(String(n + 1), x, padT + 9);
    });
    // axes
    c.fillStyle = '#a89684'; c.textAlign = 'right';
    c.fillText(zhi.toFixed(0) + ' m', padL - 4, padT + 9);
    c.fillText(zlo.toFixed(0) + ' m', padL - 4, padT + plotH);
    c.textAlign = 'left'; c.fillText('0', padL, chh - 6);
    c.textAlign = 'right'; c.fillText(fmtDist(an.length), cw - padR, chh - 6);
    // cursor
    const x = X(an.s[cursorIdx] || 0);
    c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, padT); c.lineTo(x, spy + strip); c.stroke();
  }

  $('#profile').addEventListener('click', e => {
    if (!an) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const s = ((e.clientX - rect.left - 36) / (rect.width - 44)) * an.length;
    let best = 0, bd = Infinity;
    for (let i = 0; i < an.s.length; i++) { const d = Math.abs(an.s[i] - s); if (d < bd) { bd = d; best = i; } }
    setPos(best);
  });

  /* --------------------------------------------------- scrubber + HUD card */
  let playTimer = null;
  function setPos(i) {
    if (!an) return;
    cursorIdx = i;
    $('#scrub-range').value = i;
    astro.setLatLng([an.ys[i], an.xs[i]]);
    $('#scrub-label').textContent = fmtClock(an.t[i]) + ' / ' + fmtClock(ctx.o.evaHours * 3600);
    drawProfile();
    updateHudCard(i);
  }

  function updateHudCard(i) {
    const card = $('#hudcard');
    card.hidden = false;
    const last = an.xs.length - 1;
    let nm = null;
    for (const m of plan.marks) if (m.vertex > i) { nm = m; break; }
    let target, label;
    if (nm) { target = nm.vertex; label = nm.stop.name; }
    else if (ctx.o.loop && i < last) { target = last; label = startName; }
    else { target = last; label = null; }
    const dist = an.s[target] - an.s[i];
    const brg = i === target ? 0 : P.bearingDeg(an.xs[i], an.ys[i], an.xs[target], an.ys[target]);
    const arriveAt = nm ? an.t[target] - nm.work : an.t[target];
    const eta = Math.max(0, arriveAt - an.t[i]);
    const evaLeft = ctx.o.evaHours * 3600 - an.t[i];
    const dose = an.doseRate * an.t[i] / 86400;
    const bad = an.margin[i] < 0 ? ' bad' : '';
    // consumables proxy: O2 budget is the EVA limit; the margin tells whether
    // the remaining budget still covers the walk home from HERE
    const o2Pct = Math.max(0, Math.round(evaLeft / (ctx.o.evaHours * 3600) * 100));
    const mNow = an.margin[i];
    const alert = mNow < 0
      ? ['nogo', t('wAbortNow')]
      : (mNow < CFG.cautionMarginMin * 60 ? ['caution', t('wTurnBack', Math.round(mNow / 60))] : null);
    const habIdx = habitat ? habitat.row * W + habitat.col : -1;
    const head = i === last ? t(startIdx === habIdx ? 'hDone' : 'hDoneStart') : (label ? `${t('hNext')}: ${esc(label)}` : t('hEnd'));
    const g = geoFromXY(an.xs[i], an.ys[i]);
    // asymmetric navigation arrow (an equilateral triangle looks ambiguous once rotated)
    const arrow = `<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 2 L23 25 L14 19.5 L5 25 Z" fill="currentColor"/></svg>`;
    card.innerHTML = `${alert ? `<div class="halert ${alert[0]}">${esc(alert[1])}</div>` : ''}
      <div class="nx"><span class="arrow" style="transform:rotate(${brg.toFixed(0)}deg)">${arrow}</span><span>${head}</span></div>
      <div class="g">
        <span>${t('hDist')}</span><span>${fmtDist(dist)}</span>
        <span>${t('hBrg')}</span><span>${String(Math.round(brg)).padStart(3, '0')}&deg;</span>
        <span>${t('hEta')}</span><span>${fmtClock(eta)}</span>
        <span>${t('hSlope')}</span><span>${an.sl[i] >= 0 ? '+' : ''}${an.sl[i].toFixed(1)}&deg;</span>
        <span>${t('hElev')}</span><span>${an.z[i].toFixed(1)} m</span>
        ${g ? `<span>${t('hPos')}</span><span>${fmtLatLon(g.lat, g.lon)}</span>` : ''}
        <span>${t('hEva')}</span><span>${fmtClock(an.t[i])} / ${fmtClock(ctx.o.evaHours * 3600)}</span>
        <span class="${bad.trim() || (o2Pct < 25 ? 'bad' : '')}">${t('hO2')}</span><span class="${bad.trim() || (o2Pct < 25 ? 'bad' : '')}">${fmtClock(Math.max(0, evaLeft))} \u00b7 ${o2Pct}%</span>
        <span>${t('hRet')}</span><span>${fmtClock(an.ret[i])}</span>
        <span>${t('hMargin')}</span><span class="${bad.trim()}">${fmtClock(an.margin[i])}</span>
        <span>${t('hDose')}</span><span>${dose.toFixed(3)} mSv</span>
      </div>`;
  }

  function stopPlay() { if (playTimer) { clearInterval(playTimer); playTimer = null; $('#btn-play').textContent = '▶'; } }
  $('#btn-play').addEventListener('click', () => {
    if (!an) return;
    if (playTimer) { stopPlay(); return; }
    $('#btn-play').textContent = '⏸';
    if (cursorIdx >= an.xs.length - 1) setPos(0);
    playTimer = setInterval(() => {
      if (cursorIdx >= an.xs.length - 1) { stopPlay(); return; }
      setPos(cursorIdx + 1);
    }, 45);
  });
  $('#scrub-range').addEventListener('input', e => { stopPlay(); setPos(+e.target.value); });

  /* ---------------------------------------------------------------- export */
  function download(name, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#btn-json').addEventListener('click', () => {
    if (!an) return;
    download('marswalk_route.json', JSON.stringify({
      area: G.meta.name, synthetic: !!G.meta.synthetic,
      frame: GEO
        ? 'local metric (x east, y north, metres) + planetocentric lat/lon (see geo)'
        : 'local metric: x east, y north, metres',
      geo: GEO ? {
        datum: GEO.datum || 'planetocentric-east',
        bbox: { lat_min: GEO.lat_min, lat_max: GEO.lat_max, lon_min: GEO.lon_min, lon_max: GEO.lon_max }
      } : undefined,
      parameters: ctx.o, order: plan.order.map(s => s.name),
      summary: {
        length_m: an.length, walk_s: an.walkTime, work_s: an.workTime, total_s: an.totalTime, ascent_m: an.ascent,
        descent_m: an.descent, max_slope_deg: an.maxSlope, dose_mSv: an.dose, min_return_margin_s: an.minMargin,
        verdict: P.verdict(an, plan, CFG.cautionMarginMin)
      },
      vertices: Array.from(an.xs, (_, i) => {
        const v = {
          x: an.xs[i], y: an.ys[i], z: an.z[i], dist_m: an.s[i], time_s: an.t[i], slope_deg: an.sl[i], return_s: an.ret[i], margin_s: an.margin[i]
        };
        const g = geoFromXY(an.xs[i], an.ys[i]);
        if (g) { v.lat = +g.lat.toFixed(6); v.lon = +g.lon.toFixed(6); }
        return v;
      })
    }, null, 1), 'application/json');
  });
  $('#btn-csv').addEventListener('click', () => {
    if (!an) return;
    const lines = ['vertex,x_m,y_m,elev_m,dist_m,time_s,slope_deg,return_s,margin_s'];
    for (let i = 0; i < an.xs.length; i++) {
      lines.push([i, an.xs[i], an.ys[i], an.z[i], an.s[i], an.t[i], an.sl[i], an.ret[i], an.margin[i]].map(v => typeof v === 'number' ? +v.toFixed(2) : v).join(','));
    }
    download('marswalk_route.csv', lines.join('\n'), 'text/csv');
  });

  /* ---------------------------------------------------------- readout etc. */
  map.on('mousemove', e => {
    const cell = latLngToCell(e.latlng);
    if (!cell) return;
    const i = cell.r * W + cell.c;
    const g = geoFromXY(e.latlng.lng, e.latlng.lat);
    let s = g
      ? fmtLatLon(g.lat, g.lon)
      : `x ${Math.round(e.latlng.lng)} m  y ${Math.round(e.latlng.lat)} m`;
    s += `  ${t('elev')} ${elev[i].toFixed(1)} m  ${t('slope')} ${ctx.slope[i].toFixed(1)}°`;
    if (hasTI) s += `  ${t('ti')} ${G.ti[i]}`;
    if (hasMin && mineralLegend[G.mineral[i]]) s += `  ${mineralLegend[G.mineral[i]].name}`;
    if (G.rock[i]) s += `  [${t('boulder')}]`;
    $('#readout').textContent = s;
  });

  /* ------------------------------------------------------- live space weather */
  // Keyless NOAA SWPC JSON with the integral proton flux from the primary GOES
  // satellite. The latest >10 MeV flux (pfu) sets the dose scenario:
  // <10 -> x1 quiet, 10-100 -> x3, >100 -> x10 event. Every failure path just
  // degrades to manual selection - offline startup (file://, no network) must
  // keep working untouched.
  const SWPC_URL = 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-6-hour.json';
  let swManual = false;          // set once the user picks a scenario by hand
  let swState = { mode: 'loading' };

  function swFactor(f) { return f > 100 ? 10 : (f >= 10 ? 3 : 1); }

  function renderSwStatus() {
    const el = $('#swstatus');
    if (swState.mode === 'ok') el.textContent = t('swLive', swState.flux, swState.factor, swState.time);
    else if (swState.mode === 'off') el.textContent = t('swOffline');
    else el.textContent = t('swFetching');
  }

  function fetchSpaceWeather() {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 5000) : null;
    fetch(SWPC_URL, ctl ? { signal: ctl.signal } : {})
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(rows => {
        let last = null;
        if (Array.isArray(rows)) {
          for (let i = rows.length - 1; i >= 0 && !last; i--) {
            const rw = rows[i];
            if (rw && rw.energy === '>=10 MeV' && isFinite(+rw.flux)) last = rw;
          }
        }
        if (!last) throw new Error('no >=10 MeV record');
        const factor = swFactor(+last.flux);
        swState = {
          mode: 'ok', factor,
          flux: (+last.flux).toPrecision(3),
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        if (!swManual) {
          $('#p-spe').value = String(factor);   // programmatic set fires no event
          onParamsChanged();
        }
      })
      .catch(() => { swState = { mode: 'off' }; })   // offline / timeout / bad payload
      .then(renderSwStatus);
  }

  /* -------------------------------------------------- global Mars overlay */
  // The optional area server is served from the same origin as the app.
  // Single seam object so tests / deployments can retarget it in one place.
  const AREA_API = {
    base: '',                                  // '' = same origin
    health: '/api/health',
    area: '/api/area',
    healthTimeoutMs: 4000,
    timeoutMs: 180000,              // real on-demand builds can take tens of seconds
    globalImg: 'data/global/mars_global.png',  // 2048x1024 equirect relief
    globalMeta: 'data/global/global.json'
  };

  let marsMap = null, marsOverlay = null, marsPick = null, marsStatusKey = null;
  let marsReliefUrl = null, marsImageryKey = null, marsImageryUrl = null;
  let globe = null;              // 3D Mars globe (web/js/globe.js), when WebGL + module are available
  let marsIs3d = false, globeTried = false;
  let marsBB = [[-90, -180], [90, 180]];
  let marsBase = null;           // user's base pick this session ('relief'|'surface'); null = auto
  let marsProbing = false;       // an imagery load test is in flight
  let marsImageryTold = false;   // one-time "imagery unavailable" toast guard

  function setMarsStatus(key) {
    marsStatusKey = key || null;
    const el = $('#marsstatus');
    el.textContent = key ? t(key) : '';
    el.classList.toggle('err', key === 'marsNoServer');
  }

  function openMars() {
    $('#marsview').hidden = false;
    document.body.classList.add('marsopen');
    if (marsIs3d && globe) globe.open();
    else if (!marsMap && !globe) buildMarsView();
    else if (marsMap) {
      setTimeout(() => { marsMap.invalidateSize(); marsMap.setView([0, 0], Math.max(marsMap.getMinZoom() + 1, 2)); }, 30);
      probeMarsImagery();   // an imagery file that failed earlier can appear mid-session
    }
    checkAreaServer();
  }

  function closeMars() {
    if (marsIs3d && globe) globe.close();
    $('#marsview').hidden = true;
    document.body.classList.remove('marsopen');
  }

  // Decide once (retried if the 3D module arrives late): 3D globe when possible,
  // otherwise the flat Leaflet map exactly as before.
  function buildMarsView() {
    fetch(AREA_API.globalMeta)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => {
        resolveMarsTextures(j);
        if (tryBuildGlobe(j)) return;
        buildFlatMars();
        probeMarsImagery();
      })
      .catch(() => {                             // file:// or missing meta -> defaults, no imagery
        resolveMarsTextures(null);
        if (!tryBuildGlobe(null)) buildFlatMars();
      });
  }

  function resolveMarsTextures(j) {
    if (j && j.img) {
      marsReliefUrl = resolveGlobalAsset(j.img);
      marsBB = [[j.lat_min != null ? j.lat_min : -90, j.lon_min != null ? j.lon_min : -180],
                [j.lat_max != null ? j.lat_max : 90, j.lon_max != null ? j.lon_max : 180]];
    } else {
      marsReliefUrl = AREA_API.globalImg;
    }
    marsImageryKey = j && j.imagery ? resolveGlobalAsset(j.imagery) : null;   // optional real-surface imagery
  }

  function tryBuildGlobe(meta) {
    const host = $('#mars3d');
    if (globeTried || !host || !window.MarsGlobe) return false;
    globeTried = true;
    globe = window.MarsGlobe.create({
      container: host,
      textures: {
        relief: marsReliefUrl,
        imagery: marsImageryKey || null,
        height: meta && meta.height ? resolveGlobalAsset(meta.height) : null,
        heightRange: meta && meta.height_range ? meta.height_range : [-8000, 21250]
      },
      onPick: (lat, lon) => setMarsPick(lat, lon, true),
      i18n: { exaggeration: t('exagg') }
    });
    if (!globe) return false;
    marsIs3d = true;
    $('#marsmap').style.display = 'none';        // keep the flat map in the DOM but hidden
    globe.open();
    if (marsImageryKey) probeMarsImagery();      // surface default + chips once the file loads
    applyMarsBase();
    return true;
  }

  // the globe module is loaded async; if the flat map won the race, upgrade on its next use
  window.addEventListener('marsglobe-ready', () => {
    globeTried = false;
    if (!$('#marsview').hidden && !marsIs3d) buildMarsView();
  });

  function buildFlatMars() {
    if (marsMap) { addMarsBasemap(marsReliefUrl || AREA_API.globalImg, marsBB); return; }
    marsMap = L.map('marsmap', {
      crs: L.CRS.EPSG4326, minZoom: 1, maxZoom: 6, zoomSnap: 0.5, zoomControl: false,
      noWrap: true, attributionControl: false, maxBoundsViscosity: 1.0
    });
    marsMap.setMaxBounds([[-90, -180], [90, 180]]);
    setTimeout(() => { marsMap.invalidateSize(); marsMap.setView([0, 0], 2); }, 30);
    marsMap.on('click', e => setMarsPick(e.latlng.lat, e.latlng.lng));
    addMarsBasemap(marsReliefUrl || AREA_API.globalImg, marsBB);   // relief first: the globe is never blank
  }


  function addMarsBasemap(url, bb) {
    marsOverlay = L.imageOverlay(url, bb, { interactive: false }).addTo(marsMap);
    marsOverlay.on('error', () => {
      // graceful degrade: keep the (empty) pickable globe + a visible note
      if (marsOverlay) marsMap.removeLayer(marsOverlay);
      marsOverlay = null;
      $('#marsmissing').hidden = false;
    });
  }

  function resolveGlobalAsset(p) {
    return /^([a-z]+:|\/|\.\/|\.\.\/)/i.test(p) ? p : 'data/global/' + p;
  }

  // Base-image switcher: relief map vs the optional real surface imagery
  // (both share the bbox from global.json). Effective base = the user's
  // session choice, else the default (imagery once loaded, relief otherwise).
  function applyMarsBase() {
    const base = marsBase || (marsImageryUrl ? 'surface' : 'relief');
    $('#btn-base-relief').classList.toggle('active', base === 'relief');
    $('#btn-base-surface').classList.toggle('active', base === 'surface');
    if (marsIs3d) { if (globe) globe.setBase(base); return; }
    if (!marsMap) return;
    const url = base === 'surface' && marsImageryUrl ? marsImageryUrl : marsReliefUrl;
    if (!url) return;
    if (!marsOverlay) addMarsBasemap(url, marsBB);   // e.g. the relief image 404'd earlier
    else if (marsOverlay._url !== url) marsOverlay.setUrl(url);
  }

  function setMarsBase(base) {
    marsBase = base;                 // remembered for the session
    applyMarsBase();
  }

  // The chips and the imagery default appear only once the optional image has
  // actually loaded; a 404/network failure silently keeps the relief map and
  // toasts once per session. Re-tried on every openMars while unavailable.
  function probeMarsImagery() {
    if (marsProbing || !marsImageryKey || marsImageryUrl) return;
    marsProbing = true;
    const im = new Image();
    im.onload = () => {
      marsProbing = false;
      marsImageryUrl = marsImageryKey;
      $('#marsbase').hidden = false;
      applyMarsBase();
      if (marsOverlay) $('#marsmissing').hidden = true;
    };
    im.onerror = () => {
      marsProbing = false;
      marsImageryUrl = null;
      applyMarsBase();
      if (!marsImageryTold) { marsImageryTold = true; toast(t('marsImageryFail')); }
    };
    im.src = marsImageryKey;
  }

  function setMarsPick(lat, lon, fromGlobe) {
    $('#mars-lat').value = lat.toFixed(4);
    $('#mars-lon').value = lon.toFixed(4);
    if (marsIs3d) { if (!fromGlobe && globe) globe.setMarker(lat, lon); return; }
    if (!marsPick) {
      marsPick = L.circleMarker([lat, lon], { radius: 6, color: '#111', weight: 2, fillColor: '#f97316', fillOpacity: 1 }).addTo(marsMap);
    } else {
      marsPick.setLatLng([lat, lon]);
    }
  }

  function checkAreaServer() {
    const btn = $('#btn-area');
    btn.disabled = true;
    setMarsStatus('marsChecking');
    fetchT(AREA_API.base + AREA_API.health, AREA_API.healthTimeoutMs)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => {
        if (!j || !j.ok) throw new Error('bad payload');
        btn.disabled = false;
        setMarsStatus('marsServerOk');
      })
      .catch(() => setMarsStatus('marsNoServer'));
  }

  // keep the grid at a browser-friendly size: <= 640 cells per side
  function pickCell(sizeKm) {
    for (const c of [10, 20, 25, 50, 100]) if (sizeKm * 1000 / c <= 640) return c;
    return 100;
  }

  function loadArea() {
    const lat = parseFloat($('#mars-lat').value), lon = parseFloat($('#mars-lon').value);
    const size = Math.max(1, Math.min(200, parseFloat($('#mars-size').value) || 30));
    if (!isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      toast(t('marsBadCoords'));
      return;
    }
    const btn = $('#btn-area');
    btn.disabled = true; btn.textContent = t('marsLoading');
    const q = `lat=${lat}&lon=${lon}&size_km=${size}&cell=${pickCell(size)}`;
    fetchT(AREA_API.base + AREA_API.area + '?' + q, AREA_API.timeoutMs)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => {
        if (!d || !d.grid || !d.grid.meta || !d.grid.elev) throw new Error('bad payload');
        const name = d.grid.meta.name || '';
        closeMars();
        loadGrid(d.grid);
        const empty = !stops.some(s => s.selected);
        toast(t('areaLoaded', name) + (empty ? ' · ' + t('needDest', t('addStop')) : ''));
      })
      .catch(() => { toast(t('areaFail')); btn.disabled = false; })
      .then(() => { btn.textContent = t('loadArea'); });
  }

  function copyCmd() {
    const lat = parseFloat($('#mars-lat').value), lon = parseFloat($('#mars-lon').value);
    const size = Math.max(1, Math.min(200, parseFloat($('#mars-size').value) || 30));
    const cmd = `python3 tools/fetch_area.py --lat ${(isFinite(lat) ? lat : 0).toFixed(4)} --lon ${(isFinite(lon) ? lon : 0).toFixed(4)} --size_km ${size}`;
    const done = () => toast(t('copied', cmd));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cmd).then(done, () => fallbackCopy(cmd, done));
    } else {
      fallbackCopy(cmd, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    if (ok) done();
    else window.prompt(t('copyManual'), text);   // last resort: user copies by hand
  }

  /* --------------------------------------------------- local 3D terrain view */
  // The loaded study area as a rotatable terrain mesh (web/js/terrain3d.js),
  // draped with the same topographic raster the 2D map shows. Rebuilt when the
  // grid, the start, the selected stops or the planned route change.
  let terr = null, terrSig = null;

  function terrainSignature() {
    return [startIdx, stops.filter(s => s.selected).map(s => s.idx).join(','), an ? an.xs.length : 0].join('|');
  }

  function openTerrain() {
    if (!elev || !G) { toast(t('terrNoData')); return; }
    const host = $('#terr3d');
    if (!host || !window.Terrain3D) { toast(t('terrNoMod')); return; }
    const sig = terrainSignature();
    if (terr && terrSig !== sig) { terr.destroy(); terr = null; }
    if (!terr) {
      const route = an ? { xs: an.xs, ys: an.ys, margins: an.margin, caution: CFG.cautionMarginMin * 60 } : null;
      const marks = [];
      if (startIdx != null) {
        const r0 = Math.floor(startIdx / W), c0 = startIdx % W;
        const habIdx = habitat ? habitat.row * W + habitat.col : -1;
        marks.push({
          x: (c0 + 0.5) * CELL, y: (H - r0 - 0.5) * CELL,
          name: startName, kind: startIdx === habIdx ? 'hab' : 'start', label: startIdx === habIdx ? 'H' : '\u25b2'
        });
      }
      stops.filter(s => s.selected).forEach(s => {
        const r0 = Math.floor(s.idx / W), c0 = s.idx % W;
        const pos = order.indexOf(s);
        marks.push({ x: (c0 + 0.5) * CELL, y: (H - r0 - 0.5) * CELL, name: s.name, kind: 'stop', label: pos >= 0 ? String(pos + 1) : '\u2022' });
      });
      terr = Terrain3D.create({
        container: host, elev, w: W, h: H, cell: CELL,
        textureDataURL: topoURL, route, stops: marks,
        i18n: { exaggeration: t('exagg') }
      });
      terrSig = sig;
    }
    if (!terr) { toast(t('terrNoWebgl')); return; }
    $('#terrview').hidden = false;
    document.body.classList.add('terr3dopen');
    terr.open();
  }

  function closeTerrain() {
    if (terr) terr.close();
    $('#terrview').hidden = true;
    document.body.classList.remove('terr3dopen');
  }

  /* ---------------------------------------------------------- grid loading */
  // The single entry point for swapping the whole UI to a new grid object
  // (startup bundle, or an area served by the area server).
  function loadGrid(gridObj) {
    G = gridObj;
    const M = G.meta || {};
    W = M.w; H = M.h; CELL = M.cell;
    GEO = (M.geo && isFinite(M.geo.lat_min) && isFinite(M.geo.lat_max) &&
            isFinite(M.geo.lon_min) && isFinite(M.geo.lon_max)) ? M.geo : null;
    elev = Float32Array.from(G.elev);
    // percentile colour stretch (2-98%) so DEM outliers don't flatten the ramp
    const sorted = Float32Array.from(elev).sort();
    zmin = pct(sorted, 0.02); zmax = pct(sorted, 0.98);
    if (zmax - zmin < 1) zmax = zmin + 1;
    shade = P.hillshade(elev, W, H, CELL, CFG.sun.azimuth, CFG.sun.altitude);
    // large-scale landform shade from smoothed terrain (multi-scale hillshade)
    shadeSoft = P.hillshade(boxBlur(elev, W, H, Math.max(3, Math.round(Math.max(W, H) / 40))),
      W, H, CELL, CFG.sun.azimuth, Math.min(55, CFG.sun.altitude + 16));
    hasTI = !!G.ti; hasMin = !!G.mineral; hasOrtho = !!G.ortho;
    mineralLegend = G.mineralLegend || [];
    poiList = G.pois || [];
    habitat = poiList.find(p => p.type === 'habitat') || poiList[0] || null;
    startIdx = habitat ? habitat.row * W + habitat.col : null;   // default origin: habitat
    startName = habitat ? habitat.name : t('startLabel');
    refreshContext();              // slope layer + markers need ctx for THIS grid

    bounds = L.latLngBounds([[0, 0], [H * CELL, W * CELL]]);
    map.setMinZoom(Math.min(-4, Math.floor(Math.log2(320 / Math.max(W, H)))));
    map.setMaxBounds(bounds.pad(0.6));
    map.fitBounds(bounds);

    stops = poiList.filter(p => p !== habitat).map(p => ({
      id: p.id, name: p.name, idx: p.row * W + p.col, selected: true, custom: false, poi: p
    }));
    customN = 0;
    setAddMode(false);
    setStartPick(false);
    clearRoute();
    buildLayerDefs();
    buildLayers();
    renderStops();
    $('#banner').hidden = !M.synthetic;
    applyI18n();
  }

  /* ------------------------------------------------------------ chrome etc. */
  function applyI18n() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $('#btn-lang').textContent = lang === 'en' ? 'TR' : 'EN';
    $('#btn-3d').textContent = t('terrBtn');
    $('#btn-add').textContent = t(addMode ? 'addStopOn' : 'addStop');
    $('#btn-setstart').textContent = t(startMode ? 'setStartOn' : 'setStart');
    $('#btn-hud-exit').textContent = t('hudExit');
    $('#links').innerHTML = [['linkTrek', CFG.links.marsTrek], ['linkUsgs', CFG.links.usgsMap], ['linkRaw', CFG.links.rawImages], ['linkCur', CFG.links.curiosityRoute]]
      .map(([k, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${t(k)}</a></li>`).join('');
    $('#srcnote').textContent = t('srcLabel') + ': ' + G.meta.name + (G.meta.source ? ' (' + G.meta.source + ')' : '');
    updateLegend();
    renderSwStatus();
    setMarsStatus(marsStatusKey);
    if (an) { showResults(); updateHudCard(cursorIdx); }
    drawMarkers();
  }

  function setHud(on) {
    document.body.classList.toggle('hud', on);
    // the panel collapsing changes the map size: re-fit, then overscan slightly in
    // HUD mode so the visor looks through the terrain instead of letterboxing it
    setTimeout(() => {
      map.invalidateSize();
      if (bounds) {
        map.fitBounds(bounds, { animate: false });
        if (on) map.setZoom(map.getZoom() + 0.75);
      }
    }, 60);
    setTimeout(drawProfile, 80);
  }

  /* ------------------------------------------------- measurement & split */
  let measureMode = false, measureStart = null, measureLine = null;
  function toggleMeasure() {
    measureMode = !measureMode;
    map.getContainer().style.cursor = measureMode ? 'crosshair' : '';
    if (!measureMode) {
      if (measureLine) { map.removeLayer(measureLine); measureLine = null; }
      const mr = $('#measure-result'); if (mr) mr.hidden = true;
      measureStart = null;
    }
  }
  map.on('click', e => {
    if (!measureMode) return;
    if (!measureStart) {
      measureStart = e.latlng;
    } else {
      const d = Math.sqrt(
        Math.pow((e.latlng.lat - measureStart.lat), 2) +
        Math.pow((e.latlng.lng - measureStart.lng), 2)
      );
      if (measureLine) map.removeLayer(measureLine);
      measureLine = L.polyline([measureStart, e.latlng], {
        color: '#D9A45B', weight: 2, dashArray: '6 4'
      }).addTo(map);
      const mr = $('#measure-result');
      if (mr) {
        mr.hidden = false;
        mr.textContent = fmtDist(d);
        mr.style.left = '50%'; mr.style.bottom = '50px';
        mr.style.transform = 'translateX(-50%)';
      }
      measureStart = e.latlng;
    }
  });

  function toggleSplitView() {
    const isSplit = document.body.classList.toggle('split-view');
    if (isSplit) {
      openTerrain();
    } else {
      closeTerrain();
    }
    setTimeout(() => {
      map.invalidateSize();
      if (terr && terr.resize) terr.resize();
    }, 100);
  }

  function init() {
    const splashFill = document.getElementById('splash-fill');
    if (splashFill) splashFill.style.width = '60%';

    const exit = document.createElement('button');
    exit.id = 'btn-hud-exit'; exit.className = 'chip hot hud-exit';
    $('#mapwrap').appendChild(exit);
    exit.addEventListener('click', () => setHud(false));

    buildParams();

    $('#btn-plan').addEventListener('click', planRoute);
    $('#btn-clear').addEventListener('click', clearRoute);
    $('#btn-add').addEventListener('click', () => setAddMode(!addMode));
    $('#btn-setstart').addEventListener('click', () => setStartPick(!startMode));
    $('#btn-hud').addEventListener('click', () => setHud(true));
    $('#btn-mars').addEventListener('click', openMars);
    $('#btn-mars-close').addEventListener('click', closeMars);
    $('#btn-base-relief').addEventListener('click', () => setMarsBase('relief'));
    $('#btn-base-surface').addEventListener('click', () => setMarsBase('surface'));
    $('#btn-area').addEventListener('click', loadArea);
    $('#btn-cmd').addEventListener('click', copyCmd);
    $('#btn-3d').addEventListener('click', openTerrain);
    $('#btn-terr-close').addEventListener('click', closeTerrain);
    $('#btn-lang').addEventListener('click', () => { lang = lang === 'en' ? 'tr' : 'en'; applyI18n(); });

    // Collapsible panel
    const colBtn = $('#btn-collapse');
    if (colBtn) {
      colBtn.addEventListener('click', () => {
        document.body.classList.toggle('panel-collapsed');
        colBtn.textContent = document.body.classList.contains('panel-collapsed') ? '▸' : '◂';
        setTimeout(() => { map.invalidateSize(); drawProfile(); }, 280);
      });
    }

    // Mobile tabs
    document.querySelectorAll('.mobile-tabs button').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mobile-tabs button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        const panel = $('#panel');
        if (tab === 'map') {
          panel.classList.remove('panel-open');
        } else {
          panel.classList.add('panel-open');
          if (tab === 'stops') $('#stops').scrollIntoView({ behavior: 'smooth' });
          else if (tab === 'layers') $('#layers').scrollIntoView({ behavior: 'smooth' });
          else if (tab === 'plan') $('#results').scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    window.addEventListener('resize', () => {
      map.invalidateSize(); drawProfile();
      if (marsMap) marsMap.invalidateSize();
    });

    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        setAddMode(false); setStartPick(false); setHud(false);
        if (!$('#marsview').hidden) closeMars();
        if (!$('#terrview').hidden) closeTerrain();
        const kbd = $('#kbd-overlay'); if (kbd) kbd.classList.remove('open');
        return;
      }
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        const kbd = $('#kbd-overlay'); if (kbd) kbd.classList.toggle('open'); return;
      }
      if (e.key === '[') {
        const cb = $('#btn-collapse'); if (cb) cb.click(); return;
      }
      if (e.key === 'p' || e.key === 'P') { planRoute(); return; }
      if (e.key === 'h' || e.key === 'H') { setHud(!document.body.classList.contains('hud')); return; }
      if (e.key === 'm' || e.key === 'M') {
        if (!$('#marsview').hidden) closeMars(); else openMars(); return;
      }
      if (e.key === 't' || e.key === 'T') {
        if (!$('#terrview').hidden) closeTerrain(); else openTerrain(); return;
      }
      if (e.key === 's' || e.key === 'S') { toggleSplitView(); return; }
      if (e.key === 'r' || e.key === 'R') { toggleMeasure(); return; }
      if (e.key === ' ') { e.preventDefault(); $('#btn-play').click(); return; }
    });

    loadGrid(window.MARS_GRID);
    planRoute();               // show a worked example right away
    fetchSpaceWeather();       // best-effort; silently degrades to manual selection

    if (splashFill) splashFill.style.width = '100%';
    setTimeout(() => {
      const splash = document.getElementById('splash');
      if (splash) { splash.classList.add('done'); setTimeout(() => splash.remove(), 600); }
    }, 400);
  }

  // tiny hooks for the smoke test; harmless in the browser
  window.__marswalk = {
    get an() { return an; }, get plan() { return plan; }, planRoute, setPos,
    get ctx() { return ctx; }, get stops() { return stops; }, get map() { return map; },
    get startIdx() { return startIdx; }, setStart,
    get geo() { return GEO; }, geoFromIdx, geoFromXY, get marsMap() { return marsMap; },
    get grid() { return { elev, w: W, h: H, cell: CELL, topoURL: () => topoURL }; },
    get globe() { return globe; }, get terrain() { return terr; },
    openTerrain, closeTerrain,
    loadGrid, AREA_API, openMars, closeMars
  };

  init();
})();
