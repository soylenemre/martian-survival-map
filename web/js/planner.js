/*
 * MarsWalk Atlas - planning engine
 * --------------------------------
 * Pure JavaScript, no DOM access, so it runs both in the browser and in Node
 * (see tests/planner.test.js).
 *
 * Grid convention:  row 0 = north edge, column 0 = west edge.
 *   grid = { w, h, cell(m), elev[], rock[], ti[]?, mineral[]? }
 * Local metric frame used for output: x = east (m), y = north (m).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Planner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEG = Math.PI / 180;

  /* ---------------------------------------------------------------- terrain */

  // Horn (1981) slope in degrees, same algorithm GIS packages use.
  function computeSlope(elev, w, h, cell) {
    const out = new Float32Array(w * h);
    const at = (r, c) => elev[Math.min(h - 1, Math.max(0, r)) * w + Math.min(w - 1, Math.max(0, c))];
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const a = at(r - 1, c - 1), b = at(r - 1, c), cc = at(r - 1, c + 1);
        const d = at(r, c - 1), f = at(r, c + 1);
        const g = at(r + 1, c - 1), hh = at(r + 1, c), i = at(r + 1, c + 1);
        const dzdx = ((cc + 2 * f + i) - (a + 2 * d + g)) / (8 * cell);   // east positive
        const dzdy = ((g + 2 * hh + i) - (a + 2 * b + cc)) / (8 * cell);  // south positive
        out[r * w + c] = Math.atan(Math.hypot(dzdx, dzdy)) / DEG;
      }
    }
    return out;
  }

  // Lambertian hillshade, 0..1.  azimuth: degrees clockwise from north.
  function hillshade(elev, w, h, cell, azimuthDeg, altitudeDeg) {
    const out = new Float32Array(w * h);
    const az = azimuthDeg * DEG, alt = altitudeDeg * DEG;
    const lx = Math.sin(az) * Math.cos(alt), ly = Math.cos(az) * Math.cos(alt), lz = Math.sin(alt);
    const at = (r, c) => elev[Math.min(h - 1, Math.max(0, r)) * w + Math.min(w - 1, Math.max(0, c))];
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const a = at(r - 1, c - 1), b = at(r - 1, c), cc = at(r - 1, c + 1);
        const d = at(r, c - 1), f = at(r, c + 1);
        const g = at(r + 1, c - 1), hh = at(r + 1, c), i = at(r + 1, c + 1);
        const dzdx = ((cc + 2 * f + i) - (a + 2 * d + g)) / (8 * cell);
        const dzdyNorth = -((g + 2 * hh + i) - (a + 2 * b + cc)) / (8 * cell);
        // surface normal (x east, y north, z up)
        const nx = -dzdx, ny = -dzdyNorth, nz = 1;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        out[r * w + c] = Math.max(0, (nx * lx + ny * ly + nz * lz) / len);
      }
    }
    return out;
  }

  /* ----------------------------------------------------------- cost model */

  // Walking time (s) over one segment. Tobler's hiking function, scaled for a
  // suited astronaut, times a soft-ground penalty. dz > 0 means uphill.
  function segmentTime(dz, run, softAvg, o) {
    const ang = Math.atan2(dz, run);
    const vKmh = 6 * Math.exp(-3.5 * Math.abs(Math.tan(ang) + 0.05));
    const v = (vKmh * 1000 / 3600) * o.suitFactor; // m/s
    return (Math.hypot(run, dz) / v) * (1 + o.softPenalty * softAvg);
  }

  const DEFAULTS = {
    maxSlope: 20,       // deg, hard limit for a suited astronaut with equipment
    rockBuffer: 1,      // cells of clearance around boulder cells
    suitFactor: 0.4,    // fraction of Tobler's unsuited walking speed
    softPenalty: 2,     // extra time multiplier on the softest ground
    tiSoft: 200,        // thermal inertia (TIU) below which ground counts as soft
    tiMin: 100,         // TIU at which softness saturates
    evaHours: 8,        // EVA duration limit
    workMin: 25,        // minutes of science work at each stop
    loop: true,         // return to habitat at the end
    doseRate: 0.64,     // mSv/day, approx. surface GCR dose equivalent (MSL RAD)
    speFactor: 1        // multiplier for a solar-particle-event scenario
  };

  // Precompute everything the searches need for one parameter set.
  function prepare(grid, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const { w, h, cell } = grid, n = w * h;
    const elev = Float32Array.from(grid.elev);
    const slope = computeSlope(elev, w, h, cell);

    const rockDil = new Uint8Array(n);
    const b = Math.max(0, o.rockBuffer | 0);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        if (!grid.rock[r * w + c]) continue;
        for (let dr = -b; dr <= b; dr++) {
          for (let dc = -b; dc <= b; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < h && cc >= 0 && cc < w) rockDil[rr * w + cc] = 1;
          }
        }
      }
    }

    const blocked = new Uint8Array(n);
    for (let i = 0; i < n; i++) blocked[i] = rockDil[i] || slope[i] > o.maxSlope ? 1 : 0;

    const soft = new Float32Array(n);
    if (grid.ti) {
      const span = Math.max(1, o.tiSoft - o.tiMin);
      for (let i = 0; i < n; i++) soft[i] = Math.min(1, Math.max(0, (o.tiSoft - grid.ti[i]) / span));
    }
    return { grid, o, elev, slope, rockDil, blocked, soft };
  }

  /* ------------------------------------------------------------- searching */

  class MinHeap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, val) {
      const k = this.k, v = this.v;
      let i = k.length;
      k.push(key); v.push(val);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (k[p] <= key) break;
        k[i] = k[p]; v[i] = v[p]; i = p;
      }
      k[i] = key; v[i] = val;
    }
    pop() {
      const k = this.k, v = this.v;
      const topK = k[0], topV = v[0];
      const lastK = k.pop(), lastV = v.pop();
      const n = k.length;
      if (n > 0) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && k[c + 1] < k[c]) c++;
          if (k[c] >= lastK) break;
          k[i] = k[c]; v[i] = v[c]; i = c;
        }
        k[i] = lastK; v[i] = lastV;
      }
      return [topK, topV];
    }
  }

  const NB = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

  // Dijkstra over the 8-connected grid.
  //  reverse=false: dist[v] = time to walk src -> v
  //  reverse=true : dist[v] = time to walk v -> src  (used for "time to get home")
  function search(ctx, src, reverse) {
    const { grid, o, elev, blocked, soft } = ctx;
    const { w, h, cell } = grid, n = w * h;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const heap = new MinHeap();
    const maxTan = Math.tan(o.maxSlope * DEG);
    dist[src] = 0; heap.push(0, src);
    while (heap.size) {
      const [d, u] = heap.pop();
      if (d > dist[u]) continue;
      const ur = (u / w) | 0, uc = u - ur * w;
      for (let k = 0; k < 8; k++) {
        const dr = NB[k][0], dc = NB[k][1];
        const vr = ur + dr, vc = uc + dc;
        if (vr < 0 || vr >= h || vc < 0 || vc >= w) continue;
        const v = vr * w + vc;
        if (blocked[v]) continue;
        const diag = dr !== 0 && dc !== 0;
        if (diag && (blocked[ur * w + vc] || blocked[vr * w + uc])) continue; // no corner cutting
        const run = diag ? cell * Math.SQRT2 : cell;
        let dz = elev[v] - elev[u];
        if (reverse) dz = -dz;
        if (Math.abs(dz) / run > maxTan) continue;
        const nd = d + segmentTime(dz, run, (soft[u] + soft[v]) * 0.5, o);
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; heap.push(nd, v); }
      }
    }
    return { dist, prev };
  }

  function pathTo(prev, src, dst) {
    const p = [];
    let c = dst;
    while (c !== -1) {
      p.push(c);
      if (c === src) break;
      c = prev[c];
    }
    if (p[p.length - 1] !== src) return null;
    return p.reverse();
  }

  /* ---------------------------------------------------------- mission plan */

  // stops: [{id, name, idx}]; startIdx: habitat cell index.
  // Finds the cheapest visiting order (exact for <=7 stops) and stitches the legs.
  function planMission(ctx, startIdx, stops) {
    const o = ctx.o;
    const unreachable = [];
    const valid = [];
    const fwStart = search(ctx, startIdx, false);
    const rev = search(ctx, startIdx, true);

    for (const s of stops) {
      if (ctx.blocked[s.idx]) unreachable.push({ stop: s, reason: 'blocked' });
      else if (!isFinite(fwStart.dist[s.idx]) || !isFinite(rev.dist[s.idx])) unreachable.push({ stop: s, reason: 'no-path' });
      else valid.push(s);
    }

    const nodes = [startIdx].concat(valid.map(s => s.idx));
    const fw = [fwStart].concat(valid.slice(0).map(s => search(ctx, s.idx, false)));
    const m = valid.length;
    const T = nodes.map((_, a) => nodes.map((__, b) => fw[a].dist[nodes[b]]));

    let order = [];
    if (m > 0) {
      let best = Infinity;
      if (m <= 7) {
        const used = new Array(m + 1).fill(false);
        const ord = [];
        const rec = (cur, count, cost) => {
          if (cost >= best) return;
          if (count === m) {
            const total = cost + (o.loop ? T[cur][0] : 0);
            if (total < best) { best = total; order = ord.slice(); }
            return;
          }
          for (let j = 1; j <= m; j++) {
            if (used[j]) continue;
            used[j] = true; ord.push(j);
            rec(j, count + 1, cost + T[cur][j]);
            ord.pop(); used[j] = false;
          }
        };
        rec(0, 0, 0);
      } else { // greedy fallback for many stops
        const left = new Set(); for (let j = 1; j <= m; j++) left.add(j);
        let cur = 0;
        while (left.size) {
          let bj = -1, bd = Infinity;
          for (const j of left) if (T[cur][j] < bd) { bd = T[cur][j]; bj = j; }
          order.push(bj); left.delete(bj); cur = bj;
        }
      }
    }

    const seq = [0].concat(order);
    if (o.loop && m > 0) seq.push(0);
    const path = [startIdx];
    const marks = [];
    for (let i = 0; i + 1 < seq.length; i++) {
      const a = seq[i], b = seq[i + 1];
      const leg = pathTo(fw[a].prev, nodes[a], nodes[b]);
      for (let k = 1; k < leg.length; k++) path.push(leg[k]);
      if (b !== 0) marks.push({ vertex: path.length - 1, stop: valid[b - 1], work: o.workMin * 60 });
    }
    return { path, marks, order: order.map(j => valid[j - 1]), unreachable, rev, startIdx };
  }

  /* -------------------------------------------------------------- analysis */

  function bearingDeg(x0, y0, x1, y1) {
    return (Math.atan2(x1 - x0, y1 - y0) / DEG + 360) % 360;
  }

  // Walk the route vertex by vertex and compute everything the UI shows.
  function analyzeRoute(ctx, plan) {
    const { grid, o, elev, soft } = ctx;
    const { w, h, cell } = grid;
    const path = plan.path, nV = path.length;
    const rev = plan.rev;
    const s = new Float64Array(nV), z = new Float64Array(nV), sl = new Float64Array(nV);
    const t = new Float64Array(nV), ret = new Float64Array(nV), margin = new Float64Array(nV);
    const xs = new Float64Array(nV), ys = new Float64Array(nV);
    const workAt = new Map(plan.marks.map(m => [m.vertex, m.work]));
    const limit = o.evaHours * 3600;
    let asc = 0, desc = 0, maxS = 0, sumS = 0, walk = 0, work = 0, steepLen = 0;

    for (let i = 0; i < nV; i++) {
      const c = path[i], r = (c / w) | 0, col = c - r * w;
      xs[i] = (col + 0.5) * cell; ys[i] = (h - r - 0.5) * cell; z[i] = elev[c];
      if (i > 0) {
        const p = path[i - 1], pr = (p / w) | 0, pc = p - pr * w;
        const diag = pr !== r && pc !== col;
        const run = diag ? cell * Math.SQRT2 : cell;
        const dz = z[i] - z[i - 1];
        const dt = segmentTime(dz, run, (soft[c] + soft[p]) * 0.5, o);
        const len = Math.hypot(run, dz);
        s[i] = s[i - 1] + len;
        sl[i] = Math.atan2(dz, run) / DEG;
        t[i] = t[i - 1] + dt; walk += dt;
        if (dz > 0) asc += dz; else desc -= dz;
        const a = Math.abs(sl[i]);
        maxS = Math.max(maxS, a); sumS += a;
        if (a > 15) steepLen += len;
      }
      const wk = workAt.get(i) || 0;
      if (wk) { t[i] += wk; work += wk; }
      ret[i] = rev.dist[c];
      margin[i] = limit - (t[i] + ret[i]);
    }

    let minMargin = Infinity, minIdx = 0;
    for (let i = 0; i < nV; i++) if (margin[i] < minMargin) { minMargin = margin[i]; minIdx = i; }
    const total = t[nV - 1];
    const doseRate = o.doseRate * o.speFactor; // mSv/day
    const dose = (doseRate * total) / 86400;
    return {
      xs, ys, z, s, sl, t, ret, margin,
      length: s[nV - 1], ascent: asc, descent: desc, maxSlope: maxS,
      meanSlope: nV > 1 ? sumS / (nV - 1) : 0, steepShare: s[nV - 1] > 0 ? steepLen / s[nV - 1] : 0,
      walkTime: walk, workTime: work, totalTime: total, dose,
      doseRate, minMargin, minMarginIdx: minIdx, feasible: minMargin >= 0
    };
  }

  // GO / CAUTION / NO-GO from the analysis (thresholds are project assumptions).
  function verdict(an, plan, cautionMarginMin) {
    const thr = (cautionMarginMin == null ? 30 : cautionMarginMin) * 60;
    if (!an.feasible) return 'NO-GO';
    if (plan.unreachable.length || an.minMargin < thr || an.steepShare > 0.1) return 'CAUTION';
    return 'GO';
  }

  return {
    DEG, DEFAULTS, computeSlope, hillshade, segmentTime, prepare, search, pathTo,
    planMission, analyzeRoute, verdict, bearingDeg, MinHeap
  };
});
