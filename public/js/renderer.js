// renderer.js — 상태를 받아 면(surface)마다 캔버스를 원근 변형(matrix3d)해 그린다.
// 레이어(아래→위): canvas.global(전역 효과) · div.surfaces(면 캔버스들) · div.dim(밝기/블랙아웃) · (editor svg)
// 어떤 효과가 오류를 내도 루프는 절대 멈추지 않는다.

import { currentScene, sceneDuration } from './playback.js';
import { matrix3dFor, solveHomography, applyH, quadArea, surfaceFrame, surfaceValid } from './homography.js';
import { mediaCache } from './media.js';
import { FACE_LABELS } from './state.js';

// ── 효과/팔레트 모듈은 동적으로 불러온다: 효과 파일 하나가 깨져도 출력 화면(테스트 패턴·편집)은 살아 있게.
// LIBS 는 불러오기 전엔 안전한 대체값. describeScene() 이 기본으로 이걸 쓴다.
const LIBS = {
  effectMap: {},
  withDefaults: (effect, params) => {
    const out = {};
    for (const p of (effect && effect.params) || []) out[p.key] = p.default;
    return Object.assign(out, params || {});
  },
  getPalette: () => ({ id: 'white', name: '흰빛', colors: ['#ffffff'] }),
};
let libsLoaded = false;
const libsReady = Promise.allSettled([
  import('./effects/index.js').then((m) => {
    LIBS.effectMap = m.EFFECT_MAP || {};
    if (typeof m.withDefaults === 'function') LIBS.withDefaults = m.withDefaults;
  }),
  import('./palettes.js').then((m) => {
    if (typeof m.getPalette === 'function') LIBS.getPalette = m.getPalette;
  }),
]).then((rs) => {
  for (const r of rs) if (r.status === 'rejected') console.error('[mapping] 효과/팔레트 모듈을 불러오지 못했습니다', r.reason);
  libsLoaded = true;
});

const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
const UNIT_SQ = [[0, 0], [1, 0], [1, 1], [0, 1]];
const MIN_SIDE = 96;
// 같은 장면인데 회차 시작 시각이 이만큼(ms) 안에서만 달라졌으면 같은 회차로 본다
// (장면 순서·길이 변경, 재생↔고정 전환 때 기준점을 다시 잡으면서 생기는 1ms 안팎의 차이 → 쓸데없는 크로스페이드 방지)
const SAME_RUN_MS = 100;
// 동시에 물러나는(페이드 아웃 중인) 장면은 최대 이만큼 — 넘치면 가장 옅은 것부터 버림
const MAX_FADING = 3;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ── 결정적 난수: rand(k) — 같은 장면이면 모든 면·모든 프레임에서 같은 값 (면마다 다르게 하려면 k 에 f.i 등을 섞을 것)
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mix32(a) {
  a |= 0;
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return (a ^ (a >>> 16)) >>> 0;
}
function makeRand(seed) {
  return (k) => {
    let kk;
    if (typeof k === 'number' && Number.isFinite(k)) kk = Number.isInteger(k) ? k | 0 : Math.floor(k * 1000003) | 0;
    else kk = hashStr(String(k));
    return mix32(seed ^ mix32(kk + 0x9e3779b9)) / 4294967296;
  };
}

function resetCtx(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.setLineDash([]);
  ctx.imageSmoothingEnabled = true;
}

// 캔버스 px 다각형 테두리. 캔버스가 이 모양으로 잘리므로 선의 안쪽 절반만 보인다 → 굵기 두 배로 그림.
function strokeShape(ctx, pts, bw) {
  ctx.lineWidth = bw * 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.stroke();
}

function makeCanvas(cls) {
  const c = document.createElement('canvas');
  if (cls) c.className = cls;
  return c;
}

// ───────────────────────── 순수 도우미 (DOM 없음 — test/smoke.mjs 가 Node 에서 그대로 씀) ─────────────────────────

