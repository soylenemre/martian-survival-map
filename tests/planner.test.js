const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../web/js/planner.js');

function makeGrid(w, h, cell, fn) {
  const elev = new Array(w * h), rock = new Array(w * h).fill(0);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) elev[r * w + c] = fn(r, c);
  return { w, h, cell, elev, rock };
}
const I = (g, r, c) => r * g.w + c;

test('Horn slope recovers a 10 degree plane', () => {
  const g = makeGrid(30, 30, 10, (r, c) => c * 10 * Math.tan(10 * P.DEG));
  const s = P.computeSlope(g.elev, g.w, g.h, g.cell);
  assert.ok(Math.abs(s[I(g, 15, 15)] - 10) < 0.01, 'got ' + s[I(g, 15, 15)]);
});

test('hillshade: west-facing slope is bright with a western sun', () => {
  const g = makeGrid(20, 20, 10, (r, c) => c * 3); // rises to the east => faces west
  const west = P.hillshade(g.elev, g.w, g.h, g.cell, 270, 35)[I(g, 10, 10)];
  const east = P.hillshade(g.elev, g.w, g.h, g.cell, 90, 35)[I(g, 10, 10)];
  assert.ok(west > east + 0.2, `west ${west} east ${east}`);
  const north = makeGrid(20, 20, 10, (r, c) => (20 - r) * 3); // rises to the north => faces south
  const sSun = P.hillshade(north.elev, 20, 20, 10, 180, 35)[I(north, 10, 10)];
  const nSun = P.hillshade(north.elev, 20, 20, 10, 0, 35)[I(north, 10, 10)];
  assert.ok(sSun > nSun + 0.2);
});

test('segmentTime: gentle downhill fastest, steep uphill slowest, soft ground slower', () => {
  const o = Object.assign({}, P.DEFAULTS);
  const t = (deg, soft = 0) => P.segmentTime(Math.tan(deg * P.DEG) * 10, 10, soft, o);
  assert.ok(t(-3) < t(0));
  assert.ok(t(0) < t(10));
  assert.ok(t(10) < t(18));
  assert.ok(t(0, 1) > t(0) * 2.9 && t(0, 1) < t(0) * 3.1); // 1 + softPenalty(2)
  // flat speed: ~6 km/h * exp(-0.175) * 0.4  ~ 2.0 km/h
  const kmh = 10 / t(0) * 3.6;
  assert.ok(kmh > 1.9 && kmh < 2.2, 'speed ' + kmh);
});

test('A* routes around a boulder wall, never through blocked cells', () => {
  const g = makeGrid(40, 40, 10, () => 0);
  for (let r = 0; r < 36; r++) g.rock[I(g, r, 20)] = 1;
  const ctx = P.prepare(g, { rockBuffer: 0 });
  const a = I(g, 5, 2), b = I(g, 5, 38);
  const { dist, prev } = P.search(ctx, a, false);
  const path = P.pathTo(prev, a, b);
  assert.ok(path && isFinite(dist[b]));
  assert.ok(path.every(i => !ctx.blocked[i]));
  assert.ok(path.some(i => ((i / g.w) | 0) >= 36), 'must go around the wall end');
  const straight = P.segmentTime(0, 10, 0, ctx.o) * 36;
  assert.ok(dist[b] > straight * 1.3);
});

test('rock buffer widens the clearance', () => {
  const g = makeGrid(20, 20, 10, () => 0);
  g.rock[I(g, 10, 10)] = 1;
  const c0 = P.prepare(g, { rockBuffer: 0 }), c2 = P.prepare(g, { rockBuffer: 2 });
  assert.equal(c0.blocked.reduce((a, b) => a + b, 0), 1);
  assert.equal(c2.blocked.reduce((a, b) => a + b, 0), 25);
});

test('too-steep wall makes the far side unreachable', () => {
  const g = makeGrid(30, 30, 10, (r, c) => (c >= 15 ? 100 : 0));
  const ctx = P.prepare(g, {});
  const plan = P.planMission(ctx, I(g, 15, 3), [{ id: 'far', name: 'far', idx: I(g, 15, 25) }]);
  assert.equal(plan.unreachable.length, 1);
  assert.ok(['blocked', 'no-path'].includes(plan.unreachable[0].reason));
  assert.equal(plan.path.length, 1);
});

