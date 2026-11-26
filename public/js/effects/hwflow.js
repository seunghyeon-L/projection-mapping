// 할로윈 상자 — 흐르는 띠 상자 · 파이프 (인스타 릴스 레퍼런스의 나머지 상자들).
// 릴스를 프레임별로 보면: 상자 옆면이 손그림 물결 띠(지층처럼 여러 겹)로 칠해져 있고 그 띠가 옆으로 계속 흐른다.
// 가장자리에는 X 무늬 타일이 한 줄, 불빛이 타일을 따라 걸어간다. 상자 사이는 파이프로 이어져 그 안을 액체가 타고 흐른다.
// 띠 그림·기둥 부품은 제미나이로 뽑은 할로윈 버전을 쓰고, 흐름·타일·파이프·슬라임 줄기는 코드로 그린다.
// 같은 박스의 두 면은 한 줄로 이어 그리므로 모서리를 넘어 띠가 끊기지 않고 흐른다.
import { smoother, css, mix } from './_shared.js';
import { drawSantaPillar, pillarGeo } from './hwsanta.js';

const HW = '/_sian/halloween/box/', XM = '/_sian/winter/box/';
const PICS = {};
function pic(src) {
  if (typeof Image === 'undefined') return null;
  let im = PICS[src];
  if (!im) { im = new Image(); im.src = src; PICS[src] = im; }
  return im.complete && im.naturalWidth ? im : null;
}

// 띠 상자 종류: 그림 · 타일 줄 위치 · 색(타일·파이프)
export const BANDS = {
  pumpkin: { file: HW + 'band_pumpkin.png', tiles: 'bottom', base: [255, 140, 30], light: [255, 226, 40], dark: [46, 14, 0] },
  slime: { file: HW + 'band_slime.png', tiles: 'top', base: [124, 232, 52], light: [235, 255, 90], dark: [10, 34, 0] },
  witch: { file: HW + 'band_witch.png', tiles: 'bottom', base: [150, 60, 255], light: [255, 90, 220], dark: [22, 0, 44] },
  // 크리스마스
  candy: { file: XM + 'band_candy.png', tiles: 'bottom', base: [228, 38, 50], light: [255, 244, 222], dark: [60, 4, 10] },
  pine: { file: XM + 'band_pine.png', tiles: 'top', base: [20, 152, 92], light: [255, 198, 56], dark: [2, 30, 14] },
  snow: { file: XM + 'band_snow.png', tiles: 'bottom', base: [70, 140, 220], light: [235, 248, 255], dark: [6, 16, 46] },
};
const WHITE = [255, 255, 255];
const FLOW = 0.12;     // 띠가 흐르는 빠르기 (면 너비/초) — 릴스 13.6→14.0초에 띠 경계가 면 너비의 약 5% 이동
const TILE_H = 0.13;   // 타일 줄 높이 (면 높이 대비) — 릴스 위 상자: 면 높이의 약 13%
const TILES_PER_FACE = 6;
const ZOOM = 1.4;      // 띠 그림 확대 — 릴스는 한 면에 색 띠 3겹 + 검은 띠 2겹쯤 (제미나이 그림은 7겹이라 가운데만 크게)

