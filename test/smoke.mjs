// 스모크 테스트 (브라우저 없이): node mapping/test/smoke.mjs   (test/run.mjs 도 default export 를 불러 실행)
//
// A) 순수 경로 — defaultState → normalizeState → currentScene 로 재생 목록을 두 바퀴 돌며,
//    시각마다 지금 장면을 렌더러의 도우미(computeLayout · describeScene · surfaceInfo/globalInfo · surfacesPath)로
//    렌더러와 "똑같이" f 를 만들어 모든 면에 draw. 가짜 2D 컨텍스트가 NaN 좌표·잘못된 색·save/restore 짝을 잡는다.
// B) 실제 Renderer 클래스 — 아주 작은 가짜 DOM 위에서 _frame(now) 을 시뮬레이션 시각으로 돌린다:
//    크로스페이드(면↔전체 모드 포함), 테스트 패턴 4종, 블랙아웃, 밝기, 전환 0초, 꺼진 면·찌그러진 면, 크기 변경.
//
// 브라우저 전용 전역(document, window, getComputedStyle …)은 모듈을 다 불러온 "뒤에" 잠깐 만들고 끝나면 지운다
// (media.js 는 document 가 없을 때 타이머를 만들지 않으므로 프로세스가 깔끔히 끝난다).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { defaultState, normalizeState } from '../public/js/state.js';
import { currentScene, sceneDuration, jumpTo } from '../public/js/playback.js';
import {
  Renderer, computeLayout, surfaceCanvasSize, describeScene, surfaceInfo, globalInfo, surfacesPath,
} from '../public/js/renderer.js';
import { EFFECTS, EFFECT_MAP, withDefaults } from '../public/js/effects/index.js';
import { getPalette } from '../public/js/palettes.js';

const T0 = 1_700_000_000_000; // 시뮬레이션 시작 시각 (epoch ms)
const SURFACE_KEYS = ['ctx', 'w', 'h', 't', 'dur', 'params', 'palette', 'rand', 'media', 'bounds',
  'surface', 'i', 'n', 'box', 'boxIndex', 'boxCount', 'face', 'center', 'corners', 'uvToOut'];
const GLOBAL_KEYS = ['ctx', 'w', 'h', 't', 'dur', 'params', 'palette', 'rand', 'media', 'bounds', 'surfaces', 'toPx'];

/* ───────── 색 문자열 검사 (브라우저가 조용히 무시하는 값) ───────── */
function isColor(c) {
  if (typeof c !== 'string') return false;
  const s = c.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return true;
  if (['black', 'white', 'transparent'].includes(s)) return true;
  if (/^hsla?\(\s*-?[\d.]+(deg)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%\s*(,\s*[\d.]+\s*)?\)$/.test(s)) return true;
  const m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (!m) return false;
  const v = m[1].split(',').map((x) => Number(x.trim()));
  if (v.length < 3 || v.length > 4 || v.some((x) => !Number.isFinite(x))) return false;
  if (v.slice(0, 3).some((x) => x < 0 || x > 255)) return false;
  if (v.length === 4 && (v[3] < 0 || v[3] > 1)) return false;
  return true;
}

/* ───────── 가짜 2D 컨텍스트: 모든 메서드를 받아 주되, 브라우저가 던지거나 무시할 값은 기록 ───────── */
const NUMERIC = new Set(['fillRect', 'strokeRect', 'clearRect', 'rect', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse',
  'quadraticCurveTo', 'bezierCurveTo', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'drawImage',
  'roundRect', 'fillText', 'strokeText']);