// 켜진 면들의 배치: px 좌표, 그릴 수 있는지(볼록·넓이), 단위 정사각형→면 호모그래피, 박스 순위, 전체 범위.
// cw, ch = 출력 공간(컨테이너) 크기 px.
export function computeLayout(st, cw, ch) {
  const list = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  st.surfaces.forEach((s, idx) => {
    if (!s.enabled) return;
    // poly = 실제 면 모양(꼭짓점 3~16개), corners = 효과를 그리는 사각 틀 (사각형이면 poly 그대로)
    const poly = s.corners;
    const corners = surfaceFrame(poly);
    const px = corners.map(([x, y]) => [x * cw, y * ch]);
    const polyPx = poly.map(([x, y]) => [x * cw, y * ch]);
    const valid = cw > 0 && ch > 0 && surfaceValid(polyPx) && Math.abs(quadArea(px)) > 4;
    const H = solveHomography(UNIT_SQ, corners);
    const center = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
    // 틀 안에서의 모양 (0..1) — 사각형이 아니면 이 모양으로 캔버스를 잘라 낸다
    let shape = null;
    if (poly.length !== 4) {
      const fw = corners[1][0] - corners[0][0], fh = corners[3][1] - corners[0][1];
      shape = poly.map(([x, y]) => [fw > 1e-9 ? (x - corners[0][0]) / fw : 0.5, fh > 1e-9 ? (y - corners[0][1]) / fh : 0.5]);
    }
    for (const [x, y] of poly) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    list.push({
      s, idx, i: list.length, id: s.id, corners, px, poly, shape, valid, center,
      box: s.box, face: s.face, boxIndex: 0,
      uvToOut: H ? (u, v) => applyH(H, [u, v]) : () => [center[0], center[1]],
      entry: null,
    });
  });

  // 박스 순위: 박스에서 화면상 가장 낮은 면 중심 y 내림차순, 같으면 x 오름차순 (바닥 상자 먼저)
  const boxes = new Map();
  for (const ls of list) {
    let b = boxes.get(ls.box);
    if (!b) { b = { box: ls.box, maxY: -Infinity, sx: 0, n: 0 }; boxes.set(ls.box, b); }
    b.maxY = Math.max(b.maxY, ls.center[1]);
    b.sx += ls.center[0]; b.n++;
  }
  const order = [...boxes.values()].sort((a, b) => (b.maxY - a.maxY) || (a.sx / a.n - b.sx / b.n) || (a.box - b.box));
  const rank = new Map(order.map((b, i) => [b.box, i]));
  for (const ls of list) ls.boxIndex = rank.get(ls.box);

  // 같은 박스 번호의 면들을 "펼친 한 화면"으로 보는 띠 정보 (media 의 '박스별로 펼치기'가 씀).
  // 면 중심이 가로로 더 퍼져 있으면 왼→오른쪽으로, 아니면 위→아래로 이어 붙인다.
  // 길이는 출력 px 기준 변 길이(위·아래 변 평균 = 가로, 왼·오른 변 평균 = 세로).
  const elen = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const groups = new Map();
  for (const ls of list) { const g = groups.get(ls.box) || []; g.push(ls); groups.set(ls.box, g); }
  for (const g of groups.values()) {
    const cxs = g.map((ls) => ls.center[0] * cw), cys = g.map((ls) => ls.center[1] * ch);
    const dir = Math.max(...cxs) - Math.min(...cxs) >= Math.max(...cys) - Math.min(...cys) ? 'h' : 'v';
    g.sort((a, b) => (dir === 'h' ? a.center[0] - b.center[0] : a.center[1] - b.center[1]));
    // 프로젝터에 비친 크기(px). 비스듬한 면은 실제보다 좁게 비치므로, 실제 크기(cm)가 있으면 그걸 쓴다.
    const proj = g.map((ls) => {
      const p = ls.px;
      return [(elen(p[0], p[1]) + elen(p[3], p[2])) / 2, (elen(p[0], p[3]) + elen(p[1], p[2])) / 2];
    });
    const phys = g.map((ls) => {
      const z = ls.s.size;
      return z && z.w > 0 && z.h > 0 ? [z.w, z.h] : null;
    });
    let dims = proj;
    const known = phys.map((v, k) => (v ? k : -1)).filter((k) => k >= 0);
    if (known.length) {
      // 크기를 모르는 면은 아는 면들의 cm/px 비율로 환산
      const r = known.reduce((a, k) => a + (phys[k][0] / Math.max(1e-6, proj[k][0]) + phys[k][1] / Math.max(1e-6, proj[k][1])) / 2, 0) / known.length;
      dims = g.map((_, k) => phys[k] || [proj[k][0] * r, proj[k][1] * r]);
    }
    const along = dims.map((d) => (dir === 'h' ? d[0] : d[1]));
    const across = dims.map((d) => (dir === 'h' ? d[1] : d[0]));
    const L = along.reduce((a, b) => a + b, 0);
    const A = across.reduce((a, b) => a + b, 0) / across.length;
    let off = 0;
    g.forEach((ls, k) => {
      ls.strip = { dir, off, len: along[k], W: dir === 'h' ? L : A, H: dir === 'h' ? A : L };
      off += along[k];
    });
  }

  return {
    list,
    n: list.length,
    boxCount: order.length,
    surfaces: list.map((ls) => ls.s),
    bounds: list.length ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 1, maxY: 1 },
  };
}

// 면 캔버스 해상도: 가로 ≈ 위·아래 변 평균, 세로 ≈ 왼·오른 변 평균 (장치 px), 최대 변이 [96, cap] 안에 들게
export function surfaceCanvasSize(px, dpr, cap) {
  const [p0, p1, p2, p3] = px;
  let w = ((dist(p0, p1) + dist(p3, p2)) / 2) * dpr;
  let h = ((dist(p0, p3) + dist(p1, p2)) / 2) * dpr;
  const m = Math.max(w, h, 1);
  const k = m > cap ? cap / m : m < MIN_SIDE ? MIN_SIDE / m : 1;
  return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))];
}

