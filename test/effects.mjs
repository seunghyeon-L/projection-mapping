// 효과 테스트 — 브라우저 없이, 기록하는 가짜 2D 컨텍스트(Proxy)로 모든 효과를 여러 시각·면·파라미터로 그려 본다.
// 확인: 예외 없음, NaN/무한대 좌표 없음, 잘못된 색 없음, save/restore 짝, 같은 입력 → 같은 그림(결정성),
//       Math.random / Date 사용 안 함, id·이름·파라미터 형식, 팔레트.
// 단독 실행: node mapping/test/effects.mjs   (test/run.mjs 가 default export 를 불러 쓰기도 함)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const HANGUL = /[가-힣]/;
const SPEC_IDS = ['solid', 'grid', 'sequence', 'outline', 'light', 'stripes', 'tunnel', 'sweep', 'fill', 'wave',
  'circuit', 'rain', 'glitch', 'hollow', 'lissajous', 'warp', 'eq',
  'relay', 'handoff', 'eyes', 'balloon', 'deepsea', 'catwitch', 'media'];
const GLOBAL_IDS = new Set(['sweep', 'fill', 'wave', 'warp', 'eq', 'relay', 'handoff', 'eyes', 'deepsea', 'catwitch']);
const PARAM_TYPES = new Set(['range', 'color', 'select', 'checkbox', 'media']);
const COMPOSITES = new Set(['source-over', 'lighter', 'multiply', 'screen', 'destination-out', 'source-atop', 'destination-in', 'copy', 'overlay']);
const ASPECT = 16 / 9;

/* ───────── 색 문자열 검사 (브라우저가 조용히 무시할 값을 잡아냄) ───────── */
function isColor(c) {
  if (typeof c !== 'string') return false;
  const s = c.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return true;
  if (['black', 'white', 'transparent'].includes(s)) return true;
  const m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (!m) return false;
  const v = m[1].split(',').map((x) => Number(x.trim()));
  if (v.length < 3 || v.length > 4 || v.some((x) => !Number.isFinite(x))) return false;
  if (v.slice(0, 3).some((x) => x < 0 || x > 255)) return false;
  if (v.length === 4 && (v[3] < 0 || v[3] > 1)) return false;
  return true;
}

