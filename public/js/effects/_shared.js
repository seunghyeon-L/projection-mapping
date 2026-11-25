// 효과 공용 도구 — 수학, 색, 면 좌표, 파라미터 정리.
// 효과 파일(effects/<id>.js)과 effects/index.js 만 가져다 쓴다. 상태 없음(색 파싱 캐시만).

export const TAU = Math.PI * 2;
// 면 모드에서는 출력 화면 비율을 알 수 없으므로 16:9 로 보고 길이를 잰다.
// (정규화 좌표 x 에 ASPECT 를 곱하면 "출력 높이" 단위의 물리 길이가 된다)
export const ASPECT = 16 / 9;

/* ───────── 수학 ───────── */

// NaN 이면 a 로 (NaN 이 색 문자열까지 번지지 않게)
export function clamp(x, a = 0, b = 1) { return x >= a ? (x <= b ? x : b) : a; }
export const lerp = (a, b, t) => a + (b - a) * t;
export const fract = (x) => x - Math.floor(x);
export const mod = (a, n) => ((a % n) + n) % n;
export function smoothstep(e0, e1, x) {
  if (e1 === e0) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}
// 5차 smootherstep — 시작·끝 가속도까지 0 이라 더 차분함
export function smoother(t) { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); }
// 사인 이징 0→1
export const easeSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
export function num(v, d) {
  const x = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(x) ? x : d;
}

/* ───────── 파라미터 ───────── */

// 정의(def)에 맞춰 값 하나를 정리: 범위 밖은 자르고, 이상한 값은 기본값으로
export function coerceParam(d, v) {
  if (v === undefined || v === null) return d.default;
  switch (d.type) {
    case 'range': {
      const x = num(v, NaN);
      return Number.isFinite(x) ? clamp(x, d.min, d.max) : d.default;
    }
    case 'checkbox':
      if (typeof v === 'boolean') return v;
      if (v === 'true' || v === 1 || v === '1') return true;
      if (v === 'false' || v === 0 || v === '0' || v === '') return false;
      return d.default;
    case 'select': {
      const o = (d.options || []).find((o) => o.value === v || String(o.value) === String(v));
      return o ? o.value : d.default;
    }
    case 'color':
      return typeof v === 'string' && parseColor(v) ? v.trim() : d.default;
    case 'media':
      return typeof v === 'string' ? v : d.default;
    default:
      return v;
  }
}

// 기본값 + 장면 값 (선언 안 된 키, 예: media 의 bySurface 는 그대로 둔다)
export function readParams(defs, raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...src };
  for (const d of defs) out[d.key] = coerceParam(d, src[d.key]);
  return out;
}

/* ───────── 색 ───────── */

export const WHITE = [255, 255, 255];
export const BLACK = [0, 0, 0];
const NAMED = { white: WHITE, black: BLACK };
const parsed = new Map();

function parseColor(s) {
  s = String(s).trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let hx = m[1];
    if (hx.length === 3 || hx.length === 4) hx = hx.slice(0, 3).split('').map((c) => c + c).join('');
    if (hx.length !== 6 && hx.length !== 8) return null;
    return [parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16)];
  }
  m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (m) {
    const v = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) return v.slice(0, 3).map((x) => clamp(x, 0, 255));
  }
  return null;
}

// CSS 색 → [r,g,b] (0..255). 모르는 값은 흰색.
export function rgb(c) {
  if (Array.isArray(c)) return c;
  const key = String(c ?? '');
  let v = parsed.get(key);
  if (!v) {
    v = parseColor(key) || WHITE;
    if (parsed.size > 256) parsed.clear();
    parsed.set(key, v);
  }
  return v;
}