test('reverse field equals forward time on asymmetric terrain', () => {
  const g = makeGrid(40, 40, 10, (r, c) => 8 * Math.sin(r / 5) + 6 * Math.cos(c / 4));
  const ctx = P.prepare(g, { maxSlope: 30 });
  const home = I(g, 20, 20), far = I(g, 5, 35);
  const rev = P.search(ctx, home, true);
  const fw = P.search(ctx, far, false);
  assert.ok(Math.abs(rev.dist[far] - fw.dist[home]) < 1e-6);
  assert.equal(rev.dist[home], 0);
});

test('mission order is a sensible loop and stops are all visited', () => {
  const g = makeGrid(60, 30, 10, () => 0);
  const ctx = P.prepare(g, { loop: true });
  const start = I(g, 15, 2);
  const stops = [50, 10, 30].map(c => ({ id: 's' + c, name: 's' + c, idx: I(g, 15, c) }));
  const plan = P.planMission(ctx, start, stops);
  // On a straight line several orders tie; what matters is that the loop is
  // as short as physically possible: out to the farthest stop and back = 2 * 48 cells.
  const an0 = P.analyzeRoute(ctx, plan);
  assert.ok(Math.abs(an0.length - 960) < 1e-6, 'length ' + an0.length);
  // and a deliberately bad order would be longer
  assert.ok(an0.length < (48 + 40 + 20 + 48) * 10);
  assert.equal(plan.path[0], start);
  assert.equal(plan.path[plan.path.length - 1], start);
  assert.equal(plan.marks.length, 3);
  for (const m of plan.marks) assert.equal(plan.path[m.vertex], m.stop.idx);
});

test('analysis: totals, margin, dose', () => {
  const g = makeGrid(60, 30, 10, () => 0);
  const ctx = P.prepare(g, { loop: true, workMin: 30, evaHours: 8, doseRate: 0.64, speFactor: 2 });
  const start = I(g, 15, 2);
  const plan = P.planMission(ctx, start, [{ id: 'a', name: 'a', idx: I(g, 15, 42) }]);
  const an = P.analyzeRoute(ctx, plan);
  const flat = P.segmentTime(0, 10, 0, ctx.o);
  assert.ok(Math.abs(an.length - 800) < 1e-6);
  assert.ok(Math.abs(an.walkTime - 80 * flat) < 1e-6);
  assert.equal(an.workTime, 1800);
  assert.ok(Math.abs(an.totalTime - (80 * flat + 1800)) < 1e-6);
  assert.ok(Math.abs(an.dose - 0.64 * 2 * an.totalTime / 86400) < 1e-9);
  assert.ok(Math.abs(an.margin[an.margin.length - 1] - (8 * 3600 - an.totalTime)) < 1e-6);
  assert.ok(an.feasible);
  assert.equal(P.verdict(an, plan), 'GO');
  // at the turnaround the return time is the walk back only
  const mv = plan.marks[0].vertex;
  assert.ok(Math.abs(an.ret[mv] - 40 * flat) < 1e-6);
});

test('verdict NO-GO when EVA limit is too short', () => {
  const g = makeGrid(60, 30, 10, () => 0);
  const ctx = P.prepare(g, { loop: true, evaHours: 0.5 });
  const plan = P.planMission(ctx, I(g, 15, 2), [{ id: 'a', name: 'a', idx: I(g, 15, 42) }]);
  const an = P.analyzeRoute(ctx, plan);
  assert.equal(P.verdict(an, plan), 'NO-GO');
});

test('bearing helper', () => {
  assert.equal(Math.round(P.bearingDeg(0, 0, 0, 10)), 0);
  assert.equal(Math.round(P.bearingDeg(0, 0, 10, 0)), 90);
  assert.equal(Math.round(P.bearingDeg(0, 0, 0, -10)), 180);
  assert.equal(Math.round(P.bearingDeg(0, 0, -10, 0)), 270);
});
