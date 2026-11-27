// 풍선 쇼 — 둥근 물체(원 면) 무더기와 뒤쪽 벽(사각형 면)을 하나의 시간표로 연출한다.
//   0초~      풍선이 하나씩 켜짐: 볼록하게 휜 형광 격자(칸마다 작은 기호)가 크게 나타나 풍선에 내려앉음
//   벽 시각~   벽 면에 같은 격자가 아래에서 차오름
//   바뀜 시각~  풍선이 차례로 번쩍이며 캐릭터로 바뀜 — 납작하고 쨍한 색, 손그림처럼 꿈틀거리는 선:
//              흰 눈알 · 분홍 얼굴 · 검은 공의 고리 · 무지개 고리 · 차오르는 분홍 물 · 초록 슬라임 · 빼꼼 얼굴
//   그 뒤      벽 격자가 꺼지고, 벽 이음매를 따라 초록 슬라임 줄기가 흘러내림 (꽃다발 줄기)
// 원 면(shape 'ellipse') = 풍선, 그 밖의 면 = 벽. 순서는 레이어 안 면 순서(f.i). 장면 길이 23초쯤 권장.
// 색은 쇼 고유의 색(형광 분홍·흰색·라임·노랑)을 쓴다 — 팔레트와 무관.
import { TAU, clamp, lerp, smoother, smoothstep, mix, css, rgb, readParams, hash, WHITE, BLACK } from './_shared.js';
import { drawChaseBox, drawBoxGrid, boxStyle, bandSeg, BOX_CHOICES, setBoxTheme } from './hwbox.js';
import { drawBandFace, drawPipe, drawFall } from './hwflow.js';
import { drawChimney } from './hwsanta.js';
import { drawSpiralFace, drawSpiralTop } from './hwspiral.js';
import { drawDoor } from './hwdoor.js';

export const PARAMS = [
  { key: 'step', label: '풍선 사이 간격(초)', type: 'range', min: 0.15, max: 1.5, step: 0.05, default: 0.45 },
  { key: 'wallAt', label: '벽이 켜지는 때(초)', type: 'range', min: 0, max: 20, step: 0.1, default: 5.5 },
  { key: 'swapAt', label: '캐릭터로 바뀌는 때(초, 0 = 처음부터 캐릭터)', type: 'range', min: 0, max: 20, step: 0.1, default: 7.3 },
  { key: 'wire', label: '격자 색', type: 'color', default: '#f6ea45' },
  { key: 'stem', label: '슬라임 줄기', type: 'checkbox', default: true },
  { key: 'theme', label: '자동 캐릭터 묶음', type: 'select', default: 'halloween', options: [
    { value: 'halloween', label: '할로윈' }, { value: 'winter', label: '겨울' }] },
];

// 쇼 색
const PINK = [255, 38, 214], HOT = [255, 0, 170], LIME = [124, 232, 52], YEL = [255, 226, 40];
const BLUE = [52, 110, 255], ORANGE = [255, 140, 30], CYAN = [40, 220, 255], PURPLE = [70, 20, 140];
const PUPIL_DARK = [72, 34, 92], INK = [10, 4, 14];

// 뒤쪽 풍선부터 (면 순서): 원본 배치 느낌 — 맨 뒤 슬라임, 빼꼼 얼굴, 작은 무지개, 분홍 물, 눈알, 고리 …
export const KINDS = ['slime', 'peek', 'swirl', 'liquid', 'eye', 'ring', 'swirl', 'ring', 'eye', 'eye', 'face'];
// 풍선마다 직접 고를 수 있는 것 (장면 설정의 "풍선별 캐릭터" 표 → params.chars[면 id]). 안 고르면 위 순서대로.
export const WINTER_KINDS = ['globe', 'snowman', 'candy', 'flake', 'ornament', 'snowman', 'candy', 'ornament', 'flake', 'globe', 'snowman'];
export const CHOICES = [
  { value: 'eye', label: '눈알' },
  { value: 'face', label: '분홍 얼굴' },
  { value: 'peek', label: '주황 얼굴' },
  { value: 'ring', label: '검은 공의 고리' },
  { value: 'swirl', label: '무지개' },
  { value: 'liquid', label: '분홍 물' },
  { value: 'slime', label: '슬라임' },
  { value: 'globe', label: '겨울 · 스노우글로브' },
  { value: 'flake', label: '겨울 · 눈 결정' },
  { value: 'candy', label: '겨울 · 박하사탕' },
  { value: 'snowman', label: '겨울 · 눈사람' },
  { value: 'ornament', label: '겨울 · 트리 장식' },
  { value: 'grid', label: '격자 그대로' },
  { value: 'off', label: '꺼짐' },
];
const CHOICE_SET = new Set(CHOICES.map((c) => c.value));
const HALF_PI = Math.PI / 2;
const BOIL = 5; // 손그림 선이 꿈틀거리는 속도 (초당 그림 수)

const isBalloon = (f) => !!(f.surface && f.surface.shape === 'ellipse');
const SWAP_GAP = 1.1;                         // 바뀌는 간격 = step × 이 값
const FLOW_GAP = 1.3;                         // 할로윈 상자: 흐름 순서 한 단계 사이(초) — 슬라임 폭포가 쏟아지는 시간(1.6초)과 맞물림
const wallOffAt = (p) => p.swapAt + 4.0;      // 벽 격자가 꺼지는 때

// 바뀌는 차례: 켜진 차례와 다르게 섞음 (같은 n 이면 늘 같은 순서)
function swapRank(i, n) {
  const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(a, 71, n) - hash(b, 71, n));
  return order.indexOf(i);
}

export default {
  id: 'balloon',
  name: '풍선 쇼',
  desc: '원 면(풍선)이 하나씩 격자로 켜지고 벽이 차오른 뒤, 풍선마다 캐릭터로 바뀌고 줄기가 흘러내림',
  mode: 'surface',
  params: PARAMS,
  // 조작 화면이 면마다 고르는 표를 만든다: params[key][면 id] = value
  perSurface: {
    key: 'chars', label: '면별 캐릭터 · 상자', hint: '자동 = 원은 면 순서대로, 상자는 가장 큰 박스가 고양이와 쥐, 나머지는 크기 순으로 호박 · 슬라임 · 마녀 띠, 길쭉한 면은 파이프', empty: '면이 없어요. 왼쪽에서 "원"이나 "박스 추가"로 넣으세요.',
    options: [...CHOICES, ...BOX_CHOICES],
    filter: (s) => !!s && s.face !== 'top',
  },
  draw(f) {
    const p = readParams(PARAMS, f.params);
    if (!(f.w > 2 && f.h > 2)) return;
    if (isBalloon(f)) drawBalloon(f, p);
    else drawBoxFace(f, p);          // 사각형 = 할로윈 / 크리스마스 상자 (테마에 따라 그림·색이 바뀜)
  },
};

/* ───────────────────────── 공통: 칸 안의 작은 기호 (지금 경로에 덧붙임) ───────────────────────── */
function glyph(ctx, kind, x, y, s) {
  if (kind === 0) { ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); }
  else if (kind === 1) { ctx.moveTo(x + s * 0.3, y); ctx.arc(x, y, s * 0.3, 0, TAU); }
  else if (kind === 2) { // 웃는 얼굴
    ctx.moveTo(x - s * 0.5, y - s * 0.5); ctx.lineTo(x - s * 0.5, y - s * 0.2);
    ctx.moveTo(x + s * 0.5, y - s * 0.5); ctx.lineTo(x + s * 0.5, y - s * 0.2);
    ctx.moveTo(x + s * 0.8, y + s * 0.1); ctx.arc(x, y + s * 0.1, s * 0.8, 0, Math.PI);
  } else if (kind === 3) { ctx.moveTo(x - s, y - s * 0.7); ctx.lineTo(x + s, y); ctx.lineTo(x - s, y + s * 0.7); ctx.closePath(); }
  else if (kind === 4) { ctx.moveTo(x - s * 0.7, y + s); ctx.lineTo(x - s * 0.7, y - s); ctx.lineTo(x + s * 0.7, y + s); ctx.lineTo(x + s * 0.7, y - s); }
  else if (kind === 5) { // 왕관
    ctx.moveTo(x - s, y + s * 0.7); ctx.lineTo(x - s, y - s * 0.6); ctx.lineTo(x - s * 0.4, y); ctx.lineTo(x, y - s * 0.8);
    ctx.lineTo(x + s * 0.4, y); ctx.lineTo(x + s, y - s * 0.6); ctx.lineTo(x + s, y + s * 0.7); ctx.closePath();
  } else if (kind === 6) { ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU); }
  else if (kind === 7) { ctx.moveTo(x - s * 0.7, y - s * 0.7); ctx.lineTo(x + s * 0.7, y - s * 0.7); ctx.lineTo(x + s * 0.7, y + s * 0.7); ctx.lineTo(x - s * 0.7, y + s * 0.7); ctx.closePath(); }
  // 8, 9: 빈 칸
}
const glyphOf = (a, b) => Math.floor(hash(a, b, 19) * 10);