/* ───────── 기록하는 가짜 컨텍스트 ───────── */
const NUMERIC_METHODS = new Set([
  'fillRect', 'strokeRect', 'clearRect', 'rect', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse',
  'quadraticCurveTo', 'bezierCurveTo', 'translate', 'scale', 'rotate', 'transform', 'setTransform',
  'drawImage', 'roundRect', 'fillText', 'strokeText',
]);
function makeCtx(w, h) {
  const log = [];
  const errors = [];
  const stack = [];
  const state = {
    globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000',
    lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', filter: 'none', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)',
    imageSmoothingEnabled: true, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', miterLimit: 10,
  };
  const err = (m) => { if (errors.length < 20) errors.push(m); };
  const gradient = (kind, args) => {
    if (args.some((a) => !Number.isFinite(a))) throw new TypeError(`${kind} gradient: non-finite argument ${JSON.stringify(args)}`);
    const g = {
      __gradient: kind,
      stops: 0,
      addColorStop(o, c) {
        if (!Number.isFinite(o) || o < 0 || o > 1) throw new RangeError(`addColorStop offset out of range: ${o}`);
        if (!isColor(c)) throw new SyntaxError(`addColorStop bad color: ${c}`);
        g.stops++;
        log.push(['stop', +o.toFixed(6), c]);
      },
    };
    return g;
  };
  const methods = {
    createLinearGradient: (...a) => gradient('linear', a),
    createRadialGradient: (...a) => {
      if (a[2] < 0 || a[5] < 0) throw new RangeError('createRadialGradient: negative radius');
      return gradient('radial', a);
    },
    createConicGradient: (...a) => gradient('conic', a),
    createPattern: () => ({ __pattern: true, setTransform() {} }),
    save: () => { stack.push({ ...state }); },
    restore: () => { const s = stack.pop(); if (s) Object.assign(state, s); },
    arc: (...a) => { if (a[2] < 0) throw new RangeError('arc: negative radius'); },
    ellipse: (...a) => { if (a[2] < 0 || a[3] < 0) throw new RangeError('ellipse: negative radius'); },
    getImageData: () => { err('getImageData 사용 (너무 느림)'); return { data: new Uint8ClampedArray(4), width: 1, height: 1 }; },
    putImageData: () => { err('putImageData 사용 (너무 느림)'); },
    measureText: () => ({ width: 10 }),
    isPointInPath: () => false,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getLineDash: () => [],
  };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (typeof k === 'symbol') return undefined;
      if (k === 'canvas') return { width: w, height: h };
      if (k in state) return state[k];
      const fn = methods[k];
      return (...a) => {
        if (NUMERIC_METHODS.has(k)) {
          for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) err(`${k}(${a.map(String).join(',')}) 에 NaN/무한대`);
        }
        log.push([k, ...a.map((x) => (typeof x === 'number' ? +x.toFixed(4) : typeof x))]);
        return fn ? fn(...a) : undefined;
      };
    },
    set(_, k, v) {
      if (k === 'globalAlpha' && !(Number.isFinite(v) && v >= 0 && v <= 1)) err(`globalAlpha = ${v}`);
      if ((k === 'fillStyle' || k === 'strokeStyle') && !(isColor(v) || (v && (v.__gradient || v.__pattern)))) err(`${k} = ${v}`);
      if (k === 'lineWidth' && !(Number.isFinite(v) && v > 0)) err(`lineWidth = ${v}`);
      if (k === 'globalCompositeOperation' && !COMPOSITES.has(v)) err(`globalCompositeOperation = ${v}`);
      state[k] = v;
      log.push(['set', k, v && typeof v === 'object' ? (v.__gradient || 'pattern') : v]);
      return true;
    },
  });
  return { ctx, log, errors, stack };
}

/* ───────── 가짜 무대: 등각 상자들 ───────── */
// 물리 좌표(높이 단위) → 정규 좌표
const N = ([x, y]) => [x / ASPECT, y];
const C30 = Math.cos(Math.PI / 6);
// 앞 꼭짓점(cx, cy), 너비 a, 깊이 b, 높이 H 인 상자의 윗면·왼쪽·오른쪽 (윗면 내용 방향은 rot 만큼 돌림)
function isoBox(box, cx, cy, a, b, H, rot = 0) {
  const F = [cx, cy];
  const Lp = [cx - a * C30, cy - a * 0.5];
  const Rp = [cx + b * C30, cy - b * 0.5];
  const K = [Lp[0] + b * C30, Lp[1] - b * 0.5];
  const down = (p) => [p[0], p[1] + H];
  let top = [K, Rp, F, Lp];
  for (let i = 0; i < rot; i++) top = [top[1], top[2], top[3], top[0]];
  return [
    { id: `b${box}t`, box, face: 'top', corners: top.map(N), enabled: true },
    { id: `b${box}l`, box, face: 'left', corners: [Lp, F, down(F), down(Lp)].map(N), enabled: true },
    { id: `b${box}r`, box, face: 'right', corners: [F, Rp, down(Rp), down(F)].map(N), enabled: true },
  ];
}
function stage() {
  const s = [
    ...isoBox(1, 0.78, 0.62, 0.16, 0.18, 0.18),
    ...isoBox(2, 1.02, 0.66, 0.14, 0.12, 0.16, 1),
    ...isoBox(3, 0.9, 0.44, 0.2, 0.16, 0.14, 2),
    ...isoBox(4, 1.3, 0.6, 0.09, 0.08, 0.32, 3),
    ...isoBox(5, 0.96, 0.84, 0.07, 0.07, 0.07),
    // 정면에서 본 상자 하나 + 벽에 붙인 평면 (면 종류 검사용)
    { id: 'f6', box: 6, face: 'front', corners: [[0.05, 0.6], [0.2, 0.6], [0.2, 0.85], [0.05, 0.85]], enabled: true },
    { id: 't6', box: 6, face: 'top', corners: [[0.07, 0.55], [0.18, 0.55], [0.2, 0.6], [0.05, 0.6]], enabled: true },
    { id: 'p7', box: 7, face: 'flat', corners: [[0.82, 0.08], [0.95, 0.1], [0.94, 0.3], [0.81, 0.28]], enabled: true },
    // 삼각형·오각형 면 (모양으로 잘라 내는 면)
    { id: 'tri8', box: 8, face: 'flat', corners: [[0.6, 0.05], [0.72, 0.3], [0.5, 0.28]], enabled: true },
    // 원 면 (풍선)
    { id: 'c10', box: 10, face: 'flat', shape: 'ellipse', corners: [[0.4, 0.05], [0.5, 0.05], [0.5, 0.23], [0.4, 0.23]], enabled: true },
    { id: 'pen9', box: 9, face: 'flat', corners: [0, 1, 2, 3, 4].map((i) => [0.3 + 0.08 * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / 5), 0.15 + 0.12 * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / 5)]), enabled: true },
  ];
  // 박스 순위: 가장 아래(중심 y 최대) 먼저, 같으면 왼쪽 먼저
  const cen = (c) => [c.reduce((a, p) => a + p[0], 0) / c.length, c.reduce((a, p) => a + p[1], 0) / c.length];
  const boxes = new Map();
  for (const x of s) {
    const [cx, cy] = cen(x.corners);
    const b = boxes.get(x.box) || { box: x.box, y: -Infinity, x: Infinity };
    if (cy > b.y) { b.y = cy; b.x = cx; }
    boxes.set(x.box, b);
  }
  const rank = new Map([...boxes.values()].sort((p, q) => q.y - p.y || p.x - q.x).map((b, i) => [b.box, i]));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const x of s) for (const [px, py] of x.corners) {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }
  return { surfaces: s, rank, boxCount: boxes.size, bounds: { minX, minY, maxX, maxY }, cen };
}

