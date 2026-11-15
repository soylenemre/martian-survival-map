/**
 * MarsWalk Atlas — Viewshed / Line-of-Sight module
 * Pure JavaScript, no DOM. Computes which grid cells are visible from an observer.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Viewshed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * Compute a viewshed: which cells are visible from (obsRow, obsCol)?
   * Uses ray-marching along radial lines.
   *
   * @param {Float32Array} elev — flat elevation array (row-major, row 0 = north)
   * @param {number} w — grid width (columns)
   * @param {number} h — grid height (rows)
   * @param {number} cell — cell size in meters
   * @param {number} obsRow — observer row
   * @param {number} obsCol — observer column
   * @param {number} obsHeight — observer eye height above terrain (m), default 1.8
   * @param {number} maxRange — max range in cells, default min(w,h)/2
   * @returns {Uint8Array} — 1 = visible, 0 = hidden, same size as elev
   */
  function compute(elev, w, h, cell, obsRow, obsCol, obsHeight, maxRange) {
    obsHeight = obsHeight || 1.8;
    maxRange = maxRange || Math.min(w, h) / 2;
    const n = w * h;
    const vis = new Uint8Array(n);
    if (obsRow < 0 || obsRow >= h || obsCol < 0 || obsCol >= w) return vis;
    const obsElev = elev[obsRow * w + obsCol] + obsHeight;
    vis[obsRow * w + obsCol] = 1;

    const RAYS = 360;
    for (let a = 0; a < RAYS; a++) {
      const angle = (a / RAYS) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let maxTan = -Infinity;

      for (let step = 1; step <= maxRange; step++) {
        const col = Math.round(obsCol + dx * step);
        const row = Math.round(obsRow + dy * step);
        if (row < 0 || row >= h || col < 0 || col >= w) break;

        const dist = step * cell;
        const targetElev = elev[row * w + col];
        const tanAngle = (targetElev - obsElev) / dist;

        if (tanAngle >= maxTan) {
          vis[row * w + col] = 1;
          maxTan = tanAngle;
        }
      }
    }
    return vis;
  }

  /**
   * Check line-of-sight between two cells.
   * @returns {boolean} true if B is visible from A
   */
  function lineOfSight(elev, w, h, cell, r1, c1, r2, c2, eyeHeight) {
    eyeHeight = eyeHeight || 1.8;
    const obsElev = elev[r1 * w + c1] + eyeHeight;
    const tgtElev = elev[r2 * w + c2] + eyeHeight;
    const dr = r2 - r1, dc = c2 - c1;
    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    if (steps === 0) return true;

    const sr = dr / steps, sc = dc / steps;

    for (let i = 1; i < steps; i++) {
      const r = Math.round(r1 + sr * i);
      const c = Math.round(c1 + sc * i);
      if (r < 0 || r >= h || c < 0 || c >= w) return false;
      const frac = i / steps;
      const expectedElev = obsElev + (tgtElev - obsElev) * frac;
      if (elev[r * w + c] > expectedElev) return false;
    }
    return true;
  }

  return { compute, lineOfSight };
});