const ch = (v) => Math.round(clamp(v, 0, 255));
export function css(c, a = 1) {
  const [r, g, b] = rgb(c);
  return `rgba(${ch(r)},${ch(g)},${ch(b)},${Math.round(clamp(a) * 1000) / 1000})`;
}
export function mix(a, b, t) {
  a = rgb(a); b = rgb(b);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function scale(c, k) { c = rgb(c); return [c[0] * k, c[1] * k, c[2] * k]; }

const FALLBACK_PAL = ['#ffffff'];
const palOf = (p) => (Array.isArray(p) && p.length ? p : FALLBACK_PAL);
export const palLen = (p) => palOf(p).length;
// 팔레트 k 번째 색 (음수·넘침은 순환)
export function pal(p, k) { p = palOf(p); return rgb(p[mod(Math.floor(num(k, 0)), p.length)]); }
// 팔레트를 따라 부드럽게 이어지는 색 (x 는 팔레트 칸 단위, 순환)
export function palSample(p, x) {
  x = num(x, 0);
  const i = Math.floor(x);
  return mix(pal(p, i), pal(p, i + 1), easeSine(x - i));
}

/* ───────── 면 ───────── */

// 면 종류별 기본 밝기 — 위에서 비추는 빛: 윗면이 가장 밝고 오른쪽 옆면이 가장 어둡다
export const FACE_SHADE = { top: 1, left: 0.8, right: 0.62, front: 0.88, flat: 1 };
export function faceShade(face, depth) { return lerp(1, FACE_SHADE[face] ?? 1, clamp(depth)); }

const UNIT = [[0, 0], [1, 0], [1, 1], [0, 1]];
function validQuad(c) {
  return Array.isArray(c) && c.length >= 4 &&
    c.slice(0, 4).every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}
// 면 모양(꼭짓점 3개 이상)이 쓸 만한지
export function isPoly(c) {
  return Array.isArray(c) && c.length >= 3 &&
    c.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}
// 면 모양 → 사각 틀 (사각형이면 그대로, 삼각형·다각형이면 감싸는 축 정렬 상자 — 렌더러와 같은 규칙)
export function frameOf(c) {
  if (c.length === 4) return c;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
export function cornersOf(f) {
  const c = f.corners || (f.surface && f.surface.corners);
  return validQuad(c) ? c : UNIT;
}
export function isQuad(c) { return validQuad(c); }

// 출력 공간에서 두 점 사이 물리 길이 (출력 높이 단위)
export function dist(p, q) { return Math.hypot((q[0] - p[0]) * ASPECT, q[1] - p[1]); }

// 면 사각형 요약: 중심 c, 캔버스 u·v 축이 출력에서 가리키는 평균 벡터 au·av, 변 길이 eu·ev
export function quadFrame(C) {
  const [tl, tr, br, bl] = C;
  return {
    c: [(tl[0] + tr[0] + br[0] + bl[0]) / 4, (tl[1] + tr[1] + br[1] + bl[1]) / 4],
    au: [((tr[0] - tl[0]) + (br[0] - bl[0])) / 2, ((tr[1] - tl[1]) + (br[1] - bl[1])) / 2],
    av: [((bl[0] - tl[0]) + (br[0] - tr[0])) / 2, ((bl[1] - tl[1]) + (br[1] - tr[1])) / 2],
    eu: (dist(tl, tr) + dist(bl, br)) / 2,
    ev: (dist(tl, bl) + dist(tr, br)) / 2,
  };
}

// 출력 높이 1 이 이 캔버스에서 몇 px 인가 (선 굵기를 면 크기와 무관하게 맞추는 데 씀)
export function pxPerUnit(q, w, h) {
  const a = q.eu > 1e-6 ? w / q.eu : 0, b = q.ev > 1e-6 ? h / q.ev : 0;
  return a && b ? (a + b) / 2 : (a || b || Math.max(w, h));
}

// 화면 기준 시계 방향이면 양수 (y 아래로)
export function signedArea(C) {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4];
    s += a[0] * ASPECT * b[1] - b[0] * ASPECT * a[1];
  }
  return s / 2;
}

// 캔버스 네 변(0 위, 1 오른쪽, 2 아래, 3 왼쪽)의 바깥 법선이 화면에서 아래를 향하는 정도 (-1 위 … +1 아래)
export function edgeNormalsY(C) {
  const q = quadFrame(C);
  const out = [];
  for (let k = 0; k < 4; k++) {
    const a = C[k], b = C[(k + 1) % 4];
    let nx = b[1] - a[1], ny = -(b[0] - a[0]) * ASPECT;
    const mx = ((a[0] + b[0]) / 2 - q.c[0]) * ASPECT, my = (a[1] + b[1]) / 2 - q.c[1];
    if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
    const L = Math.hypot(nx, ny);
    out.push(L > 1e-12 ? ny / L : 0);
  }
  return out;
}

// 캔버스 (u,v) → 출력 정규 좌표 (쌍선형, 칸마다 부르는 가벼운 버전)
export function bilinear(C, u, v) {
  const [tl, tr, br, bl] = C;
  const tx = lerp(tl[0], tr[0], u), ty = lerp(tl[1], tr[1], u);
  const bx = lerp(bl[0], br[0], u), by = lerp(bl[1], br[1], u);
  return [lerp(tx, bx, v), lerp(ty, by, v)];
}

// 출력 공간의 선형 함수 s(p) = dot(물리좌표 p, (dx,dy)) 를 이 캔버스 px 의 선형 함수로 옮김
// s(x,y) ≈ sC + gx·(x − w/2) + gy·(y − h/2)  (평행사변형 면이면 정확)
export function fieldOnCanvas(q, w, h, dx, dy) {
  const sC = q.c[0] * ASPECT * dx + q.c[1] * dy;
  const su = q.au[0] * ASPECT * dx + q.au[1] * dy;
  const sv = q.av[0] * ASPECT * dx + q.av[1] * dy;
  return { sC, gx: su / Math.max(w, 1e-6), gy: sv / Math.max(h, 1e-6) };
}

// 위 필드를 따라가는 선형 그라데이션. 캔버스 전체를 덮는 s 범위 [sA, sB] 도 돌려준다.
export function gradientAlong(ctx, w, h, fld) {
  const { sC, gx, gy } = fld;
  const g2 = gx * gx + gy * gy;
  if (!(g2 > 1e-18) || !Number.isFinite(g2)) return null;
  const cx = w / 2, cy = h / 2;
  let sA = Infinity, sB = -Infinity;
  for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]]) {
    const s = sC + gx * (x - cx) + gy * (y - cy);
    if (s < sA) sA = s;
    if (s > sB) sB = s;
  }
  const kA = (sA - sC) / g2, kB = (sB - sC) / g2;
  const grad = ctx.createLinearGradient(cx + gx * kA, cy + gy * kA, cx + gx * kB, cy + gy * kB);
  return { grad, sA, sB };
}

