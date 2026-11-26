// 삼각기둥 나선 — 앞에 보이는 두 면(같은 박스의 사각형 두 장)과 위 삼각형 면 하나.
//   앞 두 면은 한 줄로 이어(띠 좌표) 무늬가 앞 모서리를 넘어 빙글빙글 감고 올라가고,
//   기둥 둘레를 도는 작은 캐릭터들은 뒷면(안 보이는 세 번째 면)으로 돌아갈 때 사라졌다가 다시 나온다.
//   할로윈: 보라 안개 · 라임 마법 가루 나선 + 유령 · 박쥐, 위 삼각형 = 두리번거리며 깜빡이는 큰 눈
//   크리스마스: 빨강·흰 사탕 지팡이 줄무늬(이발소 간판처럼) + 눈 + 종 · 선물, 위 삼각형 = 도는 박하사탕
// 그림: 제미나이로 우리 그림체 그대로 뽑아 오린 것 (_sian/halloween/box/cut_spiral.py)
import { css } from './_shared.js';

const HW = '/_sian/halloween/box/', XM = '/_sian/winter/box/';
const PICS = {};
function pic(src) {
  if (typeof Image === 'undefined') return null;
  let im = PICS[src];
  if (!im) { im = new Image(); im.src = src; PICS[src] = im; }
  return im.complete && im.naturalWidth ? im : null;
}
const TAU = Math.PI * 2;
const fract = (v) => v - Math.floor(v);
const hash = (k) => fract(Math.sin(k * 127.1 + 311.7) * 43758.5453);

// 나선 기울기: 기둥 한 바퀴(둘레 = 보이는 두 면 × 1.5) 돌 때 올라가는 높이
const PITCH = 0.55;
const perimOf = (W) => W * 1.5;

/* 앞 두 면 (띠 좌표: 가로 = 면 높이 단위, 세로 0..1). seg = 이 면의 띠 구간 */
export function drawSpiralFace(f, seg, theme, age) {
  const { ctx, w, h, t } = f;
  const X = theme === 'winter';
  const sx = w / seg.len, W = seg.W, per = perimOf(W), slope = PITCH / per;
  ctx.save();
  ctx.scale(sx, h);
  ctx.translate(-seg.x0, 0);
  const x0 = seg.x0, x1 = seg.x0 + seg.len;
  if (X) candyStripes(ctx, x0, x1, t, slope, sx, h);
  else hauntedSwirl(ctx, x0, x1, t, slope, sx, h);
  riders(ctx, t, W, per, sx, h, X);
  if (X) snow(ctx, x0, x1, t, sx, h);
  // 면 음영: 오른쪽 면은 살짝 어둡게, 바깥 가장자리로 갈수록 어둡게 → 삼각기둥 입체
  const side = seg.x0 > 1e-6 ? 1 : 0;
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  const edge = 'rgba(0,0,0,0.38)', mid = side ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0)';
  if (side) { g.addColorStop(0, mid); g.addColorStop(1, edge); } else { g.addColorStop(0, edge); g.addColorStop(0.75, mid); g.addColorStop(1, 'rgba(255,255,255,0.06)'); }
  ctx.fillStyle = g;
  ctx.fillRect(x0, 0, seg.len, 1);
  ctx.restore();
  // 켜질 때 아래에서 위로 차오름
  if (age < 1.2) {
    const k = Math.max(0, Math.min(1, age / 1.2));
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h * (1 - k));
  }
}