function mockCtx(canvas, errors, label) {
  const state = { globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000', strokeStyle: '#000', lineWidth: 1 };
  const rec = { depth: 0, ops: 0 };
  const err = (m) => { if (errors.length < 30) errors.push(`${label()}: ${m}`); };
  const gradient = (kind, a) => {
    if (a.some((x) => !Number.isFinite(x))) err(`${kind} gradient 인자 NaN/무한대 ${JSON.stringify(a)}`);
    return {
      __gradient: kind,
      addColorStop(o, c) {
        if (!(Number.isFinite(o) && o >= 0 && o <= 1)) err(`addColorStop offset ${o}`);
        if (!isColor(c)) err(`addColorStop 색 ${c}`);
      },
    };
  };
  const methods = {
    createLinearGradient: (...a) => gradient('linear', a),
    createRadialGradient: (...a) => { if (a[2] < 0 || a[5] < 0) err('radial 음수 반지름'); return gradient('radial', a); },
    createConicGradient: (...a) => gradient('conic', a),
    createPattern: () => ({ __pattern: true, setTransform() {} }),
    save: () => { rec.depth++; },
    restore: () => { if (rec.depth <= 0) err('restore 가 save 보다 많음'); else rec.depth--; },
    measureText: () => ({ width: 10 }),
    getLineDash: () => [],
  };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (typeof k === 'symbol') return undefined;
      if (k === 'canvas') return canvas;
      if (k === '__rec') return rec;
      if (k in state) return state[k];
      const fn = methods[k];
      return (...a) => {
        rec.ops++;
        if (NUMERIC.has(k)) for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) { err(`${k}(${a.map(String).join(',')}) 에 NaN/무한대`); break; }
        return fn ? fn(...a) : undefined;
      };
    },
    set(_, k, v) {
      if (k === 'globalAlpha' && !(Number.isFinite(v) && v >= 0 && v <= 1)) err(`globalAlpha = ${v}`);
      if ((k === 'fillStyle' || k === 'strokeStyle') && !(isColor(v) || (v && (v.__gradient || v.__pattern)))) err(`${k} = ${v}`);
      if (k === 'lineWidth' && !(Number.isFinite(v) && v > 0)) err(`lineWidth = ${v}`);
      state[k] = v;
      return true;
    },
  });
  return ctx;
}

// 가짜 미디어: 'a.png' 만 준비됨
const FAKE_IMG = { naturalWidth: 640, naturalHeight: 480, width: 640, height: 480 };
const fakeMedia = (name) => (name === 'a.png' ? FAKE_IMG : null);

// 데모 상태 + 미디어 장면 하나 (bySurface 경로까지)
function demoState() {
  const s = defaultState();
  s.playback.startedAt = T0;
  s.scenes.push({
    id: 'c_media1', name: '이미지', effect: 'media', duration: 8, palette: 'white',
    params: { file: '없는파일.png', fit: 'contain', bySurface: { [s.surfaces[0].id]: 'a.png', [s.surfaces[4].id]: 'a.png' } },
  });
  return normalizeState(s);
}