// 패턴 키프레임 keys = [[x, rgb], …] (x 오름차순) 을 그라데이션 색 멈춤으로.
// 그라데이션 0→1 이 패턴 좌표 xa→xb 에 해당 (xa > xb 도 됨).
export function addStops(grad, keys, xa, xb, alpha = 1) {
  if (!(Math.abs(xb - xa) > 1e-9)) {
    const c = css(colorAt(keys, xa), alpha);
    grad.addColorStop(0, c);
    grad.addColorStop(1, c);
    return;
  }
  grad.addColorStop(0, css(colorAt(keys, xa), alpha));
  const inv = 1 / (xb - xa);
  for (const [x, c] of keys) {
    const o = (x - xa) * inv;
    if (o > 0 && o < 1) grad.addColorStop(o, css(c, alpha));
  }
  grad.addColorStop(1, css(colorAt(keys, xb), alpha));
}
export function colorAt(keys, x) {
  if (!keys.length) return BLACK;
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const [x0, c0] = keys[i - 1], [x1, c1] = keys[i];
      return x1 > x0 ? mix(c0, c1, (x - x0) / (x1 - x0)) : c1;
    }
  }
  return keys[keys.length - 1][1];
}

// 다각형에서 fn(x,y) <= 0 인 쪽만 남김 (fn 은 선형식)
export function clipPoly(pts, fn) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const fa = fn(a[0], a[1]), fb = fn(b[0], b[1]);
    if (fa <= 0) out.push(a);
    if ((fa <= 0) !== (fb <= 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// 렌더러가 미리 정한 globalAlpha(크로스페이드 등)를 존중하기 위한 기준값
export function baseAlpha(ctx) {
  const a = ctx.globalAlpha;
  return typeof a === 'number' && Number.isFinite(a) ? a : 1;
}

// 면 하나를 색으로 채움. 옆면은 위가 조금 밝은 세로 그라데이션(위에서 오는 빛).
export function fillFace(f, color, level, depth = 0.4) {
  const { ctx, w, h } = f;
  if (!(level > 0.002)) return;
  const k = level * faceShade(f.face, depth);
  const c = rgb(color);
  const side = f.face === 'left' || f.face === 'right' || f.face === 'front';
  if (side && depth > 0) {
    // s 는 화면 위쪽으로 갈수록 커짐 → sA 아래, sB 위
    const g = gradientAlong(ctx, w, h, fieldOnCanvas(quadFrame(cornersOf(f)), w, h, 0, -1));
    if (g) {
      g.grad.addColorStop(0, css(scale(c, k * (1 - 0.22 * depth))));
      g.grad.addColorStop(1, css(scale(c, k)));
      ctx.fillStyle = g.grad;
      ctx.fillRect(0, 0, w, h);
      return;
    }
  }
  ctx.fillStyle = css(scale(c, k));
  ctx.fillRect(0, 0, w, h);
}

/* ───────── 전체(global) 모드 ───────── */

// bounds(정규) → 캔버스 px 사각형
export function boundsPx(f) {
  const b = f.bounds && Number.isFinite(f.bounds.minX) ? f.bounds : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  const toPx = typeof f.toPx === 'function' ? f.toPx : ([x, y]) => [x * f.w, y * f.h];
  const [ax, ay] = toPx([b.minX, b.minY]);
  const [bx, by] = toPx([b.maxX, b.maxY]);
  let x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  if (!(x1 - x0 > 1) || !(y1 - y0 > 1)) { x0 = 0; y0 = 0; x1 = f.w; y1 = f.h; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// 전체 모드에서도 면마다 입체감: 옆면 위에 검정을 살짝 덮어 어둡게
export function shadeGlobal(f, depth) {
  if (!(depth > 0) || !Array.isArray(f.surfaces) || typeof f.toPx !== 'function') return;
  const { ctx } = f;
  const a0 = baseAlpha(ctx);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000';
  for (const s of f.surfaces) {
    if (!s || !isPoly(s.corners)) continue;
    const k = 1 - faceShade(s.face, depth);
    if (k < 0.004) continue;
    ctx.globalAlpha = a0 * k;
    ctx.beginPath();
    for (let i = 0; i < s.corners.length; i++) {
      const [x, y] = f.toPx(s.corners[i]);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ───────── 결정적 해시 (Math.random 대신) ───────── */

// 문자열 → 32비트 정수 (면 id 로 면마다 다른 무늬를 만들 때)
export function hashStr(s) {
  s = String(s ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// 정수 몇 개 → 0..1 (같은 입력이면 늘 같은 값)
export function hash(a, b = 0, c = 0) {
  let x = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35)) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
// 씨앗 하나로 이어지는 난수열 (같은 씨앗 → 같은 열)
export function seq(seed) {
  let k = 0;
  return () => hash(seed, k++, 0x51ed);
}
