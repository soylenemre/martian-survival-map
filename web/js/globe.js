// MarsGlobe — displaced 3D Mars globe (three.js r165), self-contained ES module.
// Contract: on load registers window.MarsGlobe.create and dispatches 'marsglobe-ready'.
// create(opts) returns an instance, or null when WebGL is unavailable.

import * as THREE from '../vendor/three/three.module.min.js';

const R_MARS = 3396193; // Mars mean radius, meters
const DEG = Math.PI / 180;
const HW = 2048, HH = 1024; // height grid
const DEFAULT_RANGE = [-8131, 21136]; // MOLA range in data/global/global.json

// Features listed with 0..360 east lon — normalized to -180..180 internally.
const FEATURES = [
  ['Olympus Mons', 18.65, 226.2],
  ['Ascraeus Mons', 11.79, 255.62],
  ['Pavonis Mons', 0.81, 246.89],
  ['Arsia Mons', -8.35, 240.09],
  ['Elysium Mons', 25.02, 146.93],
  ['Alba Mons', 40.5, 250.2],
  ['Valles Marineris', -13.9, 300.0],
  ['Hellas Planitia', -42.4, 70.5],
  ['Gale crater', -5.36, 137.79],
  ['Jezero crater', 18.44, 77.45],
  ['Utopia Planitia', 46.7, 117.5],
  ['Planum Boreum', 90, 0],
  ['Planum Australe', -90, 0],
];

const GLOBE_VERT = /* glsl */ `
uniform sampler2D uHeight;
uniform vec2 uHeightRange;
uniform float uExaggeration;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;

const float E = 1.0 / 2048.0;

float heightMeters(vec2 uv) {
  // 16-bit height packed in 8-bit RGB: v = round((z-zmin)/(zmax-zmin)*65535), R=hi byte, G=lo byte
  vec3 t = texture2D(uHeight, uv).rgb;
  float vn = (t.r * 65280.0 + t.g * 255.0) / 65535.0;
  return vn * (uHeightRange.y - uHeightRange.x) + uHeightRange.x;
}

// Same parameterization as SphereGeometry: phi = u*2pi, theta = uv.y*pi (uv.y flipped to texture rows)
vec3 spherePos(vec2 uv) {
  float phi = uv.x * 6.28318530718;
  float theta = uv.y * 3.14159265359;
  return vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
}

vec3 displaced(vec2 uv) {
  return spherePos(uv) * (1.0 + heightMeters(uv) / 3396193.0 * uExaggeration);
}

void main() {
  vUv = uv;
  vec3 p = displaced(uv);
  // normal from central differences of the displaced surface; cross(dPdv, dPdu) points outward
  vec3 dPdu = displaced(vec2(uv.x + E, uv.y)) - displaced(vec2(uv.x - E, uv.y));
  vec3 dPdv = displaced(vec2(uv.x, uv.y + E)) - displaced(vec2(uv.x, uv.y - E));
  vec3 n = cross(dPdv, dPdu);
  vNormal = (dot(n, n) < 1e-9) ? spherePos(uv) : normalize(n); // u-tangent degenerates at the poles
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GLOBE_FRAG = /* glsl */ `
uniform sampler2D uReliefTex;
uniform sampler2D uImageryTex;
uniform float uBaseMix; // 0 = relief, 1 = surface imagery
uniform vec3 uSunDir;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;

void main() {
  vec3 base = mix(texture2D(uReliefTex, vUv).rgb, texture2D(uImageryTex, vUv).rgb, uBaseMix);
  vec3 N = normalize(vNormal);
  float diff = max((dot(N, uSunDir) + 0.05) / 1.05, 0.0); // slightly wrapped diffuse terminator
  vec3 col = base * (0.16 + diff);
  gl_FragColor = vec4(col, 1.0);
}
`;

const ATMO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ATMO_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 3.5);
  vec3 col = mix(vec3(0.851, 0.643, 0.357), vec3(0.910, 0.475, 0.184), f); // #D9A45B -> #E8792F
  gl_FragColor = vec4(col, f * 0.15);
}
`;

