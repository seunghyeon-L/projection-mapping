// 크리스마스 — 굴뚝 · 산타 · 선물 (사용자 수정본: 위 작은 상자 = 굴뚝, 기둥 = 산타가 다니는 길, 큰 상자 = 선물 상자)
//   굴뚝과 맞닿은 기둥 오른쪽 면(파란 면)에서 퀘퀘한 그을음 연기와 함께 산타가 튀어나와
//   기둥 꼭대기로 올라가 모서리를 넘어 왼쪽 면으로 가고, 가장자리 뒤로 숨었다 빼꼼 내다보며 살금살금 내려와
//   바닥에서 자루를 안고 오른쪽 선물 상자로 가 들여다보다가, 상자 속에서 울며 벽을 치는 진저맨을 보고
//   깜짝 놀라("!") 펄쩍 뛰고는 허둥지둥 왼쪽으로 줄행랑. CYCLE 초마다 반복.
// 산타는 유니티 3D 에셋을 블렌더로 움직여 렌더한 시트(santa3d_*.png), 없으면 제미나이 그림(santa_*.png).
// 좌표: 기둥 · 굴뚝 · 선물 상자 모두 '띠 좌표'(같은 박스 두 면을 이어 붙임, 가로 = 면 높이 단위, 세로 0..1).
import { css } from './_shared.js';
import { solveHomography, applyH } from '../homography.js';

const BASE = '/_sian/winter/box/';
const PICS = {};
function pic(name) {
  if (typeof Image === 'undefined') return null;
  let im = PICS[name];
  if (!im) { im = new Image(); im.src = BASE + name; PICS[name] = im; }
  return im.complete && im.naturalWidth ? im : null;
}
export const CYCLE = 22;                                 // 한 바퀴(초): 산타 0~20.4 · 쉼 20.4~22
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const lerp = (a, b, k) => a + (b - a) * k;
// 살금살금: n 걸음으로 나눠, 걸음마다 멈칫했다가 조심스럽게 내딛음
const tiptoe = (p, n) => { p = clamp01(p) * n; const k = Math.floor(p), f = p - k; return Math.min(1, (k + ease(Math.max(0, (f - 0.35) / 0.65))) / n); };

/* 산타의 지금 상태 (기둥 띠 좌표). a = 왼쪽 면 너비, W = 두 면 너비 합,
   g = 실제 배치에서 잰 값 { yc: 굴뚝 꼭대기 높이, xPop: 굴뚝이 기둥에 걸친 가운데, xB: 바닥에서 선물 상자 바로 앞 } (pillarGeo) */