/* ═════════════════════ A) 순수 경로 ═════════════════════ */
function partA() {
  const libs = { effectMap: EFFECT_MAP, withDefaults, getPalette };
  const st = demoState();
  assert.deepEqual(normalizeState(structuredClone(st)), st, 'normalizeState 는 멱등');
  assert.equal(st.surfaces.length, 15);
  for (const sc of st.scenes) assert.ok(EFFECT_MAP[sc.effect], `장면 효과 ${sc.effect} 가 EFFECT_MAP 에 없음`);

  const W = 1920, H = 1080;
  const L = computeLayout(st, W, H);
  assert.equal(L.n, 15);
  assert.equal(L.boxCount, 5);
  assert.ok(L.list.every((ls) => ls.valid), '데모 면은 모두 그릴 수 있어야 함');
  // 박스 순위: 박스마다 하나, 0..4 모두
  const rankOf = new Map();
  for (const ls of L.list) {
    if (rankOf.has(ls.box)) assert.equal(rankOf.get(ls.box), ls.boxIndex, `박스 ${ls.box} 의 면들 boxIndex 가 다름`);
    rankOf.set(ls.box, ls.boxIndex);
  }
  assert.deepEqual([...rankOf.values()].sort(), [0, 1, 2, 3, 4]);
  // 바닥 상자가 먼저: 순위 0 박스의 면 중심 y 최대값이 순위 4 박스보다 아래(크다)
  const lowY = (b) => Math.max(...L.list.filter((x) => x.box === b).map((x) => x.center[1]));
  const byRank = [...rankOf.entries()].sort((a, b) => a[1] - b[1]).map(([b]) => b);
  assert.ok(lowY(byRank[0]) >= lowY(byRank[4]), '박스 순위: 바닥 상자 먼저');
  // uvToOut: 꼭짓점이 정확히 맞아야
  for (const ls of L.list) {
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => {
      const p = ls.uvToOut(u, v);
      assert.ok(Math.hypot(p[0] - ls.corners[k][0], p[1] - ls.corners[k][1]) < 1e-9, `${ls.s.name} uvToOut(${u},${v})`);
    });
  }

  const n = st.scenes.length;
  const total = st.scenes.reduce((a, s) => a + sceneDuration(s), 0);
  // 표본 시각: 0.5초 간격 + 장면 경계 바로 앞/뒤
  const times = new Set();
  for (let s = 0; s < 2 * total; s += 0.5) times.add(+s.toFixed(3));
  let acc = 0;
  for (let k = 0; k < 2 * n; k++) {
    times.add(+(acc + 0.001).toFixed(4));
    acc += sceneDuration(st.scenes[k % n]);
    times.add(+(acc - 0.001).toFixed(4));
  }
  const sorted = [...times].filter((s) => s >= 0 && s < 2 * total).sort((a, b) => a - b);

  const errors = [];
  let where = '';
  const visits = [];
  const perEffect = Object.fromEntries(EFFECTS.map((e) => [e.id, 0]));
  let draws = 0, drawImage = 0;
  for (const s of sorted) {
    const cs = currentScene(st, T0 + s * 1000);
    assert.ok(cs && cs.scene, `t=${s}: 장면 없음`);
    assert.ok(cs.t >= 0 && cs.t <= sceneDuration(cs.scene) + 1e-9, `t=${s}: 장면 안 시각 ${cs.t}`);
    if (visits[visits.length - 1] !== cs.index) visits.push(cs.index);
    const d = describeScene(cs.scene, cs.t, { libs, onError: (k, e) => { throw e; } });
    assert.ok(d, `t=${s}: describeScene null (${cs.scene.effect})`);
    // 같은 장면이면 rand 가 늘 같은 값
    assert.equal(d.rand(42), describeScene(cs.scene, 0, { libs }).rand(42), 'rand 결정성');

    if (d.mode === 'surface') {
      for (const ls of L.list) {
        const [w, h] = surfaceCanvasSize(ls.px, 1, 1024);
        const canvas = { width: w, height: h };
        where = `t=${s} ${cs.scene.effect} ${ls.s.name} ${w}x${h}`;
        const ctx = mockCtx(canvas, errors, () => where);
        const f = surfaceInfo(ctx, w, h, d, ls, L, (nm) => { const m = fakeMedia(nm); return m; });
        for (const k of SURFACE_KEYS) assert.ok(k in f && f[k] !== undefined, `f.${k} 없음 (${where})`);
        assert.equal(f.palette, getPalette(cs.scene.palette).colors);
        ctx.save();
        d.eff.draw(f);
        ctx.restore();
        if (ctx.__rec.depth !== 0) errors.push(`${where}: save/restore 짝 안 맞음`);
        draws++;
      }
    } else {
      const canvas = { width: W, height: H };
      where = `t=${s} ${cs.scene.effect} (전체)`;
      const ctx = mockCtx(canvas, errors, () => where);
      ctx.save();
      assert.ok(surfacesPath(ctx, W, H, L), '합집합 경로가 비었음');
      ctx.clip();
      const f = globalInfo(ctx, W, H, d, L, fakeMedia);
      for (const k of GLOBAL_KEYS) assert.ok(k in f && f[k] !== undefined, `f.${k} 없음 (${where})`);
      assert.deepEqual(f.toPx([0.5, 0.25]), [960, 270]);
      ctx.save();
      d.eff.draw(f);
      ctx.restore();
      ctx.restore();
      if (ctx.__rec.depth !== 0) errors.push(`${where}: save/restore 짝 안 맞음`);
      draws++;
    }
    perEffect[d.eff.id]++;
  }
  // media 장면: 면 0·4 에만 그림이 있어야 (나머지는 '없는파일' → 아무것도 안 그림)
  {
    const sc = st.scenes.find((x) => x.effect === 'media');
    const d = describeScene(sc, 2, { libs });
    for (const ls of L.list) {
      const [w, h] = surfaceCanvasSize(ls.px, 1, 1024);
      let drew = false;
      const ctx = new Proxy({}, { get: (_, k) => (k === 'drawImage' ? () => { drew = true; drawImage++; } : (k === 'canvas' ? { width: w, height: h } : () => undefined)), set: () => true });
      d.eff.draw(surfaceInfo(ctx, w, h, d, ls, L, fakeMedia));
      assert.equal(drew, ls.idx === 0 || ls.idx === 4, `media: ${ls.s.name} 그림 여부`);
    }
  }

  // 재생 순서: 0,1,…,n-1 을 두 번
  const expect = [...Array(2 * n)].map((_, k) => k % n);
  assert.deepEqual(visits, expect, `재생 순서 ${visits}`);
  for (const sc of st.scenes) assert.ok(perEffect[sc.effect] > 0, `${sc.effect} 가 한 번도 안 그려짐`);
  assert.deepEqual(errors, [], '그리기 오류:\n  ' + errors.join('\n  '));
  return { samples: sorted.length, draws, drawImage, total };
}