/* ───────────────────────── 풍선 ───────────────────────── */
function drawBalloon(f, p) {
  const { ctx, w, h, t } = f;
  const i = Math.max(0, f.i | 0), n = Math.max(1, f.n | 0);
  const first = i === 0;
  const pick = p.chars && typeof p.chars === 'object' && f.surface ? p.chars[f.surface.id] : null;
  const auto = p.theme === 'winter' ? WINTER_KINDS : KINDS;
  const kind = CHOICE_SET.has(pick) ? pick : auto[i % auto.length];
  if (kind === 'off') return;
  // 0초 = 처음부터 캐릭터: 격자·번쩍임 없이 다 자란 모습으로 계속 떠 있음 (원을 새로 매핑해도 바로 나옴)
  if (p.swapAt <= 0 && kind !== 'grid') {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(w / 2, h / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawCharacter(ctx, kind, t, i, 99);
    ctx.restore();
    return;
  }
  const on = 0.1 + i * p.step;                               // 켜지는 때
  const sw = p.swapAt + swapRank(i, n) * p.step * SWAP_GAP;  // 캐릭터로 바뀌는 때
  if (t < on) return;
  const e = smoother((t - on) / (first ? 0.7 : 0.35));
  const stay = kind === 'grid';                              // 격자 그대로: 캐릭터로 바뀌지 않음
  const charA = stay ? 0 : smoothstep(sw, sw + 0.12, t);
  const flash = !stay && t >= sw ? Math.exp(-(t - sw) / 0.14) : 0;

  ctx.save();
  // 단위 원 좌표: 중심 (0,0), 반지름 1 — 캔버스가 원(타원)으로 잘려 있으므로 꽉 채워 그린다
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / 2, h / 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (charA < 0.999) drawSphereGrid(ctx, i, rgb(p.wire), e, 1 + (first ? 2.2 : 0.7) * (1 - e));
  if (charA > 0.004) {
    ctx.globalAlpha = charA;
    drawCharacter(ctx, kind, t, i, t - sw);
    ctx.globalAlpha = 1;
  }
  if (flash > 0.01) {
    ctx.fillStyle = css(WHITE, 0.9 * flash);
    ctx.fillRect(-1, -1, 2, 2);
  }
  ctx.restore();
}

// 볼록하게 휜 격자: 평평한 격자 좌표(각도) q → 정사영 sin(|q|). 가운데 칸이 크고 가장자리로 갈수록 눌림.
function drawSphereGrid(ctx, i, wire, a, zoom) {
  const N = 7;                                  // 지름을 가로지르는 칸 수
  const span = (Math.PI * 0.94) / N / zoom;      // 한 칸의 각도
  const half = Math.min(8, Math.ceil(HALF_PI / span) + 1);
  const proj = (qx, qy) => {
    const r = Math.hypot(qx, qy);
    const k = r > 1e-6 ? Math.sin(Math.min(r, HALF_PI)) / r : 1;
    return [qx * k, qy * k, r <= HALF_PI];
  };
  // 풍선 속 은은한 빛
  const g = ctx.createRadialGradient(0, 0.2, 0.05, 0, 0, 1);
  g.addColorStop(0, css(mix(wire, [150, 120, 255], 0.7), 0.42 * a));
  g.addColorStop(1, css(wire, 0.12 * a));
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);

  const off = span / 2;                          // 가운데에 칸 중심이 오게
  ctx.beginPath();
  const STEPS = 10;
  for (let L = -half; L <= half; L++) {
    const c = L * span + off;
    if (Math.abs(c) > HALF_PI) continue;
    for (const vert of [true, false]) {
      let pen = false;
      for (let s = 0; s <= STEPS; s++) {
        const v = lerp(-HALF_PI, HALF_PI, s / STEPS);
        const q = vert ? proj(c, v) : proj(v, c);
        if (!q[2]) { pen = false; continue; }
        if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
      }
    }
  }
  // 테두리 원
  ctx.moveTo(0.975, 0);
  ctx.arc(0, 0, 0.975, 0, TAU);
  // 칸 안의 기호
  for (let cx = -half; cx <= half; cx++) {
    for (let cy = -half; cy <= half; cy++) {
      const qx = cx * span, qy = cy * span;     // 선이 (L+½)칸에 있으므로 칸 중심은 정수 칸
      const r = Math.hypot(qx, qy);
      if (r > HALF_PI * 0.86) continue;
      const q = proj(qx, qy);
      const s = 0.2 * (span / (Math.PI / N)) * Math.cos(r) * 0.42;
      if (s < 0.012) continue;
      glyph(ctx, glyphOf(cx + 40, cy + 40), q[0], q[1], s);
    }
  }
  ctx.strokeStyle = css(wire, 0.3 * a);
  ctx.lineWidth = 0.055;
  ctx.stroke();
  ctx.strokeStyle = css(mix(wire, WHITE, 0.2), a);
  ctx.lineWidth = 0.022;
  ctx.stroke();
}

/* ───── 손그림 도우미 ───── */
// 꿈틀거리는 반지름: 각도 a 에서 −1..1 (seed 마다 다른 모양, tq 가 바뀔 때마다 살짝 달라짐)
function wob(a, seed, tq) {
  return 0.5 * Math.sin(3 * a + hash(seed, 1, tq) * TAU) + 0.3 * Math.sin(5 * a + hash(seed, 2, tq) * TAU) + 0.2 * Math.sin(8 * a + hash(seed, 3, tq) * TAU);
}
function blobPath(ctx, x, y, r, amp, seed, tq, rx = 1) {
  const K = 26;
  ctx.beginPath();
  for (let k = 0; k < K; k++) {
    const a = (k / K) * TAU;
    const rr = Math.max(0.002, r * (1 + amp * wob(a, seed, tq)));
    const px = x + Math.cos(a) * rr * rx, py = y + Math.sin(a) * rr;
    if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}
/* ───── 구 위에 그리기 ─────
   풍선은 구이므로 무늬를 구 표면에 붙여 그린다. 무늬의 "극"(눈동자·과녁 중심)이 향하는 방향을 정하면
   극에서 각거리 rho 인 위도선이 화면에서는 가장자리로 갈수록 납작한 타원이 되고, 뒤로 넘어간 부분은 가려진다. */
// 극 방향 (lx, ly: 화면에서 본 치우침 −1..1) → 극 벡터와 그에 수직인 두 축
function poleOf(lx, ly) {
  const d = Math.hypot(lx, ly);
  if (d > 0.96) { lx *= 0.96 / d; ly *= 0.96 / d; }
  const p = [lx, ly, Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly))];
  let e1 = [p[1], -p[0], 0];                      // p × z
  const L = Math.hypot(e1[0], e1[1]);
  e1 = L > 1e-6 ? [e1[0] / L, e1[1] / L, 0] : [1, 0, 0];
  const e2 = [p[1] * e1[2] - p[2] * e1[1], p[2] * e1[0] - p[0] * e1[2], p[0] * e1[1] - p[1] * e1[0]];
  return { p, e1, e2 };
}
// 극에서 각거리 rho, 방위 a 인 구 위의 점 → [x, y, z] (z > 0 이 보이는 쪽)
function sphPt(P, rho, a) {
  const c = Math.cos(rho), sn = Math.sin(rho), ca = Math.cos(a), sa = Math.sin(a);
  return [
    P.p[0] * c + (P.e1[0] * ca + P.e2[0] * sa) * sn,
    P.p[1] * c + (P.e1[1] * ca + P.e2[1] * sa) * sn,
    P.p[2] * c + (P.e1[2] * ca + P.e2[2] * sa) * sn,
  ];
}
// 극을 중심으로 한 모자(각반지름 rho 안쪽)의 보이는 부분을 닫힌 경로로. 뒤로 넘어간 점은 구 가장자리에 붙인다.
function capPath(ctx, P, rho, amp, seed, tq, K = 40, freq = 1) {
  ctx.beginPath();
  for (let n = 0; n < K; n++) {
    const a = (n / K) * TAU;
    const q = sphPt(P, rho * (1 + amp * wob(a * freq, seed, tq)), a);
    let x = q[0], y = q[1];
    if (q[2] < 0) { const L = Math.hypot(x, y) || 1; x /= L; y /= L; }
    if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}
// 위도선(각거리 rho)의 보이는 부분만 선으로. a0..a1 로 일부만 그릴 수 있다. (경로를 새로 시작하지 않음 — 여러 줄을 한 번에 칠하려고)
function latLine(ctx, P, rho, amp, seed, tq, a0 = 0, a1 = TAU, K = 40, freq = 1) {
  let pen = false;
  const N = Math.max(3, Math.ceil((K * (a1 - a0)) / TAU));
  for (let n = 0; n <= N; n++) {
    const a = a0 + ((a1 - a0) * n) / N;
    const q = sphPt(P, rho * (1 + amp * wob(a * freq, seed, tq)), a);
    if (q[2] < 0.03) { pen = false; continue; }
    if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
  }
}
function fillAll(ctx, color) { ctx.fillStyle = color; ctx.fillRect(-1.05, -1.05, 2.1, 2.1); }
// 이리저리 둘러보는 시선 (가끔 휙 돌림)
function lookAt(t, i) {
  const x = t / 1.4 + hash(i, 3, 0);
  const k = Math.floor(x);
  const u = smoother((x - k) / 0.22);
  const at = (m) => { const a = hash(i, m, 11) * TAU, r = 0.5 + 0.5 * hash(i, m, 12); return [Math.cos(a) * r, Math.sin(a) * r * 0.9]; }; // 대개 가장자리 쪽을 봄
  const a = at(k - 1), b = at(k);
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
}
function blinkOf(t, i) {
  const ph = (t + hash(i, 9, 0) * 4) % 3.3;
  return ph < 0.14 ? Math.sin((ph / 0.14) * Math.PI) : 0;
}
// 만화 눈: 흰자 + 보라 테두리 + 진한 눈동자
function toonEye(ctx, x, y, rx, ry, look, blink, seed, tq) {
  const sy = Math.max(0.08, 1 - blink);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, sy);
  blobPath(ctx, 0, 0, ry, 0.03, seed, tq, rx / ry);
  ctx.fillStyle = css(WHITE);
  ctx.fill();
  ctx.strokeStyle = css(PURPLE);
  ctx.lineWidth = 0.035;
  ctx.stroke();
  blobPath(ctx, look[0] * rx * 0.42, look[1] * ry * 0.42, ry * 0.48, 0.05, seed + 5, tq, 0.85);
  ctx.fillStyle = css(PURPLE);
  ctx.fill();
  ctx.restore();
}