export function santaAt(t, a, W, g) {
  const u = ((t % CYCLE) + CYCLE) % CYCLE;
  if (typeof g === 'number') g = { yc: g };
  const yc = g.yc, xPop = g.xPop ?? a + (W - a) * 0.55, yTop = 0.17, yBot = YBOT;
  const xB = g.xB ?? W - 0.08, xL = Math.min(a * 0.5, xB);               // 내려오는 줄은 선물 상자를 가리지 않는 곳
  const seg = (t0, t1) => clamp01((u - t0) / (t1 - t0));
  if (u < 1.2) return null;                                                       // 연기만
  if (u < 2.8) { const k = seg(1.2, 1.7); return { pose: 'santa_pop', x: xPop, y: yc, s: ease(k) * (1 + 0.15 * Math.sin(Math.min(1, k) * Math.PI)), bob: Math.sin(u * 14) * 0.006 }; }   // 연기 속에서 튀어나와 콜록
  if (u < 4.6) { const k = ease(seg(2.8, 4.6)); return { pose: 'santa_sneak', x: lerp(xPop, a + (W - a) * 0.4, k), y: lerp(yc, yTop, k), s: 1, flip: 1 }; }       // 기둥 꼭대기로
  if (u < 6.2) { const k = ease(seg(4.6, 6.2)); return { pose: 'santa_sneak', x: lerp(a + (W - a) * 0.4, xL, k), y: yTop, s: 1, flip: 1 }; }                     // 모서리 넘어 왼쪽 면으로
  if (u < 7.8) { const k = tiptoe(seg(6.2, 7.8), 3); return { pose: 'santa_down', x: xL, y: lerp(yTop, 0.38, k), s: 1 }; }                                         // 살금살금
  if (u < 8.5) { const k = ease(seg(7.8, 8.5)); return { pose: 'santa_sneak', x: lerp(xL, -0.2, k), y: 0.38, s: 1, flip: 1 }; }                                    // 휙 숨음 (기둥 왼쪽 가장자리 뒤로)
  if (u < 9.4) return null;                                                                                                                                         // 숨어 있음
  if (u < 10.8) { const k = Math.sin(seg(9.4, 10.8) * Math.PI); return { pose: 'santa_down', x: lerp(-0.12, 0.03, k), y: 0.4, s: 1 }; }                           // 빼꼼
  if (u < 11.6) { const k = ease(seg(11.0, 11.6)); return u < 11.0 ? null : { pose: 'santa_give', x: lerp(-0.15, xL, k), y: 0.42, s: 1, flip: 1 }; }               // 다시 나옴
  if (u < 15.0) { const k = tiptoe(seg(11.6, 15.0), 6); return { pose: 'santa_down', x: xL, y: lerp(0.42, yBot, k), s: 1 }; }                                       // 조심조심 내려감
  if (u < 16.2) { const k = ease(seg(15.0, 16.2)); return { pose: 'santa_give', x: lerp(xL, xB, k), y: yBot, s: 1 }; }                                             // 자루 안고 선물 상자로
  if (u < 17.4) { const k = seg(16.2, 17.4); return { pose: 'santa_give', x: xB + 0.015 * ease(k), y: yBot, s: 1, still: 5, lean: 0.12 * ease(k * 2) }; }         // 멈춰서 상자 속을 기웃
  if (u < 18.6) { const k = seg(17.4, 18.6); return { pose: 'santa_shock', x: xB - 0.04 * ease(k * 3), y: yBot - 0.09 * Math.sin(Math.PI * clamp01(k * 2.5)), s: 1, shake: 1 - k, bang: k }; }   // 진저맨 보고 깜짝! 펄쩍
  if (u < 20.6) { const k = seg(18.6, 20.6); return { pose: 'santa_run', x: lerp(xB - 0.04, -0.32, k * k), y: yBot, s: 1, dust: k }; }               // 허둥지둥 줄행랑
  return null;
}
// 그을음 연기 세기 (0..1): 튀어나올 때 짙게, 나머지는 굴뚝에서 피어오르는 정도
export function smokeAt(t) {
  const u = ((t % CYCLE) + CYCLE) % CYCLE;
  if (u < 1.2) return 0.3 + 0.7 * ease(u / 1.2);
  if (u < 4) return 1 - 0.6 * ease((u - 1.2) / 2.8);
  return 0.35;
}
// 선물 상자 속 영상: 블렌더 렌더(cookie_box.mp4)가 있으면 그것, 없으면 제미나이 영상(cookie_escape.mp4). 소리 없이 반복
const VIDEOS = ['cookie_box.mp4', 'cookie_escape.mp4'];
let gvid = null, gtry = 0;
export function giftVideo() {
  if (typeof document === 'undefined') return null;
  if (!gvid || (gvid.error && gtry < VIDEOS.length)) {
    if (gvid && gvid.error) gtry++;
    if (gtry >= VIDEOS.length) return null;
    gvid = document.createElement('video');
    Object.assign(gvid, { src: BASE + VIDEOS[gtry], muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
    gvid.play().catch(() => {});
  }
  if (gvid.paused && gvid.readyState >= 2) gvid.play().catch(() => {});
  return gvid.readyState >= 2 && gvid.videoWidth ? gvid : null;
}

/* 기둥 면에 산타 + 연기 (띠 좌표로 그림 — 두 면에 걸쳐 이어짐). seg = 이 면의 띠 구간, yc = 굴뚝 꼭대기 높이 */
// 3D 산타 스프라이트 시트 (유니티 에셋 'LOW POLY CHRISTMAS PACK + SANTA CLAUS' 를 블렌더로 움직여 렌더: blender-mcp-addon/santa_sprites.py)
//   pop = 정면 손 흔들며 콜록 · sneak = 왼쪽 보며 살금살금 · down = 정면 팔 벌려 조심조심 · give = 오른쪽 보며 자루 안고 종종걸음
//   shock = 정면 두 팔 번쩍 깜짝 · run = 왼쪽 보며 두 팔 허우적 줄행랑
const SHEET = { santa_pop: 'santa3d_pop.png', santa_sneak: 'santa3d_sneak.png', santa_down: 'santa3d_down.png', santa_give: 'santa3d_give.png',
  santa_shock: 'santa3d_shock.png', santa_run: 'santa3d_run.png' };
const OLD_PICS = new Set(['santa_pop', 'santa_sneak', 'santa_down', 'santa_give']);   // 제미나이 그림 한 장짜리 (시트를 못 불러올 때 대신)
const SHEET_N = 16, SHEET_FPS = 12, FPS = { santa_run: 22, santa_shock: 16 };
const SANTA_TALL = 0.22;
const YBOT = 0.83;                                     // 바닥을 걷는 높이 (기둥 면 대비)                               // 산타 키 (기둥 면 높이 대비) — 빨간 벽돌 위에서 잘 보이게 흰 테두리 빛도 줌
export function drawSantaPillar(ctx, w, h, t, seg, geo) {
  if (typeof geo === 'number') geo = { yc: geo };
  const yc = geo.yc;
  const sx = w / seg.len, a = seg.x0 > 1e-6 ? seg.x0 : seg.len, W = seg.W;
  ctx.save();
  ctx.scale(sx, h);
  ctx.translate(-seg.x0, 0);
  // 그을음 연기: 굴뚝 꼭대기 옆(오른쪽 면)에서 뭉게뭉게 피어올라 위로 흩어짐
  const sm = smokeAt(t), xs = geo.xPop ?? a + (W - a) * 0.55;
  for (let k = 0; k < 14; k++) {
    const life = 3.2, ph = ((t + k * (life / 14)) % life) / life;
    const r1 = Math.sin(k * 91.7) * 43758.5; const rnd = r1 - Math.floor(r1);
    const x = xs + (rnd - 0.5) * 0.12 + Math.sin(t * 1.3 + k) * 0.02 * ph;
    const y = yc + 0.02 - ph * 0.22;
    const r = (0.04 + 0.07 * ph) * (0.7 + 0.6 * rnd);
    const al = sm * (1 - ph * ph) * 0.9;
    if (al < 0.02) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / sx, 1 / h);
    const R = r * h;
    const g = ctx.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.1, 0, 0, R);
    g.addColorStop(0, `rgba(215,210,205,${al})`);
    g.addColorStop(0.65, `rgba(140,132,128,${al * 0.85})`);
    g.addColorStop(1, `rgba(80,72,70,0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 산타
  const st = santaAt(t, a, W, geo);
  // 3D 산타(유니티 에셋 → 블렌더 렌더) 스프라이트 시트가 있으면 그것, 없으면 제미나이 그림 한 장
  const sheet = st && pic(SHEET[st.pose]);
  const im = st && (sheet || (OLD_PICS.has(st.pose) ? pic(st.pose + '.png') : null));   // 놀람·줄행랑은 3D 시트만 있음
  if (st && st.dust > 0) drawDust(ctx, st, sx, h, t);
  if (im && st.s > 0.01) {
    ctx.save();
    ctx.translate(st.x, st.y + (st.bob || 0));
    ctx.scale(1 / sx, 1 / h);
    if (st.shake) ctx.translate(Math.sin(t * 90) * h * 0.006 * st.shake, 0);   // 놀라서 바들바들
    if (st.lean) ctx.rotate(st.lean);                                         // 상자 쪽으로 몸 기울여 기웃
    if (st.bang !== undefined) drawBang(ctx, h, st.bang);
    if (sheet) {
      // 칸 256×320, 16칸 · 12fps. 칸 안에서 산타 키는 칸 높이의 78% → 화면 키가 SANTA_TALL 이 되게
      const fw = sheet.naturalWidth / SHEET_N, fh = sheet.naturalHeight;
      const fr = st.still !== undefined ? st.still : Math.floor(((t % 100) * (FPS[st.pose] || SHEET_FPS))) % SHEET_N;
      const k = (SANTA_TALL * h * st.s) / (fh * 0.78);
      ctx.scale(k, k);
      ctx.shadowColor = 'rgba(255,250,235,0.9)';
      ctx.shadowBlur = Math.max(4, h * 0.012);
      ctx.drawImage(sheet, fr * fw, 0, fw, fh, -fw / 2, -fh * 0.52, fw, fh);
    } else {
      const k = (SANTA_TALL * h * st.s) / im.naturalHeight;
      // 살금살금 걷는 흔들림
      ctx.rotate(st.pose === 'santa_down' ? 0.06 * Math.sin(t * 6) : st.pose === 'santa_pop' ? 0 : 0.04 * Math.sin(t * 9));
      ctx.scale(k * (st.flip === -1 ? -1 : 1), k);
      ctx.shadowColor = 'rgba(255,250,235,0.95)';             // 흰 테두리 빛 (빨간 벽돌과 구분)
      ctx.shadowBlur = Math.max(4, h * 0.012);
      ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight * 0.55);
    }
    ctx.shadowBlur = 0;
    ctx.restore();
  }
  ctx.restore();
}

// 깜짝 "!" : 산타 머리 위에서 튀어나와 커졌다 작아지고, 둘레에 놀람 선 (산타 중심 기준, 픽셀 좌표)
function drawBang(ctx, h, k) {
  const pop = k < 0.15 ? ease(k / 0.15) * 1.35 : 1.35 - 0.35 * ease((k - 0.15) / 0.2);
  const al = k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1;
  if (al <= 0) return;
  ctx.save();
  ctx.translate(h * 0.03, -SANTA_TALL * h * 0.78);
  ctx.globalAlpha = al;
  ctx.scale(pop, pop);
  ctx.strokeStyle = '#ffe14a'; ctx.lineCap = 'round'; ctx.lineWidth = h * 0.007;
  for (let n = 0; n < 5; n++) {                                   // 놀람 선
    const a = -Math.PI * (0.15 + 0.7 * (n / 4)), r0 = h * 0.055, r1 = h * 0.085;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 - h * 0.02); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 - h * 0.02); ctx.stroke();
  }
  ctx.font = `900 ${Math.round(h * 0.085)}px "Arial Black", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = h * 0.012; ctx.strokeStyle = '#5a0d0d';
  ctx.strokeText('!', 0, -h * 0.01);
  ctx.fillStyle = '#ffe14a';
  ctx.fillText('!', 0, -h * 0.01);
  ctx.restore();
}
// 줄행랑 흙먼지 + 땀방울: 산타 발 뒤(오른쪽)로 뭉게뭉게 남음 (띠 좌표)
function drawDust(ctx, st, sx, h, t) {
  for (let n = 0; n < 7; n++) {
    const age = ((t * 2.2 + n / 7) % 1);
    const x = st.x + 0.05 + age * 0.22, y = st.y + SANTA_TALL * 0.36 - age * 0.04;
    const r = h * (0.012 + 0.03 * age), al = 0.55 * (1 - age) * Math.min(1, st.dust * 6);
    ctx.save(); ctx.translate(x, y); ctx.scale(1 / sx, 1 / h);
    ctx.fillStyle = `rgba(225,225,235,${al})`;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (let n = 0; n < 3; n++) {                                     // 땀방울
    const age = ((t * 3 + n / 3) % 1);
    ctx.save();
    ctx.translate(st.x + 0.02 + age * 0.06, st.y - SANTA_TALL * 0.42 + age * age * 0.08 - Math.sin(age * Math.PI) * 0.04);
    ctx.scale(1 / sx, 1 / h);
    ctx.globalAlpha = 1 - age;
    const r = h * 0.009;
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath(); ctx.moveTo(0, -r * 2); ctx.quadraticCurveTo(r * 1.2, 0, 0, r); ctx.quadraticCurveTo(-r * 1.2, 0, 0, -r * 2); ctx.fill();
    ctx.restore();
  }
}

/* 굴뚝 상자: 빨간 벽돌 + 소복한 눈 지붕 + 그을음 자국 (띠 좌표) */
export function drawChimney(f, seg, age) {
  const { ctx, w, h, t } = f;
  const shaft = pic('pillar_shaft.png');
  const sx = w / seg.len;
  ctx.save();
  ctx.fillStyle = css([120, 30, 30]);
  ctx.fillRect(0, 0, w, h);
  ctx.scale(sx, h);
  ctx.translate(-seg.x0, 0);
  if (shaft) {
    const tw = 0.42, th = tw * shaft.naturalHeight / shaft.naturalWidth;
    for (let x = Math.floor(seg.x0 / tw) * tw; x < seg.x0 + seg.len; x += tw)
      for (let y = 0; y < 1; y += th) ctx.drawImage(shaft, x, y, tw + 0.002, th + 0.002);
  }
  // 그을음: 위쪽이 거뭇거뭇
  const sg = ctx.createLinearGradient(0, 0.12, 0, 0.5);
  sg.addColorStop(0, 'rgba(30,20,20,0.55)');
  sg.addColorStop(1, 'rgba(30,20,20,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(seg.x0, 0, seg.len, 0.5);
  // 눈 지붕: 울퉁불퉁 + 녹아 흘러내린 고드름 방울
  const N = 40, x0 = seg.x0, x1 = seg.x0 + seg.len;
  const sy = (x) => 0.13 + 0.025 * Math.sin(x * 23) + 0.015 * Math.sin(x * 57 + 1);
  ctx.beginPath();
  ctx.moveTo(x0, 0);
  for (let k = 0; k <= N; k++) { const x = x0 + (seg.len * k) / N; ctx.lineTo(x, sy(x)); }
  ctx.lineTo(x1, 0);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 0.012; ctx.strokeStyle = 'rgba(150,180,220,0.9)'; ctx.stroke();
  for (let k = 0; k < 9; k++) {
    const x = Math.floor(x0 * 9) / 9 + k / 9 + 0.03;
    if (x < x0 || x > x1) continue;
    const len = 0.04 + 0.04 * (0.5 + 0.5 * Math.sin(k * 3.7));
    ctx.beginPath();
    ctx.moveTo(x - 0.018, sy(x) - 0.005);
    ctx.quadraticCurveTo(x, sy(x) + len * 1.6, x + 0.018, sy(x) - 0.005);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  // 테두리 선
  ctx.strokeStyle = 'rgba(255,230,200,0.6)';
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.012);
  ctx.strokeRect(0, 0, w, h);
}

/* 굴뚝 꼭대기 높이(기둥 오른쪽 면 대비 0..1): 기둥 오른쪽에 붙은 상자 중 가장 높이 있는 상자의 윗변 */
export function chimneyLevel(f, pillarBox) {
  const list = f.peers || [];
  const pq = list.filter((s) => s && s.box === pillarBox && Array.isArray(s.corners) && s.corners.length === 4);
  if (!pq.length) return 0.35;
  const px = Math.max(...pq.flatMap((s) => s.corners.map((c) => c[0])));
  const top = Math.min(...pq.flatMap((s) => s.corners.map((c) => c[1])));
  const bot = Math.max(...pq.flatMap((s) => s.corners.map((c) => c[1])));
  let best = null;
  for (const s of list) {
    if (!s || s.box === pillarBox || s.shape === 'ellipse' || !Array.isArray(s.corners) || s.corners.length !== 4) continue;
    const minx = Math.min(...s.corners.map((c) => c[0])), miny = Math.min(...s.corners.map((c) => c[1]));
    if (Math.abs(minx - px) > 0.06 || miny <= top) continue;
    if (best == null || miny < best) best = miny;
  }
  return best == null ? 0.35 : Math.max(0.2, Math.min(0.7, (best - top) / Math.max(1e-6, bot - top)));
}

/* 실제 배치에서 산타 길 재기 (기둥 띠 좌표). 상자가 기둥 앞에 겹쳐 놓였으면(사진 속 실제 배치):
   - 굴뚝 = 기둥 면 위에 윗변이 걸친 상자 중 가장 높은 것 → 그 윗변 높이(yc)와 걸친 곳의 가운데(xPop)
   - 선물 상자 = 산타가 바닥을 걷는 높이에서 기둥을 가리기 시작하는 곳 → 그 바로 앞(xB)에서 멈춰 기웃
   겹친 상자가 없으면(상자가 기둥 옆에 붙어 있으면) 예전처럼 옆 상자 윗변 · 기둥 오른쪽 끝. */
const UNIT = [[0, 0], [1, 0], [1, 1], [0, 1]];
const isQuad = (s) => s && s.shape !== 'ellipse' && Array.isArray(s.corners) && s.corners.length === 4;
const midX = (s) => s.corners.reduce((q, c) => q + c[0], 0) / s.corners.length;
function inPoly([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pillarGeo(f, seg) {
  const W = seg.W, a = seg.x0 > 1e-6 ? seg.x0 : seg.len;
  const me = f.surface, list = f.peers || [];
  const out = { yc: chimneyLevel(f, me ? me.box : null), xPop: a + (W - a) * 0.55, xB: W - 0.08 };
  if (!me) return out;
  const pq = list.filter((s) => isQuad(s) && s.box === me.box && s.face !== 'top').sort((p, q) => midX(p) - midX(q));
  if (!pq.length) return out;
  const faces = (pq.length >= 2 ? [{ s: pq[0], x0: 0, len: a }, { s: pq[pq.length - 1], x0: a, len: W - a }] : [{ s: pq[0], x0: 0, len: W }])
    .map((F) => ({ ...F, H: solveHomography(UNIT, F.s.corners), Hi: solveHomography(F.s.corners, UNIT) }));
  if (faces.some((F) => !F.H || !F.Hi)) return out;
  const toScreen = (bx, by) => { const F = faces.length > 1 && bx < a ? faces[0] : faces[faces.length - 1]; return applyH(F.H, [(bx - F.x0) / F.len, by]); };
  const toBand = (P) => {
    for (let i = faces.length - 1; i >= 0; i--) {
      const F = faces[i], [u, v] = applyH(F.Hi, P);
      if (u >= -0.002 && u <= 1.002 && v >= -0.002 && v <= 1.002) return [F.x0 + u * F.len, v];
    }
    return null;
  };
  const occ = list.filter((s) => isQuad(s) && s.box !== me.box && s.face !== 'top');
  // 굴뚝
  let best = null;
  for (const s of occ) {
    const [p1, p2] = [...s.corners].sort((p, q) => p[1] - q[1]);
    const hits = [];
    for (let k = 0; k <= 20; k++) {
      const b = toBand([p1[0] + (p2[0] - p1[0]) * k / 20, p1[1] + (p2[1] - p1[1]) * k / 20]);
      if (b && b[1] > 0.08 && b[1] < 0.92) hits.push(b);
    }
    if (hits.length < 3) continue;
    const yc = hits.reduce((q, b) => q + b[1], 0) / hits.length, x = hits.reduce((q, b) => q + b[0], 0) / hits.length;
    if (!best || yc < best.yc) best = { yc, xPop: x };
  }
  if (best) { out.yc = Math.max(0.12, Math.min(0.75, best.yc)); out.xPop = best.xPop; }
  // 선물 상자 (바닥 높이에서 기둥을 가리기 시작하는 곳)
  for (let k = 0; k <= 80; k++) {
    const bx = (W * k) / 80;
    if (occ.some((s) => inPoly(toScreen(bx, YBOT), s.corners))) { out.xB = Math.max(0.05, bx - 0.075); break; }
  }
  return out;
}