// 크리스마스: 빨강·흰 대각 줄무늬가 위로 감아 올라감 (짙은 외곽선 + 줄마다 윤기)
function candyStripes(ctx, x0, x1, t, slope, sx, h) {
  const band = 0.16;                                // 줄 하나 두께(세로)
  const off = -t * 0.12;                            // 줄무늬가 위로 감아 올라감
  ctx.fillStyle = '#fbf6ef';
  ctx.fillRect(x0, 0, x1 - x0, 1);
  const lw = 3 / h;
  // 줄: v = y + x*slope 가 일정한 선을 따라 (오른쪽으로 갈수록 위로 → 감아 올라가는 나선)
  const vMin = x0 * slope - 1, vMax = 1 + x1 * slope + 1;
  const n0 = Math.floor((vMin - off) / band) - 1, n1 = Math.ceil((vMax - off) / band) + 1;
  for (let n = n0; n <= n1; n++) {
    const v = off + n * band;
    const red = ((n % 2) + 2) % 2 === 0;
    const quad = (a, b) => { ctx.beginPath(); ctx.moveTo(x0 - 0.05, a - (x0 - 0.05) * slope); ctx.lineTo(x1 + 0.05, a - (x1 + 0.05) * slope); ctx.lineTo(x1 + 0.05, b - (x1 + 0.05) * slope); ctx.lineTo(x0 - 0.05, b - (x0 - 0.05) * slope); ctx.closePath(); };
    if (red) {
      quad(v, v + band); ctx.fillStyle = '#d7262e'; ctx.fill();
      quad(v + band * 0.12, v + band * 0.3); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill();     // 윤기
    } else {
      quad(v + band * 0.4, v + band * 0.55); ctx.fillStyle = 'rgba(160,210,170,0.35)'; ctx.fill();   // 흰 줄 속 연한 박하색
    }
    ctx.beginPath();
    ctx.moveTo(x0 - 0.05, v - (x0 - 0.05) * slope); ctx.lineTo(x1 + 0.05, v - (x1 + 0.05) * slope);
    ctx.lineWidth = lw; ctx.strokeStyle = '#3a0b10'; ctx.stroke();
  }
}