function makeRand(seed) {
  return (k) => {
    const x = Math.sin((Number(k) || 0) * 12.9898 + seed * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
}
const FAKE_MEDIA = {
  'a.png': { naturalWidth: 800, naturalHeight: 600, width: 800, height: 600 },
  'v.mp4': { videoWidth: 1920, videoHeight: 1080, width: 0, height: 0 },
  'zero.png': { naturalWidth: 0, naturalHeight: 0 },
};
const media = (name) => FAKE_MEDIA[name] || null;

// 면 캔버스 크기: 렌더러처럼 위·아래 변 평균 × 왼·오른 변 평균 (1920×1080 기준), 최대 1024
function canvasSize(c) {
  const d = (p, q) => Math.hypot((q[0] - p[0]) * 1920, (q[1] - p[1]) * 1080);
  let w = (d(c[0], c[1]) + d(c[3], c[2])) / 2, h = (d(c[0], c[3]) + d(c[1], c[2])) / 2;
  const k = Math.min(1, 1024 / Math.max(w, h, 1));
  w = Math.max(96 * (w / Math.max(w, h)), w * k); h = Math.max(96 * (h / Math.max(w, h)), h * k);
  return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
}

function frameOf(P) {
  if (P.length === 4) return P;
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
function surfaceF(S, idx, opts) {
  const s = S.surfaces[idx];
  const c = frameOf(s.corners); // 렌더러처럼: 효과는 사각 틀에 그리고, 다각형이면 모양(shape)도 받음
  const [w, h] = opts.size || canvasSize(c);
  const { ctx, log, errors, stack } = makeCtx(w, h);
  const f = {
    ctx, w, h, t: opts.t, dur: opts.dur, params: opts.params, palette: opts.palette, rand: makeRand(7), media,
    bounds: S.bounds,
    surface: s, i: idx, n: S.surfaces.length,
    box: s.box, boxIndex: S.rank.get(s.box), boxCount: S.boxCount,
    face: s.face, center: S.cen(c), corners: c,
    shape: s.corners.length === 4 ? null : s.corners.map(([x, y]) => [((x - c[0][0]) / (c[1][0] - c[0][0])) * w, ((y - c[0][1]) / (c[3][1] - c[0][1])) * h]),
    uvToOut: (u, v) => {
      const tx = c[0][0] + (c[1][0] - c[0][0]) * u, ty = c[0][1] + (c[1][1] - c[0][1]) * u;
      const bx = c[3][0] + (c[2][0] - c[3][0]) * u, by = c[3][1] + (c[2][1] - c[3][1]) * u;
      return [tx + (bx - tx) * v, ty + (by - ty) * v];
    },
  };
  return { f, log, errors, stack };
}
function globalF(S, opts) {
  const [w, h] = opts.size || [1920, 1080];
  const { ctx, log, errors, stack } = makeCtx(w, h);
  const f = {
    ctx, w, h, t: opts.t, dur: opts.dur, params: opts.params, palette: opts.palette, rand: makeRand(7), media,
    bounds: S.bounds, surfaces: S.surfaces, n: S.surfaces.length, boxCount: S.boxCount,
    toPx: ([x, y]) => [x * w, y * h],
  };
  return { f, log, errors, stack };
}

/* ───────── 실행 ───────── */
export default async function run() {
  const { EFFECTS, EFFECT_MAP, withDefaults } = await import('../public/js/effects/index.js');
  const { PALETTES, getPalette } = await import('../public/js/palettes.js');
  let checks = 0;
  const ok = (cond, msg) => { checks++; assert.ok(cond, msg); };

  /* 메타데이터 */
  const ids = EFFECTS.map((e) => e.id);
  ok(new Set(ids).size === ids.length, `효과 id 중복: ${ids}`);
  ok(ids.length === SPEC_IDS.length && SPEC_IDS.every((id) => ids.includes(id)), `효과 id 가 SPEC 과 다름: ${ids}`);
  ok(ids.join() === SPEC_IDS.join(), `메뉴 순서가 SPEC 과 다름: ${ids}`);
  ok(Object.keys(EFFECT_MAP).length === ids.length && ids.every((id) => EFFECT_MAP[id]?.id === id), 'EFFECT_MAP 불일치');
  for (const e of EFFECTS) {
    ok(typeof e.name === 'string' && HANGUL.test(e.name), `${e.id}: 이름이 한글 아님`);
    ok(typeof e.desc === 'string' && HANGUL.test(e.desc), `${e.id}: 설명이 한글 아님`);
    ok(e.mode === (GLOBAL_IDS.has(e.id) ? 'global' : 'surface'), `${e.id}: mode = ${e.mode}`);
    ok(typeof e.draw === 'function', `${e.id}: draw 없음`);
    ok(Array.isArray(e.params) && e.params.length >= 3 && e.params.length <= 6, `${e.id}: 파라미터 3~6개 아님`);
    const keys = new Set();
    for (const p of e.params) {
      const tag = `${e.id}.${p.key}`;
      ok(typeof p.key === 'string' && /^[a-zA-Z]\w*$/.test(p.key) && !keys.has(p.key), `${tag}: key 이상/중복`);
      keys.add(p.key);
      ok(PARAM_TYPES.has(p.type), `${tag}: type ${p.type}`);
      ok(typeof p.label === 'string' && HANGUL.test(p.label), `${tag}: label 한글 아님`);
      if (p.type === 'range') {
        ok([p.min, p.max, p.step, p.default].every(Number.isFinite), `${tag}: range 숫자 아님`);
        ok(p.min < p.max && p.step > 0 && p.step <= p.max - p.min, `${tag}: min/max/step 이상`);
        ok(p.default >= p.min && p.default <= p.max, `${tag}: 기본값 범위 밖`);
      } else if (p.type === 'select') {
        ok(Array.isArray(p.options) && p.options.length >= 2, `${tag}: 선택지 부족`);
        for (const o of p.options) ok(o && typeof o.value === 'string' && HANGUL.test(o.label || ''), `${tag}: 선택지 형식`);
        ok(p.options.some((o) => o.value === p.default), `${tag}: 기본값이 선택지에 없음`);
        ok(new Set(p.options.map((o) => o.value)).size === p.options.length, `${tag}: 선택지 값 중복`);
      } else if (p.type === 'checkbox') {
        ok(typeof p.default === 'boolean', `${tag}: checkbox 기본값`);
      } else if (p.type === 'color') {
        ok(isColor(p.default), `${tag}: color 기본값`);
      } else if (p.type === 'media') {
        ok(typeof p.default === 'string', `${tag}: media 기본값`);
      }
    }
  }

  /* withDefaults */
  const grid = EFFECT_MAP.grid;
  const d0 = withDefaults(grid, {});
  for (const p of grid.params) ok(d0[p.key] === p.default, `withDefaults 기본값 ${p.key}`);
  const d1 = withDefaults(grid, { cells: 999, gap: 'abc', density: '0.5', extra: 1 });
  ok(d1.cells === 16 && d1.gap === grid.params.find((p) => p.key === 'gap').default && d1.density === 0.5 && d1.extra === 1, 'withDefaults 정리');
  const m1 = withDefaults(EFFECT_MAP.media, { bySurface: { s_1: 'a.png' }, fit: 'nope' });
  ok(m1.bySurface.s_1 === 'a.png' && m1.fit === 'cover' && m1.file === '', 'withDefaults: media bySurface 유지');
  ok(typeof withDefaults(undefined, { a: 1 }) === 'object', 'withDefaults(undefined)');

  /* 팔레트 */
  ok(PALETTES.length >= 8 && PALETTES.length <= 10, `팔레트 수 ${PALETTES.length}`);
  ok(new Set(PALETTES.map((p) => p.id)).size === PALETTES.length, '팔레트 id 중복');
  for (const id of ['white', 'lime', 'violet', 'warm', 'ice', 'neon']) ok(PALETTES.some((p) => p.id === id), `팔레트 ${id} 없음`);
  ok(PALETTES[0].id === 'white', '첫 팔레트가 white 아님');
  for (const p of PALETTES) {
    ok(HANGUL.test(p.name), `팔레트 ${p.id} 이름`);
    ok(Array.isArray(p.colors) && p.colors.length >= 1 && p.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)), `팔레트 ${p.id} 색`);
  }
  ok(getPalette('violet').colors.join() === '#6b2cff,#ff8ae0,#ffe14d', 'violet 색');
  ok(getPalette('없음').id === 'white' && getPalette(undefined).id === 'white', 'getPalette 대체값');

  /* 그리기 — 결정성 확인을 위해 Math.random / Date 를 막는다 */
  const S = stage();
  const realRandom = Math.random, realNow = Date.now, RealDate = globalThis.Date, realPerf = performance.now;
  Math.random = () => { throw new Error('Math.random 사용 금지'); };
  Date.now = () => { throw new Error('Date.now 사용 금지'); };
  performance.now = () => { throw new Error('performance.now 사용 금지'); };
  globalThis.Date = new Proxy(RealDate, { construct() { throw new Error('new Date() 사용 금지'); } });

  const stats = {};
  let draws = 0;
  const palettes = [...PALETTES.map((p) => p.colors), [], ['#fff'], ['rgb(10, 200, 30)']];
  try {
    for (const e of EFFECTS) {
      const st = (stats[e.id] = { draws: 0, maxOps: 0, maxStops: 0 });
      const variants = paramVariants(e);
      const DUR = 10;
      const times = [0, 0.3, DUR / 2, DUR - 0.01, DUR * 3, 12345.678];
      const once = (opts, idx) => {
        const make = () => (e.mode === 'global' ? globalF(S, opts) : surfaceF(S, idx, opts));
        const A = make();
        A.f.params = withDefaults(e, opts.params);
        const tag = `${e.id} t=${opts.t} dur=${opts.dur} ${idx == null ? '' : 'surface=' + S.surfaces[idx].id + '(' + S.surfaces[idx].face + ')'} params=${JSON.stringify(opts.params)} pal=${JSON.stringify(opts.palette)} size=${A.f.w}x${A.f.h}`;
        try {
          e.draw(A.f);
        } catch (err) {
          throw new Error(`${tag}\n  → ${err.stack || err}`);
        }
        draws++; st.draws++;
        ok(A.errors.length === 0, `${tag}\n  → ${A.errors.join('\n  → ')}`);
        ok(A.stack.length === 0, `${tag}\n  → save/restore 짝 안 맞음 (${A.stack.length})`);
        const ops = A.log.filter((x) => x[0] !== 'stop' && x[0] !== 'set').length;
        st.maxOps = Math.max(st.maxOps, ops);
        st.maxStops = Math.max(st.maxStops, A.log.filter((x) => x[0] === 'stop').length);
        return { A, tag };
      };
      const targets = e.mode === 'global' ? [null] : S.surfaces.map((_, i) => i);

      // 1) 기본 파라미터 × 시각 × 모든 면 × 대표 팔레트 2개 (+ 결정성)
      for (const t of times) {
        for (const idx of targets) {
          for (const palette of [palettes[0], palettes[2]]) {
            const opts = { t, dur: DUR, params: e.id === 'media' ? { file: 'a.png' } : {}, palette };
            const { A, tag } = once(opts, idx);
            const B = once(opts, idx).A;
            ok(JSON.stringify(A.log) === JSON.stringify(B.log), `${tag}\n  → 같은 입력에 다른 그림 (결정적이지 않음)`);
          }
        }
      }
      // 2) 파라미터 변형(최소·최대·선택지·체크박스·깨진 값) × 시각 × 일부 면
      const someTargets = e.mode === 'global' ? [null] : [0, 1, 2, 7, 15, 16, 17];
      for (const params of variants) {
        for (const t of [0, 0.3, DUR / 2, DUR - 0.01, DUR * 3]) {
          for (const idx of someTargets) once({ t, dur: DUR, params, palette: palettes[2] }, idx);
        }
      }
      // 3) 모든 팔레트 (빈 팔레트·짧은 색 표기 포함)
      for (const palette of palettes) {
        for (const idx of e.mode === 'global' ? [null] : [0, 2, 15]) once({ t: 4.2, dur: DUR, params: {}, palette }, idx);
      }
      // 4) 짧은 장면, 극단적인 캔버스 크기, 미리보기 해상도
      for (const t of [0, 0.3, 0.5, 0.99, 3]) {
        for (const idx of e.mode === 'global' ? [null] : [0, 1, 2]) once({ t, dur: 1, params: {}, palette: palettes[1] }, idx);
      }
      const sizes = e.mode === 'global' ? [[384, 216], [1, 1], [3840, 2160]] : [[1, 1], [2, 300], [300, 2], [96, 96], [1024, 640]];
      for (const size of sizes) {
        for (const idx of e.mode === 'global' ? [null] : [0, 1, 16]) {
          for (const t of [0, 5.5]) once({ t, dur: DUR, params: {}, palette: palettes[3], size }, idx);
        }
      }
    }

    // 무더기가 비었을 때(전체 모드) — bounds 가 0 크기여도 터지지 않아야
    const empty = { surfaces: [], rank: new Map(), boxCount: 0, bounds: { minX: 0.5, minY: 0.5, maxX: 0.5, maxY: 0.5 }, cen: S.cen };
    for (const e of EFFECTS.filter((x) => x.mode === 'global')) {
      const A = globalF(empty, { t: 1, dur: 10, params: withDefaults(e, {}), palette: ['#ffffff'] });
      e.draw(A.f);
      ok(A.errors.length === 0 && A.stack.length === 0, `${e.id}: 빈 무대`);
    }
    // 망가진 면 정보 (corners 없음, boxIndex 없음)
    for (const e of EFFECTS.filter((x) => x.mode === 'surface')) {
      const A = surfaceF(S, 0, { t: 2, dur: 10, params: {}, palette: ['#ffffff'] });
      A.f.params = withDefaults(e, {});
      delete A.f.corners; A.f.surface = { id: 'x' }; delete A.f.boxIndex; delete A.f.boxCount; A.f.face = 'weird';
      e.draw(A.f);
      ok(A.errors.length === 0 && A.stack.length === 0, `${e.id}: 망가진 면 정보`);
    }

    // media: 지정 없음 / 준비 안 됨 / 크기 0 → 아무것도 안 그림, 면별 지정이 전체보다 우선
    const med = EFFECT_MAP.media;
    for (const params of [{}, { file: 'missing.png' }, { file: 'zero.png' }, { bySurface: { other: 'a.png' } }]) {
      const A = surfaceF(S, 0, { t: 1, dur: 10, params: withDefaults(med, params), palette: ['#ffffff'] });
      A.f.params = withDefaults(med, params);
      med.draw(A.f);
      ok(!A.log.some((x) => x[0] === 'drawImage'), `media: ${JSON.stringify(params)} 인데 그림을 그림`);
    }
    {
      const id = S.surfaces[0].id;
      let asked = [];
      const A = surfaceF(S, 0, { t: 1, dur: 10, params: {}, palette: ['#ffffff'] });
      A.f.params = withDefaults(med, { file: 'v.mp4', bySurface: { [id]: 'a.png' } });
      A.f.media = (n) => { asked.push(n); return media(n); };
      med.draw(A.f);
      ok(asked[0] === 'a.png' && A.log.some((x) => x[0] === 'drawImage'), 'media: bySurface 우선');
    }
  } finally {
    Math.random = realRandom; Date.now = realNow; globalThis.Date = RealDate; performance.now = realPerf;
  }

  // 성능 대략치: 한 번 그릴 때 그리기 호출 수 (면 15개 × 60fps 를 감당할 정도)
  for (const [id, st] of Object.entries(stats)) {
    const limit = GLOBAL_IDS.has(id) ? 600 : 2200;
    ok(st.maxOps <= limit, `${id}: 한 번 그리기에 호출 ${st.maxOps}회 (한도 ${limit})`);
  }

  const ops = Object.entries(stats).map(([id, s]) => `${id} ${s.maxOps}`).join(', ');
  console.log(`effects: 통과 — 검사 ${checks}개, 그리기 ${draws}회`);
  console.log(`effects: 한 번 그리기 최대 호출 수 — ${ops}`);
  return { checks, draws, stats };
}

// 이 파라미터 정의로 만들 수 있는 극단값·선택지·깨진 값 조합
function paramVariants(e) {
  const v = [];
  const min = {}, max = {};
  for (const p of e.params) {
    if (p.type === 'range') { min[p.key] = p.min; max[p.key] = p.max; }
  }
  v.push(min, max);
  for (const p of e.params) {
    if (p.type === 'select') for (const o of p.options) { v.push({ [p.key]: o.value }); v.push({ ...min, [p.key]: o.value }); v.push({ ...max, [p.key]: o.value }); }
    if (p.type === 'checkbox') { v.push({ [p.key]: !p.default }); v.push({ ...max, [p.key]: !p.default }); }
  }
  // 깨진 값: 문자열 숫자, NaN, null, 범위 밖, 모르는 선택지
  const broken = {};
  for (const p of e.params) {
    broken[p.key] = p.type === 'range' ? [String(p.max * 10), NaN, null, -1e9][p.key.length % 4]
      : p.type === 'select' ? '없는값' : p.type === 'checkbox' ? 'yes' : 42;
  }
  v.push(broken);
  if (e.id === 'media') {
    v.push({ file: 'a.png', layout: 'span' }, { file: 'v.mp4', layout: 'box' }, { file: 'a.png', layout: 'box', bySurface: { s1: 'v.mp4' } }, { file: 'v.mp4', layout: 'span', fit: 'contain' }, { file: 'a.png', fit: 'stretch', amount: 0.3 },
      { file: 'v.mp4', bySurface: { b1t: 'a.png', b1l: 'missing.png' } }, { file: 'a.png', bySurface: 'garbage' });
  }
  return v;
}

// 단독 실행
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  run().then(
    () => {},
    (err) => {
      console.error('effects: 실패\n' + (err && err.message ? err.message : err));
      process.exitCode = 1;
    },
  );
}
