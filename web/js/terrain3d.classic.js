(function () {
'use strict';
// Local 3D terrain viewer (three.js r165, self-contained, no OrbitControls lib).
//
// Row→world mapping: PlaneGeometry vertex (ix,iy) sits at local X=(ix-(w-1)/2)*cell,
// local Y=((h-1)/2-iy)*cell (three.js pushes vertex y as -iy*seg+half). With
// mesh.rotation.x = -PI/2, local (x,y,z) → world (x, z, -y), so the CPU displacement
// z = elev[iy*w+ix]*ex becomes world +Y (up) and grid row 0 lands at world -Z:
//   worldX = (ix - (w-1)/2) * cell
//   worldZ = (iy - (h-1)/2) * cell   // row 0 → -Z
//   worldY = elev * ex
// Route/stops arrive in the planner.js frame: x = meters EAST from west edge,
// y = meters NORTH from south edge. Converted to grid coords before sampling:
//   col = x/cell - 0.5      row = (h*cell - y)/cell - 0.5
//
// PlaneGeometry UVs already match (v=1 at row 0, u=0 at col 0, flipY texture).

const THREE = window.THREE;

const C = {
  bg: 0x0B0806, line: '#3B2B1E', text: '#EFE6DA', muted: '#A89684',
  accent: '#E8792F', accent2: '#D9A45B',
  mint: '#5ADFC3', caution: '#E5BE4A', nogo: '#E4574C',
  hab: '#E8792F', start: '#5ADFC3', stop: '#EFE6DA',
};

const CSS = `
@font-face{font-family:'Big Shoulders';src:url('vendor/fonts/big-shoulders.woff2') format('woff2');font-display:swap}
.t3d-host .t3d-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none;cursor:grab}
.t3d-host .t3d-canvas:active{cursor:grabbing}
.t3d-host .t3d-canvas:focus-visible{outline:1px solid ${C.accent}}
.t3d-host .t3d-label{position:absolute;left:0;top:0;z-index:1;display:flex;flex-direction:column;align-items:center;pointer-events:auto;user-select:none;will-change:transform}
.t3d-host .t3d-label-bubble{display:flex;align-items:center;padding:2px 6px;background:rgba(30,22,17,.92);border:1px solid ${C.line};border-radius:6px;color:${C.muted};font:11px/1.3 system-ui,sans-serif;white-space:nowrap;transition:color .12s}
.t3d-host .t3d-label:hover .t3d-label-bubble{color:${C.accent}}
.t3d-host .t3d-label-num{font-family:'Big Shoulders',system-ui,sans-serif;font-size:13px;line-height:1}
.t3d-host .t3d-label-tick{width:1px;height:8px;background:${C.line}}
.t3d-host .t3d-chip{position:absolute;left:12px;bottom:12px;z-index:2;display:flex;align-items:center;gap:8px;padding:6px 10px;background:rgba(30,22,17,.92);border:1px solid ${C.line};border-radius:8px;color:${C.text};font:12px system-ui,sans-serif;user-select:none}
.t3d-host .t3d-chip-val{font-family:'Big Shoulders',system-ui,sans-serif;font-size:15px;line-height:1;min-width:2ch;text-align:right}
.t3d-host .t3d-chip input[type=range]{width:96px;margin:0;accent-color:${C.accent}}
`;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x) => String(Math.round(x * 100) / 100);

function create(opts = {}) {
  const { container, elev, w, h, cell = 1, textureDataURL, route, stops, i18n = {} } = opts;
  if (!container || !elev || !w || !h || elev.length < w * h) return null;
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return null;
  const reduceMotion = typeof matchMedia === 'function'
    ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const n = w * h;
  let zmin = Infinity, zmax = -Infinity;
  for (let i = 0; i < n; i++) { const v = elev[i]; if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
  if (!isFinite(zmin)) { zmin = 0; zmax = 0; }
  // Route/stops ride this far above the surface so they never sink into ridges.
  const lift = Math.max(3, (zmax - zmin) * 0.012);

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1e5);

  const sun = new THREE.DirectionalLight(0xffe9d2, 1.15); // warm white, upper-left
  const fill = new THREE.DirectionalLight(0xd9c8b4, 0.35); // gentle fill from the right
  fill.position.set(1, 0.6, -0.4);
  scene.add(sun, fill, new THREE.HemisphereLight(0xcdc0ae, 0x201710, 0.5));

  // Terrain. PlaneGeometry XY never changes; exaggeration only rewrites z, so
  // setExaggeration is a single pass over elev (no stored copy needed).
  const geo = new THREE.PlaneGeometry((w - 1) * cell, (h - 1) * cell, w - 1, h - 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  if (textureDataURL) {
    const tex = new THREE.TextureLoader().load(textureDataURL, () => { dirty = true; });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    mat.map = tex;
  } else {
    mat.color = new THREE.Color(C.accent2);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);

  const gx = (x) => (x - (w - 1) / 2) * cell; // grid col → world X
  const gz = (y) => (y - (h - 1) / 2) * cell; // grid row → world Z (row 0 → -Z)
  function sampleElev(x, y) {
    const cx = clamp(x, 0, w - 1), cy = clamp(y, 0, h - 1);
    const x0 = Math.min(Math.floor(cx), w - 2), y0 = Math.min(Math.floor(cy), h - 2);
    const fx = cx - x0, fy = cy - y0;
    const e00 = elev[y0 * w + x0], e10 = elev[y0 * w + x0 + 1];
    const e01 = elev[(y0 + 1) * w + x0], e11 = elev[(y0 + 1) * w + x0 + 1];
    return (e00 * (1 - fx) + e10 * fx) * (1 - fy) + (e01 * (1 - fx) + e11 * fx) * fy;
  }

  // --- orbit state ---------------------------------------------------------
  let R = 1, yaw = 0, pitch = 0.9, dist = 0, vyaw = 0, vpitch = 0;
  const target = new THREE.Vector3();

  function applyDisplacement() {
    const a = geo.attributes.position.array;
    for (let i = 0; i < n; i++) a[i * 3 + 2] = elev[i] * ex;
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  function fit() {
    R = Math.max(geo.boundingSphere.radius, 1e-3);
    target.set(0, ((zmin + zmax) / 2) * ex, 0);
    dist = clamp(dist || R * 2.2, R * 0.3, R * 6); // first call → initial fit
    camera.near = Math.max(R * 0.005, 0.01);
    camera.far = R * 40;
    camera.updateProjectionMatrix();
    sun.position.set(-1, 1.2, 0.6).multiplyScalar(R);
  }

  function placeCamera() {
    const cp = Math.cos(pitch);
    camera.position.set(
      target.x + dist * cp * Math.sin(yaw),
      target.y + dist * Math.sin(pitch),
      target.z + dist * cp * Math.cos(yaw),
    );
    camera.lookAt(target);
  }

  // --- DOM -----------------------------------------------------------------
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  let posFixed = false;
  if (getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
    posFixed = true;
  }
  container.classList.add('t3d-host');

  const canvas = renderer.domElement;
  canvas.className = 't3d-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', '3D terrain');
  container.insertBefore(canvas, container.firstChild);

  // --- route ---------------------------------------------------------------
  let routeGroup = null, lineGeo = null, ptsGeo = null, routeData = null;
  const LIFTS = [0, 0.35, -0.35]; // fake-thickness copies (WebGL linewidth is 1px)
  // margins come from planner.js in SECONDS; caution threshold likewise
  // (opts.route.caution, default 30 min). Mint >= caution, amber >= 0, red < 0.
  const CAUTION_S = route && isFinite(route.caution) ? route.caution : 1800;
  const routeColor = (m) => {
    m = Number(m);
    if (!isFinite(m)) m = 0;
    return m >= CAUTION_S ? C.mint : m >= 0 ? C.caution : C.nogo;
  };

  if (route && route.xs && route.ys) {
    const m = Math.min(route.xs.length, route.ys.length);
    routeData = [];
    for (let i = 0; i < m; i++) {
      // planner meters (east/north) → grid col/row
      const col = route.xs[i] / cell - 0.5;
      const row = (h * cell - route.ys[i]) / cell - 0.5;
      routeData.push({
        x: gx(col), z: gz(row),
        eh: sampleElev(col, row),
        c: new THREE.Color(routeColor(route.margins ? route.margins[i] : 0)),
      });
    }
    routeGroup = new THREE.Group();
    lineGeo = new THREE.BufferGeometry();
    const segs = (m - 1) * LIFTS.length;
    const lp = new Float32Array(segs * 6), lc = new Float32Array(segs * 6);
    let o = 0;
    for (const k of LIFTS) {
      for (let i = 0; i < m - 1; i++) {
        for (const p of [routeData[i], routeData[i + 1]]) {
          lp[o] = p.x; lp[o + 1] = 0; lp[o + 2] = p.z; // y filled by liftRoute()
          lc[o] = p.c.r; lc[o + 1] = p.c.g; lc[o + 2] = p.c.b;
          o += 3;
        }
      }
    }
    lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true }));
    ptsGeo = new THREE.BufferGeometry();
    const pp = new Float32Array(m * 3), pc = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      pp[i * 3] = routeData[i].x; pp[i * 3 + 2] = routeData[i].z;
      pc[i * 3] = routeData[i].c.r; pc[i * 3 + 1] = routeData[i].c.g; pc[i * 3 + 2] = routeData[i].c.b;
    }
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    ptsGeo.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    const dots = new THREE.Points(ptsGeo, new THREE.PointsMaterial({
      size: Math.max(2, cell * 0.9), sizeAttenuation: true, vertexColors: true,
    }));
    lines.frustumCulled = dots.frustumCulled = false;
    routeGroup.add(lines, dots);
    scene.add(routeGroup);
  }

  // lift = base clearance above terrain; LIFTS offsets fan copies around it.
  function liftRoute() {
    if (!routeGroup) return;
    const la = lineGeo.attributes.position.array;
    let o = 1; // y component of first vertex
    for (const k of LIFTS) {
      for (let i = 0; i < routeData.length - 1; i++) {
        for (const p of [routeData[i], routeData[i + 1]]) {
          la[o] = p.eh * ex + lift * (1 + k);
          o += 3;
        }
      }
    }
    lineGeo.attributes.position.needsUpdate = true;
    const pa = ptsGeo.attributes.position.array;
    for (let i = 0; i < routeData.length; i++) pa[i * 3 + 1] = routeData[i].eh * ex + lift;
    ptsGeo.attributes.position.needsUpdate = true;
  }

  // --- stops ---------------------------------------------------------------
  let stopGroup = null;
  const stopData = [], stopEls = [];

  if (Array.isArray(stops) && stops.length) {
    stopGroup = new THREE.Group();
    stops.forEach((s, i) => {
      // planner meters (east/north) → grid col/row
      const col = (Number(s.x) || 0) / cell - 0.5;
      const row = (h * cell - (Number(s.y) || 0)) / cell - 0.5;
      const eh = sampleElev(col, row);
      const mat = new THREE.MeshBasicMaterial({ color: C[s.kind] || C.stop });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(cell * 1.2, cell * 4, 12), mat);
      cone.position.y = cell * 2;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(cell * 0.5, cell * 0.65, cell * 0.5, 12), mat);
      base.position.y = cell * 0.25;
      const g = new THREE.Group();
      g.add(cone, base);
      g.position.set(gx(col), 0, gz(row)); // y set by liftStops()
      stopGroup.add(g);
      stopData.push({ x: gx(col), z: gz(row), eh });

      const el = document.createElement('div');
      el.className = 't3d-label';
      if (s.name) el.title = s.name;
      el.style.display = 'none';
      el.innerHTML = `<span class="t3d-label-bubble"><span class="t3d-label-num">${esc(s.label ?? String(i + 1))}</span></span><span class="t3d-label-tick"></span>`;
      container.appendChild(el);
      stopEls.push(el);
    });
    scene.add(stopGroup);
  }

  function liftStops() {
    if (!stopGroup) return;
    stopGroup.children.forEach((g, i) => { g.position.y = stopData[i].eh * ex; });
  }

  // --- exaggeration chip ---------------------------------------------------
  const chip = document.createElement('div');
  chip.className = 't3d-chip';
  const chipLabel = document.createElement('span');
  chipLabel.textContent = `${i18n.exaggeration || 'Relief'} ×`;
  const chipVal = document.createElement('b');
  chipVal.className = 't3d-chip-val';
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0'; range.max = '10'; range.step = '0.5';
  range.setAttribute('aria-label', i18n.exaggeration || 'Relief');
  chip.append(chipLabel, chipVal, range);
  container.appendChild(chip);
  range.addEventListener('input', () => setExaggeration(parseFloat(range.value)));
  function syncChip() { chipVal.textContent = fmt(ex); range.value = String(ex); }

  // --- controls ------------------------------------------------------------
  const pointers = new Map();
  let pinchD = 0;
  const pinchDist = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  function onDown(e) {
    if (!opened) return;
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    vyaw = vpitch = 0;
    if (pointers.size === 2) pinchD = pinchDist();
  }
  function onMove(e) {
    if (!opened) return;
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) { // pinch zoom, best-effort
      const d = pinchDist();
      if (pinchD > 0 && d > 0) { dist = clamp(dist * pinchD / d, R * 0.3, R * 6); dirty = true; }
      pinchD = d;
      return;
    }
    yaw -= dx * 0.005;
    pitch = clamp(pitch + dy * 0.005, 0.05, 1.45);
    vyaw = -dx * 0.005; vpitch = dy * 0.005; // recent delta ≈ release velocity
    dirty = true;
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    if (pointers.size < 2) pinchD = 0;
    if (reduceMotion.matches) { vyaw = vpitch = 0; }
  }
  function onWheel(e) {
    if (!opened) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    dist = clamp(dist * Math.exp(dy * 0.0012), R * 0.3, R * 6);
    vyaw = vpitch = 0;
    dirty = true;
  }
  function onKey(e) {
    if (!opened) return;
    const s = 0.06;
    let used = true;
    if (e.key === 'ArrowLeft') yaw += s;
    else if (e.key === 'ArrowRight') yaw -= s;
    else if (e.key === 'ArrowUp') pitch = clamp(pitch + s, 0.05, 1.45);
    else if (e.key === 'ArrowDown') pitch = clamp(pitch - s, 0.05, 1.45);
    else used = false;
    if (used) { e.preventDefault(); vyaw = vpitch = 0; dirty = true; }
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  // --- labels (HTML, projected per rendered frame) --------------------------
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3();
  function updateLabels() {
    for (let i = 0; i < stopData.length; i++) {
      const d = stopData[i], el = stopEls[i];
      _v.set(d.x, d.eh * ex + cell * 4.8, d.z); // just above cone apex
      camera.getWorldDirection(_f);
      const behind = _w.subVectors(_v, camera.position).dot(_f) <= 0;
      let x = 0, y = 0;
      if (!behind) {
        _v.project(camera);
        x = (_v.x * 0.5 + 0.5) * vw;
        y = (-_v.y * 0.5 + 0.5) * vh;
      }
      if (behind || x < -60 || x > vw + 60 || y < -60 || y > vh + 60) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
        el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      }
    }
  }

  // --- render loop ----------------------------------------------------------
  let opened = false, raf = 0, dirty = true, vw = 1, vh = 1, ex = 2;

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!reduceMotion.matches && (Math.abs(vyaw) > 1e-4 || Math.abs(vpitch) > 1e-4)) {
      yaw += vyaw;
      pitch = clamp(pitch + vpitch, 0.05, 1.45);
      vyaw *= 0.92; vpitch *= 0.92; // inertia decay
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    placeCamera();
    renderer.render(scene, camera);
    updateLabels();
  }

  function resize() {
    vw = Math.max(1, container.clientWidth);
    vh = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  const ro = new ResizeObserver(() => resize());

  function open() {
    if (opened) return;
    opened = true;
    resize();
    ro.observe(container);
    raf = requestAnimationFrame(frame);
  }
  function close() {
    if (!opened) return;
    opened = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ro.disconnect();
  }
  function setExaggeration(x) {
    x = clamp(Number(x) || 0, 0, 10);
    if (x === ex) { syncChip(); return; }
    ex = x;
    applyDisplacement();
    fit();
    liftRoute();
    liftStops();
    syncChip();
    dirty = true;
  }
  function destroy() {
    close();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('keydown', onKey);
    canvas.remove();
    chip.remove();
    stopEls.forEach((el) => el.remove());
    container.classList.remove('t3d-host');
    if (posFixed) container.style.position = '';
    style.remove();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }

  // initial build + one frame so the canvas is never blank, even before open()
  applyDisplacement();
  fit();
  liftRoute();
  liftStops();
  syncChip();
  resize();
  placeCamera();
  renderer.render(scene, camera);
  updateLabels();

  return {
    open, close, destroy, resize, setExaggeration,
    getExaggeration: () => ex,
    isOpen: () => opened,
  };
}

window.Terrain3D = { create };
window.dispatchEvent(new Event('terrain3d-ready'));
})();