/* 띠 상자 한 면. seg = 이 면이 상자 띠에서 차지하는 구간 { x0, len, W } (높이 1 단위) */
export function drawBandFace(f, seg, kind, age) {
  const { ctx, w, h, t } = f;
  const B = BANDS[kind] || BANDS.pumpkin;
  const open = smoother(age / 0.6);
  ctx.save();
  ctx.fillStyle = css(B.dark);
  ctx.fillRect(0, 0, w, h);
  const sx = w / seg.len, sy = h;                          // 띠 단위 → 이 면 px
  const top = B.tiles === 'top';
  const y0 = top ? TILE_H : 0, y1 = top ? 1 : 1 - TILE_H;   // 물결 띠 영역
  const im = pic(B.file);
  if (im) {
    // 그림 한 장의 너비(띠 단위): 띠 영역 높이에 맞춘 비율. 좌우 반전을 번갈아 이어 붙여 이음매 없이 흐르게
    const bh = y1 - y0, ih = bh * ZOOM, tw = (im.naturalWidth / im.naturalHeight) * ih;
    const off = t * FLOW;
    const fill = open;                                     // 켜질 때 위에서 아래로 차오름
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0 * sy, w, (bh * fill) * sy);
    ctx.clip();
    // 세로로 가는 조각마다 살짝 출렁이게 (액체 느낌)
    const SL = 24, a0 = seg.x0, a1 = seg.x0 + seg.len;
    for (let s = 0; s < SL; s++) {
      const xa = a0 + (seg.len * s) / SL, xb = a0 + (seg.len * (s + 1)) / SL;
      const wob = Math.sin(xa * 7 + t * 2.2) * 0.008;
      ctx.save();
      ctx.beginPath();
      ctx.rect((xa - a0) * sx - 0.5, y0 * sy, (xb - xa) * sx + 1, bh * sy);
      ctx.clip();
      const k0 = Math.floor((xa + off) / tw) - 1, k1 = Math.floor((xb + off) / tw) + 1;
      for (let k = k0; k <= k1; k++) {
        const left = k * tw - off;                         // 띠 좌표에서 이 그림의 왼쪽
        ctx.save();
        ctx.translate((left - a0) * sx, (y0 - (ih - bh) / 2 + wob) * sy);
        if (k & 1) { ctx.translate(tw * sx, 0); ctx.scale(-1, 1); }
        ctx.drawImage(im, 0, 0, tw * sx, ih * sy);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  tileRow(ctx, w, h, t, seg, B, top ? 0 : (1 - TILE_H) * h, TILE_H * h, open);
  // 모서리 선
  ctx.strokeStyle = css(mix(B.light, WHITE, 0.4), 0.9);
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.012);
  ctx.strokeRect(0, 0, w, h);
  ctx.restore();
}

// X 무늬 타일 한 줄 — 불빛이 타일을 따라 걸어간다 (띠 전체 기준 번호라서 모서리를 넘어 이어짐)
function tileRow(ctx, w, h, t, seg, B, y, th, open) {
  const n = Math.max(2, Math.round(TILES_PER_FACE * seg.len));
  const tw = w / n, g = Math.min(tw, th) * 0.12;
  const first = Math.round(seg.x0 * TILES_PER_FACE);
  const step = Math.floor(t * 4);
  ctx.save();
  ctx.fillStyle = css(B.dark);
  ctx.fillRect(0, y, w, th);
  for (let k = 0; k < n; k++) {
    const id = first + k;
    const lit = ((id + step) % 4 === 0);                   // 4칸마다 하나씩 불이 들어와 옆으로 걸어감
    const on = ((id + Math.floor(t * 1.5)) % 2 === 0);     // X 무늬는 칸마다 번갈아 깜빡
    const x = k * tw;
    const a = open;
    ctx.fillStyle = css(lit ? B.light : mix(B.base, B.dark, 0.35), a);
    ctx.fillRect(x + g, y + g, tw - 2 * g, th - 2 * g);
    ctx.strokeStyle = css(lit ? WHITE : B.light, 0.9 * a);
    ctx.lineWidth = Math.max(1, g * 0.6);
    ctx.strokeRect(x + g * 1.8, y + g * 1.8, tw - g * 3.6, th - g * 3.6);
    if (on) {
      ctx.beginPath();
      ctx.moveTo(x + g * 2.4, y + g * 2.4); ctx.lineTo(x + tw - g * 2.4, y + th - g * 2.4);
      ctx.moveTo(x + tw - g * 2.4, y + g * 2.4); ctx.lineTo(x + g * 2.4, y + th - g * 2.4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* 기둥 = 마녀의 성 돌기둥 (제미나이로 뽑은 부품: 머리 pillar_cap · 벽돌 몸통 pillar_shaft · 받침 pillar_base).
   기둥 면마다 위에 머리, 아래에 받침, 사이에 벽돌을 쌓고, 머리에서 넘친 슬라임 줄기가 벽돌을 타고 받침까지 계속 흘러내린다.
   같은 박스의 두 면이면 오른쪽 면을 어둡게 해서 네모난 기둥의 입체(빛 받는 면 / 그늘진 면)가 보이게 한다.
   켜질 때는 머리에서 슬라임이 쏟아져 내려와 받침에 닿는다(POUR 초). */
const POUR = 1.6;          // 머리에서 받침까지 슬라임이 내려오는 시간(초)
const STREAM_SPEED = 0.18; // 줄기 속 방울이 내려가는 빠르기 (면 높이/초)
const LIME = [124, 232, 52], LIME_HI = [214, 255, 120], OUTLINE = [34, 14, 50], ORANGE = [255, 140, 30];
export function drawFall(f, seg, age, theme = 'halloween') {
  const { ctx, w, h, t } = f;
  const X = theme === 'winter', dir = X ? XM : HW;
  // 크리스마스: 기둥은 그림 없이(검은 바탕) 산타만 다니는 길 — 그을음 연기와 함께 나와 살금살금 내려감
  if (X) {
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    if (seg) drawSantaPillar(ctx, w, h, t, seg, pillarGeo(f, seg));
    ctx.restore();
    return;
  }
  const cap = pic(dir + 'pillar_cap.png'), shaft = pic(dir + 'pillar_shaft.png'), base = pic(dir + 'pillar_base.png');
  ctx.save();
  ctx.fillStyle = css([18, 6, 30]);
  ctx.fillRect(0, 0, w, h);
  if (!cap || !shaft || !base) { ctx.restore(); return; }
  // 부품 높이: 두 면짜리 기둥이면 두 면 평균 너비(면 높이 단위)로 재서 양쪽 면의 머리·벽돌·받침 높이를 같게 맞춤
  //   (비스듬히 보여 좁아 보이는 면은 그림이 가로로만 줄어듦 = 실제 원근)
  const U = seg && seg.W > seg.len + 1e-6 ? (seg.W / 2) * h : w;
  const capH = U * cap.naturalHeight / cap.naturalWidth;      // 머리 + 흘러넘친 슬라임
  const capBody = capH * (X ? CAP_BODY_X : 0.47);            // 머리 돌 부분 (그 아래는 흘러내린 슬라임 / 고드름)
  const baseH = U * base.naturalHeight / base.naturalWidth;
  const baseTop = h - baseH * 0.72;                           // 받침 위 슬라임이 고인 높이
  // 벽돌 몸통: 위아래로 이어 쌓기
  const th = U * shaft.naturalHeight / shaft.naturalWidth;
  for (let y = capBody * 0.9; y < h; y += th) ctx.drawImage(shaft, 0, y, w, th + 1);
  // 슬라임 줄기 (머리 아래 → 받침): 면마다 2줄기, 굵기·위치는 면 번호로 정해짐
  const fill = Math.min(1, age / POUR);
  const y0 = capBody, yEnd = y0 + (baseTop - y0) * fill;
  const tq = Math.floor(t * 5);
  if (X) snowfall(ctx, w, h, t, y0, yEnd, f.i | 0);
  for (let k = 0; k < (X ? 0 : 2); k++) {
    const cx = w * (k ? 0.68 : 0.3) + w * 0.06 * Math.sin((f.i | 0) * 3.1 + k * 2);
    const half = w * (k ? 0.07 : 0.1);
    if (yEnd <= y0 + 2) continue;
    const edge = (y, sgn) => cx + sgn * half * (1 + 0.25 * Math.sin(y / h * 31 + k * 4 + sgn * 1.7 - t * 3));
    ctx.beginPath();
    const S = 40;
    for (let n = 0; n <= S; n++) { const y = y0 + (yEnd - y0) * n / S; if (n) ctx.lineTo(edge(y, -1), y); else ctx.moveTo(edge(y, -1), y); }
    ctx.quadraticCurveTo(cx, yEnd + half * 2.2, edge(yEnd, 1), yEnd);       // 둥근 방울 끝
    for (let n = S; n >= 0; n--) { const y = y0 + (yEnd - y0) * n / S; ctx.lineTo(edge(y, 1), y); }
    ctx.closePath();
    ctx.fillStyle = css(LIME);
    ctx.fill();
    ctx.strokeStyle = css(OUTLINE);
    ctx.lineWidth = Math.max(1.5, w * 0.018);
    ctx.stroke();
    // 줄기 속 밝은 선 + 아래로 흘러가는 방울
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = css(LIME_HI, 0.9);
    ctx.lineWidth = Math.max(1, w * 0.014);
    ctx.beginPath();
    for (let n = 0; n <= S; n++) { const y = y0 + (yEnd - y0) * n / S, x = cx - half * 0.45 + half * 0.12 * Math.sin(y / h * 23 + tq); if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.fillStyle = css(LIME_HI);
    const gap = h * 0.09, off = (t * STREAM_SPEED * h + k * gap * 0.5) % gap;
    for (let y = y0 + off; y < yEnd; y += gap) { ctx.beginPath(); ctx.ellipse(cx + half * 0.15, y, half * 0.28, half * 0.45, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // 받침 · 머리 (머리의 흘러넘친 슬라임이 줄기 윗부분을 덮음)
  ctx.drawImage(base, 0, h - baseH, w, baseH);
  if (fill >= 1) {                                            // 받침에 닿은 뒤 고인 슬라임(눈)이 은은히 빛남
    const GL = X ? [220, 240, 255] : LIME;
    const g = ctx.createRadialGradient(w / 2, baseTop, 0, w / 2, baseTop, w * 0.7);
    g.addColorStop(0, css(GL, 0.35 + 0.15 * Math.sin(t * 3)));
    g.addColorStop(1, css(GL, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, baseTop - w * 0.7, w, w * 1.4);
  }
  ctx.drawImage(cap, 0, 0, w, capH);
  // 머리 가운데 장식(호박 / 리스)이 촛불처럼 깜빡
  const fl = 0.35 + 0.25 * Math.sin(t * 9) * Math.sin(t * 5.3 + 1) + 0.15 * Math.sin(t * 17);
  const px = w * 0.497, py = capH * (X ? CAP_GLOW_Y_X : 0.294), pr = w * 0.22;
  const GC = X ? [255, 200, 90] : ORANGE;
  const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
  pg.addColorStop(0, css(GC, Math.max(0, fl) * (X ? 0.7 : 1)));
  pg.addColorStop(1, css(GC, 0));
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = pg;
  ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  ctx.globalCompositeOperation = 'source-over';
  // 그늘진 면 (같은 박스의 오른쪽 면) — 네모 기둥의 입체
  if (seg && seg.x0 > 1e-6) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(0, 0, w, h); }
  // 모서리 빛: 빛 받는 면의 오른쪽 끝(기둥 모서리)에 가는 밝은 선
  else if (seg && seg.W > seg.len + 1e-6) { ctx.fillStyle = 'rgba(230,200,255,0.35)'; ctx.fillRect(w - Math.max(1.5, w * 0.025), 0, Math.max(1.5, w * 0.025), h); }
  ctx.restore();
}

// 크리스마스 기둥: 벽돌 앞으로 눈이 흩날리며 내림 (켜질 때는 위에서부터 내려옴)
const CAP_BODY_X = 0.53, CAP_GLOW_Y_X = 0.41;   // 크리스마스 기둥 머리 그림에서 돌 부분 끝 · 리스 높이 (그림을 보고 맞춤)
function snowfall(ctx, w, h, t, y0, yEnd, seed) {
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y0, w, Math.max(0, yEnd - y0)); ctx.clip();
  const N = Math.round(26 * (h / Math.max(1, w)) / 4);
  for (let k = 0; k < N; k++) {
    const r1 = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453, u = r1 - Math.floor(r1);
    const r2 = Math.sin(k * 39.346 + seed * 11.135) * 24634.6345, v = r2 - Math.floor(r2);
    const sp = 0.05 + 0.06 * v;                                  // 면 높이/초
    const y = y0 + (((v + t * sp) % 1) * (h - y0));
    const x = w * (0.08 + 0.84 * u) + w * 0.08 * Math.sin(t * (0.8 + v) + k);
    const r = Math.max(1.2, w * (0.018 + 0.03 * u));
    ctx.fillStyle = `rgba(255,255,255,${0.75 + 0.25 * v})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* 파이프: 길쭉한 사각형 면. 긴 쪽을 따라 액체 덩어리와 마디 선이 흘러간다 (세로면 위→아래, 가로면 왼→오른) */
export function drawPipe(f, kind, age) {
  const { ctx, w, h, t } = f;
  const B = BANDS[kind] || BANDS.witch;
  const open = smoother(age / 0.6);
  const vertical = h >= w;
  const L = vertical ? h : w, T = vertical ? w : h;        // 길이 · 굵기 (px)
  ctx.save();
  if (vertical) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }   // 긴 쪽을 가로(오른쪽 = 흐르는 쪽)로
  const grow = L * open;                                   // 켜질 때 한쪽 끝에서부터 차오름
  ctx.beginPath(); ctx.rect(0, 0, grow, T); ctx.clip();
  // 관 몸통: 가운데가 밝은 둥근 관
  const g = ctx.createLinearGradient(0, 0, 0, T);
  g.addColorStop(0, css(mix(B.base, B.dark, 0.5)));
  g.addColorStop(0.5, css(mix(B.base, WHITE, 0.25)));
  g.addColorStop(1, css(mix(B.base, B.dark, 0.5)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, T);
  // 안을 흐르는 액체 덩어리 (속도 = 관 굵기 × 2.5 / 초)
  const sp = T * 2.5, gap = T * 1.6;
  const off = (t * sp) % gap;
  ctx.fillStyle = css(B.light, 0.95);
  for (let x = -gap + off; x < L + gap; x += gap) {
    ctx.beginPath();
    ctx.ellipse(x, T / 2, T * 0.42, T * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 흐르는 마디 선 (릴스 파이프의 ||| 무늬)
  ctx.strokeStyle = css(WHITE, 0.85);
  ctx.lineWidth = Math.max(1, T * 0.06);
  ctx.beginPath();
  const dg = T * 0.55, doff = (t * sp * 0.6) % dg;
  for (let x = doff; x < L; x += dg) { ctx.moveTo(x, T * 0.18); ctx.lineTo(x, T * 0.34); ctx.moveTo(x, T * 0.66); ctx.lineTo(x, T * 0.82); }
  ctx.stroke();
  // 관 가장자리 선 · 양 끝 이음쇠
  ctx.strokeStyle = css(mix(B.light, WHITE, 0.5));
  ctx.lineWidth = Math.max(1, T * 0.07);
  ctx.beginPath(); ctx.moveTo(0, T * 0.06); ctx.lineTo(L, T * 0.06); ctx.moveTo(0, T * 0.94); ctx.lineTo(L, T * 0.94); ctx.stroke();
  ctx.fillStyle = css(mix(B.base, B.dark, 0.2));
  for (const x of [0, L - T * 0.35]) {
    ctx.fillRect(x, 0, T * 0.35, T);
    ctx.strokeRect(x, T * 0.03, T * 0.35, T * 0.94);
  }
  ctx.restore();
}