const CSS = `
@font-face {
  font-family: 'Big Shoulders';
  src: url('vendor/fonts/big-shoulders.woff2') format('woff2');
  font-weight: 100 900;
  font-display: swap;
}
.mgl-canvas {
  position: absolute; inset: 0; z-index: 1;
  width: 100%; height: 100%; display: block;
  cursor: grab; touch-action: none; outline: none; user-select: none;
}
.mgl-canvas:focus-visible { outline: 1px solid #E8792F; outline-offset: -1px; }
.mgl-canvas.mgl-drag { cursor: grabbing; }
.mgl-layer {
  position: absolute; inset: 0; z-index: 2;
  pointer-events: none; overflow: hidden; user-select: none;
}
.mgl-label {
  position: absolute; left: 0; top: 0; padding-left: 8px;
  font: 11.5px/1.15 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: #CDBBAA; letter-spacing: 0.02em; white-space: nowrap;
  pointer-events: auto; cursor: pointer; will-change: transform;
  text-shadow: 0 0 3px #000, 0 1px 2px #000, 0 0 8px rgba(11, 8, 6, .9);
}
.mgl-label::before {
  content: ''; position: absolute; left: 0; top: 50%;
  width: 1.5px; height: 10px; margin-top: -5px; background: #CDBBAA;
}
.mgl-label:hover { color: #E8792F; }
.mgl-label:hover::before { background: #E8792F; }
.mgl-chip {
  position: absolute; left: 12px; bottom: 12px; z-index: 3;
  display: flex; align-items: center; gap: 8px;
  background: rgba(30, 22, 17, 0.92); border: 1px solid #3B2B1E;
  border-radius: 8px; padding: 6px 10px;
  color: #EFE6DA; font: 12px/1 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  pointer-events: auto; user-select: none;
}
.mgl-chip-name { color: #A89684; }
.mgl-chip input[type='range'] { width: 110px; margin: 0; accent-color: #E8792F; }
.mgl-chip-val {
  min-width: 36px; text-align: right;
  font-family: 'Big Shoulders', system-ui, sans-serif;
  font-size: 15px; color: #D9A45B;
}
`;