export function drawCharacter(ctx, kind, t, i, age) {
  const tq = Math.floor(t * BOIL);
  const look = lookAt(t, i), blink = blinkOf(t, i);
  const pop = 1 + 0.12 * Math.exp(-Math.max(0, age) / 0.18);   // 나타날 때 살짝 부풂
  if (WINTER[kind]) { WINTER[kind](ctx, t, i, age, tq, look, blink, pop); return; }
  if (kind === 'eye') {
    // 눈알: 흰 구에 진보라 눈동자가 가장자리까지 굴러다닌다. 눈동자 옆에는 긁힌 선 몇 가닥,
    // 눈알 뒤쪽(눈동자 반대편)에는 분홍·붉은 핏줄 띠가 감겨 있어 눈을 돌릴 때만 가장자리로 넘어와 보인다.
    const P = poleOf(look[0] * 0.97, look[1] * 0.97);
    // 흰 구: 위쪽이 가장 밝고 아래·가장자리로 분홍빛
    const g = ctx.createRadialGradient(0.15, -0.3, 0.15, 0, 0, 1.08);
    g.addColorStop(0, css(WHITE));
    g.addColorStop(0.7, css([255, 250, 254]));
    g.addColorStop(0.9, css([255, 226, 247]));
    g.addColorStop(1, css([255, 150, 228]));
    fillAll(ctx, g);
    // 아래쪽에 고이는 분홍 반사광
    const lg = ctx.createLinearGradient(0.3, -0.4, -0.5, 1);
    lg.addColorStop(0, css([255, 120, 220], 0));
    lg.addColorStop(1, css([255, 120, 220], 0.22));
    ctx.fillStyle = lg;
    ctx.fillRect(-1, -1, 2, 2);
    // 밝은 하이라이트 (흰 구가 빛을 받아 번쩍이는 자리)
    const hg = ctx.createRadialGradient(0.2, -0.35, 0, 0.2, -0.35, 0.55);
    hg.addColorStop(0, css(WHITE, 0.7));
    hg.addColorStop(1, css(WHITE, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(-1, -1, 2, 2);
    // 뒤쪽 핏줄 띠: 굵기가 제각각인 옅은 분홍 띠 위에 끊어진 붉은 실선
    for (let k = 0; k < 4; k++) {
      const rho = 1.62 + k * 0.16 + 0.06 * hash(i, k, 40) + 0.03 * Math.sin(t * 0.8 + k * 2);
      ctx.beginPath();
      latLine(ctx, P, rho, 0.02, i * 9 + k, tq, 0, TAU, 72, 3);
      ctx.strokeStyle = css([255, 110, 180], 0.22 + 0.25 * hash(i, k, 41));
      ctx.lineWidth = 0.02 + 0.05 * hash(i, k, 42);
      ctx.stroke();
      ctx.setLineDash([0.2 + 0.5 * hash(i, k, 43), 0.03 + 0.08 * hash(i, k, 44)]);
      ctx.lineDashOffset = hash(i, k, 45);
      ctx.beginPath();
      latLine(ctx, P, rho + 0.015, 0.022, i * 9 + k + 3, tq, 0, TAU, 72, 3);
      ctx.strokeStyle = css(k % 2 ? [236, 48, 96] : [250, 92, 150], 0.85);
      ctx.lineWidth = 0.012 + 0.012 * hash(i, k, 46);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 구 표면에 붙은 붉은 점·검은 점 (눈을 돌리면 같이 움직임)
    for (let k = 0; k < 12; k++) {
      const q = sphPt(P, 0.9 + 1.4 * hash(i, k, 33), hash(i, k, 34) * TAU);
      if (q[2] < 0.15) continue;
      ctx.fillStyle = css(k % 4 === 0 ? PUPIL_DARK : [228, 40, 90], 0.85);
      ctx.beginPath();
      ctx.arc(q[0], q[1], (0.007 + 0.011 * hash(i, k, 35)) * (0.5 + 0.5 * q[2]), 0, TAU);
      ctx.fill();
    }
    // 눈동자 옆의 긁힌 선: 짧은 호 몇 가닥 (한쪽에 몰려 있음)
    ctx.strokeStyle = css(PUPIL_DARK, 0.9);
    ctx.lineWidth = 0.013;
    ctx.beginPath();
    const side = hash(i, 0, 38) * TAU;
    for (let k = 0; k < 4; k++) {
      const a0 = side + (hash(i, k, 36) - 0.5) * 2.2, len = 0.18 + 0.5 * hash(i, k, 37);
      latLine(ctx, P, 0.5 + 0.04 * k + 0.02 * hash(i, k, 39), 0.02, i * 5 + k, tq, a0, a0 + len, 60);
    }
    ctx.stroke();
    // 눈동자: 가장자리가 살짝 울퉁불퉁한 진보라 모자
    capPath(ctx, P, 0.43 * pop, 0.035, i * 7 + 1, tq);
    ctx.fillStyle = css(PUPIL_DARK);
    ctx.fill();
    ctx.beginPath();
    latLine(ctx, P, 0.46 * pop, 0.05, i * 7 + 2, tq, side + 2, side + 4.4, 60);
    ctx.strokeStyle = css(PUPIL_DARK, 0.8);
    ctx.lineWidth = 0.01;
    ctx.stroke();
    const gl = sphPt(P, 0.16, 3.6);
    if (gl[2] > 0.1) {
      ctx.fillStyle = css(WHITE, 0.95);
      ctx.beginPath(); ctx.ellipse(gl[0], gl[1], 0.028, 0.028 * (0.4 + 0.6 * gl[2]), 0, 0, TAU); ctx.fill();
    }
  } else if (kind === 'face' || kind === 'peek') {
    // 쨍한 얼굴에 커다란 만화 눈 둘
    const base = kind === 'face' ? PINK : ORANGE;
    const g = ctx.createRadialGradient(-0.1, -0.2, 0.1, 0, 0, 1.05);
    g.addColorStop(0, css(mix(base, WHITE, 0.3)));
    g.addColorStop(0.7, css(base));
    g.addColorStop(1, css(mix(base, HOT, 0.5)));
    fillAll(ctx, g);
    // 얼굴도 구에 붙어 있다: 얼굴이 이리저리 돌면 눈·입이 가장자리로 쏠리며 납작해진다
    const turn = lookAt(t * 0.6 + 7, i + 3);
    const fx = turn[0] * 0.62, fy = turn[1] * 0.5 + 0.05 * Math.sin(t * 2.3 + i);
    const fp = [fx, fy, Math.sqrt(Math.max(0.05, 1 - fx * fx - fy * fy))];
    // 얼굴 기준 오른쪽·아래 방향 (구 표면의 접선)
    let r = [1 - fp[0] * fp[0], -fp[0] * fp[1], -fp[0] * fp[2]];
    const rl = Math.hypot(r[0], r[1], r[2]) || 1;
    r = [r[0] / rl, r[1] / rl, r[2] / rl];
    const dn = [fp[1] * r[2] - fp[2] * r[1], fp[2] * r[0] - fp[0] * r[2], fp[0] * r[1] - fp[1] * r[0]];
    // 얼굴 위의 점 (ox 오른쪽, oy 아래; 라디안쯤) → 구 위의 방향
    const on = (ox, oy) => {
      const v = [fp[0] + r[0] * ox + dn[0] * oy, fp[1] + r[1] * ox + dn[1] * oy, fp[2] + r[2] * ox + dn[2] * oy];
      const L = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / L, v[1] / L, v[2] / L];
    };
    const eye = (ox, oy, size, seed) => {
      const c = on(ox, oy);
      if (c[2] < 0.12) return;
      const E = poleOf(c[0], c[1]);
      const sq = Math.max(0.1, 1 - blink);
      capPath(ctx, E, size * pop * (0.55 + 0.45 * sq), 0.04, seed, tq, 40, 2);
      ctx.fillStyle = css(WHITE);
      ctx.fill();
      ctx.strokeStyle = css(PURPLE);
      ctx.lineWidth = 0.03;
      ctx.stroke();
      if (blink > 0.6) return;
      const pc = on(ox + look[0] * size * 0.5, oy + look[1] * size * 0.5);
      if (pc[2] < 0.12) return;
      capPath(ctx, poleOf(pc[0], pc[1]), size * 0.5, 0.05, seed + 5, tq, 32, 2);
      ctx.fillStyle = css(PURPLE);
      ctx.fill();
    };
    eye(-0.4, -0.2, 0.32, i * 5 + 1);
    eye(0.4, -0.16, 0.35, i * 5 + 2);
    // 삐뚤빼뚤 입
    ctx.strokeStyle = css(PURPLE, 0.9);
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    let pen = false;
    const mw = 0.13 + 0.03 * Math.sin(t * 3 + i);
    for (let k = 0; k <= 4; k++) {
      const q = on(-mw + (2 * mw * k) / 4, 0.55 + (k % 2 ? -0.05 : 0.05) * (0.6 + 0.4 * hash(i, k, tq)));
      if (q[2] < 0.1) { pen = false; continue; }
      if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
    }
    // 머리 위 삐죽 털
    pen = false;
    const tuft = [[-0.45, -0.72], [-0.6 + 0.04 * Math.sin(t * 4), -0.98], [-0.42, -0.84], [-0.4 + 0.04 * Math.cos(t * 3), -1.08]];
    for (const [ox, oy] of tuft) {
      const q = on(ox, oy);
      if (q[2] < 0.1) { pen = false; continue; }
      if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
    }
    ctx.stroke();
  } else if (kind === 'ring') {
    // 새까만 구에 과녁이 감겨 있다: 극 가까이에 가는 고리, 그 바깥에 결이 있는 굵은 띠, 뒤쪽은 색으로 덮인 모자.
    // 구가 이리저리 돌고(극이 가장자리까지 감), 고리는 숨 쉬듯 커졌다 작아지며, 띠는 극 쪽으로 다가왔다 물러난다.
    const P = poleOf(look[0] * 0.8, look[1] * 0.72 - 0.08);
    const alt = hash(i, 5, 91) < 0.5;
    const ringCol = alt ? YEL : HOT, bandCol = alt ? BLUE : LIME, backCol = alt ? LIME : PINK;
    // 뒤쪽 모자: 전체를 색으로 칠하고 들쭉날쭉한 검은 모자로 앞쪽을 덮음
    fillAll(ctx, css(backCol));
    capPath(ctx, P, 1.6 + 0.12 * Math.sin(t * 0.6 + i), 0.05, i * 19, tq, 72, 3);
    ctx.fillStyle = css(INK);
    ctx.fill();
    // 굵은 띠
    const bc = 1.05 + 0.28 * Math.sin(t * 0.85 + i * 1.3), bw = 0.26 + 0.06 * Math.sin(t * 1.3 + i);
    capPath(ctx, P, bc + bw / 2, 0.05, i * 11 + 1, tq, 64, 2);
    ctx.fillStyle = css(bandCol);
    ctx.fill();
    ctx.lineWidth = 0.013;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      latLine(ctx, P, bc + bw * (0.3 - 0.26 * k), 0.05, i * 13 + k, tq, 0, TAU, 64, 3);
      ctx.strokeStyle = css(k === 1 ? mix(bandCol, YEL, 0.55) : mix(bandCol, BLACK, 0.3), 0.75);
      ctx.stroke();
    }
    capPath(ctx, P, bc - bw / 2, 0.07, i * 11 + 2, tq, 64, 2);
    ctx.fillStyle = css(INK);
    ctx.fill();
    // 가는 고리
    const rr = 0.44 + 0.13 * Math.sin(t * 1.7 + i), rw = 0.13;
    capPath(ctx, P, rr, 0.06, i * 17 + 1, tq, 48, 2);
    ctx.fillStyle = css(ringCol);
    ctx.fill();
    capPath(ctx, P, Math.max(0.05, rr - rw), 0.09, i * 17 + 2, tq, 48, 2);
    ctx.fillStyle = css(INK);
    ctx.fill();
  } else if (kind === 'swirl') {
    // 삐뚤빼뚤 무지개 띠가 구 위의 한 점에서 번져 나가 뒤쪽까지 감긴다 — 띠마다 가는 테두리 선
    const cols = [PINK, BLUE, LIME, YEL, ORANGE, HOT, CYAN, YEL, BLUE, PINK];
    const P = poleOf(0.55 * Math.sin(t * 0.45 + i), 0.45 * Math.cos(t * 0.33 + i * 2));
    const flow = t * 0.7 + i * 0.5;
    const sh = Math.floor(flow), u = flow - sh;
    const R = 13, STEP = 0.2;
    const colAt = (k) => cols[(((k - sh) % cols.length) + cols.length) % cols.length];
    fillAll(ctx, css(colAt(R + 1)));
    ctx.lineWidth = 0.012;
    for (let k = R; k >= 0; k--) {
      const rho = (k + u) * STEP;
      if (rho < 0.04) continue;
      capPath(ctx, P, rho, 0.05 + 0.04 * hash(i, k - sh, 71), i * 17 + k - sh, tq, 48, 2);
      const col = colAt(k);
      ctx.fillStyle = css(col);
      ctx.fill();
      ctx.strokeStyle = css(mix(col, BLACK, 0.45), 0.7);
      ctx.stroke();
    }
  } else if (kind === 'liquid') {
    // 분홍 물이 찰랑이며 차 있는 공
    fillAll(ctx, css([58, 8, 78]));
    const fill = smoother(age / 1.2);
    const level = lerp(1.1, -0.28, fill) + 0.03 * Math.sin(t * 1.3);
    const g = ctx.createLinearGradient(0, level, 0, 1);
    g.addColorStop(0, css(PINK));
    g.addColorStop(1, css(HOT));
    ctx.beginPath();
    ctx.moveTo(-1.05, 1.05);
    for (let k = 0; k <= 18; k++) {
      const x = -1.05 + (2.1 * k) / 18;
      ctx.lineTo(x, level + 0.04 * Math.sin(x * 9 + t * 4) + 0.08 * wob(k * 1.9, i + 40, tq));
    }
    ctx.lineTo(1.05, 1.05);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    // 물결 무늬·방울
    ctx.strokeStyle = css(mix(PINK, WHITE, 0.55), 0.8);
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    for (let row = 1; row <= 3; row++) {
      const y = level + row * 0.13;
      for (let k = 0; k <= 12; k++) {
        const x = -0.8 + (1.6 * k) / 12;
        const yy = y + 0.025 * Math.sin(x * 11 + t * 3 + row);
        if (k) ctx.lineTo(x, yy); else ctx.moveTo(x, yy);
      }
    }
    ctx.stroke();
    // 가는 흰 빗금 (빛이 스치는 자국)
    ctx.strokeStyle = css(WHITE, 0.55);
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const x = -0.7 + 1.4 * hash(i, k, 52), y = level + 0.15 + 0.6 * hash(i, k, 53), L = 0.08 + 0.12 * hash(i, k, 54);
      if (Math.hypot(x, y) > 0.9) continue;
      ctx.moveTo(x, y); ctx.lineTo(x + L, y - L * 0.6);
    }
    ctx.stroke();
    ctx.fillStyle = css(mix(PINK, WHITE, 0.7));
    for (let k = 0; k < 3; k++) {
      const by = 0.9 - ((t * (0.25 + 0.1 * k) + hash(i, k, 50)) % 1) * (0.9 - level);
      if (by < level + 0.08) continue;
      blobPath(ctx, -0.35 + k * 0.33 + 0.05 * Math.sin(t * 2 + k), by, 0.06 + 0.03 * k, 0.12, i + k, tq);
      ctx.fill();
    }
  } else {
    // 슬라임: 위에서 흘러내리는 라임색 덩어리
    fillAll(ctx, css([14, 26, 8]));
    const grow = smoother(age / 1.0);
    ctx.beginPath();
    ctx.moveTo(-1.05, -1.05);
    ctx.lineTo(-1.05, -0.1);
    const D = 7;
    for (let k = 0; k < D; k++) {
      const x0 = -1.05 + (2.1 * k) / D, x1 = -1.05 + (2.1 * (k + 1)) / D, xm = (x0 + x1) / 2;
      const len = grow * (0.25 + 0.55 * hash(i, k, 61) + 0.1 * Math.sin(t * (0.8 + hash(i, k, 62)) + k));
      ctx.quadraticCurveTo(x0 + 0.04, -0.1 + len * 1.15, xm, -0.1 + len);
      ctx.quadraticCurveTo(x1 - 0.04, -0.1 + len * 1.15, x1, -0.1);
    }
    ctx.lineTo(1.05, -1.05);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -1, 0, 0.8);
    g.addColorStop(0, css(mix(LIME, WHITE, 0.25)));
    g.addColorStop(1, css(LIME));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = css(mix(LIME, BLACK, 0.3), 0.7);
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    for (let row = 0; row < 3; row++) {
      const y = -0.65 + row * 0.2;
      for (let k = 0; k <= 12; k++) {
        const x = -0.8 + (1.6 * k) / 12;
        const yy = y + 0.04 * Math.sin(x * 7 - t * 1.5 + row * 3) + 0.03 * wob(k, i + row, tq);
        if (k) ctx.lineTo(x, yy); else ctx.moveTo(x, yy);
      }
    }
    ctx.stroke();
    ctx.strokeStyle = css(mix(LIME, WHITE, 0.6), 0.85);
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (let row = 0; row < 3; row++) {
      const y = -0.75 + row * 0.2;
      for (let k = 0; k <= 12; k++) {
        const x = -0.75 + (1.5 * k) / 12;
        const yy = y + 0.03 * Math.sin(x * 8 + t * 2 + row * 2);
        if (k) ctx.lineTo(x, yy); else ctx.moveTo(x, yy);
      }
    }
    ctx.stroke();
  }
}