// 장면 → 그리기 정보 d (효과·파라미터·팔레트·난수). 모르는 효과면 null.
// libs 를 주면 그걸 쓰고(테스트), 아니면 동적으로 불러온 효과/팔레트. cache = { params: WeakMap, rand: Map }.
export function describeScene(scene, t, { libs = LIBS, cache = null, onError = null } = {}) {
  if (!scene) return null;
  const eff = libs.effectMap[scene.effect];
  if (!eff || typeof eff.draw !== 'function') {
    if (onError) onError('effect:' + scene.effect, new Error(`알 수 없는 효과 "${scene.effect}"`));
    return null;
  }
  let params = cache ? cache.params.get(scene) : null;
  if (!params) {
    try { params = libs.withDefaults(eff, scene.params || {}); } catch (err) {
      if (onError) onError('params:' + eff.id, err);
      params = { ...(scene.params || {}) };
    }
    if (cache) cache.params.set(scene, params);
  }
  let palette = ['#ffffff'];
  try {
    const pal = libs.getPalette(scene.palette);
    if (pal && Array.isArray(pal.colors) && pal.colors.length) palette = pal.colors;
  } catch (err) { if (onError) onError('palette', err); }
  let rand = cache ? cache.rand.get(scene.id) : null;
  if (!rand) {
    rand = makeRand(hashStr(String(scene.id)));
    if (cache) {
      if (cache.rand.size > 200) cache.rand.clear();
      cache.rand.set(scene.id, rand);
    }
  }
  // 효과가 파라미터에 따라 모드를 바꿀 수 있다 (예: 이미지·영상의 "박스 전체에 펼치기" → 출력 공간에 정확히 그리기)
  let mode = eff.mode === 'global' ? 'global' : 'surface';
  if (typeof eff.modeFor === 'function') {
    try { mode = eff.modeFor(params) === 'global' ? 'global' : 'surface'; } catch (err) { if (onError) onError('mode:' + eff.id, err); }
  }
  return {
    scene, eff, mode,
    t: Number.isFinite(t) ? Math.max(0, t) : 0, dur: sceneDuration(scene), params, palette, rand,
  };
}

// 장면이 쓰는 미디어 파일 이름들 (type:'media' 파라미터 + 면별 지정 bySurface)
export function sceneMediaNames(scene, effectMap = LIBS.effectMap) {
  const out = new Set();
  const p = scene && scene.params && typeof scene.params === 'object' ? scene.params : null;
  if (!p) return out;
  const eff = effectMap[scene.effect];
  for (const d of (eff && eff.params) || []) {
    if (d && d.type === 'media' && typeof p[d.key] === 'string' && p[d.key]) out.add(p[d.key]);
  }
  if (p.bySurface && typeof p.bySurface === 'object') {
    for (const v of Object.values(p.bySurface)) if (typeof v === 'string' && v) out.add(v);
  }
  return out;
}

// 효과에 넘기는 f — 면 모드 (SPEC "Effect draw info f")
export function surfaceInfo(ctx, w, h, d, ls, L, media) {
  return {
    ctx, w, h, t: d.t, dur: d.dur, params: d.params, palette: d.palette, rand: d.rand, media,
    bounds: L.bounds,
    surface: ls.s, i: ls.i, n: L.n,
    box: ls.box, boxIndex: ls.boxIndex, boxCount: L.boxCount,
    face: ls.face, center: ls.center, corners: ls.corners, uvToOut: ls.uvToOut,
    strip: ls.strip,
    // 삼각형·다각형 면이면 캔버스 px 로 된 모양 (테두리를 따라 그리는 효과용), 사각형이면 null
    shape: ls.shape ? ls.shape.map(([u, v]) => [u * w, v * h]) : null,
  };
}

// 효과에 넘기는 f — 전체 모드
export function globalInfo(ctx, w, h, d, L, media) {
  return {
    ctx, w, h, t: d.t, dur: d.dur, params: d.params, palette: d.palette, rand: d.rand, media,
    bounds: L.bounds, surfaces: L.surfaces, n: L.n, boxCount: L.boxCount,
    toPx: ([x, y]) => [x * w, y * h],
  };
}

// 켜진 모든 면의 합집합 경로 (방향을 맞춰 nonzero 규칙에서 겹침이 지워지지 않게). 면이 하나라도 있으면 true.
export function surfacesPath(ctx, w, h, L) {
  ctx.beginPath();
  let any = false;
  for (const ls of L.list) {
    const pts = ls.poly.map(([x, y]) => [x * w, y * h]);
    const a = quadArea(pts);
    if (Math.abs(a) < 1) continue;
    if (a < 0) pts.reverse();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    any = true;
  }
  return any;
}

export class Renderer {
  constructor(container, store, { role = 'output' } = {}) {
    this.container = container;
    this.store = store;
    this.role = role === 'preview' ? 'preview' : 'output';
    this.preview = this.role === 'preview';
    this.cap = this.preview ? 384 : 1024;               // 면 캔버스 최대 변(px)
    this.minInterval = this.preview ? 1000 / 30 - 3 : 1000 / 60 - 3; // 프리뷰 30fps, 출력 60fps

    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.style.backgroundColor = '#000';

    // 전역 캔버스
    this.gCanvas = makeCanvas('global');
    Object.assign(this.gCanvas.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '1', display: 'block', pointerEvents: 'none',
    });
    this.gCtx = this.gCanvas.getContext('2d');
    this.gBlank = false;
    this.gTestKey = '';
    this.testOn = false;