// 할로윈: 짙은 보라 바탕에 보라 안개 띠와 라임 마법 가루 띠가 물결치며 감아 올라감
function hauntedSwirl(ctx, x0, x1, t, slope, sx, h) {
  ctx.fillStyle = css([22, 8, 38]);
  ctx.fillRect(x0, 0, x1 - x0, 1);
  const band = 0.42, off = -t * 0.09;
  const n0 = Math.floor((x0 * slope - 1 - off) / band) - 1, n1 = Math.ceil((2 + x1 * slope - off) / band) + 1;
  const S = 24;
  const ribbon = (v, th, col, wob) => {
    ctx.beginPath();
    for (let k = 0; k <= S; k++) { const x = x0 - 0.05 + (x1 - x0 + 0.1) * k / S; ctx.lineTo(x, v - x * slope + wob * Math.sin(x * 19 + t * 2.1 + v * 7)); }
    for (let k = S; k >= 0; k--) { const x = x0 - 0.05 + (x1 - x0 + 0.1) * k / S; ctx.lineTo(x, v + th - x * slope + wob * Math.sin(x * 17 - t * 1.7 + v * 5)); }
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  };
  for (let n = n0; n <= n1; n++) {
    const v = off + n * band;
    ribbon(v, band * 0.42, 'rgba(150,80,220,0.55)', 0.012);         // 보라 안개
    ribbon(v + band * 0.06, band * 0.16, 'rgba(200,140,255,0.35)', 0.008);
    ribbon(v + band * 0.6, band * 0.07, 'rgba(170,255,60,0.85)', 0.006); // 라임 마법 줄
  }
  // 라임 가루 반짝이: 나선 줄을 따라 위로
  for (let k = 0; k < 26; k++) {
    const r = hash(k), q = fract(r * 7.3 + t * 0.07);
    const x = x0 + (x1 - x0) * fract(r * 13.1 + t * 0.05);
    const y = 1.05 - q * 1.1;
    const tw = 0.5 + 0.5 * Math.sin(t * 6 + k);
    ctx.save(); ctx.translate(x, y); ctx.scale(1 / sx, 1 / h);
    ctx.fillStyle = `rgba(200,255,120,${0.25 + 0.6 * tw})`;
    const s = h * 0.005 * (1 + tw);
    ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

// 눈: 천천히 내리며 살랑
function snow(ctx, x0, x1, t, sx, h) {
  for (let k = 0; k < 40; k++) {
    const r = hash(k + 50);
    const x = x0 + (x1 - x0) * fract(r * 17.3) + 0.01 * Math.sin(t * 1.3 + k);
    const y = fract(r * 5.1 + t * (0.05 + 0.04 * hash(k + 9))) * 1.1 - 0.05;
    ctx.save(); ctx.translate(x, y); ctx.scale(1 / sx, 1 / h);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(0, 0, h * (0.003 + 0.004 * hash(k + 3)), 0, TAU); ctx.fill();
    ctx.restore();
  }
}

// 나선을 타고 오르는 캐릭터: 둘레 위치 p 가 보이는 두 면(0..W) 안일 때만 보이고, 뒷면으로 가면 사라짐
const TRIP = 10, N_RIDERS = 7, TURNS = 2.2, RIDER_TALL = 0.14;
function riders(ctx, t, W, per, sx, h, X) {
  for (let k = 0; k < N_RIDERS; k++) {
    const u = fract(t / TRIP + k / N_RIDERS);
    const p = (u * TURNS * per + k * per * 0.37) % per;
    if (p > W + RIDER_TALL) continue;
    const y = 1.12 - 1.24 * u + 0.015 * Math.sin(t * 3 + k);
    let src, flip = 1, rot = 0;
    if (X) {
      if (k % 2 === 0) { const fr = [0, 1, 2, 1][Math.floor(t * 5 + k) % 4]; src = XM + `spiral_bell_${fr}.png`; }
      else { src = XM + `spiral_gift_${(k >> 1) % 3}.png`; rot = 0.12 * Math.sin(t * 8 + k); }
    } else {
      if (k % 2 === 0) { src = HW + `spiral_ghost_${(k >> 1) % 3}.png`; rot = 0.1 * Math.sin(t * 2.5 + k); }
      else { const fr = [0, 1, 2, 1][Math.floor(t * 9 + k) % 4]; src = HW + `spiral_bat_${fr}.png`; }
    }
    const im = pic(src);
    if (!im) continue;
    // 앞 모서리(가운데)에서 가장 가깝게 → 조금 크게, 바깥 가장자리로 갈수록 작게
    const depth = 1 - Math.min(1, Math.abs(p - W / 2) / (W / 2));
    const tall = RIDER_TALL * (0.85 + 0.25 * depth);
    const k2 = (tall * h) / Math.max(im.naturalWidth * 0.8, im.naturalHeight);
    ctx.save();
    ctx.translate(p, y);
    ctx.scale(1 / sx, 1 / h);
    ctx.rotate(rot);
    ctx.scale(k2 * flip, k2);
    ctx.shadowColor = X ? 'rgba(255,240,200,0.7)' : 'rgba(190,120,255,0.8)';
    ctx.shadowBlur = h * 0.01 / k2;
    ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
    ctx.restore();
  }
}

/* 위 삼각형 면: 내접원에 맞춰 큰 눈(할로윈) / 박하사탕(크리스마스) */
export function drawSpiralTop(f, theme, age) {
  const { ctx, w, h, t } = f;
  const X = theme === 'winter';
  const tri = f.shape && f.shape.length >= 3 ? f.shape : [[0, 0], [w, 0], [w / 2, h]];
  // 내접원 (다각형이면 꼭짓점 평균 중심 + 가장 가까운 변까지 거리)
  let cx, cy, r;
  if (tri.length === 3) {
    const [A, B, C] = tri, a = Math.hypot(B[0] - C[0], B[1] - C[1]), b = Math.hypot(A[0] - C[0], A[1] - C[1]), c = Math.hypot(A[0] - B[0], A[1] - B[1]);
    const s = a + b + c;
    cx = (a * A[0] + b * B[0] + c * C[0]) / s; cy = (a * A[1] + b * B[1] + c * C[1]) / s;
    const area = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) / 2;
    r = (2 * area) / s;
  } else {
    cx = tri.reduce((q, p) => q + p[0], 0) / tri.length; cy = tri.reduce((q, p) => q + p[1], 0) / tri.length;
    r = Infinity;
    for (let i = 0; i < tri.length; i++) {
      const P = tri[i], Q = tri[(i + 1) % tri.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
      r = Math.min(r, Math.abs((Q[0] - P[0]) * (P[1] - cy) - (P[0] - cx) * (Q[1] - P[1])) / L);
    }
  }
  const pop = Math.min(1, Math.max(0, age / 0.6));
  r *= 0.96 * (pop < 1 ? 1 - Math.pow(1 - pop, 3) : 1);
  ctx.save();
  ctx.fillStyle = X ? css([120, 14, 24]) : css([22, 8, 38]);
  ctx.fillRect(0, 0, w, h);
  // 은은한 후광
  const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.8);
  g.addColorStop(0, X ? 'rgba(255,220,220,0.35)' : 'rgba(170,255,60,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  if (r > 2) {
    if (X) drawMint(ctx, cx, cy, r, t);
    else drawEye(ctx, cx, cy, r, t);
  }
  ctx.restore();
}

function drawMint(ctx, cx, cy, r, t) {
  const im = pic(XM + 'mint.png');
  if (!im) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.8);
  const s = (2 * r) / im.naturalWidth;
  ctx.scale(s, s);
  ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
  ctx.restore();
  // 반짝
  for (let k = 0; k < 3; k++) {
    const a = t * 0.9 + k * 2.1, tw = Math.max(0, Math.sin(t * 2.3 + k * 2));
    const x = cx + Math.cos(a) * r * 0.62, y = cy + Math.sin(a) * r * 0.62, s = r * 0.12 * tw;
    if (s < 0.5) continue;
    ctx.fillStyle = `rgba(255,255,255,${0.9 * tw})`;
    ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.25, y - s * 0.25); ctx.lineTo(x + s, y); ctx.lineTo(x + s * 0.25, y + s * 0.25);
    ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.25, y + s * 0.25); ctx.lineTo(x - s, y); ctx.lineTo(x - s * 0.25, y - s * 0.25); ctx.closePath(); ctx.fill();
  }
}