/* ───────────────────────── 할로윈 상자 면 ─────────────────────────
   '바뀌는 때 0초'면 처음부터 상자 속 고양이·쥐. 아니면 풍선처럼 격자로 켜졌다가 번쩍이며 바뀐다. */
function drawBoxFace(f, p) {
  const { ctx, w, h, t } = f;
  const i = Math.max(0, f.i | 0), n = Math.max(1, f.n | 0);
  const TH = setBoxTheme(p.theme);
  const style = boxStyle(f, p.chars);
  // 삼각 나선 기둥의 위 삼각형은 그림(큰 눈 / 박하사탕), 다른 상자의 윗면은 비워 둠
  const triTop = style.kind === 'spiral' && ((f.surface && f.surface.corners && f.surface.corners.length === 3) || f.face === 'top');
  if (f.face === 'top' && !triTop) return;
  const draw = (age) => {
    if (style.kind === 'door') drawDoor(f, p.theme, age);
    else if (style.kind === 'spiral') { if (triTop) drawSpiralTop(f, p.theme, age); else drawSpiralFace(f, bandSeg(f), p.theme, age); }
    else if (style.kind === 'pipe') drawPipe(f, style.pal, age);
    else if (style.kind === 'fall') drawFall(f, bandSeg(f), age, p.theme);
    else if (style.kind === 'chimney') drawChimney(f, bandSeg(f), age);
    else if (style.kind === 'band') drawBandFace(f, bandSeg(f), style.pal, age);
    else drawChaseBox(f, age);
  };
  if (p.swapAt <= 0) { draw(99); return; }
  // 격자 → 효과로 바뀌는 차례: 릴스(8.2~10.5초)처럼 액체가 위에서 내려오는 순서
  //   기둥 슬라임 폭포 → 슬라임 띠(위 상자) → 고양이와 쥐(큰 상자) → 호박 · 마녀 띠(옆 상자)
  //   (크리스마스: 기둥 눈 → 트리 띠(위 상자) → 고양이와 쥐 → 사탕 · 눈 띠)
  const stage = style.kind === 'fall' || style.kind === 'pipe' || style.kind === 'spiral' || style.kind === 'door' ? 0 : style.kind === 'chimney' ? 1
    : style.kind === 'band' ? ({ [TH.bands[1]]: 1, [TH.bands[0]]: 3, [TH.bands[2]]: 4 }[style.pal] ?? 3) : 2;
  const sw = p.swapAt + stage * FLOW_GAP;
  if (t < sw) { if (style.kind === 'chase' && t >= 0.1 + i * p.step && drawBoxGrid(f)) return; drawWall(f, { ...p, stem: false, wallAt: Math.min(p.wallAt, 0.1 + i * p.step) }); return; }
  draw(t - sw);
  const flash = Math.exp(-(t - sw) / 0.14);
  if (flash > 0.01) { ctx.fillStyle = css(WHITE, 0.9 * flash); ctx.fillRect(0, 0, w, h); }
}