    // 면 캔버스 묶음
    this.surfEl = document.createElement('div');
    this.surfEl.className = 'surfaces';
    Object.assign(this.surfEl.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '2', overflow: 'hidden', pointerEvents: 'none',
    });

    // 밝기·블랙아웃 덮개
    this.dimEl = document.createElement('div');
    this.dimEl.className = 'dim';
    Object.assign(this.dimEl.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '3', background: '#000', opacity: '0', pointerEvents: 'none',
    });

    container.append(this.gCanvas, this.surfEl, this.dimEl);

    this.entries = new Map(); // surface id → { canvas, ctx, w, h, tf, shown, scratch }
    this.layout = null;
    this.layoutState = null;
    this.sizeDirty = true;
    this.cw = 0; this.ch = 0; this.dpr = 0;

    // 지금 장면(cur)과 물러나는 장면들(fading). 각 물러나는 장면은 전환이 시작될 때 보이던 가중치 w0 에서
    // 0 으로 줄고, 지금 장면 가중치 = 1 − (물러나는 것들의 합). 전환 도중 또 바뀌어도 어느 층도 툭 끊기지 않는다.
    this.cur = { key: 'init', scene: null, start: 0, loop: false };
    this.fading = [];
    this.prev = null; // 가장 최근에 물러나기 시작한 층 (테스트·디버그용)
    this.black = store.get().global.blackout ? 1 : 0;
    this.dimVal = -1;
    this.layerOp = { s: -1, g: -1 };
    this.errLogged = new Set();
    this.descCache = { params: new WeakMap(), rand: new Map() };
    this._onDescError = (key, err) => this._logOnce(key, err);
    this.media = mediaCache;                      // 미디어 캐시 (조작 화면은 출력 창이 열려 있으면 정지 화면용으로 바꿈)
    this.mediaFn = (name) => this.media.get(name);
    this.warmAt = 0;

    this.running = false;
    this.raf = 0;
    this.lastTick = 0;
    this._tick = this._tick.bind(this);

    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { this.sizeDirty = true; }) : null;
    if (this.ro) this.ro.observe(container);
    else addEventListener('resize', () => { this.sizeDirty = true; });

    this.unsubMedia = store.onMedia ? store.onMedia((list) => {
      const names = list.map((m) => m.name);
      mediaCache.prune(names);
      if (this.media && this.media !== mediaCache && this.media.prune) this.media.prune(names);
    }) : null;
  }

  static get ready() { return libsReady; }

  // 최대 fps 바꾸기 (조작 화면 미리보기: 출력 창이 열려 있으면 낮춤)
  setFps(fps) {
    const f = Math.max(1, Math.min(60, Number(fps) || 30));
    this.minInterval = 1000 / f - 3;
  }

  setMediaCache(cache) {
    if (cache && typeof cache.get === 'function') this.media = cache;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTick = 0;
    this.raf = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  destroy() {
    this.stop();
    if (this.ro) this.ro.disconnect();
    if (this.unsubMedia) this.unsubMedia();
    this.gCanvas.remove(); this.surfEl.remove(); this.dimEl.remove();
    this.entries.clear();
  }

  _tick(ts) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._tick); // 먼저 예약 → 아래에서 무슨 일이 나도 루프 유지
    if (this.lastTick && ts - this.lastTick < this.minInterval) return;
    const dt = this.lastTick ? Math.min(0.25, (ts - this.lastTick) / 1000) : 0;
    this.lastTick = ts;
    try {
      this._frame(Date.now(), dt);
    } catch (err) {
      this._logOnce('frame', err);
    }
  }

  _logOnce(key, err) {
    if (this.errLogged.has(key)) return;
    this.errLogged.add(key);
    console.error(`[mapping] 그리기 오류 (${key}) — 이 부분은 검게 표시합니다`, err);
  }

  // ───────────────────────── 배치 계산 ─────────────────────────
  _ensureLayout(st) {
    const dpr = window.devicePixelRatio || 1;
    if (this.sizeDirty || dpr !== this.dpr) {
      this.sizeDirty = false;
      const cw = this.container.clientWidth, ch = this.container.clientHeight;
      if (cw !== this.cw || ch !== this.ch || dpr !== this.dpr) {
        this.cw = cw; this.ch = ch; this.dpr = dpr;
        this._sizeGlobal();
        this.layoutState = null;
      }
    }
    if (st === this.layoutState && this.layout) return;
    this.layoutState = st;
    this.layout = computeLayout(st, this.cw, this.ch);
    this._syncCanvases();
  }

  _sizeGlobal() {
    let g = this.preview ? Math.min(this.dpr, 1) : this.dpr;
    const m = Math.max(this.cw, this.ch) * g;
    if (m > 4096) g *= 4096 / m;
    const w = Math.max(1, Math.round(this.cw * g)), h = Math.max(1, Math.round(this.ch * g));
    if (this.gCanvas.width !== w || this.gCanvas.height !== h) {
      this.gCanvas.width = w; this.gCanvas.height = h;
      this.gBlank = false;
      this.gTestKey = '';

    }
  }

  // 면 캔버스 추가/제거/크기/변형 맞추기
  _syncCanvases() {
    const keep = new Set();
    const dpr = this.dpr;
    for (const ls of this.layout.list) {
      keep.add(ls.id);
      let e = this.entries.get(ls.id);
      if (!e) {
        const canvas = makeCanvas('surface');
        Object.assign(canvas.style, {
          position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', display: 'none', willChange: 'transform',
        });
        canvas.dataset.id = ls.id;
        e = { canvas, ctx: canvas.getContext('2d'), w: 0, h: 0, tf: '', clip: '', shown: false, scratch: null, testKey: '' };
        this.entries.set(ls.id, e);
      }
      ls.entry = e;

      // 해상도: 가로 ≈ 위·아래 변 평균, 세로 ≈ 왼·오른 변 평균 (장치 px), 최대 변이 [96, cap] 안에 들게
      const [w, h] = surfaceCanvasSize(ls.px, dpr, this.cap);
      if (!e.w || Math.abs(w - e.w) / e.w > 0.08 || Math.abs(h - e.h) / e.h > 0.08) {
        e.canvas.width = w; e.canvas.height = h;
        e.w = w; e.h = h;
        e.canvas.style.width = w + 'px';
        e.canvas.style.height = h + 'px';
        e.tf = '';
        e.scratch = null;
        e.testKey = '';
      }
      const tf = ls.valid ? matrix3dFor(e.w, e.h, ls.px) : '';
      if (tf !== e.tf) { e.tf = tf; if (tf) e.canvas.style.transform = tf; }
      // 삼각형·다각형: 틀(사각 캔버스)을 면 모양으로 잘라 냄
      const clip = ls.shape ? `polygon(${ls.shape.map(([u, v]) => `${(u * 100).toFixed(3)}% ${(v * 100).toFixed(3)}%`).join(', ')})` : '';
      if (clip !== e.clip) { e.clip = clip; e.canvas.style.clipPath = clip || 'none'; }
      const show = !!tf;
      if (show !== e.shown) { e.shown = show; e.canvas.style.display = show ? 'block' : 'none'; }
    }
    // 사라진/꺼진 면 제거
    for (const [id, e] of this.entries) {
      if (!keep.has(id)) { e.canvas.remove(); this.entries.delete(id); }
    }
    // DOM 순서 = 배열 순서 (뒤에 있는 면이 위에 그려짐)
    let node = this.surfEl.firstChild;
    for (const ls of this.layout.list) {
      const c = ls.entry.canvas;
      if (node === c) { node = node.nextSibling; continue; }
      this.surfEl.insertBefore(c, node);
    }
  }

  // ───────────────────────── 한 프레임 ─────────────────────────
  _frame(now, dt) {
    const st = this.store.get();
    this._ensureLayout(st);
    const dark = this._updateDim(st, dt);

    if (!libsLoaded) { this._layers(0, 0); return; } // 효과 모듈 로드 전엔 검정

    // 매핑 모드(global.edit)에서는 따로 고른 테스트 패턴이 없으면 '매핑 격자'를 보여 준다
    const test = st.global.test && st.global.test !== 'off' ? st.global.test : (st.global.edit ? 'map' : 'off');
    if (test !== 'off') {
      this.cur = { key: 'test', scene: null, start: now, loop: false };
      this.fading = [];
      this.prev = null;
      this.testOn = true;
      if (!dark) this._drawTest(st, test);
      return;
    }
    if (this.testOn) { // 테스트 패턴에서 돌아옴 → 캐시 무효화
      this.testOn = false;
      this.gTestKey = '';
      for (const e of this.entries.values()) e.testKey = '';
    }

    // 장면 전환 감지 → 크로스페이드
    const cs = currentScene(st, now);
    let key = cs ? cs.scene.id + '@' + Math.round(cs.start) : 'none';
    if (cs && this.cur.scene && this.cur.scene.id === cs.scene.id && Math.abs(cs.start - this.cur.start) < SAME_RUN_MS) {
      key = this.cur.key;          // 기준점만 살짝 다시 잡힘 → 같은 회차
      this.cur.start = cs.start;
    }
    const fade = Math.max(0, Number(st.playback.fade) || 0);
    if (key !== this.cur.key) {
      // 지금 장면을 "지금 보이는 가중치 그대로" 물러나는 층으로 (검정 = 장면 없음/테스트 패턴에서 돌아옴도 층)
      const w0 = this._curWeight(now, fade); // (this.fading 을 새 배열로 바꾸므로 push 전에 따로 계산)
      this.fading.push({
        scene: this.cur.scene, start: this.cur.start, loop: this.cur.loop,
        w0, w: w0, since: now,
        // 전환 길이는 들어오는 장면 길이를 넘지 않게 (자동 진행 중일 때)
        cap: cs && Number.isFinite(cs.remaining) ? sceneDuration(cs.scene) : Infinity,
      });
      this.cur = { key, scene: cs ? cs.scene : null, start: cs ? cs.start : now, loop: false };
      if (cs) this._restartMedia(cs.scene);
    }
    if (cs) {
      this.cur.scene = cs.scene;   // 같은 장면의 최신 값(파라미터 수정 즉시 반영)
      this.cur.loop = Number.isFinite(cs.remaining); // 자동 진행 중이면 길이에서 끝남
    }
    const wCur = this._curWeight(now, fade); // 물러나는 층 가중치도 여기서 갱신·정리
    this.prev = this.fading.length ? this.fading[this.fading.length - 1] : null;
    this._warmMedia(st, cs, now);
    if (dark) return; // 완전히 어두우면 그리지 않음

    const items = [];
    for (const L of this.fading) {
      if (!L.scene || L.w <= 0.001) continue;
      const sc = st.scenes.find((x) => x.id === L.scene.id) || L.scene;
      const d = this._desc(sc, (now - L.start) / 1000);
      if (!d) continue;
      // 길이에서 끝난 장면은 끝 모습(어둠)에서 멈춘 채 사라진다 — 반복형 효과가 페이드 중 다음 회차로 다시 켜지지 않게
      if (d.eff.holdEnd && L.loop) d.t = Math.min(d.t, d.dur - 1e-3);
      items.push({ d, w: L.w });
    }
    if (cs) {
      const d = this._desc(cs.scene, cs.t);
      if (d) items.push({ d, w: wCur });
    }
    const surf = items.filter((x) => x.d.mode === 'surface' && x.w > 0.001);
    const glob = items.filter((x) => x.d.mode === 'global' && x.w > 0.001);
    const ws = surf.reduce((a, x) => a + x.w, 0);
    const wg = glob.reduce((a, x) => a + x.w, 0);

    // 면 레이어
    if (surf.length) {
      const L = this.layout;
      for (const ls of L.list) {
        if (!ls.entry.shown) continue;
        this._compose(ls.entry, surf, (ctx, w, h, d) => this._drawSurface(ctx, w, h, d, ls));
      }
    }
    // 전역 레이어
    if (glob.length) {
      this._compose(this._gTarget(), glob, (ctx, w, h, d) => this._drawGlobal(ctx, w, h, d));
      this.gBlank = false;
      this.gTestKey = '';
    } else {
      this._clearGlobal();
    }
    // 위(면) 불투명도 = 면 장면 가중치, 아래(전역)는 위에 가려지는 몫을 보정
    const os = surf.length ? ws : 0;
    const og = glob.length ? (ws >= 0.999 ? 0 : Math.min(1, wg / (1 - ws))) : 1;
    this._layers(os, og);
  }

  // 지금 장면 가중치 = 1 − 물러나는 층들의 합. 층 가중치를 갱신하고 다 사라진 층은 버린다.
  _curWeight(now, fade) {
    let sum = 0;
    const keep = [];
    for (const L of this.fading) {
      const F = Math.min(fade, L.cap) * 1000;
      L.w = F > 0 ? L.w0 * (1 - smooth((now - L.since) / F)) : 0;
      if (L.w > 0.001) { keep.push(L); sum += L.w; }
    }
    // 너무 많이 겹치면(전환 중 연타 등) 가장 옅은 층부터 버림
    while (keep.length > MAX_FADING) {
      let k = 0;
      for (let i = 1; i < keep.length; i++) if (keep[i].w < keep[k].w) k = i;
      sum -= keep[k].w;
      keep.splice(k, 1);
    }
    this.fading = keep;
    return clamp01(1 - sum);
  }

  // 한 대상(면 캔버스 또는 전역 캔버스)에 장면 여러 개를 가중 평균으로 섞어 그림:
  // 가장 무거운 것을 바닥에, 나머지는 보조 캔버스에 그려 w_k / (지금까지 합) 불투명도로 얹는다.
  _compose(target, list, draw) {
    const { ctx, w, h } = target;
    if (list.length === 1) { draw(ctx, w, h, list[0].d); return; }
    const order = [...list].sort((a, b) => b.w - a.w);
    draw(ctx, w, h, order[0].d);
    if (!target.scratch || target.scratch.width !== w || target.scratch.height !== h) {
      const c = makeCanvas();
      c.width = w; c.height = h;
      target.scratch = c;
      target.scratchCtx = c.getContext('2d');
    }
    let acc = order[0].w;
    for (let k = 1; k < order.length; k++) {
      draw(target.scratchCtx, w, h, order[k].d);
      acc += order[k].w;
      resetCtx(ctx);
      ctx.globalAlpha = acc > 0 ? clamp01(order[k].w / acc) : 0;
      ctx.drawImage(target.scratch, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  // 미디어 미리 준비: 재생 목록이 쓰는 파일은 해제하지 않고, 다음 장면이 3초 안에 시작하면 미리 불러 둔다
  _warmMedia(st, cs, now) {
    if (now - this.warmAt < 500) return;
    this.warmAt = now;
    const m = this.media;
    if (!m || typeof m.pin !== 'function') return;
    try {
      const all = new Set();
      for (const sc of st.scenes) for (const n of sceneMediaNames(sc)) all.add(n);
      if (!all.size) return;
      m.pin([...all]);
      if (cs && Number.isFinite(cs.remaining) && cs.remaining < 3 && st.scenes.length > 1) {
        const next = st.scenes[(cs.index + 1) % st.scenes.length];
        for (const n of sceneMediaNames(next)) m.prime(n);
      }
    } catch (err) { this._logOnce('media-warm', err); }
  }

  // 장면이 새로 시작하면 그 장면의 영상을 처음부터 (다른 장면이 지금 그리는 중이면 캐시가 알아서 건너뜀)
  _restartMedia(scene) {
    const m = this.media;
    if (!m || typeof m.restart !== 'function') return;
    try { for (const n of sceneMediaNames(scene)) m.restart(n); } catch (err) { this._logOnce('media-restart', err); }
  }

  _gTarget() {
    if (!this.gTargetObj) this.gTargetObj = { ctx: this.gCtx, w: 0, h: 0, scratch: null, scratchCtx: null };
    const t = this.gTargetObj;
    t.w = this.gCanvas.width; t.h = this.gCanvas.height;
    return t;
  }

  _clearGlobal() {
    this.gTestKey = '';
    if (this.gBlank) return;
    resetCtx(this.gCtx);
    this.gCtx.fillStyle = '#000';
    this.gCtx.fillRect(0, 0, this.gCanvas.width, this.gCanvas.height);
    this.gBlank = true;
  }

  _layers(os, og) {
    const s = Math.round(os * 1000) / 1000, g = Math.round(og * 1000) / 1000;
    if (s !== this.layerOp.s) {
      this.layerOp.s = s;
      this.surfEl.style.opacity = String(s);
      this.surfEl.style.visibility = s > 0 ? 'visible' : 'hidden';
    }
    if (g !== this.layerOp.g) {
      this.layerOp.g = g;
      this.gCanvas.style.opacity = String(g);
    }
  }

  // 밝기 × 블랙아웃(0.5초 페이드) → 검은 덮개 불투명도. 완전히 어두우면 true.
  _updateDim(st, dt) {
    const target = st.global.blackout ? 1 : 0;
    const stepv = dt / 0.5;
    this.black += Math.max(-stepv, Math.min(stepv, target - this.black));
    const bright = clamp01(Number(st.global.brightness));
    const a = 1 - bright * (1 - smooth(this.black));
    const r = Math.round(a * 1000) / 1000;
    if (r !== this.dimVal) { this.dimVal = r; this.dimEl.style.opacity = String(r); }
    return r >= 0.999;
  }

  // 장면 → 그리기 정보 (효과·파라미터·팔레트·난수)
  _desc(scene, t) {
    return describeScene(scene, t, { cache: this.descCache, onError: this._onDescError });
  }

  _safeDraw(eff, f, ctx) {
    ctx.save();
    try {
      eff.draw(f);
    } catch (err) {
      this._logOnce('effect:' + (eff.id || '?'), err);
      ctx.restore(); ctx.save();
      resetCtx(ctx);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, f.w, f.h);
    } finally {
      ctx.restore();
    }
  }

  _drawSurface(ctx, w, h, d, ls) {
    resetCtx(ctx);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    this._safeDraw(d.eff, surfaceInfo(ctx, w, h, d, ls, this.layout, this.mediaFn), ctx);
  }

  _drawGlobal(ctx, w, h, d) {
    resetCtx(ctx);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const L = this.layout;
    if (!L.n) return;
    ctx.save();
    // 켜진 모든 면의 합집합으로 자르기
    if (surfacesPath(ctx, w, h, L)) {
      ctx.clip();
      this._safeDraw(d.eff, globalInfo(ctx, w, h, d, L, this.mediaFn), ctx);
    }
    ctx.restore();
  }

  // ───────────────────────── 테스트 패턴 ─────────────────────────
  _drawTest(st, test) {
    const L = this.layout;
    if (test === 'faces' || test === 'white' || test === 'map') {
      for (const ls of L.list) {
        const e = ls.entry;
        if (!e.shown) continue;
        // 내용이 그대로면 다시 그리지 않음
        const grid = test === 'map' ? this._mapCells(ls) : null;
        const shp = ls.shape ? ls.shape.map(([u, v]) => [u * e.w, v * e.h]) : null;
        const sk = shp ? shp.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(';') : '';
        const key = test === 'white' ? `white|${e.w}x${e.h}`
          : test === 'map' ? `map|${e.w}x${e.h}|${grid[0]}x${grid[1]}|${sk}`
          : `faces|${e.w}x${e.h}|${ls.idx}|${ls.box}|${ls.face}|${ls.s.name}|${sk}`;
        if (e.testKey === key) continue;
        e.testKey = key;
        try {
          if (test === 'white') {
            resetCtx(e.ctx); e.ctx.fillStyle = '#fff'; e.ctx.fillRect(0, 0, e.w, e.h);
          } else if (test === 'map') {
            this._drawMapGrid(e.ctx, e.w, e.h, grid, shp);
          } else {
            this._drawFaceCard(e.ctx, e.w, e.h, ls, shp);
          }
        } catch (err) { this._logOnce('test', err); }
      }
      this._clearGlobal();
      this._layers(1, 1);
      return;
    }
    // full / grid — 출력 전체
    const ctx = this.gCtx, w = this.gCanvas.width, h = this.gCanvas.height;
    const gkey = `${test}|${w}x${h}|${st.output.w}x${st.output.h}`;
    if (this.gTestKey === gkey) { this._layers(0, 1); return; }
    this.gTestKey = gkey;
    resetCtx(ctx);
    if (test === 'full') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      const lw = Math.max(1, Math.round(Math.min(w, h) / 900));
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const x = Math.min(w - lw / 2, Math.max(lw / 2, Math.round((i * w) / 10) + 0.5 * (lw % 2)));
        const y = Math.min(h - lw / 2, Math.max(lw / 2, Math.round((i * h) / 10) + 0.5 * (lw % 2)));
        ctx.moveTo(x, 0); ctx.lineTo(x, h);
        ctx.moveTo(0, y); ctx.lineTo(w, y);
      }
      ctx.stroke();
      // 가운데 십자 + 원
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = lw * 3;
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx - r * 1.6, cy); ctx.lineTo(cx + r * 1.6, cy);
      ctx.moveTo(cx, cy - r * 1.6); ctx.lineTo(cx, cy + r * 1.6);
      ctx.stroke();
      ctx.lineWidth = lw * 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * 0.45, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `600 ${Math.round(Math.min(w, h) / 40)}px ${FONT}`;
      ctx.textBaseline = 'top';
      ctx.fillText(`${st.output.w}×${st.output.h}`, Math.round(w * 0.1) + lw * 6, Math.round(h * 0.1) + lw * 6);
    }
    this.gBlank = false;
    this._layers(0, 1);
  }

  // 매핑 모드: 면마다 칸 수. 칸이 어느 면에서나 비슷한 크기의 정사각형이 되도록 면의 실제(화면상) 변 길이로 정한다.
  _mapCells(ls) {
    const p = ls.px;
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const wLen = (d(p[0], p[1]) + d(p[3], p[2])) / 2;
    const hLen = (d(p[0], p[3]) + d(p[1], p[2])) / 2;
    const cw = this.container.clientWidth || 1, ch = this.container.clientHeight || 1;
    const cell = Math.min(cw, ch) / 18;        // 출력 짧은 변의 1/18 ≈ 한 칸
    const n = (len) => Math.max(2, Math.min(40, Math.round(len / cell)));
    return [n(wLen), n(hLen)];
  }

  // 매핑 모드 면 그림: 검은 바탕에 깨끗한 흰 격자선 + 테두리만 (색·번호 없음)
  _drawMapGrid(ctx, w, h, [nx, ny], shape = null) {
    resetCtx(ctx);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const m = Math.min(w / nx, h / ny);        // 한 칸 크기(px) 기준으로 선 굵기
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1, m / 22);
    ctx.beginPath();
    for (let i = 1; i < nx; i++) { const x = (i * w) / nx; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let j = 1; j < ny; j++) { const y = (j * h) / ny; ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    const bw = Math.max(2, m / 14);          // 테두리는 너무 두꺼우면 박스 밖으로 번지니 적당히
    ctx.strokeStyle = '#fff';
    if (shape) strokeShape(ctx, shape, bw); // 삼각형·다각형: 모양 테두리 (바깥 절반은 잘려 나가므로 두 배로)
    else { ctx.lineWidth = bw; ctx.strokeRect(bw / 2, bw / 2, w - bw, h - bw); }
  }

  // 면 번호 카드: 어두운 8×8 격자, 흰 테두리, 큰 번호, 이름·면 종류, "위" 화살표
  _drawFaceCard(ctx, w, h, ls, shape = null) {
    resetCtx(ctx);
    const hue = (ls.box * 67) % 360;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `hsla(${hue}, 70%, 45%, 0.22)`;
    ctx.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    // 격자
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1, m / 260);
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      ctx.moveTo((i * w) / 8, 0); ctx.lineTo((i * w) / 8, h);
      ctx.moveTo(0, (i * h) / 8); ctx.lineTo(w, (i * h) / 8);
    }
    ctx.stroke();
    // 테두리
    const bw = Math.max(2, Math.round(m / 120));
    ctx.strokeStyle = '#fff';
    if (shape) strokeShape(ctx, shape, bw);
    else { ctx.lineWidth = bw; ctx.strokeRect(bw / 2, bw / 2, w - bw, h - bw); }
    // 위쪽 화살표
    const aw = m * 0.12, ay = h * 0.07;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(w / 2, ay);
    ctx.lineTo(w / 2 + aw * 0.6, ay + aw * 0.7);
    ctx.lineTo(w / 2 + aw * 0.2, ay + aw * 0.7);
    ctx.lineTo(w / 2 + aw * 0.2, ay + aw * 1.25);
    ctx.lineTo(w / 2 - aw * 0.2, ay + aw * 1.25);
    ctx.lineTo(w / 2 - aw * 0.2, ay + aw * 0.7);
    ctx.lineTo(w / 2 - aw * 0.6, ay + aw * 0.7);
    ctx.closePath();
    ctx.fill();
    // 큰 번호 (조작 화면 목록 번호와 같게: 전체 배열 순서 + 1)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = Math.round(m * 0.42);
    ctx.font = `700 ${fs}px ${FONT}`;
    ctx.fillText(String(ls.idx + 1), w / 2, h * 0.5);
    // 이름 · 면 종류
    const small = Math.max(10, Math.round(m * 0.085));
    ctx.font = `600 ${small}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    const name = String(ls.s.name || '');
    ctx.fillText(name.length > 18 ? name.slice(0, 17) + '…' : name, w / 2, h * 0.5 + fs * 0.62, w * 0.92);
    ctx.font = `500 ${Math.round(small * 0.85)}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(`${FACE_LABELS[ls.face] || ls.face} · 박스 ${ls.box}`, w / 2, h * 0.5 + fs * 0.62 + small * 1.2, w * 0.92);
  }
}