// 큰 눈: 흰자 위에서 눈동자가 이곳저곳 휙휙 보다가(잠깐씩 멈춤) 가끔 깜빡
function drawEye(ctx, cx, cy, r, t) {
  const white = pic(HW + 'eye_white.png'), iris = pic(HW + 'eye_iris.png');
  if (!white || !iris) return;
  // 시선: 1.6초마다 새 목표, 사이를 빠르게 옮겨 감
  const step = 1.6, k = Math.floor(t / step), q = (t / step) - k;
  const tgt = (n) => { const a = hash(n) * TAU, d = 0.15 + 0.2 * hash(n + 99); return [Math.cos(a) * d, Math.sin(a) * d]; };
  const A = tgt(k - 1), B = tgt(k), m = Math.min(1, q / 0.12), e = m * m * (3 - 2 * m);
  const lx = A[0] + (B[0] - A[0]) * e, ly = A[1] + (B[1] - A[1]) * e;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  const sw = (2 * r) / Math.max(white.naturalWidth, white.naturalHeight);
  ctx.drawImage(white, cx - white.naturalWidth * sw / 2, cy - white.naturalHeight * sw / 2, white.naturalWidth * sw, white.naturalHeight * sw);
  const ir = r * 0.56, si = (2 * ir) / iris.naturalWidth;
  ctx.drawImage(iris, cx + lx * r - ir, cy + ly * r - ir, iris.naturalWidth * si, iris.naturalHeight * si);
  // 깜빡: 4.3초마다 0.22초 (위아래 눈꺼풀이 가운데서 만남)
  const bq = (t % 4.3) / 0.22;
  const close = bq < 1 ? Math.sin(bq * Math.PI) : 0;
  if (close > 0.01) {
    ctx.fillStyle = css([110, 40, 170]);
    ctx.fillRect(cx - r, cy - r, 2 * r, r * close);
    ctx.fillRect(cx - r, cy + r - r * close, 2 * r, r * close);
    ctx.strokeStyle = css([40, 10, 60]); ctx.lineWidth = r * 0.06;
    ctx.beginPath(); ctx.moveTo(cx - r, cy - r + r * close); ctx.lineTo(cx + r, cy - r + r * close); ctx.moveTo(cx - r, cy + r - r * close); ctx.lineTo(cx + r, cy + r - r * close); ctx.stroke();
  }
  ctx.restore();
  // 테두리
  ctx.strokeStyle = css([40, 10, 60]); ctx.lineWidth = r * 0.07;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
}