/* ═════════════════════ B) 가짜 DOM 위의 실제 Renderer ═════════════════════ */
class FakeEl {
  constructor(tag, errors) {
    this.tagName = String(tag).toUpperCase();
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.parentNode = null;
    this.className = '';
    this.width = 300; this.height = 150;
    this.clientWidth = 0; this.clientHeight = 0;
    this._errors = errors;
    this._ctx = null;
  }
  getContext() {
    if (!this._ctx) this._ctx = mockCtx(this, this._errors, () => `${this.className || 'canvas'}#${this.dataset.id || ''} ${FakeEl.where}`);
    return this._ctx;
  }
  append(...els) { for (const e of els) this._insert(e, null); }
  appendChild(e) { this._insert(e, null); return e; }
  insertBefore(e, ref) { this._insert(e, ref); return e; }
  _insert(e, ref) {
    if (e.parentNode) e.remove();
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(e); else this.children.splice(i, 0, e);
    e.parentNode = this;
  }
  remove() {
    const p = this.parentNode;
    if (!p) return;
    p.children.splice(p.children.indexOf(this), 1);
    this.parentNode = null;
  }
  get firstChild() { return this.children[0] || null; }
  get nextSibling() {
    const p = this.parentNode;
    return p ? p.children[p.children.indexOf(this) + 1] || null : null;
  }
}
FakeEl.where = '';

const GLOBALS = ['document', 'window', 'devicePixelRatio', 'getComputedStyle', 'addEventListener', 'removeEventListener', 'requestAnimationFrame', 'cancelAnimationFrame'];

