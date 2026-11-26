// 단위 테스트: node mapping/test/run.mjs
// 호모그래피 · 재생 위치 · 상태 정규화 · 데모 배치를 검사하고, test/effects.mjs 가 있으면 이어서 실행한다.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

import { solveHomography, matrix3dFor, applyH, invertH, pointInQuad, quadArea, isConvexQuad } from '../public/js/homography.js';
import { currentScene, jumpTo, step, setMode, sceneDuration } from '../public/js/playback.js';
import { uid, defaultState, normalizeState, FACES } from '../public/js/state.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    failed++;
    console.log('  ✗ ' + name);
    console.log('    ' + String(err && err.stack || err).split('\n').slice(0, 6).join('\n    '));
  }
}
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} ≉ ${b} (eps ${eps})`);

// 결정적 난수 (테스트 재현용)
let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

// 무작위 볼록 사각형 (TL,TR,BR,BL 순서) — 축 정렬 사각형의 모서리를 조금씩 흔든다
function randomQuad(scale = 1) {
  const x0 = rnd() * 0.3, y0 = rnd() * 0.3, x1 = 0.6 + rnd() * 0.4, y1 = 0.6 + rnd() * 0.4;
  const j = () => (rnd() - 0.5) * 0.2;
  return [[x0 + j(), y0 + j()], [x1 + j(), y0 + j()], [x1 + j(), y1 + j()], [x0 + j(), y1 + j()]].map(([x, y]) => [x * scale, y * scale]);
}

// matrix3d(...) 문자열 → 4x4 (열 우선) 적용
function applyCss(css, [x, y]) {
  const m = /^matrix3d\((.*)\)$/.exec(css);
  assert.ok(m, 'matrix3d 형식이 아님: ' + css);
  const v = m[1].split(',').map(Number);
  assert.equal(v.length, 16);
  assert.ok(v.every(Number.isFinite), '숫자가 아닌 값');
  const X = v[0] * x + v[4] * y + v[12];
  const Y = v[1] * x + v[5] * y + v[13];
  const W = v[3] * x + v[7] * y + v[15];
  return [X / W, Y / W];
}

console.log('homography');
await test('solveHomography: src 네 점이 dst 네 점으로 (왕복 포함)', () => {
  for (let k = 0; k < 200; k++) {
    const src = randomQuad(1 + rnd() * 2000), dst = randomQuad(1 + rnd() * 3000);
    const H = solveHomography(src, dst);
    assert.ok(H, '해가 없음');
    near(H[8], 1, 1e-12, 'H[8]');
    const Hi = invertH(H);
    assert.ok(Hi, '역행렬 없음');
    for (let i = 0; i < 4; i++) {
      const p = applyH(H, src[i]);
      const s = Math.max(1, Math.abs(dst[i][0]), Math.abs(dst[i][1]));
      near(p[0], dst[i][0], 1e-7 * s, 'x'); near(p[1], dst[i][1], 1e-7 * s, 'y');
      const q = applyH(Hi, dst[i]);
      const s2 = Math.max(1, Math.abs(src[i][0]), Math.abs(src[i][1]));
      near(q[0], src[i][0], 1e-7 * s2, 'inv x'); near(q[1], src[i][1], 1e-7 * s2, 'inv y');
    }
    // 임의의 내부 점도 왕복
    const pt = [src[0][0] * 0.3 + src[2][0] * 0.7, src[0][1] * 0.3 + src[2][1] * 0.7];
    const back = applyH(Hi, applyH(H, pt));
    near(back[0], pt[0], 1e-6 * Math.max(1, Math.abs(pt[0])), 'rt x');
    near(back[1], pt[1], 1e-6 * Math.max(1, Math.abs(pt[1])), 'rt y');
  }
});

await test('solveHomography: 아핀(평행사변형)·항등·퇴화', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const I = solveHomography(sq, sq);
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => near(I[i], v, 1e-12, 'I' + i));
  const para = [[10, 10], [110, 30], [140, 130], [40, 110]];
  const H = solveHomography(sq, para);
  near(H[6], 0, 1e-12); near(H[7], 0, 1e-12);
  assert.equal(solveHomography(sq, [[0, 0], [1, 1], [2, 2], [3, 3]]), null, '한 줄 위 점들은 null');
});

await test('matrix3dFor: 요소 모서리가 정확히 dst 로 (1e-6 px)', () => {
  for (let k = 0; k < 200; k++) {
    const w = 8 + Math.round(rnd() * 1016), h = 8 + Math.round(rnd() * 1016);
    const dst = randomQuad(200 + rnd() * 3800);
    const css = matrix3dFor(w, h, dst);
    const box = [[0, 0], [w, 0], [w, h], [0, h]];
    for (let i = 0; i < 4; i++) {
      const p = applyCss(css, box[i]);
      near(p[0], dst[i][0], 1e-6, `corner ${i} x`);
      near(p[1], dst[i][1], 1e-6, `corner ${i} y`);
    }
  }
  assert.equal(matrix3dFor(100, 100, [[0, 0], [0, 0], [0, 0], [0, 0]]), 'scale(0)');
});

await test('pointInQuad · quadArea · isConvexQuad', () => {
  const q = [[0, 0], [10, 0], [10, 5], [0, 5]];
  assert.equal(pointInQuad([5, 2], q), true);
  assert.equal(pointInQuad([11, 2], q), false);
  assert.equal(pointInQuad([5, -0.1], q), false);
  assert.equal(quadArea(q), 50); // 화면 좌표(y 아래)에서 TL,TR,BR,BL → 양수
  assert.equal(quadArea([...q].reverse()), -50);
  assert.equal(isConvexQuad(q), true);
  assert.equal(isConvexQuad([...q].reverse()), true);
  assert.equal(isConvexQuad([[0, 0], [10, 0], [0, 5], [10, 5]]), false, '꼬인 사각형');
  assert.equal(isConvexQuad([[0, 0], [10, 0], [3, 2], [0, 5]]), false, '오목');
});

console.log('playback');
const mk = (durs, extra = {}) => ({
  scenes: durs.map((d, i) => ({ id: 'c' + i, duration: d })),
  playback: { mode: 'loop', index: 0, startedAt: 1_000_000, fade: 1, ...extra },
});
await test('currentScene: 장면 없음 → null', () => {
  assert.equal(currentScene({ scenes: [], playback: {} }), null);
  assert.equal(currentScene(null), null);
});
await test('currentScene: loop 진행·감싸기·start', () => {
  const st = mk([10, 5, 8]);
  const at = (s) => currentScene(st, 1_000_000 + s * 1000);
  assert.equal(at(0).index, 0); near(at(0).t, 0, 1e-9);
  assert.equal(at(9.99).index, 0);
  assert.equal(at(10).index, 1); near(at(10).t, 0, 1e-9); near(at(12).remaining, 3, 1e-9);
  assert.equal(at(15).index, 2);
  assert.equal(at(23).index, 0); near(at(23).t, 0, 1e-9); // 23 = 한 바퀴
  assert.equal(at(23 * 5 + 11).index, 1); near(at(23 * 5 + 11).t, 1, 1e-6);
  near(at(23 * 5 + 11).start, 1_000_000 + (23 * 5 + 10) * 1000, 1e-3);
  assert.notEqual(at(1).start, at(24).start, '회차마다 start 가 다름');
  assert.equal(at(1).start, at(2).start, '같은 회차는 start 같음');
  assert.equal(at(-5).index, 0, '시작 전이면 첫 장면');
});
await test('currentScene: index 에서 시작, 최소 길이 1초', () => {
  const st = mk([10, 0.2, 8], { index: 1 });
  const at = (s) => currentScene(st, 1_000_000 + s * 1000);
  assert.equal(at(0).index, 1);
  assert.equal(at(1).index, 2); // 0.2 → 1초로
  assert.equal(at(9).index, 0);
  assert.equal(sceneDuration({ duration: 'x' }), 10);
});
await test('currentScene: hold', () => {
  const st = mk([10, 5], { mode: 'hold', index: 1 });
  const c = currentScene(st, 1_000_000 + 99_000);
  assert.equal(c.index, 1); near(c.t, 99, 1e-9); assert.equal(c.remaining, Infinity);
});
await test('jumpTo · step · setMode', () => {
  const st = mk([10, 5, 8]);
  jumpTo(st, 2, 5_000_000);
  assert.equal(st.playback.index, 2); assert.equal(st.playback.startedAt, 5_000_000);
  jumpTo(st, 3, 1); assert.equal(st.playback.index, 0);
  jumpTo(st, -1, 1); assert.equal(st.playback.index, 2);
  const s2 = mk([10, 5, 8]);
  step(s2, 1, 1_000_000 + 12_000); assert.equal(s2.playback.index, 2);
  const s3 = mk([10, 5, 8]);
  const now = 1_000_000 + 12_500;
  setMode(s3, 'hold', now);
  const c = currentScene(s3, now);
  assert.equal(s3.playback.mode, 'hold'); assert.equal(c.index, 1); near(c.t, 2.5, 1e-9);
  setMode(s3, 'loop', now + 1000);
  const c2 = currentScene(s3, now + 1000);
  assert.equal(c2.index, 1); near(c2.t, 3.5, 1e-9);
});

console.log('state');
await test('uid 형식', () => {
  assert.match(uid('s'), /^s_[0-9a-z]{6}$/);
  assert.match(uid('c_'), /^c_[0-9a-z]{6}$/);
  const set = new Set(Array.from({ length: 500 }, () => uid('s')));
  assert.ok(set.size > 495);
});
await test('defaultState: 상자 5개 × 3면, 재생목록 10개', () => {
  const s = defaultState();
  assert.equal(s.version, 1);
  assert.equal(s.surfaces.length, 15);
  assert.deepEqual([...new Set(s.surfaces.map((x) => x.box))].sort(), [1, 2, 3, 4, 5]);
  for (const b of [1, 2, 3, 4, 5]) {
    assert.deepEqual(s.surfaces.filter((x) => x.box === b).map((x) => x.face).sort(), ['left', 'right', 'top']);
  }
  const effects = s.scenes.map((c) => c.effect).sort();
  assert.deepEqual(effects, ['fill', 'grid', 'light', 'outline', 'sequence', 'solid', 'stripes', 'sweep', 'tunnel', 'wave']);
  for (const c of s.scenes) {
    assert.ok(c.duration >= 8 && c.duration <= 12, 'duration 8–12');
    assert.deepEqual(c.params, {});
    assert.ok(['white', 'lime', 'violet', 'warm', 'ice', 'neon'].includes(c.palette));
  }
  assert.equal(new Set(s.scenes.map((c) => c.palette)).size, 6, '팔레트 6개 모두 사용');
  assert.ok(Math.abs(s.playback.startedAt - Date.now()) < 5000);
  assert.deepEqual(normalizeState(s), s, 'defaultState 는 이미 정규화됨');
});
await test('데모 배치: 볼록·화면 안·겹침 없음·모서리 공유·~60% 채움', () => {
  const s = defaultState();
  const W = s.output.w, H = s.output.h;
  const px = (q) => q.map(([x, y]) => [x * W, y * H]);
  let minX = 1, maxX = 0, minY = 1, maxY = 0;
  for (const f of s.surfaces) {
    assert.ok(isConvexQuad(px(f.corners)), f.name + ' 볼록');
    assert.ok(quadArea(px(f.corners)) > 500, f.name + ' 넓이(시계 방향)');
    for (const [x, y] of f.corners) {
      assert.ok(x > 0.05 && x < 0.95 && y > 0.05 && y < 0.95, f.name + ' 화면 안');
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  const fillH = maxY - minY;
  assert.ok(fillH > 0.5 && fillH < 0.75, '높이 채움 ' + fillH);
  near((minX + maxX) / 2, 0.5, 0.01, '가로 가운데');
  // 겹침: 각 면 내부 표본점이 다른 면 안에 들어가면 안 됨
  for (const a of s.surfaces) {
    const H0 = solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], px(a.corners));
    for (let u = 0.05; u < 1; u += 0.1) for (let v = 0.05; v < 1; v += 0.1) {
      const p = applyH(H0, [u, v]);
      for (const b of s.surfaces) if (b !== a) assert.ok(!pointInQuad(p, px(b.corners)), `${a.name} 와 ${b.name} 겹침`);
    }
  }
  // 등각: 윗면의 가로 변 기울기 = ±30°
  for (const f of s.surfaces.filter((x) => x.face === 'top')) {
    const [a, b] = px(f.corners);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    near(Math.abs(ang), 30, 0.05, f.name + ' 각도');
  }
  // 모서리 공유: 같은 상자의 윗면·왼쪽·오른쪽이 앞 꼭짓점을 함께 가짐
  const key = ([x, y]) => x.toFixed(5) + ',' + y.toFixed(5);
  for (const b of [1, 2, 3, 4, 5]) {
    const fs = s.surfaces.filter((x) => x.box === b);
    const L = fs.find((x) => x.face === 'left'), R = fs.find((x) => x.face === 'right');
    assert.equal(key(L.corners[1]), key(R.corners[0]), `${b}번 왼쪽 TR = 오른쪽 TL`);
    assert.equal(key(L.corners[2]), key(R.corners[3]), `${b}번 왼쪽 BR = 오른쪽 BL`);
  }
  // 상자 사이 공유 꼭짓점도 있어야 함 (쌓인 느낌)
  const count = new Map();
  for (const f of s.surfaces) for (const c of f.corners) count.set(key(c), (count.get(key(c)) || 0) + 1);
  assert.ok([...count.values()].filter((n) => n >= 3).length >= 6, '3면 이상이 만나는 꼭짓점');
});
await test('normalizeState: 빈 값/이상한 값', () => {
  const d = normalizeState(null);
  assert.equal(d.surfaces.length, 15);
  const s = normalizeState({});
  assert.deepEqual(s.surfaces, []); assert.deepEqual(s.scenes, []);
  assert.equal(s.playback.index, 0); assert.equal(s.playback.mode, 'loop');
  assert.deepEqual(s.output, { w: 1920, h: 1080 });
  assert.deepEqual(s.global, { edit: false, test: 'off', blackout: false, brightness: 1 });
});
await test('normalizeState: 깨진 면 버리기, 값 맞추기, id 중복', () => {
  const ok = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const s = normalizeState({
    rev: '7',
    output: { w: 0, h: 'abc' },
    surfaces: [
      { id: 'a', corners: ok, face: 'top', box: 2 },
      { id: 'b', corners: [[0, 0], [1, 0]] },                                   // 꼭짓점 2개 — 버림
      { id: 'b2', corners: Array.from({ length: 17 }, (_, i) => [i / 17, (i % 2) / 2]) }, // 17개 — 버림
      { id: 'c', corners: [[0, 0], [1, 'x'], [1, 1], [0, 1]] },
      { id: 'd', corners: [[0, 0], [null, 0], [1, 1], [0, 1]] },
      null, 'zzz',
      { id: 'a', corners: [[-9, 0], [9, 0], [1, 1], [0, 1]], face: 'weird', box: -3, enabled: false, extra: 1 },
    ],
    scenes: [
      { id: 'x', effect: 'grid', duration: 0.1, palette: '', params: { bySurface: 5, cells: 4 } },
      { effect: '', duration: 99999 },
      7,
    ],
    playback: { mode: 'hold', index: 99, startedAt: 'no', fade: -2 },
    global: { edit: 'yes', test: 'bad', blackout: true, brightness: 3 },
    custom: { keep: true },
  });
  assert.equal(s.rev, 7);
  assert.deepEqual(s.output, { w: 16, h: 1080 });
  assert.equal(s.surfaces.length, 2);
  assert.equal(s.surfaces[0].id, 'a'); assert.equal(s.surfaces[0].name, '2번 윗면');
  assert.notEqual(s.surfaces[1].id, 'a', '중복 id 새로 발급');
  assert.equal(s.surfaces[1].face, 'flat'); assert.equal(s.surfaces[1].box, 1);
  assert.equal(s.surfaces[1].enabled, false); assert.equal(s.surfaces[1].extra, 1);
  assert.deepEqual(s.surfaces[1].corners[0], [-1, 0]); assert.deepEqual(s.surfaces[1].corners[1], [2, 0]);
  assert.equal(s.scenes.length, 2);
  assert.equal(s.scenes[0].duration, 1); assert.equal(s.scenes[0].palette, 'white');
  assert.deepEqual(s.scenes[0].params, { cells: 4 });
  assert.equal(s.scenes[1].effect, 'solid'); assert.equal(s.scenes[1].duration, 3600);
  assert.equal(s.playback.mode, 'hold'); assert.equal(s.playback.index, 1);
  assert.ok(Number.isFinite(s.playback.startedAt)); assert.equal(s.playback.fade, 0);
  assert.deepEqual(s.global, { edit: false, test: 'off', blackout: true, brightness: 1 });
  assert.deepEqual(s.custom, { keep: true });
  for (const f of s.surfaces) assert.ok(FACES.includes(f.face));
  const again = normalizeState(structuredClone(s));
  assert.deepEqual(again, s, '두 번 정규화해도 같음');
});

await test('삼각형·다각형 면: 상태에 남고, 틀·모양·유효성', async () => {
  const H = await import('../public/js/homography.js');
  const tri = [[0.2, 0.1], [0.4, 0.5], [0.0, 0.5]];
  const hex = Array.from({ length: 6 }, (_, i) => [0.6 + 0.1 * Math.cos(-Math.PI / 2 + i * Math.PI / 3), 0.5 + 0.1 * Math.sin(-Math.PI / 2 + i * Math.PI / 3)]);
  const s = normalizeState({ surfaces: [{ id: 't', corners: tri }, { id: 'h', corners: hex }] });
  assert.equal(s.surfaces.length, 2);
  assert.equal(s.surfaces[0].corners.length, 3);
  assert.equal(s.surfaces[1].corners.length, 6);
  // 틀: 사각형은 그대로, 나머지는 감싸는 상자
  assert.deepEqual(H.surfaceFrame(ok4()), ok4());
  assert.deepEqual(H.surfaceFrame(tri), [[0, 0.1], [0.4, 0.1], [0.4, 0.5], [0, 0.5]]);
  // 유효성 (px)
  const px = (P) => P.map(([x, y]) => [x * 1000, y * 1000]);
  assert.ok(H.surfaceValid(px(tri)));
  assert.ok(H.surfaceValid(px(hex)));
  assert.ok(!H.surfaceValid(px([[0, 0], [1, 1], [1, 0], [0, 1], [0.5, 1.2]])), '꼬인 다각형');
  assert.ok(!H.surfaceValid(px([[0, 0], [0.5, 0.5], [1, 1]])), '납작한 삼각형');
  assert.ok(H.selfIntersects([[0, 0], [1, 1], [1, 0], [0, 1]]));
  assert.ok(!H.selfIntersects(px(hex)));
  // 배치: 다각형 면은 모양(0..1)과 틀을 갖고, 범위·중심은 실제 꼭짓점으로
  const { computeLayout, surfacesPath } = await import('../public/js/renderer.js');
  const L = computeLayout(s, 1000, 1000);
  const lt = L.list[0];
  assert.ok(lt.valid);
  assert.equal(lt.poly.length, 3);
  assert.deepEqual(lt.corners, [[0, 0.1], [0.4, 0.1], [0.4, 0.5], [0, 0.5]]);
  assert.deepEqual(lt.shape.map(([u, v]) => [+u.toFixed(6), +v.toFixed(6)]), [[0.5, 0], [1, 1], [0, 1]]);
  assert.ok(Math.abs(lt.center[0] - 0.2) < 1e-9 && Math.abs(lt.center[1] - 1.1 / 3) < 1e-9);
  assert.equal(L.list[1].shape.length, 6);
  // 사각형 면은 모양 없음(원근 그대로)
  const Lq = computeLayout(normalizeState({ surfaces: [{ id: 'q', corners: ok4() }] }), 1000, 1000);
  assert.equal(Lq.list[0].shape, null);
  // 전체 효과 자르기 경로: 꼭짓점 수만큼
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...a) => calls.push(k) });
  surfacesPath(ctx, 1000, 1000, L);
  assert.equal(calls.filter((k) => k === 'lineTo').length, 2 + 5);
});
function ok4() { return [[0, 0], [1, 0], [1, 1], [0, 1]]; }

await test('원 면: 꼭짓점 4개일 때만, 바깥 사각형 안의 타원', async () => {
  const H = await import('../public/js/homography.js');
  const sq = [[0.2, 0.2], [0.6, 0.2], [0.6, 0.6], [0.2, 0.6]];
  const s = normalizeState({ surfaces: [
    { id: 'c', corners: sq, shape: 'ellipse' },
    { id: 't', corners: [[0, 0], [1, 0], [0.5, 1]], shape: 'ellipse' }, // 삼각형은 원이 될 수 없음
    { id: 'x', corners: sq, shape: 'star' },
  ] });
  assert.equal(s.surfaces[0].shape, 'ellipse');
  assert.equal(s.surfaces[1].shape, undefined);
  assert.equal(s.surfaces[2].shape, undefined);
  // 둘레 점은 모두 중심에서 반지름 0.2 (정사각형 → 원)
  const pts = H.ellipsePoints(sq);
  assert.equal(pts.length, H.ELLIPSE_STEPS);
  for (const [x, y] of pts) near(Math.hypot(x - 0.4, y - 0.4), 0.2, 1e-9, '원 둘레');
  // 배치: 틀은 사각형 그대로, 모양은 원(캔버스를 타원으로 자름), 범위·자르기 경로는 원 둘레
  const { computeLayout, surfacesPath } = await import('../public/js/renderer.js');
  const L = computeLayout(s, 1000, 1000);
  const lc = L.list.find((x) => x.id === 'c');
  assert.ok(lc.ellipse && lc.valid);
  assert.deepEqual(lc.corners, sq);
  assert.equal(lc.shape.length, H.ELLIPSE_STEPS);
  near(lc.center[0], 0.4, 1e-9); near(lc.center[1], 0.4, 1e-9);
  // 원 안쪽 판정: 사각형 모서리 근처는 원 밖
  assert.ok(pointInQuad([0.4, 0.4], H.surfaceOutline(s.surfaces[0])));
  assert.ok(!pointInQuad([0.22, 0.22], H.surfaceOutline(s.surfaces[0])));
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (...a) => calls.push(k) });
  surfacesPath(ctx, 1000, 1000, { list: [lc] });
  assert.equal(calls.filter((k) => k === 'lineTo').length, H.ELLIPSE_STEPS - 1);
});

await test('레이어: 정규화 · 쌓는 순서 · 레이어별 묶음', async () => {
  // 레이어가 없으면 기본 레이어 하나, 모든 면이 그 레이어로
  const a = normalizeState({ surfaces: [{ id: 'p', corners: ok4() }] });
  assert.deepEqual(a.layers.map((l) => l.id), ['l_base']);
  assert.equal(a.surfaces[0].layer, 'l_base');
  // 없는 레이어를 가리키는 면 → 첫 레이어, 없어진 장면을 고정한 레이어 → 재생 목록 따름, id 중복 정리
  const b = normalizeState({
    layers: [{ id: 'l_back', name: '벽' }, { id: 'l_front', name: '풍선', visible: false, scene: 'c_gone' }, { id: 'l_back' }],
    scenes: [{ id: 'c_a', effect: 'grid' }],
    surfaces: [
      { id: 'f1', corners: ok4(), layer: 'l_front' },
      { id: 'w1', corners: ok4(), layer: 'l_back' },
      { id: 'z', corners: ok4(), layer: 'l_nope' },
    ],
  });
  assert.equal(b.layers.length, 3);
  assert.notEqual(b.layers[2].id, 'l_back');
  assert.equal(b.layers[1].visible, false);
  assert.equal(b.layers[1].scene, null);
  assert.equal(b.surfaces.find((x) => x.id === 'z').layer, 'l_back');
  // 쌓는 순서: 아래 레이어 먼저 (목록 순서와 상관없이), 레이어마다 면 번호(i)는 0부터
  const { computeLayout } = await import('../public/js/renderer.js');
  const L = computeLayout(b, 1000, 1000);
  assert.deepEqual(L.list.map((x) => x.id), ['w1', 'z', 'f1']);
  assert.deepEqual(L.layers.map((g) => g.list.map((x) => x.id)), [['w1', 'z'], ['f1'], []]);
  assert.deepEqual(L.layers.map((g) => g.n), [2, 1, 0]);
  assert.equal(L.list.find((x) => x.id === 'f1').i, 0);
  assert.equal(L.n, 3);
  // 레이어를 고정 장면으로
  const c = normalizeState({ layers: [{ id: 'l_x', scene: 'c_a', since: 5 }], scenes: [{ id: 'c_a', effect: 'grid' }] });
  assert.equal(c.layers[0].scene, 'c_a');
  assert.equal(c.layers[0].since, 5);
});

await test('풍선 쇼: 풍선별 캐릭터 지정 (params.chars)', async () => {
  const { default: balloon } = await import('../public/js/effects/balloon.js');
  assert.equal(balloon.perSurface.key, 'chars');
  // 원(풍선)과 상자 면(할로윈 상자 · 파이프)을 고를 수 있고, 비워 두는 윗면은 표에 없음
  assert.ok(balloon.perSurface.filter({ shape: 'ellipse' }) && balloon.perSurface.filter({ face: 'left' }) && !balloon.perSurface.filter({ face: 'top' }));
  assert.ok(balloon.perSurface.options.some((o) => o.value === 'pipe') && balloon.perSurface.options.some((o) => o.value === 'box_chase'));
  // 그리기 호출을 세는 가짜 컨텍스트
  const run = (chars, t = 15) => {
    let fills = 0, calls = 0;
    const grad = { addColorStop() {} };
    const ctx = new Proxy({}, {
      get: (_, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => grad
        : (...a) => { calls++; if (k === 'fill' || k === 'fillRect') fills++; }),
      set: () => true,
    });
    balloon.draw({ ctx, w: 200, h: 200, t, dur: 23, params: { chars }, palette: ['#fff'], i: 4, n: 9, surface: { id: 'b', shape: 'ellipse' } });
    return { fills, calls };
  };
  const auto = run({}), eye = run({ b: 'eye' }), face = run({ b: 'face' }), off = run({ b: 'off' }), grid = run({ b: 'grid' }), bad = run({ b: 'nope' });
  assert.equal(off.calls, 0, '꺼짐은 아무것도 안 그림');
  assert.deepEqual(auto, eye, '5번째 풍선의 자동 = 눈알');
  assert.deepEqual(bad, auto, '모르는 값은 자동');
  assert.notDeepEqual(face, eye, '다른 캐릭터는 다른 그림');
  assert.deepEqual(grid, run({ b: 'grid' }, 6), '격자 그대로: 바뀌는 때가 지나도 격자');
});

// ── 효과 테스트 (EFFECTS 담당이 test/effects.mjs 를 추가) ──
const effPath = path.join(here, 'effects.mjs');
if (existsSync(effPath)) {
  console.log('effects (test/effects.mjs)');
  await test('effects.mjs', async () => {
    const m = await import(pathToFileURL(effPath).href);
    if (typeof m.default === 'function') await m.default();
    else if (typeof m.run === 'function') await m.run();
  });
} else {
  console.log('effects: test/effects.mjs 없음 — 건너뜀');
}

// ── 통합 스모크 (상태 → 재생 → 렌더러 f → 효과, 가짜 DOM 위의 실제 Renderer) ──
const smokePath = path.join(here, 'smoke.mjs');
if (existsSync(smokePath)) {
  console.log('smoke (test/smoke.mjs)');
  await test('smoke.mjs', async () => {
    const m = await import(pathToFileURL(smokePath).href);
    await m.default();
  });
}

console.log(`\n${passed} 통과, ${failed} 실패`);
if (failed) process.exitCode = 1;