let styleEl = null, styleRefs = 0;
function ensureStyle() {
  if (styleRefs++ === 0) {
    styleEl = document.createElement('style');
    styleEl.id = 'marsglobe-style';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
  }
}
function releaseStyle() {
  if (--styleRefs === 0 && styleEl) { styleEl.remove(); styleEl = null; }
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lonNorm = (lon) => ((lon + 540) % 360) - 180;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const _v = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// Matches SphereGeometry/u convention: phi=0 (u=0, texture col 0) is lon -180; uv.y=1 is lat +90.
function latLonToVec3(lat, lon, r, out) {
  const phi = (lon + 180) * DEG;
  const theta = (90 - lat) * DEG;
  out.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
  return out.multiplyScalar(r);
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function create(opts = {}) {
  const el = typeof opts.container === 'string' ? document.querySelector(opts.container) : opts.container;
  if (!el || !webglAvailable()) return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch { return null; }
  renderer.setClearColor(0x000000, 0);

  const onPick = typeof opts.onPick === 'function' ? opts.onPick : null;
  const i18n = opts.i18n || {};
  const tex = opts.textures || {};
  let zmin = DEFAULT_RANGE[0], zmax = DEFAULT_RANGE[1];
  if (Array.isArray(tex.heightRange) && tex.heightRange.length === 2 &&
      Number.isFinite(tex.heightRange[0]) && Number.isFinite(tex.heightRange[1]) &&
      tex.heightRange[1] > tex.heightRange[0]) {
    zmin = tex.heightRange[0]; zmax = tex.heightRange[1];
  }

  let openFlag = false, raf = 0, lastT = 0;
  let vw = 0, vh = 0;
  let yaw = 0, pitch = 0, dist = 3.2;
  let vYaw = 0, vPitch = 0; // inertia, per frame
  let baseMix = 0, baseTarget = 0;
  let ex = typeof opts.exaggeration === 'number' ? clamp(opts.exaggeration, 0, 60) : 25;
  let markerPos = null;
  let fly = null;
  let heights = null;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 30);

  function darkTex() {
    const t = new THREE.DataTexture(new Uint8Array([74, 58, 44, 255]), 1, 1); // neutral dark base
    t.needsUpdate = true;
    return t;
  }
  function datumTex() {
    const v = Math.round(((0 - zmin) / (zmax - zmin)) * 65535);
    const t = new THREE.DataTexture(new Uint8Array([(v >> 8) & 255, v & 255, 0, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHeight: { value: datumTex() },
      uHeightRange: { value: new THREE.Vector2(zmin, zmax) },
      uExaggeration: { value: ex },
      uReliefTex: { value: darkTex() },
      uImageryTex: { value: darkTex() },
      uBaseMix: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.3, 0.6, 0.7).normalize() },
    },
    vertexShader: GLOBE_VERT,
    fragmentShader: GLOBE_FRAG,
  });
  const liveTextures = new Set([mat.uniforms.uHeight.value, mat.uniforms.uReliefTex.value, mat.uniforms.uImageryTex.value]);

  const geo = new THREE.SphereGeometry(1, 512, 256);
  const globe = new THREE.Mesh(geo, mat);
  scene.add(globe);

  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.03, 96, 48), atmoMat);
  atmo.renderOrder = 1;
  scene.add(atmo);

  const markerMat = new THREE.MeshBasicMaterial({ color: 0xe8792f });
  const poleGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 0.07, 6);
  poleGeo.translate(0, 0.035, 0);
  const coneGeo = new THREE.ConeGeometry(0.011, 0.03, 12);
  coneGeo.translate(0, 0.085, 0);
  const marker = new THREE.Group();
  marker.add(new THREE.Mesh(poleGeo, markerMat), new THREE.Mesh(coneGeo, markerMat));
  marker.visible = false;
  scene.add(marker);

  // initial view: centered on Olympus Mons
  latLonToVec3(18.65, -133.8, 1, _v);
  pitch = Math.asin(clamp(_v.y, -1, 1));
  yaw = Math.atan2(_v.x, _v.z);
  mat.uniforms.uSunDir.value.copy(_v).normalize();
  mat.uniforms.uSunDir.value.x += 0.12;
  mat.uniforms.uSunDir.value.y += 0.32;
  mat.uniforms.uSunDir.value.z += 0.12;
  mat.uniforms.uSunDir.value.normalize();

  // --- DOM ---
  ensureStyle();
  const prevPosition = el.style.position;
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';

  const canvas = renderer.domElement;
  canvas.className = 'mgl-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'Mars globe');
  el.appendChild(canvas);

  const layer = document.createElement('div');
  layer.className = 'mgl-layer';
  layer.style.display = 'none';
  el.appendChild(layer);

  const labels = FEATURES.map(([name, lat, lon360]) => {
    const d = document.createElement('div');
    d.className = 'mgl-label';
    d.textContent = name;
    const lon = lonNorm(lon360);
    d.addEventListener('click', () => {
      flyToLatLon(lat, lon, 900);
      if (onPick) onPick(lat, lon);
    });
    layer.appendChild(d);
    return { el: d, lat, lon, pole: Math.abs(lat) >= 89.9 };
  });

  const chip = document.createElement('div');
  chip.className = 'mgl-chip';
  const chipName = document.createElement('span');
  chipName.className = 'mgl-chip-name';
  chipName.textContent = i18n.exaggeration || 'Relief';
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0'; range.max = '60'; range.step = '1';
  range.value = String(Math.round(ex));
  range.setAttribute('aria-label', chipName.textContent);
  const chipVal = document.createElement('span');
  chipVal.className = 'mgl-chip-val';
  chipVal.textContent = '\u00d7' + Math.round(ex);
  chip.append(chipName, range, chipVal);
  el.appendChild(chip);

  // --- CPU height grid (marker + label anchors) ---
  function decodeHeights(img) {
    try {
      const cv = document.createElement('canvas');
      cv.width = HW; cv.height = HH;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, HW, HH);
      const d = ctx.getImageData(0, 0, HW, HH).data;
      const h = new Float32Array(HW * HH);
      const span = zmax - zmin;
      for (let i = 0, p = 0; i < h.length; i++, p += 4) {
        h[i] = zmin + ((d[p] * 256 + d[p + 1]) / 65535) * span;
      }
      heights = h;
    } catch (err) {
      console.warn('MarsGlobe: height decode failed', err);
    }
  }

  function sampleHeight(lat, lon) {
    if (!heights) return 0;
    if (lat >= 89.5 || lat <= -89.5) return 0; // poles: use datum radius
    const u = (lon + 180) / 360;
    const v = (90 - lat) / 180;
    const fx = u * HW - 0.5, fy = v * HH - 0.5;
    let i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = fy - j0;
    i0 = ((i0 % HW) + HW) % HW; // wrap seam
    const i1 = (i0 + 1) % HW;
    j0 = clamp(j0, 0, HH - 1);
    const j1 = Math.min(j0 + 1, HH - 1);
    const a = heights[j0 * HW + i0], b = heights[j0 * HW + i1];
    const c = heights[j1 * HW + i0], d = heights[j1 * HW + i1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }

  // --- camera / navigation ---
  function placeCamera() {
    camera.position.set(
      dist * Math.cos(pitch) * Math.sin(yaw),
      dist * Math.sin(pitch),
      dist * Math.cos(pitch) * Math.cos(yaw),
    );
    camera.lookAt(0, 0, 0);
  }

  function flyToLatLon(lat, lon, ms = 900) {
    latLonToVec3(lat, lonNorm(lon), 1, _v);
    const tYaw = Math.atan2(_v.x, _v.z);
    const tPitch = Math.asin(clamp(_v.y, -1, 1));
    const dYaw = ((tYaw - yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    fly = { t0: performance.now(), dur: Math.max(0, ms), y0: yaw, p0: pitch, y1: yaw + dYaw, p1: tPitch };
    vYaw = vPitch = 0;
  }

  function setBase(kind) {
    if (kind === 'relief') baseTarget = 0;
    else if (kind === 'surface') baseTarget = 1;
  }

  function setExaggeration(x) {
    ex = clamp(Number(x) || 0, 0, 60);
    mat.uniforms.uExaggeration.value = ex;
    range.value = String(Math.round(ex));
    chipVal.textContent = '\u00d7' + Math.round(ex);
    updateMarker();
  }

  function setMarker(lat, lon) {
    markerPos = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon: lonNorm(lon) } : null;
    updateMarker();
  }

  function updateMarker() {
    if (!markerPos) { marker.visible = false; return; }
    const r = 1 + sampleHeight(markerPos.lat, markerPos.lon) / R_MARS * ex;
    latLonToVec3(markerPos.lat, markerPos.lon, r, marker.position);
    marker.quaternion.setFromUnitVectors(_up, _v.copy(marker.position).normalize());
    marker.visible = true;
  }

  // --- picking: analytic ray vs unit sphere (displacement ignored) ---
  function pick(e) {
    if (!onPick) return;
    const rect = canvas.getBoundingClientRect();
    _ray.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
      0.5,
    );
    _ray.unproject(camera).sub(camera.position).normalize();
    const o = camera.position;
    const b = o.dot(_ray), c = o.lengthSq() - 1;
    const disc = b * b - c;
    if (disc < 0) return;
    const t = -b - Math.sqrt(disc);
    if (t < 0) return;
    _hit.copy(o).addScaledVector(_ray, t);
    const lat = Math.asin(clamp(_hit.y, -1, 1)) / DEG;
    let phi = Math.atan2(_hit.z, -_hit.x); // u = phi/2pi, u=0 <-> lon -180
    if (phi < 0) phi += Math.PI * 2;
    onPick(lat, (phi / (Math.PI * 2)) * 360 - 180);
  }

  // --- labels ---
  function updateLabels() {
    // the coords panel floats top-right: labels under it stay hidden
    const panel = document.getElementById('marspanel');
    let pRect = null;
    if (panel && panel.offsetParent !== null) {
      const pr = panel.getBoundingClientRect(), hr = el.getBoundingClientRect();
      pRect = { x: pr.left - hr.left, y: pr.top - hr.top, r: pr.right - hr.left, b: pr.bottom - hr.top };
    }
    for (const L of labels) {
      const r = L.pole ? 1 : 1 + sampleHeight(L.lat, L.lon) / R_MARS * ex;
      latLonToVec3(L.lat, L.lon, r, _v);
      const nx = _v.x / r, ny = _v.y / r, nz = _v.z / r;
      const vx = camera.position.x - _v.x, vy = camera.position.y - _v.y, vz = camera.position.z - _v.z;
      const vl = Math.hypot(vx, vy, vz) || 1;
      let vis = (vx * nx + vy * ny + vz * nz) / vl >= 0.08; // faces away -> hidden
      if (vis) {
        _v.project(camera);
        if (_v.x < -1.05 || _v.x > 1.05 || _v.y < -1.05 || _v.y > 1.05) vis = false;
        else {
          const x = ((_v.x * 0.5 + 0.5) * vw);
          const y = ((-_v.y * 0.5 + 0.5) * vh);
          if (pRect && x + 90 > pRect.x && x < pRect.r + 4 && y > pRect.y - 4 && y - 12 < pRect.b) vis = false;
          L.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-2px, -50%)`;
        }
      }
      L.el.style.visibility = vis ? 'visible' : 'hidden';
    }
  }

  // --- render loop (only while open) ---
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!openFlag) return;
    const dt = Math.min(64, lastT ? now - lastT : 16);
    lastT = now;

    if (fly) {
      const k = fly.dur <= 0 ? 1 : Math.min(1, (now - fly.t0) / fly.dur);
      const e = easeInOutCubic(k);
      yaw = fly.y0 + (fly.y1 - fly.y0) * e;
      pitch = fly.p0 + (fly.p1 - fly.p0) * e;
      if (k >= 1) fly = null;
    } else if (!dragging && (vYaw !== 0 || vPitch !== 0)) {
      yaw += vYaw;
      pitch = clamp(pitch + vPitch, -85 * DEG, 85 * DEG);
      vYaw *= 0.92; vPitch *= 0.92;
      if (Math.abs(vYaw) < 1e-5 && Math.abs(vPitch) < 1e-5) vYaw = vPitch = 0;
    }

    if (baseTarget > baseMix) baseMix = Math.min(baseTarget, baseMix + dt / 300);
    else if (baseTarget < baseMix) baseMix = Math.max(baseTarget, baseMix - dt / 300);
    mat.uniforms.uBaseMix.value = baseMix;

    placeCamera();
    updateLabels();
    renderer.render(scene, camera);
  }

  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    vw = w; vh = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let ro = null;
  function openGlobe() {
    if (openFlag) return;
    openFlag = true;
    layer.style.display = '';
    ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    lastT = 0;
    raf = requestAnimationFrame(frame);
  }
  function closeGlobe() {
    if (!openFlag) return;
    openFlag = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    layer.style.display = 'none';
    fly = null; vYaw = vPitch = 0;
  }

  // --- textures (render with fallbacks until loaded) ---
  const loader = new THREE.TextureLoader();
  function loadTex(slot, url, mips, after) {
    if (!url) return;
    loader.load(url, (t) => {
      t.wrapS = THREE.RepeatWrapping; // seam at +-180
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.generateMipmaps = !!mips;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const old = mat.uniforms[slot].value;
      mat.uniforms[slot].value = t;
      liveTextures.add(t);
      liveTextures.delete(old);
      if (old) old.dispose();
      if (after) after(t);
    }, undefined, () => console.warn(`MarsGlobe: texture failed to load: ${url}`));
  }
  loadTex('uReliefTex', tex.relief, true);
  loadTex('uImageryTex', tex.imagery, true);
  loadTex('uHeight', tex.height, false, (t) => { decodeHeights(t.image); updateMarker(); });

  // --- pointer controls ---
  const pointers = new Map();
  let dragging = false;
  let downX = 0, downY = 0, downT = 0, moved = 0;
  let lastMoveT = 0, vYawMs = 0, vPitchMs = 0, pinchDist = 0;

  function onDown(e) {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true;
      fly = null; vYaw = vPitch = 0;
      downX = e.clientX; downY = e.clientY; downT = performance.now();
      lastMoveT = downT; vYawMs = vPitchMs = 0;
      moved = 0;
      canvas.classList.add('mgl-drag');
    } else {
      dragging = false;
      pinchDist = 0;
    }
  }

  function onMove(e) {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const nd = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && nd > 0) dist = clamp(dist * pinchDist / nd, 1.15, 6);
      pinchDist = nd;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    moved += Math.abs(dx) + Math.abs(dy);
    const s = 0.005 * (dist / 3.2);
    const dYaw = -dx * s;
    const dPitch = dy * s;
    yaw += dYaw;
    pitch = clamp(pitch + dPitch, -85 * DEG, 85 * DEG);
    const now = performance.now();
    const dtEv = Math.max(now - lastMoveT, 4);
    vYawMs = dYaw / dtEv;
    vPitchMs = dPitch / dtEv;
    lastMoveT = now;
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    if (pointers.size === 1) {
      dragging = true;
      lastMoveT = performance.now();
      vYawMs = vPitchMs = 0;
      return;
    }
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('mgl-drag');
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5 && performance.now() - downT < 350) {
      pick(e);
      return;
    }
    if (!reduced.matches) {
      vYaw = clamp(vYawMs * 16.67, -0.15, 0.15); // rad per frame
      vPitch = clamp(vPitchMs * 16.67, -0.15, 0.15);
    }
  }

  function onCancel(e) {
    pointers.delete(e.pointerId);
    if (!pointers.size) {
      dragging = false;
      canvas.classList.remove('mgl-drag');
    }
  }

  function onWheel(e) {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= 100;
    dist = clamp(dist * Math.exp(dy * 0.0012), 1.15, 6);
  }

  function onKey(e) {
    const s = 0.05;
    let used = true;
    switch (e.key) {
      case 'ArrowLeft': yaw -= s; break;
      case 'ArrowRight': yaw += s; break;
      case 'ArrowUp': pitch = clamp(pitch + s, -85 * DEG, 85 * DEG); break;
      case 'ArrowDown': pitch = clamp(pitch - s, -85 * DEG, 85 * DEG); break;
      default: used = false;
    }
    if (used) {
      e.preventDefault();
      fly = null; vYaw = vPitch = 0;
    }
  }

  function onRange() {
    setExaggeration(parseFloat(range.value));
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);
  range.addEventListener('input', onRange);

  resize();
  placeCamera();

  function destroy() {
    closeGlobe();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('keydown', onKey);
    range.removeEventListener('input', onRange);
    chip.remove();
    layer.remove();
    canvas.remove();
    el.style.position = prevPosition;
    releaseStyle();
    for (const t of liveTextures) t.dispose();
    liveTextures.clear();
    geo.dispose();
    atmo.geometry.dispose();
    poleGeo.dispose();
    coneGeo.dispose();
    mat.dispose();
    atmoMat.dispose();
    markerMat.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) renderer.forceContextLoss();
    heights = null;
  }

  return {
    open: openGlobe,
    close: closeGlobe,
    destroy,
    setBase,
    setMarker,
    flyTo: flyToLatLon,
    resize,
    setExaggeration,
    getExaggeration: () => ex,
    isOpen: () => openFlag,
  };
}

window.MarsGlobe = { create };
window.dispatchEvent(new Event('marsglobe-ready'));