async function partB() {
  const errors = [];
  const saved = Object.fromEntries(GLOBALS.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const consoleErr = console.error;
  const logged = [];
  const drawCount = {};
  const realDraw = new Map();
  try {
    globalThis.document = { createElement: (t) => new FakeEl(t, errors) };
    globalThis.window = globalThis;
    globalThis.devicePixelRatio = 2;
    globalThis.getComputedStyle = (el) => ({ position: el.style.position || 'static' });
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.requestAnimationFrame = () => 0;
    globalThis.cancelAnimationFrame = () => {};
    console.error = (...a) => { logged.push(a.map((x) => (x && x.stack) || String(x)).join(' ')); };

    // 그리기 호출 수 세기 (렌더러가 동적으로 불러온 모듈도 같은 객체)
    for (const e of EFFECTS) {
      realDraw.set(e, e.draw);
      drawCount[e.id] = 0;
      e.draw = function (f) { drawCount[e.id]++; return realDraw.get(e).call(this, f); };
    }

    // 가짜 store: 렌더러가 쓰는 것만 (get · onMedia)
    let state = demoState();
    const store = {
      get: () => state,
      subscribe: () => () => {},
      onMedia: () => () => {},
      media: [],
    };
    const set = (fn) => { const d = structuredClone(state); fn(d); const nx = normalizeState(d); nx.rev = state.rev + 1; state = nx; };

    const container = new FakeEl('div', errors);
    container.clientWidth = 960; container.clientHeight = 540; // 실제 px 960×540, dpr 2
    const r = new Renderer(container, store, { role: 'output' });
    r.mediaFn = fakeMedia; // 가짜 DOM 에는 Image/video 가 없으므로 미디어 캐시 대신 가짜 그림
    await Renderer.ready;
    // 렌더러가 동적으로 불러온 효과 = 정적으로 불러온 것
    assert.equal(describeScene(state.scenes[0], 0).eff, EFFECT_MAP[state.scenes[0].effect], '렌더러 LIBS 가 효과 모듈과 다름');

    const n = state.scenes.length;
    const total = state.scenes.reduce((a, s) => a + sceneDuration(s), 0);
    const FPS = 10;
    const frames = Math.ceil(2 * total * FPS);
    const op = (el) => Number(el.style.opacity);
    let fadesSeen = 0, mixedFades = 0, maxPrev = 0, prevSince = 0;
    const checks = { testFaces: false, testWhite: false, testFull: false, testGrid: false, black: false, bright: false, hidden: false, removed: false, resized: false };

    // 시나리오: 두 번째 바퀴에 공연 조작을 섞는다 (시각 s 는 초)
    const at = (s0) => (s) => Math.abs(s - s0) < 1e-6;
    const L2 = total; // 두 번째 바퀴 시작
    const script = [
      [at(L2 + 3.0), () => set((d) => { d.global.test = 'faces'; })],
      [at(L2 + 3.5), () => set((d) => { d.global.test = 'white'; })],
      [at(L2 + 4.0), () => set((d) => { d.global.test = 'full'; })],
      [at(L2 + 4.5), () => set((d) => { d.global.test = 'grid'; })],
      [at(L2 + 5.0), () => set((d) => { d.global.test = 'off'; })],
      [at(L2 + 12.0), () => set((d) => { d.global.blackout = true; })],
      [at(L2 + 13.5), () => set((d) => { d.global.blackout = false; })],
      [at(L2 + 20.0), () => set((d) => { d.global.brightness = 0.5; })],
      // 조작 화면이 하는 "기준점 다시 잡기" (장면 순서 바꾸기 + reanchor, 1ms 어긋남) → 크로스페이드가 생기면 안 됨
      [at(L2 + 25.0), () => set((d) => {
        const now = T0 + (L2 + 25) * 1000;
        const cur = currentScene(d, now);
        const last = d.scenes.length - 1;
        [d.scenes[last], d.scenes[last - 1]] = [d.scenes[last - 1], d.scenes[last]]; // 지금 장면 아닌 두 개 맞바꿈
        jumpTo(d, d.scenes.findIndex((x) => x.id === cur.scene.id), now + 1 - cur.t * 1000);
        [d.scenes[last], d.scenes[last - 1]] = [d.scenes[last - 1], d.scenes[last]]; // 경계 수가 그대로이도록 되돌림
      })],
      // 재생 → 고정 → 재생 (같은 시점 유지, 1ms 어긋남) — 장면 3(32~44초) 안이라 경계는 그대로
      [at(L2 + 35.0), () => set((d) => {
        const now = T0 + (L2 + 35) * 1000;
        const cur = currentScene(d, now);
        d.playback.mode = 'hold';
        jumpTo(d, cur.index, now + 1 - cur.t * 1000);
      })],
      [at(L2 + 36.5), () => set((d) => {
        const now = T0 + (L2 + 36.5) * 1000;
        const cur = currentScene(d, now);
        d.playback.mode = 'loop';
        jumpTo(d, cur.index, now - 1 - cur.t * 1000);
      })],
      [at(L2 + 30.0), () => set((d) => { d.global.brightness = 1; })],
      // 찌그러진(꼬인) 면 → 캔버스 숨김, 꺼진 면 → 캔버스 제거, 그다음 원래대로
      [at(L2 + 40.0), () => set((d) => { const c = d.surfaces[2].corners; [c[1], c[2]] = [c[2], c[1]]; d.surfaces[3].enabled = false; })],
      [at(L2 + 44.0), () => set((d) => { const c = d.surfaces[2].corners; [c[1], c[2]] = [c[2], c[1]]; d.surfaces[3].enabled = true; })],
      [at(L2 + 50.0), () => set((d) => { d.playback.fade = 0; })],
      [at(L2 + 50.0), () => { container.clientWidth = 1280; container.clientHeight = 720; r.sizeDirty = true; checks.resized = true; }],
    ];

    for (let k = 0; k <= frames; k++) {
      const s = +(k / FPS).toFixed(4);
      for (const [when, fn] of script) if (when(s)) fn();
      const now = T0 + s * 1000;
      FakeEl.where = `t=${s} ${currentScene(state, now)?.scene.effect}`;
      r._frame(now, 1 / FPS);

      // 각 캔버스 save/restore 짝
      for (const c of [r.gCanvas, ...r.surfEl.children]) {
        const ctx = c._ctx;
        if (ctx && ctx.__rec.depth !== 0) errors.push(`${FakeEl.where}: ${c.className} save/restore 짝 안 맞음 (${ctx.__rec.depth})`);
      }
      // 덮개·레이어 불투명도 범위
      const dim = op(r.dimEl);
      assert.ok(dim >= 0 && dim <= 1, `dim opacity ${dim}`);
      for (const el of [r.surfEl, r.gCanvas]) if (el.style.opacity !== undefined) assert.ok(op(el) >= 0 && op(el) <= 1, `layer opacity ${el.style.opacity}`);
      // 면 캔버스 수 = 켜진 면 수, 보이는 것은 유한한 matrix3d
      const enabled = state.surfaces.filter((x) => x.enabled).length;
      assert.equal(r.surfEl.children.length, enabled, `${FakeEl.where}: 면 캔버스 수`);
      for (const c of r.surfEl.children) {
        if (c.style.display === 'block') {
          const m = /^matrix3d\((.*)\)$/.exec(c.style.transform || '');
          assert.ok(m && m[1].split(',').map(Number).every(Number.isFinite), `${FakeEl.where}: transform ${c.style.transform}`);
          assert.ok(c.width >= 8 && c.height >= 8 && Math.max(c.width, c.height) <= 1024, `캔버스 크기 ${c.width}x${c.height}`);
        }
      }
      // 크로스페이드 관찰
      if (r.prev) {
        if (r.prev.since !== prevSince) { prevSince = r.prev.since; fadesSeen++; }
        maxPrev = Math.max(maxPrev, (now - r.prev.since) / 1000);
        const so = op(r.surfEl), go = op(r.gCanvas);
        if (so > 0.02 && so < 0.98 && go > 0.02) mixedFades++; // 면↔전체 모드가 함께 보이는 순간
      }
      // 시나리오 확인
      const g = state.global;
      if (g.test === 'faces' && r.surfEl.style.opacity === '1') checks.testFaces = true;
      if (g.test === 'white' && r.surfEl.style.opacity === '1') checks.testWhite = true;
      if (g.test === 'full' && r.surfEl.style.opacity === '0' && r.gCanvas.style.opacity === '1') checks.testFull = true;
      if (g.test === 'grid' && r.gTestKey.startsWith('grid|')) checks.testGrid = true;
      if (g.blackout && s >= L2 + 12.6 && dim === 1) checks.black = true;
      if (g.brightness === 0.5 && Math.abs(dim - 0.5) < 1e-9) checks.bright = true;
      if (s > L2 + 40 && s < L2 + 44) {
        const c2 = r.entries.get(state.surfaces[2].id);
        if (c2 && c2.canvas.style.display === 'none') checks.hidden = true;
        if (!r.entries.has(state.surfaces[3].id)) checks.removed = true;
      }
    }

    assert.deepEqual(logged, [], '렌더러가 오류를 기록함:\n  ' + logged.join('\n  '));
    assert.deepEqual(errors, [], '그리기 오류:\n  ' + errors.join('\n  '));
    for (const [k, v] of Object.entries(checks)) assert.ok(v, `시나리오 확인 실패: ${k}`);
    for (const sc of state.scenes) assert.ok(drawCount[sc.effect] > 0, `${sc.effect} 가 렌더러에서 한 번도 안 그려짐`);
    // 크로스페이드 횟수가 정확해야 함 (쓸데없는 페이드 없음):
    // 처음 켜질 때 1 + 테스트 패턴에서 돌아올 때 1 + 전환 0초로 바꾸기(L2+50) 전의 장면 경계 수
    let boundaries = 0, tAcc = 0;
    for (let k = 0; tAcc < L2 + 50; k++) {
      tAcc += sceneDuration(state.scenes[k % n]);
      if (tAcc < L2 + 50) boundaries++;
    }
    assert.equal(fadesSeen, boundaries + 2, `크로스페이드 ${fadesSeen}회 (예상 ${boundaries + 2})`);
    assert.ok(maxPrev <= 1.2 + 0.11, `크로스페이드가 너무 김 (${maxPrev.toFixed(2)}초)`);
    assert.ok(mixedFades > 0, '면 효과 ↔ 전체 효과 전환 때 두 레이어가 함께 보이는 순간이 없음');
    r.destroy();
    return { frames, fadesSeen, drawCount };
  } finally {
    console.error = consoleErr;
    for (const e of EFFECTS) if (realDraw.has(e)) e.draw = realDraw.get(e);
    for (const k of GLOBALS) {
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
      else delete globalThis[k];
    }
  }
}

export default async function run() {
  const a = partA();
  console.log(`smoke A: 두 바퀴(${(2 * a.total).toFixed(0)}초) 표본 ${a.samples}개, draw ${a.draws}회 — 오류 없음`);
  const b = await partB();
  const counts = Object.entries(b.drawCount).map(([k, v]) => `${k} ${v}`).join(', ');
  console.log(`smoke B: Renderer ${b.frames}프레임, 크로스페이드 ${b.fadesSeen}회 — 오류 없음 (draw: ${counts})`);
}

// 단독 실행
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  run().then(
    () => console.log('smoke: 통과'),
    (err) => {
      console.error('smoke: 실패\n' + (err && err.stack ? err.stack : err));
      process.exitCode = 1;
    },
  );
}