/* ───────────────────────── 벽 ───────────────────────── */
export function drawWall(f, p) {
  const { ctx, w, h, t } = f;
  const idx = f.i | 0;
  const t0 = p.wallAt + idx * 0.2;                 // 벽 면마다 살짝 어긋나게
  if (t < t0) return;
  const off = wallOffAt(p);
  const a = 1 - smoothstep(off, off + 0.25, t);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (a > 0.004) {
    const wire = rgb(p.wire);
    const rows = 7;
    const cols = clamp(Math.round(rows * (w / h)), 2, 20);
    const cw = w / cols, chh = h / rows;
    const m = Math.min(cw, chh);
    const reveal = smoother((t - t0) / 0.9);
    // 아래에서 차오름
    ctx.beginPath();
    ctx.rect(0, h * (1 - reveal), w, h * reveal + 1);
    ctx.clip();
    const inset = m * 0.06;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) { const x = clamp(c * cw, inset, w - inset); ctx.moveTo(x, inset); ctx.lineTo(x, h - inset); }
    for (let r = 0; r <= rows; r++) { const y = clamp(r * chh, inset, h - inset); ctx.moveTo(inset, y); ctx.lineTo(w - inset, y); }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) glyph(ctx, glyphOf(idx * 50 + c, r), (c + 0.5) * cw, (r + 0.5) * chh, m * 0.17);
    }
    // 아래 두 줄은 푸른 흰빛 (바닥 쪽 반사광)
    const grad = (alpha) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, css(wire, alpha));
      g.addColorStop(0.68, css(wire, alpha));
      g.addColorStop(0.86, css([210, 220, 255], alpha));
      g.addColorStop(1, css([120, 150, 255], alpha));
      return g;
    };
    ctx.strokeStyle = grad(0.35 * a);
    ctx.lineWidth = Math.max(2, m * 0.13);
    ctx.stroke();
    ctx.strokeStyle = grad(a);
    ctx.lineWidth = Math.max(1, m * 0.05);
    ctx.stroke();
  }
  ctx.restore();

  // 슬라임 줄기: 벽 격자가 꺼진 뒤 이음매(벽이 하나면 가운데)를 따라 위에서 흘러내림
  if (!p.stem || t < off) return;
  let u = 0.5;
  if ((f.n | 0) > 1 && typeof f.uvToOut === 'function' && f.bounds) {
    const mid = (f.bounds.minX + f.bounds.maxX) / 2;
    const L = f.uvToOut(0, 0.5), R = f.uvToOut(1, 0.5);
    u = Math.abs(L[0] - mid) <= Math.abs(R[0] - mid) ? 0 : 1;
  }
  const grow = smoother((t - off) / 1.4);
  const len = h * 0.92 * grow;
  if (len < 2) return;
  const x0 = u * w;
  const half = Math.max(3, h * 0.06);
  const tq = Math.floor(t * BOIL);
  const edge = (y, side) => x0 + side * half * (1 + 0.35 * wob(y / h * 9, 77 + side, tq) + 0.25 * Math.sin(y / h * 14 - t * 2.5));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const S = 14;
  for (let k = 0; k <= S; k++) { const y = (len * k) / S; if (k) ctx.lineTo(edge(y, -1), y); else ctx.moveTo(edge(y, -1), y); }
  ctx.quadraticCurveTo(x0, len + half * 2.4, edge(len, 1), len);   // 둥근 방울 끝
  for (let k = S; k >= 0; k--) { const y = (len * k) / S; ctx.lineTo(edge(y, 1), y); }
  ctx.closePath();
  ctx.fillStyle = css(LIME);
  ctx.fill();
  ctx.strokeStyle = css(mix(LIME, WHITE, 0.45));
  ctx.lineWidth = Math.max(1, half * 0.18);
  ctx.stroke();
  // 줄기 속 노란 점
  ctx.fillStyle = css(YEL);
  for (let k = 0; k < 5; k++) {
    const y = ((hash(idx, k, 81) + t * 0.12) % 1) * len;
    ctx.beginPath();
    ctx.ellipse(x0, y, half * 0.28, half * 0.55, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ───────────────────────── 겨울 캐릭터 ─────────────────────────
   옛 미국 만화풍 크리스마스 그림(굵은 짙은 외곽선 · 납작한 색 · 크림/빨강/초록/금색 · 파이 조각 눈)을 본떠
   구 위에 그린다. 스노우글로브만 유리 속 풍경이라 평면 그림이고, 나머지는 무늬가 구 표면에 붙어 돈다. */
const CREAM = [255, 244, 222], XRED = [228, 38, 50], XGREEN = [20, 152, 92], PINE = [12, 112, 72];
const GOLD = [255, 198, 56], NAVY = [26, 52, 118], TEAL = [30, 138, 178], ICE = [176, 214, 240];
const CARROT = [255, 138, 36], BLUSH = [255, 150, 165], LINE = [38, 20, 36], SNOWSHADE = [186, 212, 238];

// 눈사람 얼빡 그림 속 두 눈 [중심 x, 중심 y, 가로 반지름, 세로 반지름] — 원(반지름 1) 좌표. snowface_raw.png 에서 재서 맞춤
const SNOWFACE_EYES = [[-0.43, -0.24, 0.27, 0.23], [0.54, -0.33, 0.26, 0.25]];
// 눈사람 얼굴 텍스처: 그림 + 깜빡이는 눈꺼풀 (평면 512×512, 원 좌표 → px = 256 + x·256)
let sfCanvas = null;
function snowfaceTex(im, b) {
  if (!sfCanvas) { sfCanvas = document.createElement('canvas'); sfCanvas.width = sfCanvas.height = 512; }
  const c = sfCanvas.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 512, 512);
  c.drawImage(im, 0, 0, 512, 512);
  if (b > 0.02) {
    c.setTransform(256, 0, 0, 256, 256, 256);              // 원 좌표(−1..1)로
    for (const [X, Y, RX, RY] of SNOWFACE_EYES) {
      c.save();
      c.beginPath(); c.ellipse(X, Y, RX * 1.08, RY * 1.08, 0, 0, TAU); c.clip();
      c.fillStyle = '#ffffff';
      c.fillRect(X - RX * 1.2, Y - RY * 1.2, RX * 2.4, RY * 2.4 * b);
      c.restore();
      if (b > 0.5) {
        c.beginPath(); c.ellipse(X, Y + RY * 0.1, RX * 0.8, RY * 0.35, 0, 0.15, Math.PI - 0.15);
        c.strokeStyle = '#120a14'; c.lineWidth = 0.035; c.lineCap = 'round'; c.stroke();
      }
    }
  }
  return sfCanvas;
}
// 평면 원 그림(텍스처)을 단위 구의 앞쪽에 감아 그린다.
//   텍스처 중심 = 구의 극, 텍스처 가장자리 = 극에서 SPHERE_SPAN 라디안. 극은 화면에서 (lx, ly) 쪽으로 기울고, roll 만큼 돈다.
const SPHERE_SPAN = 1.22, SPH_RINGS = 12, SPH_SEGS = 28;
function sphereTexture(ctx, tex, lx, ly, roll) {
  // 극 방향 P 와, z축을 P 로 돌리는 회전 (로드리게스)
  const P = dirOf(lx, ly);
  const kx = -P[1], ky = P[0], kl = Math.hypot(kx, ky);
  const ang = Math.acos(Math.max(-1, Math.min(1, P[2])));
  const ux = kl > 1e-9 ? kx / kl : 1, uy = kl > 1e-9 ? ky / kl : 0;
  const co = Math.cos(ang), si = Math.sin(ang);
  const rot = ([x, y, z]) => {                              // 축 (ux, uy, 0) 둘레로 ang
    const d = ux * x + uy * y;
    return [x * co + (uy * z) * si + ux * d * (1 - co), y * co + (-ux * z) * si + uy * d * (1 - co), z * co + (ux * y - uy * x) * si];
  };
  const S = tex.width / 2;
  const pt = (q, a) => {                                    // 텍스처 반지름 q(0..1), 방위 a → [화면 x, y, z, 텍스처 px x, y]
    const rho = q * SPHERE_SPAN, ca = Math.cos(a + roll), sa = Math.sin(a + roll);
    const v = rot([Math.sin(rho) * ca, Math.sin(rho) * sa, Math.cos(rho)]);
    return [v[0], v[1], v[2], S + q * Math.cos(a) * S, S + q * Math.sin(a) * S];
  };
  const rings = [];
  for (let r = 0; r <= SPH_RINGS; r++) {
    const row = [];
    for (let k = 0; k <= SPH_SEGS; k++) row.push(pt(r / SPH_RINGS, (k / SPH_SEGS) * TAU));
    rings.push(row);
  }
  for (let r = 0; r < SPH_RINGS; r++) {
    for (let k = 0; k < SPH_SEGS; k++) {
      const a = rings[r][k], b = rings[r][k + 1], c = rings[r + 1][k + 1], d = rings[r + 1][k];
      if (a[2] < 0 && b[2] < 0 && c[2] < 0 && d[2] < 0) continue;   // 뒤로 넘어간 조각
      texTri(ctx, tex, a, b, c);
      texTri(ctx, tex, a, c, d);
    }
  }
}
// 텍스처 삼각형 하나를 화면 삼각형으로 (이음매가 안 보이게 살짝 넓혀 자름)
function texTri(ctx, tex, p0, p1, p2) {
  const [x0, y0, , u0, v0] = p0, [x1, y1, , u1, v1] = p1, [x2, y2, , u2, v2] = p2;
  const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
  if (Math.abs(den) < 1e-9) return;
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / den;
  const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / den;
  const c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / den;
  const d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / den;
  const e = x0 - a * u0 - c * v0, f = y0 - b * u0 - d * v0;
  const mx = (x0 + x1 + x2) / 3, my = (y0 + y1 + y2) / 3, g = 1.06;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(mx + (x0 - mx) * g, my + (y0 - my) * g);
  ctx.lineTo(mx + (x1 - mx) * g, my + (y1 - my) * g);
  ctx.lineTo(mx + (x2 - mx) * g, my + (y2 - my) * g);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(tex, 0, 0);
  ctx.restore();
}
// 공 입체감: 왼쪽 위 하이라이트 + 가장자리·오른쪽 아래로 푸른 그늘
function sphereShade(ctx) {
  const sh = ctx.createRadialGradient(-0.3, -0.35, 0.1, 0, 0, 1.02);
  sh.addColorStop(0, 'rgba(255,255,255,0.28)');
  sh.addColorStop(0.5, 'rgba(255,255,255,0)');
  sh.addColorStop(0.82, 'rgba(70,100,170,0.12)');
  sh.addColorStop(1, 'rgba(40,60,130,0.55)');
  ctx.fillStyle = sh;
  ctx.fillRect(-1.05, -1.05, 2.1, 2.1);
  const hl = ctx.createRadialGradient(-0.42, -0.5, 0, -0.42, -0.5, 0.28);
  hl.addColorStop(0, 'rgba(255,255,255,0.55)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(-1.05, -1.05, 2.1, 2.1);
}

// 겨울 캐릭터 그림 (public/_sian/winter/)
const WPICS = {};
function winterPic(name) {
  if (typeof Image === 'undefined') return null;
  let im = WPICS[name];
  if (!im) { im = new Image(); im.src = '/_sian/winter/' + name; WPICS[name] = im; }
  return im.complete && im.naturalWidth ? im : null;
}

// 블렌더 스노우글로브 영상 (640×640, 구가 화면을 꽉 채움, 소리 없음, 반복). 모든 스노우글로브 원이 한 영상을 함께 씀
const GLOBE_SRC = '/_sian/snowglobe_loop.mp4';
let globeVid = null;
function globeVideo() {
  if (typeof document === 'undefined') return null;          // 테스트(노드)
  if (!globeVid) {
    globeVid = document.createElement('video');
    Object.assign(globeVid, { src: GLOBE_SRC, muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
    globeVid.play().catch(() => {});
  }
  if (globeVid.paused && globeVid.readyState >= 2) globeVid.play().catch(() => {});
  return globeVid.readyState >= 2 && globeVid.videoWidth ? globeVid : null;
}

const norm3 = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
const dirOf = (x, y) => { const d = Math.hypot(x, y); if (d > 0.97) { x *= 0.97 / d; y *= 0.97 / d; } return [x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))]; };
// 구 위의 점 c 에서의 접평면 좌표 (ox 오른쪽, oy 아래; 라디안쯤) → 구 위의 점
function frameAt(c) {
  const r = norm3([1 - c[0] * c[0], -c[0] * c[1], -c[0] * c[2]]);
  const dn = [c[1] * r[2] - c[2] * r[1], c[2] * r[0] - c[0] * r[2], c[0] * r[1] - c[1] * r[0]];
  return (ox, oy) => norm3([c[0] + r[0] * ox + dn[0] * oy, c[1] + r[1] * ox + dn[1] * oy, c[2] + r[2] * ox + dn[2] * oy]);
}
// 구 위의 점들 → 닫힌 도형 (뒤로 넘어간 점은 가장자리에 붙임)
function spPoly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((q, n) => {
    let x = q[0], y = q[1];
    if (q[2] < 0) { const L = Math.hypot(x, y) || 1; x /= L; y /= L; }
    else { x += jx(n, pts.length); y += jx(n + 50, pts.length); }
    if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath();
}
// 구 위의 점들 → 선 (보이는 부분만, 지금 경로에 덧붙임)
function spLine(ctx, pts) {
  let pen = false;
  for (const q of pts) {
    if (q[2] < 0.04) { pen = false; continue; }
    if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
  }
}
// 접평면 위 도형(점 목록 [ox, oy]) 을 구 위로
const onPts = (on, list) => list.map(([x, y]) => on(x, y));
function ellipsePts(cx, cy, rx, ry, K = 20, rot = 0) {
  const out = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    out.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return out;
}
function starPts(cx, cy, R, r, n, rot = -HALF_PI) {
  const out = [];
  for (let k = 0; k < n * 2; k++) {
    const a = rot + (k / (n * 2)) * TAU, rr = k % 2 ? r : R;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return out;
}
// 손그림 떨림: 꼭짓점마다 아주 조금씩 어긋나게 (그림이 바뀔 때마다 달라짐)
let boilT = 0;
const jx = (n, m) => 0.012 * (hash(n, m, boilT) - 0.5);
// 가는 긁힌 선 몇 가닥 (구 표면의 짧은 호) — 납작한 색 면이 심심하지 않게
function scratches(ctx, P, i, seed, col, n = 5, r0 = 0.4, r1 = 1.3) {
  ctx.strokeStyle = col;
  ctx.lineWidth = 0.009;
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const a0 = hash(i, k, seed) * TAU;
    latLine(ctx, P, lerp(r0, r1, hash(i, k, seed + 1)), 0.02, i * 3 + k + seed, boilT, a0, a0 + 0.25 + 0.6 * hash(i, k, seed + 2), 60);
  }
  ctx.stroke();
}
function speckles(ctx, P, i, seed, col, n = 14) {
  ctx.fillStyle = col;
  for (let k = 0; k < n; k++) {
    const q = sphPt(P, 0.3 + 2.4 * hash(i, k, seed), hash(i, k, seed + 1) * TAU);
    if (q[2] < 0.15) continue;
    ctx.beginPath();
    ctx.arc(q[0], q[1], (0.006 + 0.01 * hash(i, k, seed + 2)) * (0.5 + 0.5 * q[2]), 0, TAU);
    ctx.fill();
  }
}

const WINTER = {
  /* 박하사탕: 극에서 휘어 나가는 빨강·크림 바람개비 무늬가 빙글빙글 — 휘는 정도가 숨 쉬듯 바뀌어 최면 같다 */
  candy(ctx, t, i, age, tq) {
    boilT = tq;
    const P = poleOf(0.42 * Math.sin(t * 0.4 + i), 0.36 * Math.cos(t * 0.31 + i * 2));
    const N = 12, S = 30, RMAX = 2.95;
    const spin = t * 1.5 * (i % 2 ? -1 : 1) + i;
    const twist = 0.7 + 0.3 * Math.sin(t * 0.8 + i);
    const edge = (k) => { const out = []; for (let s = 0; s <= S; s++) { const rho = 0.001 + (RMAX * s) / S; out.push(sphPt(P, rho, spin + (k * TAU) / N + twist * rho)); } return out; };
    fillAll(ctx, css(CREAM));
    // 빨간 칸: 작은 네모 조각으로 나눠 칠한다 (뒤로 넘어가는 곳에서 모양이 찢어지지 않게)
    const lim = (q) => { if (q[2] >= 0) return q; const L = Math.hypot(q[0], q[1]) || 1; return [q[0] / L, q[1] / L]; };
    ctx.beginPath();
    for (let k = 0; k < N; k += 2) {
      const a = edge(k), b = edge(k + 1);
      for (let s = 0; s < S; s++) {
        if (a[s][2] < 0 && b[s][2] < 0 && a[s + 1][2] < 0 && b[s + 1][2] < 0) continue;
        const q0 = lim(a[s]), q1 = lim(a[s + 1]), q2 = lim(b[s + 1]), q3 = lim(b[s]);
        ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1]); ctx.lineTo(q3[0], q3[1]); ctx.closePath();
      }
    }
    ctx.fillStyle = css(XRED);
    ctx.fill();
    ctx.strokeStyle = css(XRED);
    ctx.lineWidth = 0.006;
    ctx.stroke();
    // 칸 사이 외곽선 + (홀수 번째 풍선은) 크림 칸 가운데 초록 실선
    ctx.strokeStyle = css(LINE);
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (let k = 0; k < N; k++) spLine(ctx, edge(k));
    ctx.stroke();
    if (i % 2 === 1) {
      ctx.strokeStyle = css(XGREEN);
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      for (let k = 1; k < N; k += 2) spLine(ctx, edge(k + 0.5).slice(3));
      ctx.stroke();
    }
    capPath(ctx, P, 0.1, 0, 0, 0, 16);
    ctx.fillStyle = css(XRED);
    ctx.fill();
    ctx.strokeStyle = css(LINE);
    ctx.lineWidth = 0.02;
    ctx.stroke();
  },

  /* 트리 장식: 빨강·초록 세로 줄무늬 공이 옆으로 굴러간다 (줄무늬가 가로로 지나감). 초록 줄엔 금색 별, 빨강 줄엔 크림 반짝이 */
  ornament(ctx, t, i, age, tq) {
    boilT = tq;
    const P = poleOf(0.2, -0.9);                        // 굴대: 위쪽으로 살짝 기울어 있음
    const spin = t * 1.15 * (i % 2 ? -1 : 1) + i * 0.7;
    const S = 24;
    const mer = (lon) => { const out = []; for (let s = 0; s <= S; s++) { const rho = 0.001 + (Math.PI - 0.002) * (s / S); out.push(sphPt(P, rho, lon + 0.05 * wob(rho * 2, i * 5 + Math.round((lon - spin) * 10), tq))); } return out; };
    const G = TAU / 3, wide = 0.8, thin = G / 2 - wide;
    fillAll(ctx, css(CREAM));
    const lune = (l0, l1, col) => {
      const mid = sphPt(P, HALF_PI, (l0 + l1) / 2);
      if (mid[2] < -0.35) return;
      spPoly(ctx, mer(l0).concat(mer(l1).reverse()));
      ctx.fillStyle = css(col);
      ctx.fill();
    };
    const edges = [];
    for (let g = 0; g < 3; g++) {
      const l = spin + g * G;
      lune(l, l + wide, XRED);
      lune(l + wide + thin, l + wide + thin + wide, XGREEN);
      edges.push(l, l + wide, l + wide + thin, l + wide + thin + wide);
    }
    ctx.strokeStyle = css(LINE, 0.75);
    ctx.lineWidth = 0.011;
    ctx.beginPath();
    for (const l of edges) spLine(ctx, mer(l));
    ctx.stroke();
    // 줄 속 결: 밝은 실선, 끊어진 짙은 선, 크림 줄 가운데 금색 점선
    ctx.lineWidth = 0.009;
    for (let g = 0; g < 3; g++) {
      const l = spin + g * G, lg0 = l + wide + thin;
      ctx.strokeStyle = css([255, 150, 160], 0.8);
      ctx.beginPath(); spLine(ctx, mer(l + 0.12).slice(2, -2)); ctx.stroke();
      ctx.strokeStyle = css([120, 230, 170], 0.8);
      ctx.beginPath(); spLine(ctx, mer(lg0 + 0.12).slice(2, -2)); ctx.stroke();
      ctx.setLineDash([0.14, 0.06]);
      ctx.strokeStyle = css(mix(XRED, BLACK, 0.4), 0.8);
      ctx.beginPath(); spLine(ctx, mer(l + wide - 0.1).slice(2, -2)); ctx.stroke();
      ctx.strokeStyle = css(mix(XGREEN, BLACK, 0.4), 0.8);
      ctx.beginPath(); spLine(ctx, mer(lg0 + wide - 0.1).slice(2, -2)); ctx.stroke();
      ctx.setLineDash([0.02, 0.07]);
      ctx.strokeStyle = css(GOLD);
      ctx.lineWidth = 0.02;
      ctx.beginPath(); spLine(ctx, mer(l + wide + thin / 2).slice(2, -2)); spLine(ctx, mer(lg0 + wide + thin / 2).slice(2, -2)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 0.009;
    }
    ctx.strokeStyle = css(LINE, 0.75);
    // 장식
    for (let g = 0; g < 3; g++) {
      const l = spin + g * G;
      // 빨강 줄: 크림색 네 갈래 반짝이 (가운데) + 위아래 작은 반짝이
      for (const [rho, size] of [[HALF_PI, 0.24], [HALF_PI - 0.62, 0.1], [HALF_PI + 0.62, 0.1]]) {
        const c = sphPt(P, rho, l + wide / 2);
        if (c[2] < 0.1) continue;
        spPoly(ctx, onPts(frameAt(c), starPts(0, 0, size, size * 0.28, 4)));
        ctx.fillStyle = css(CREAM);
        ctx.fill();
      }
      // 초록 줄: 금색 별 + 위아래 금색 점
      const lg = l + wide + thin + wide / 2;
      const c = sphPt(P, HALF_PI, lg);
      if (c[2] > 0.1) {
        spPoly(ctx, onPts(frameAt(c), starPts(0, 0, 0.22, 0.095, 5)));
        ctx.fillStyle = css(GOLD);
        ctx.fill();
        ctx.lineWidth = 0.01;
        ctx.stroke();
      }
      for (const rho of [HALF_PI - 0.6, HALF_PI + 0.6]) {
        const d = sphPt(P, rho, lg);
        if (d[2] < 0.1) continue;
        capPath(ctx, poleOf(d[0], d[1]), 0.075, 0, 0, 0, 14);
        ctx.fillStyle = css(GOLD);
        ctx.fill();
      }
    }
    // 꼭지 쪽 금색 테 (굴대 끝)
    speckles(ctx, P, i, 70, css(WHITE, 0.75), 16);
    capPath(ctx, P, 0.3, 0.05, i, tq, 30, 2);
    ctx.fillStyle = css(GOLD);
    ctx.fill();
    ctx.lineWidth = 0.011;
    ctx.stroke();
  },

  /* 눈 결정: 청록 공 위에 통통한 크림색 여섯 갈래 결정이 천천히 돌고, 둘레에 옛 그림풍 작은 결정들이 따라 돈다 */
  flake(ctx, t, i, age, tq) {
    boilT = tq;
    const g = ctx.createRadialGradient(-0.2, -0.25, 0.1, 0, 0, 1.05);
    g.addColorStop(0, css(mix(TEAL, WHITE, 0.18)));
    g.addColorStop(0.75, css(TEAL));
    g.addColorStop(1, css(mix(TEAL, NAVY, 0.55)));
    fillAll(ctx, g);
    const P = poleOf(0.3 * Math.sin(t * 0.5 + i), 0.24 * Math.cos(t * 0.41 + i * 2));
    const rot = t * 0.45 * (i % 2 ? -1 : 1) + i;
    const at = (x, y) => sphPt(P, Math.hypot(x, y), Math.atan2(y, x));
    const seg = (x0, y0, x1, y1) => { const out = []; for (let s = 0; s <= 4; s++) out.push(at(lerp(x0, x1, s / 4) + 0.02 * wob(s + x0 * 9, i + Math.round(y1 * 20), tq), lerp(y0, y1, s / 4) + 0.02 * wob(s + y0 * 9, i + Math.round(x1 * 20) + 9, tq))); return out; };
    // 둘레의 작은 결정 (반대로 돎)
    for (let k = 0; k < 6; k++) {
      const a = -rot * 0.6 + (k + 0.5) * (TAU / 6);
      const c = sphPt(P, 1.02 + 0.1 * (k % 2), a);
      if (c[2] < 0.12) continue;
      const on = frameAt(c), type = k % 3, R = 0.2;
      if (type < 2) {
        spPoly(ctx, onPts(on, ellipsePts(0, 0, R, R, 18)));
        ctx.fillStyle = css(type === 0 ? XRED : CREAM);
        ctx.fill();
        ctx.strokeStyle = css(mix(TEAL, NAVY, 0.8));
        ctx.lineWidth = 0.01;
        ctx.stroke();
      }
      ctx.strokeStyle = css(type === 1 ? TEAL : CREAM);
      ctx.lineWidth = 0.011;
      ctx.beginPath();
      const n = type === 2 ? 6 : 4;
      for (let m = 0; m < n; m++) {
        const b = rot + (m / n) * Math.PI, L = type === 2 ? R : R * 0.72;
        spLine(ctx, [on(-Math.cos(b) * L, -Math.sin(b) * L), on(Math.cos(b) * L, Math.sin(b) * L)]);
      }
      ctx.stroke();
    }
    // 큰 결정: 굵은 선을 두 번 (짙은 외곽선 → 크림)
    const segs = [];
    for (let k = 0; k < 6; k++) {
      const a = rot + (k * TAU) / 6, ca = Math.cos(a), sa = Math.sin(a);
      segs.push(seg(0, 0, ca * 0.74, sa * 0.74));
      for (const [d, len] of [[0.34, 0.24], [0.54, 0.17]]) {
        for (const sgn of [-1, 1]) {
          const b = a + sgn * (Math.PI / 3);
          segs.push(seg(ca * d, sa * d, ca * d + Math.cos(b) * len, sa * d + Math.sin(b) * len));
        }
      }
    }
    for (const [col, lw] of [[mix(TEAL, NAVY, 0.8), 0.152], [CREAM, 0.125]]) {
      ctx.strokeStyle = css(col);
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (const sg of segs) spLine(ctx, sg);
      ctx.stroke();
    }
    // 결정 안쪽 하늘색 실선
    ctx.strokeStyle = css(ICE);
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const a = rot + (k * TAU) / 6; spLine(ctx, seg(Math.cos(a) * 0.12, Math.sin(a) * 0.12, Math.cos(a) * 0.66, Math.sin(a) * 0.66)); }
    ctx.stroke();
    scratches(ctx, P, i, 80, css(mix(TEAL, WHITE, 0.55), 0.8), 7, 0.85, 1.5);
    scratches(ctx, P, i, 84, css(mix(TEAL, NAVY, 0.6), 0.8), 4, 0.9, 1.4);
    // 작은 흰 점 (눈)
    ctx.fillStyle = css(CREAM);
    for (let k = 0; k < 9; k++) {
      const c = sphPt(P, 0.5 + 1.3 * hash(i, k, 21), rot * 0.3 + hash(i, k, 22) * TAU);
      if (c[2] < 0.15) continue;
      ctx.beginPath();
      ctx.arc(c[0], c[1], 0.011 * (0.5 + 0.5 * c[2]), 0, TAU);
      ctx.fill();
    }
  },

  /* 눈사람 얼굴: 얼굴만 공 가득 크게(광각으로 바짝 찍은 듯) — 이리저리 돌아본다. 파이 조각 눈 · 당근 코 · 숯 입 · 분홍 볼 */
  snowman(ctx, t, i, age, tq, look, blink, pop) {
    // 제미나이로 뽑은 우리 눈사람 얼빡(snowface.png)을 구(공) 표면에 감아 그린다:
    //   가장자리로 갈수록 눌려 보이고, 얼굴이 할로윈 눈알처럼 두리번거리며 공이 살짝 굴러가고, 빛·그늘로 입체감
    const im = winterPic('snowface.png');
    if (im) {
      const tex = snowfaceTex(im, blinkOf(t, i));          // 깜빡임까지 그린 평면 얼굴 (512×512)
      const lk = lookAt(t, i);
      ctx.save();
      ctx.scale(pop, pop);
      fillAll(ctx, '#f4f8ff');                               // 얼굴 밖(옆·뒤쪽) 눈덩이
      sphereTexture(ctx, tex, lk[0] * 0.32, lk[1] * 0.26, 0.04 * Math.sin(t * 1.7 + i));
      sphereShade(ctx);
      ctx.restore();
      return;
    }
    boilT = tq;
    const SNOW = [255, 251, 242];
    fillAll(ctx, css(SNOW));
    const sg = ctx.createRadialGradient(0.1, -0.25, 0.2, 0, 0, 1.08);
    sg.addColorStop(0, css(WHITE));
    sg.addColorStop(0.72, css(SNOW));
    sg.addColorStop(0.92, css([226, 238, 252]));
    sg.addColorStop(1, css(SNOWSHADE));
    fillAll(ctx, sg);
    const turn = lookAt(t * 0.75 + 5, i + 3);
    const c = dirOf(turn[0] * 0.42, turn[1] * 0.34 - 0.02);
    const on0 = frameAt(c), Z = 1.8;                 // 얼굴을 크게 당겨 찍음: 가운데가 부풀고 가장자리로 갈수록 눌림
    const on = (x, y) => on0(x * Z, y * Z);
    // 눈덩이 결: 긁힌 선과 점 (고개를 돌리면 같이 움직임)
    { const PF = poleOf(c[0], c[1]);
      scratches(ctx, PF, i, 90, css([150, 190, 230], 0.9), 7, 0.7, 1.5);
      speckles(ctx, PF, i, 94, css([140, 180, 226], 0.9), 16); }
    // 볼
    for (const sx of [-1, 1]) {
      if (on(sx * 0.6, 0.18)[2] < 0.12) continue;
      spPoly(ctx, onPts(on, ellipsePts(sx * 0.6, 0.18, 0.15, 0.12, 16)));
      ctx.fillStyle = css(BLUSH);
      ctx.fill();
      ctx.strokeStyle = css([255, 90, 130], 0.85);
      ctx.lineWidth = 0.009;
      ctx.beginPath();
      for (const d of [-0.06, 0, 0.06]) spLine(ctx, onPts(on, [[sx * 0.6 + d - 0.03, 0.22], [sx * 0.6 + d + 0.03, 0.14]]));
      ctx.stroke();
    }
    // 파이 조각 눈: 길쭉한 까만 눈, 보는 쪽 반대편이 쐐기꼴로 파여 있다
    const cut = Math.atan2(look[1], look[0]) + Math.PI;
    const ry = 0.25 * Math.max(0.12, 1 - blink) * pop, rx = 0.15 * pop;
    for (const sx of [-1, 1]) {
      const ex = sx * 0.3, ey = -0.3;
      if (on(ex, ey)[2] < 0.12) continue;
      spPoly(ctx, onPts(on, ellipsePts(ex, ey, rx, ry, 22)));
      ctx.fillStyle = css(LINE);
      ctx.fill();
      if (blink < 0.5) {
        spPoly(ctx, onPts(on, [[ex, ey], [ex + Math.cos(cut - 0.38) * 0.2, ey + Math.sin(cut - 0.38) * 0.3], [ex + Math.cos(cut + 0.38) * 0.2, ey + Math.sin(cut + 0.38) * 0.3]]));
        ctx.save();
        ctx.clip();
        spPoly(ctx, onPts(on, ellipsePts(ex, ey, rx + 0.01, ry + 0.01, 22)));
        ctx.fillStyle = css(SNOW);
        ctx.fill();
        ctx.restore();
      }
      // 눈썹
      ctx.strokeStyle = css(LINE);
      ctx.lineWidth = 0.013;
      ctx.beginPath();
      spLine(ctx, onPts(on, [[ex - 0.13, ey - 0.33], [ex, ey - 0.39], [ex + 0.13, ey - 0.33]]));
      ctx.stroke();
    }
    // 숯 입: 웃는 호를 따라 점 여섯
    ctx.fillStyle = css(LINE);
    const grin = 0.5 + 0.04 * Math.sin(t * 2.4 + i);
    for (let k = 0; k < 6; k++) {
      const a = lerp(0.5, Math.PI - 0.5, k / 5);
      const mx = Math.cos(a) * grin, my = 0.12 + Math.sin(a) * grin * 0.82;
      if (on(mx, my)[2] < 0.1) continue;
      spPoly(ctx, onPts(on, ellipsePts(mx, my, 0.052, 0.052, 10)));
      ctx.fill();
    }
    // 당근 코: 얼굴 한가운데에서 비스듬히 튀어나옴 (고개를 돌린 쪽으로 더 길게)
    const base = on(0, 0.03);
    if (base[2] > 0.05) {
      const dx = c[0] * 0.75 + 0.3, dy = c[1] * 0.5 + 0.12;
      const L = Math.hypot(dx, dy) || 1, len = 0.58 + 0.3 * Math.min(1, L);
      const ux = dx / L, uy = dy / L, hw = 0.22 * (0.6 + 0.4 * base[2]);
      const tipx = base[0] + ux * len, tipy = base[1] + uy * len;
      ctx.beginPath();
      ctx.moveTo(base[0] - uy * hw, base[1] + ux * hw);
      ctx.quadraticCurveTo(base[0] - ux * hw * 1.2, base[1] - uy * hw * 1.2, base[0] + uy * hw, base[1] - ux * hw);
      ctx.lineTo(tipx, tipy);
      ctx.closePath();
      ctx.fillStyle = css(CARROT);
      ctx.fill();
      ctx.strokeStyle = css(mix(CARROT, BLACK, 0.55));
      ctx.lineWidth = 0.013;
      ctx.stroke();
      ctx.lineWidth = 0.01;
      ctx.beginPath();
      for (const f of [0.3, 0.52]) {
        const px = base[0] + ux * len * f, py = base[1] + uy * len * f, w2 = hw * (1 - f) * 0.7;
        ctx.moveTo(px + uy * w2, py - ux * w2);
        ctx.lineTo(px + uy * w2 * 0.1, py - ux * w2 * 0.1);
      }
      ctx.stroke();
      ctx.strokeStyle = css([255, 200, 120], 0.9);
      ctx.beginPath();
      ctx.moveTo(base[0] + ux * len * 0.12 - uy * hw * 0.35, base[1] + uy * len * 0.12 + ux * hw * 0.35);
      ctx.lineTo(base[0] + ux * len * 0.6 - uy * hw * 0.12, base[1] + uy * len * 0.6 + ux * hw * 0.12);
      ctx.stroke();
    }
  },

  /* 스노우글로브: 유리 공 속 밤 풍경 — 눈 언덕, 층층이 전나무, 빨간 집과 굴뚝 연기, 초승달. 눈이 내리다 가끔 흔들린 듯 휘돈다 */
  globe(ctx, t, i, age, tq) {
    // 블렌더에서 만든 스노우글로브 영상(8초 반복)이 준비되면 그걸 원 안에 꽉 채워 그린다. 아직 안 됐으면 아래 손그림 글로브
    const v = globeVideo();
    if (v) { ctx.drawImage(v, -1, -1, 2, 2); return; }
    boilT = tq;
    const g = ctx.createLinearGradient(0, -1, 0, 0.6);
    g.addColorStop(0, css(NAVY));
    g.addColorStop(1, css(mix(NAVY, TEAL, 0.75)));
    fillAll(ctx, g);
    ctx.strokeStyle = css(LINE);
    // 초승달
    ctx.save();
    ctx.beginPath();
    ctx.rect(-2, -2, 4, 4);
    ctx.arc(-0.07, -0.66, 0.14, 0, TAU);
    ctx.clip('evenodd');
    ctx.beginPath();
    ctx.arc(0, -0.62, 0.16, 0, TAU);
    ctx.fillStyle = css(GOLD);
    ctx.fill();
    ctx.restore();
    const tree = (x, y, hgt, col, line) => {
      const wdt = hgt * 0.42;
      ctx.fillStyle = css([122, 74, 44]);
      ctx.fillRect(x - hgt * 0.05, y - hgt * 0.12, hgt * 0.1, hgt * 0.14);
      for (let k = 0; k < 3; k++) {
        const top = y - hgt + k * hgt * 0.25, bot = top + hgt * 0.46, hw = wdt * (0.55 + 0.225 * k);
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + hw + jx(k, 31), bot + jx(k, 32));
        ctx.quadraticCurveTo(x + hw * 0.5, bot + hgt * 0.07, x + jx(k, 33), bot - hgt * 0.03);
        ctx.quadraticCurveTo(x - hw * 0.5, bot + hgt * 0.07, x - hw + jx(k, 34), bot + jx(k, 35));
        ctx.closePath();
        ctx.fillStyle = css(col);
        ctx.fill();
        if (line) {
          ctx.lineWidth = line; ctx.stroke();
          ctx.save();
          ctx.strokeStyle = css(mix(col, WHITE, 0.45), 0.85);
          ctx.lineWidth = 0.009;
          ctx.beginPath();
          for (let m = 0; m < 4; m++) { const fx = x + hw * (-0.55 + 0.37 * m), fy = bot - hgt * 0.05; ctx.moveTo(fx, fy); ctx.lineTo(lerp(fx, x, 0.45), fy - hgt * 0.16); }
          ctx.stroke();
          ctx.restore();
        }
      }
    };
    // 뒤쪽 작은 나무들
    tree(-0.66, 0.42, 0.42, mix(PINE, NAVY, 0.3), 0);
    tree(0.72, 0.44, 0.36, mix(PINE, NAVY, 0.3), 0);
    tree(0.02, 0.4, 0.4, mix(PINE, NAVY, 0.3), 0);
    // 눈 언덕
    ctx.beginPath();
    ctx.moveTo(-1.05, 0.42);
    ctx.bezierCurveTo(-0.6, 0.26, -0.2, 0.34, 0.1, 0.44);
    ctx.bezierCurveTo(0.4, 0.52, 0.7, 0.36, 1.05, 0.4);
    ctx.lineTo(1.05, 1.05);
    ctx.lineTo(-1.05, 1.05);
    ctx.closePath();
    const hg = ctx.createLinearGradient(0, 0.3, 0, 1);
    hg.addColorStop(0, css(WHITE));
    hg.addColorStop(1, css([196, 222, 250]));
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = css([120, 170, 230], 0.9);
    ctx.lineWidth = 0.009;
    ctx.beginPath();
    for (let m = 0; m < 5; m++) { const x0 = -0.75 + 0.33 * m + 0.1 * hash(i, m, 3), y0 = 0.6 + 0.07 * (m % 3); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + 0.1, y0 - 0.03 + jx(m, 36), x0 + 0.22, y0 + 0.01); }
    ctx.stroke();
    // 하늘의 별 (가는 십자)
    ctx.strokeStyle = css([255, 240, 190], 0.9);
    ctx.beginPath();
    for (let m = 0; m < 7; m++) { const sx = -0.8 + 1.6 * hash(i, m, 41), sy = -0.85 + 0.75 * hash(i, m, 42), r = 0.02 + 0.025 * hash(i, m, 43) * (0.6 + 0.4 * Math.sin(t * 2 + m)); if (Math.hypot(sx, sy) > 0.9) continue; ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy); ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r); }
    ctx.stroke();
    ctx.strokeStyle = css(LINE, 0.8);
    // 집
    const hx = 0.36, hy = 0.5, hw = 0.22, hh = 0.25;
    ctx.lineWidth = 0.011;
    ctx.fillStyle = css(XRED);
    ctx.fillRect(hx + hw * 0.4, hy - hh - 0.26, 0.08, 0.2);       // 굴뚝
    ctx.strokeRect(hx + hw * 0.4, hy - hh - 0.26, 0.08, 0.2);
    ctx.beginPath();
    ctx.rect(hx - hw, hy - hh, hw * 2, hh);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();                                              // 눈 덮인 지붕
    ctx.moveTo(hx - hw - 0.06, hy - hh + 0.01);
    ctx.lineTo(hx, hy - hh - 0.24);
    ctx.lineTo(hx + hw + 0.06, hy - hh + 0.01);
    ctx.quadraticCurveTo(hx + hw * 0.5, hy - hh + 0.07, hx, hy - hh + 0.01);
    ctx.quadraticCurveTo(hx - hw * 0.5, hy - hh + 0.07, hx - hw - 0.06, hy - hh + 0.01);
    ctx.closePath();
    ctx.fillStyle = css(CREAM);
    ctx.fill();
    ctx.stroke();
    const glow = 0.85 + 0.15 * Math.sin(t * 3 + i);
    ctx.fillStyle = css(mix(GOLD, WHITE, 0.2 * glow));            // 창문
    ctx.fillRect(hx - hw * 0.72, hy - hh * 0.72, hw * 0.5, hh * 0.42);
    ctx.strokeRect(hx - hw * 0.72, hy - hh * 0.72, hw * 0.5, hh * 0.42);
    ctx.fillStyle = css(PINE);                                    // 문
    ctx.fillRect(hx + hw * 0.2, hy - hh * 0.78, hw * 0.44, hh * 0.78);
    ctx.strokeRect(hx + hw * 0.2, hy - hh * 0.78, hw * 0.44, hh * 0.78);
    // 굴뚝 연기 (꼬불꼬불 올라감)
    ctx.strokeStyle = css(CREAM, 0.9);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    for (let k = 0; k <= 14; k++) {
      const u = k / 14, x = hx + hw * 0.4 + 0.04 + 0.09 * Math.sin(u * 7 - t * 1.6) * u + u * 0.1, y = hy - hh - 0.28 - u * 0.5;
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = css(LINE);
    // 앞쪽 큰 전나무 (살랑살랑)
    ctx.save();
    ctx.translate(-0.34, 0.56);
    ctx.rotate(0.03 * Math.sin(t * 1.3 + i));
    tree(0, 0, 0.92, XGREEN, 0.011);
    ctx.fillStyle = css(CREAM);                                   // 가지 위 눈
    for (const [x, y, r] of [[-0.12, -0.5, 0.04], [0.1, -0.32, 0.045], [-0.2, -0.14, 0.045], [0.16, -0.1, 0.04], [0, -0.68, 0.035]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
    ctx.restore();
    // 눈: 천천히 내리다가 7초마다 흔들린 듯 휘돈다
    const ph = (t + i * 1.7) % 7, shake = Math.exp(-ph / 1.6);
    ctx.fillStyle = css(WHITE);
    for (let k = 0; k < 30; k++) {
      const sp = 0.1 + 0.1 * hash(i, k, 5);
      let x = -0.95 + 1.9 * hash(i, k, 6) + 0.05 * Math.sin(t * (0.8 + hash(i, k, 7)) + k);
      let y = -1 + ((t * sp + hash(i, k, 8) * 2) % 2);
      const a = shake * (2.2 + 2 * hash(i, k, 9)) * (1.2 - Math.hypot(x, y));
      const ca = Math.cos(a), sa = Math.sin(a);
      [x, y] = [x * ca - y * sa, x * sa + y * ca];
      ctx.beginPath();
      ctx.arc(x, y, 0.016 + 0.018 * hash(i, k, 10), 0, TAU);
      ctx.fill();
    }
  },
};
