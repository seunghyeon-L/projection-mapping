// 심해 아스키 장면 엔진 — 시안 페이지(_ascii.html)와 매핑 도구 효과(effects/deepsea.js)가 함께 쓴다.
// 1600×900 벽 좌표로 그린다. 면(구·상자)은 setSurfaces 로 넘겨 받고, render(t) 로 시각 t 의 한 장을 opts.canvas 에 그린다.
//   opts: { canvas, ui(조작 화면 여부), search(주소의 ?… 부분), raf, assetBase, shark(마지막 상어 장면, 기본 켬) }
export function createDeepSea(opts) {
const document = opts.document || globalThis.document;
const location = { search: opts.search || '' };
const requestAnimationFrame = opts.raf || (() => 0);
const addEventListener = (...a) => globalThis.addEventListener && globalThis.addEventListener(...a);
const W = 1600, H = 900;
const cv = opts.canvas, ctx = cv.getContext('2d');
const RAMP = " .'`^,:;~-_+<>i!lI?/|()1{}[]rcvunxzjftLCJUYXZO0Qoahkbdpqwm*WMB8&%$#@";
let CW = 10, CH = 16, cols, rows, src, sx;
let showAscii = true, showOutline = true;
function setCell(w) {
  CW = w; CH = Math.round(w * 1.6);
  cols = Math.floor(W / CW); rows = Math.floor(H / CH);
  src = document.createElement('canvas'); src.width = cols; src.height = rows;
  sx = src.getContext('2d', { willReadFrequently: true });
}
setCell(8);

// 그림을 불러와 오른쪽 아래 구석의 생성 표식을 지운 캔버스로 바꿔 둔다
const ASSET = opts.assetBase || '_sian/ascii/';
const img = (n) => {
  const o = { complete: false, naturalWidth: 0, naturalHeight: 0, cv: null };
  const i = new Image();
  i.onload = () => {
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    x.fillStyle = '#000'; x.fillRect(c.width * 0.86, c.height * 0.76, c.width * 0.14, c.height * 0.24);
    o.cv = c; o.naturalWidth = c.width; o.naturalHeight = c.height; o.complete = true;
  };
  i.src = ASSET + n + '.png';
  return o;
};
const IM = { angler: img('angler'), jelly: img('jelly'), whale: img('whale'), bell: img('bell'), nautilus: img('nautilus'), octo: img('octo'), octoswim: img('octoswim') };
// 아귀 그림에서 초롱이 있는 자리 (그림 너비·높이에 대한 비율, 오른쪽을 볼 때)
const LURE = [0.855, 0.28];

// 매핑한 면 (시안용: 끌어서 옮길 수 있음)
const S = [
  { id: 'a', kind: 'circle', x: 330, y: 300, r: 190, layers: ['plankton', 'jelly', 'bubble'] },
  { id: 'b', kind: 'rect', x: 780, y: 620, w: 520, h: 230, show: 'whale' },
  { id: 'c', kind: 'circle', x: 1250, y: 240, r: 170, layers: ['snow', 'comb', 'bubble'] },
  { id: 'd', kind: 'tri', x: 1330, y: 640, r: 170, show: 'wave' },
];
const GALLERY = new URLSearchParams(location.search).get('gallery');
if (GALLERY === '1') {
  S.length = 0;
  S.push({ id: 'g0', kind: 'circle', x: 270, y: 160, r: 145, layers: ['plankton', 'jelly', 'bubble'], label: '해파리 + 빛나는 플랑크톤' });
  S.push({ id: 'g1', kind: 'circle', x: 800, y: 160, r: 145, layers: ['snow', 'comb', 'bubble'], label: '빗해파리 + 바다눈' });
  S.push({ id: 'g2', kind: 'circle', x: 1330, y: 160, r: 145, layers: ['snow', 'nautilus', 'bubble'], label: '앵무조개 + 바다눈' });
  S.push({ id: 'g3', kind: 'circle', x: 800, y: 630, r: 150, pad: 2.2, layers: ['snow', 'bubble', 'octoimg'], label: '공기방울을 쥔 문어' });
}
// 네 꼭짓점 면 하나 만들기: 꼭짓점은 왼쪽 위 → 오른쪽 위 → 오른쪽 아래 → 왼쪽 아래 (면 안의 그림 기준)
const quad = (id, face, pts, extra = {}) => ({ id, kind: 'quad', face, pts, x: pts.reduce((a, q) => a + q[0], 0) / 4, y: pts.reduce((a, q) => a + q[1], 0) / 4, ...extra });
if (GALLERY === '2') {
  S.length = 0;
  // 면 하나
  S.push(quad('q0', 'sonar', [[60, 70], [400, 50], [410, 400], [50, 380]], { label: '면 하나 · 음파 탐지 화면', lx: 230, ly: 415 }));
  S.push(quad('q1', 'porthole', [[70, 480], [400, 500], [390, 850], [60, 830]], { label: '면 하나 · 잠수정 창', lx: 230, ly: 862 }));
  // 면 둘: 절벽(위) + 바닥(아래), 가로 모서리로 이어짐
  S.push(quad('q2', 'cliffWall', [[520, 60], [940, 60], [900, 470], [560, 470]], {}));
  S.push(quad('q3', 'cliffFloor', [[560, 470], [900, 470], [1010, 760], [450, 760]], { label: '면 둘 · 절벽에서 쏟아지는 빛모래', lx: 730, ly: 775 }));
  // 보물상자: 매핑한 면의 각도에 맞추지 않고, 정석적인 모양의 상자 그림을 여백을 두고 놓는다
  S.push(quad('q4', 'chestClassic', [[1040, 150], [1560, 150], [1560, 810], [1040, 810]], { fw: 520, fh: 660, label: '열리는 보물상자', lx: 1300, ly: 820 }));
}
if (!GALLERY) {
  // 벽 전체 배치. 구(공기방울)와 상자는 처음부터 벽에 있다. 아귀가 빛을 쏘면 방울이 터져 생물이 풀려나고, 상자가 열린다.
  S.length = 0;
  S.push({ id: 'jelly', kind: 'circle', x: 235, y: 235, r: 160, layers: ['plankton', 'jelly', 'bubble'] });
  S.push({ id: 'naut', kind: 'circle', x: 650, y: 185, r: 120, layers: ['snow', 'nautilus', 'bubble'] });
  S.push({ id: 'octo', kind: 'circle', x: 900, y: 500, r: 95, pad: 2.2, layers: ['snow', 'bubble', 'octoimg'] });
  S.push({ id: 'comb', kind: 'circle', x: 1360, y: 200, r: 135, layers: ['snow', 'comb', 'bubble'] });
  S.push(quad('chest', 'chestClassic', [[1215, 405], [1575, 405], [1575, 862], [1215, 862]], { fw: 520, fh: 660 }));
}
const NV = () => S.filter((s) => !s.follow).length;      // 아귀가 찾아가는 면의 수
const center = (s) => [s.x, s.y];
const radius = (s) => s.kind === 'quad' ? Math.max(...s.pts.map((q) => Math.hypot(q[0] - s.x, q[1] - s.y))) : s.kind === 'rect' ? Math.max(s.w, s.h) / 2 : s.r;
function path(c, s) {
  c.beginPath();
  if (s.kind === 'circle') c.arc(s.x, s.y, s.r, 0, 7);
  else if (s.kind === 'quad') { s.pts.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath(); }
  else if (s.kind === 'rect') c.rect(s.x - s.w / 2, s.y - s.h / 2, s.w, s.h);
  else { for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * 2.094; c[k ? 'lineTo' : 'moveTo'](s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r * 0.95 + s.r * 0.15); } c.closePath(); }
}
function inside(s, x, y) {
  if (s.kind === 'circle') return Math.hypot(x - s.x, y - s.y) < s.r;
  if (s.kind === 'rect') return Math.abs(x - s.x) < s.w / 2 && Math.abs(y - s.y) < s.h / 2;
  if (s.kind === 'quad') return Math.hypot(x - s.x, y - s.y) < radius(s) * 0.75;
  return Math.hypot(x - s.x, y - s.y) < s.r * 0.7;
}

// 시간표: 면마다 SEG 초 — 헤엄쳐 감(0~0.62) → 빛을 쏨(0.62~0.8) → 깨어남. 마지막에 모두 잠들고 처음으로.
const SEG = 6.5, loopLen = () => NV() * SEG + 11;       // 마지막 11초는 상어 장면
const ease = (u) => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// 아귀가 면 k 를 비추려고 서는 자리: 면 옆(화면 안쪽)에서 초롱이 면 가장자리에 닿게
function standAt(k) {
  const s = S[k], R = radius(s);
  const side = s.x > W / 2 ? -1 : 1;            // 면이 오른쪽에 있으면 왼쪽에서 다가감
  return { x: s.x + side * (R + 210), y: Math.min(H - 150, Math.max(140, s.y + 40)), face: -side };
}
function anglerAt(t) {
  const k = Math.min(NV() - 1, Math.floor(t / SEG)), u = (t - k * SEG) / SEG;
  const home = { x: W / 2, y: H * 0.5, face: 1 };
  const from = k === 0 ? home : standAt(k - 1), to = t >= NV() * SEG ? home : standAt(k);
  const m = t >= NV() * SEG ? ease((t - NV() * SEG) / 4) : ease(u / 0.6);
  const a = t >= NV() * SEG ? standAt(NV() - 1) : from;
  const x = a.x + (to.x - a.x) * m, y = a.y + (to.y - a.y) * m + Math.sin(t * 1.3) * 12;
  const moving = m > 0.02 && m < 0.98;
  const face = moving ? (to.x >= a.x ? 1 : -1) : to.face;
  const zap = t < NV() * SEG ? ease((u - 0.62) / 0.06) * (1 - ease((u - 0.86) / 0.1)) : 0;
  return { x, y, face, zap, k };
}
const WAKE = new URLSearchParams(location.search).get('wake');
const awake = () => 1;                                  // 구와 상자는 처음부터 벽에 있다
// 아귀가 쏘는 빛의 색: 면마다 다르다 (노랑 · 청록 · 분홍 · 연두 · 주황 · 보라 …)
const BEAMS = [[255, 215, 90], [70, 225, 255], [175, 110, 255], [130, 255, 120], [255, 150, 60], [255, 95, 190]];
const beamOf = (k) => BEAMS[((k % BEAMS.length) + BEAMS.length) % BEAMS.length];
const tint = (k, w = 0) => { const c = beamOf(k); return `${Math.round(c[0] + (255 - c[0]) * w)},${Math.round(c[1] + (255 - c[1]) * w)},${Math.round(c[2] + (255 - c[2]) * w)}`; };   // w: 흰색을 섞는 정도
const hitAt = (k) => k * SEG + 0.66 * SEG;              // 면 k 가 빛을 맞는 때
const FIN = 9.5;                                         // 마지막 상어 장면 길이(초)
const hit = (k, t) => { if (GALLERY) return 0; if (WAKE) return 1; if (S[k].follow) k = S.findIndex((q) => q.id === S[k].follow); const u = (t - k * SEG) / SEG; return ease((u - 0.66) / 0.12); };   // 한번 풀려나면 끝까지 (상어가 삼킨 어둠 속에서 처음으로 돌아감)

function drawImage(c, im, x, y, w, flip, alpha = 1) {
  if (!im.complete || !im.naturalWidth) return 0;
  const h = w * im.naturalHeight / im.naturalWidth;
  c.save(); c.globalAlpha = alpha; c.translate(x, y); if (flip) c.scale(-1, 1);
  c.drawImage(im.cv, -w / 2, -h / 2, w, h); c.restore();
  return h;
}

// 원본 장면을 그린다 (c 는 벽 좌표 1600×900 기준)
function scene(c, t) {
  c.globalCompositeOperation = 'source-over';
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#031a2c'); g.addColorStop(0.3, '#010b16'); g.addColorStop(0.8, '#000306'); g.addColorStop(1, '#000');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'lighter';
  // 위에서 비쳐 드는 빛줄기
  for (let k = 0; k < 7; k++) {
    const x0 = (hash(k, 1) * 1.3 - 0.15) * W + Math.sin(t * 0.15 + k) * 40, wd = 14 + 30 * hash(k, 2);
    const a = 0.10 + 0.07 * Math.sin(t * 0.4 + k * 2.1);
    const lg = c.createLinearGradient(0, 0, 0, H * 0.75);
    lg.addColorStop(0, `rgba(90,170,220,${a})`); lg.addColorStop(1, 'rgba(90,170,220,0)');
    c.fillStyle = lg; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + wd, 0); c.lineTo(x0 + wd - 220, H * 0.75); c.lineTo(x0 - 260, H * 0.75); c.fill();
  }
  // 떠다니는 알갱이 (바다눈)
  for (let k = 0; k < 230; k++) {
    const x = (hash(k, 5) * W + t * (6 + 10 * hash(k, 6))) % W;
    const y = (hash(k, 7) * H + t * (4 + 14 * hash(k, 8)) + Math.sin(t * 0.6 + k) * 10) % H;
    const b = 60 + 150 * hash(k, 9) * (0.6 + 0.4 * Math.sin(t * 1.5 + k));
    c.fillStyle = `rgb(${b * 0.6 | 0},${b * 0.85 | 0},${b | 0})`;
    c.fillRect(x, y, CW * 0.9, CH * 0.9);
  }
  if (!showAscii) drawBubbles(c, t);                         // 문자 화면에서는 fineBubbles 가 촘촘한 글자로 따로 그린다
  // 먼 물고기 떼 (희미한 그림자처럼 지나감)
  for (let i = 0; i < 46; i++) {
    const g2 = i % 2, sp = 14 + 10 * hash(i, 181), x = ((hash(i, 182) * 500 + t * sp * (g2 ? 1 : -1) + g2 * 700) % (W + 200) + W + 200) % (W + 200) - 100;
    const y = (g2 ? 330 : 520) + 110 * (hash(i, 183) - 0.5) + 14 * Math.sin(t * 0.8 + i);
    c.fillStyle = 'rgba(50,95,130,0.55)'; c.beginPath(); c.ellipse(x, y, 13, 4, 0, 0, 7); c.fill();
  }
  // 어둠 속에서 깜빡이는 발광 점
  for (let i = 0; i < 70; i++) {
    const tw = Math.max(0, Math.sin(t * (0.5 + hash(i, 191)) + i * 1.9)) ** 10;
    if (tw < 0.05) continue;
    c.fillStyle = `rgba(${60 + 60 * hash(i, 192) | 0},${200 + 55 * hash(i, 193) | 0},255,${tw})`;
    c.fillRect(hash(i, 194) * W, hash(i, 195) * H * 0.85, CW * 1.6, CH * 1.6);
  }
  // 해저: 바위 능선
  const ridge = (x) => H - 46 - 30 * Math.sin(x * 0.004 + 1) - 20 * Math.sin(x * 0.013) - 10 * Math.sin(x * 0.031);
  // 열수구에서 피어오르는 검은 연기
  for (const vx of [520, 1120]) for (let q = 0; q < 14; q++) {
    const up = (t * 26 + q * 34) % 470, y = ridge(vx) - 20 - up, r = 12 + up * 0.11;
    c.fillStyle = `rgba(70,95,120,${0.33 * (1 - up / 470)})`; c.beginPath(); c.arc(vx + 22 * Math.sin(up * 0.02 + q + t * 0.3) * (up / 200), y, r, 0, 7); c.fill();
  }
  const sg = c.createLinearGradient(0, H - 130, 0, H); sg.addColorStop(0, '#0e3346'); sg.addColorStop(1, '#010608');
  c.fillStyle = sg; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 20) c.lineTo(x, ridge(x)); c.lineTo(W, H); c.fill();
  c.strokeStyle = 'rgba(90,170,200,0.45)'; c.lineWidth = 4; c.beginPath(); for (let x = 0; x <= W; x += 20) x ? c.lineTo(x, ridge(x)) : c.moveTo(x, ridge(x)); c.stroke();
  for (const vx of [520, 1120]) { c.fillStyle = '#12303f'; c.beginPath(); c.moveTo(vx - 34, ridge(vx) + 6); c.lineTo(vx - 12, ridge(vx) - 44); c.lineTo(vx + 12, ridge(vx) - 44); c.lineTo(vx + 34, ridge(vx) + 6); c.fill(); }
  // 모래 바닥: 바닷속 모래처럼 높낮이가 있는 모래 언덕. 언덕마다 한쪽은 밝고 한쪽은 그늘지며, 물결 자국이 언덕 모양을 따라 휜다
  const dune = (x) => H - 58 - 36 * Math.sin(x * 0.0041 + 0.6) - 20 * Math.sin(x * 0.0113 + 2.1) - 9 * Math.sin(x * 0.027 + 0.4) - 4 * Math.sin(x * 0.061);
  const slope = (x) => dune(x + 12) - dune(x - 12);                       // 오르막(음수)은 빛을 받는 쪽
  c.globalCompositeOperation = 'source-over';
  const dg = c.createLinearGradient(0, H - 130, 0, H); dg.addColorStop(0, '#7a7253'); dg.addColorStop(0.5, '#4a4530'); dg.addColorStop(1, '#1e1b11');
  c.fillStyle = dg; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 10) c.lineTo(x, dune(x)); c.lineTo(W, H); c.fill();
  for (let x = 0; x < W; x += 10) {                                       // 언덕의 밝은 쪽과 그늘진 쪽
    const sl = slope(x), top = dune(x);
    c.fillStyle = sl < 0 ? `rgba(215,200,150,${Math.min(0.5, -sl * 0.035)})` : `rgba(0,0,0,${Math.min(0.55, sl * 0.04)})`;
    c.fillRect(x, top, 10, 46);
  }
  c.globalCompositeOperation = 'lighter';
  c.strokeStyle = 'rgba(225,210,160,0.6)'; c.lineWidth = 3; c.beginPath(); for (let x = 0; x <= W; x += 10) x ? c.lineTo(x, dune(x)) : c.moveTo(x, dune(x)); c.stroke();
  for (let r = 1; r <= 5; r++) {                                          // 물결 자국: 언덕 윤곽을 따라 내려가며 점점 펴진다
    c.strokeStyle = `rgba(150,138,95,${0.5 - r * 0.07})`; c.lineWidth = 2; c.beginPath();
    for (let x = 0; x <= W; x += 10) { const y = dune(x) * (1 - r * 0.12) + (H - 6) * (r * 0.12) + 9 * r + 3 * Math.sin(x * 0.07 + r * 1.9 + Math.sin(x * 0.013) * 2); if (y > H) continue; x ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
  }
  for (let i = 0; i < 140; i++) { const tw = 0.3 + 0.7 * Math.max(0, Math.sin(t * (0.8 + hash(i, 211)) + i)) ** 4; const x = hash(i, 212) * W, y = dune(x) + 4 + hash(i, 213) * (H - dune(x) - 6); c.fillStyle = `rgba(240,225,165,${0.5 * tw})`; c.fillRect(x, y, CW * 0.8, CH * 0.6); }
  // 관벌레와 해초 (물살에 흔들림)
  c.lineCap = 'round';
  for (let j = 0; j < 34; j++) {
    const bx = hash(j, 201) * W, by = Math.min(ridge(bx), dune(bx)) + 6, hg = 30 + 80 * hash(j, 202), sw = 16 * Math.sin(t * (0.7 + 0.5 * hash(j, 203)) + j) * (hg / 80), worm = hash(j, 204) > 0.55;
    c.strokeStyle = worm ? 'rgba(170,190,200,0.6)' : 'rgba(30,140,120,0.7)'; c.lineWidth = worm ? 5 : 4;
    c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + sw * 0.3, by - hg * 0.6, bx + sw, by - hg); c.stroke();
    if (worm) { c.fillStyle = 'rgba(255,80,90,0.85)'; c.beginPath(); c.arc(bx + sw, by - hg, 6, 0, 7); c.fill(); }
  }
  const A = anglerAt(t);
  S.forEach((s, k) => {
    const w = awake(k, t);
    c.save(); path(c, s); c.clip();
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = `rgba(0,6,14,${0.85 * (1 - (s._pop || 0))})`; c.fillRect(0, 0, W, H);       // 면 안은 한층 어둡게 (깨어나면 그림이 또렷이)
    c.globalCompositeOperation = 'lighter';
    if (w > 0.01) {
      const R = radius(s);
      if (layersOf(s)) {
        if (!showAscii) { const J = jellyCells(s, k, t); c.globalAlpha = w; c.imageSmoothingEnabled = true; c.drawImage(J.oc, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2); c.globalAlpha = 1; }
      } else if (s.face) {
        // 네 꼭짓점 면은 아래 fineQuad 가 따로 그린다
      } else if (s.show === 'whale') {
        const span = s.w + 420, px = s.x + s.w / 2 + 210 - ((t * 40) % span);
        c.filter = `brightness(${0.9 + 0.9 * w}) contrast(1.25)`;
        drawImage(c, IM.whale, px, s.y + Math.sin(t * 0.7) * 10, s.h * 2.3, false, w);
        c.filter = 'none';
      } else {
        // 물결: 밝은 띠가 겹겹이 밀려온다
        for (let j = 0; j < 9; j++) {
          c.strokeStyle = `rgba(${90 + j * 14},${190 + j * 6},255,${0.75 * w})`; c.lineWidth = 9;
          c.beginPath();
          for (let x = s.x - R; x <= s.x + R; x += 12) {
            const y = s.y - R + j * R * 0.26 + Math.sin(x * 0.03 + t * 2 + j * 0.9) * 16 + Math.sin(x * 0.011 - t * 1.1 + j) * 22;
            x === s.x - R ? c.moveTo(x, y) : c.lineTo(x, y);
          }
          c.stroke();
        }
      }
      c.filter = 'none';
    }
    c.restore();
    if (showOutline && !layersOf(s) && !s.face) { c.globalCompositeOperation = 'lighter'; path(c, s); c.strokeStyle = `rgba(150,200,255,${0.22 + 0.5 * w})`; c.lineWidth = 5; c.stroke(); }
  });
  if (GALLERY) { c.globalCompositeOperation = 'source-over'; return; }
  // 아귀 + 초롱 빛
  c.globalCompositeOperation = 'lighter';
  c.filter = 'brightness(2.5) contrast(1.2)';
  const aw = 380, ah = drawImage(c, IM.angler, A.x, A.y, aw, A.face < 0) || aw * 0.56;
  c.filter = 'none';
  const lx = A.x + A.face * (LURE[0] - 0.5) * aw, ly = A.y + (LURE[1] - 0.5) * ah;
  const glowR = 20 + 4 * Math.sin(t * 5) + 46 * A.zap;
  const rg = c.createRadialGradient(lx, ly, 0, lx, ly, glowR);
  const BK = GALLERY ? 0 : A.k;                                 // 지금 향하는 면의 색으로 초롱이 물든다
  rg.addColorStop(0, `rgba(${tint(BK, 0.75)},0.9)`); rg.addColorStop(0.25, `rgba(${tint(BK)},${0.45 + 0.4 * A.zap})`); rg.addColorStop(1, `rgba(${tint(BK)},0)`);
  c.fillStyle = rg; c.fillRect(lx - glowR, ly - glowR, glowR * 2, glowR * 2);
  if (A.zap > 0.01) {
    const [tx, ty] = center(S[A.k]);
    c.strokeStyle = `rgba(${tint(A.k)},${0.85 * A.zap})`; c.lineWidth = 13 + 4 * Math.sin(t * 30); c.lineCap = 'round';
    c.beginPath(); c.moveTo(lx, ly); c.lineTo(tx, ty); c.stroke();
    c.setLineDash([26, 18]); c.lineDashOffset = -t * 260;
    c.strokeStyle = `rgba(${tint(A.k, 0.7)},${A.zap})`; c.lineWidth = 4; c.stroke(); c.setLineDash([]);
  }
  c.globalCompositeOperation = 'source-over';
}

// ── 구슬 수조 속 해파리 ──
// 헤엄치는 길: 구 안에서 둥글게 돌되 반지름·깊이가 계속 바뀌어 이리저리 휘도는 모양 (구 중심 기준 좌표)
function jellyPath(s, k, tt) {
  const R = s.r, ph = k * 2.3;
  const a = tt * 0.85 + ph + 0.5 * Math.sin(tt * 0.37 + ph);
  const rr = R * (0.40 + 0.14 * Math.sin(tt * 0.53 + ph));
  return [Math.cos(a) * rr + R * 0.07 * Math.sin(tt * 1.7 + ph), Math.sin(a) * rr * 0.92 + R * 0.07 * Math.cos(tt * 1.3 + ph)];
}
// 해파리 그림을 가로 띠로 잘라, 띠마다 "머리가 조금 전에 지나간 자리"에 놓는다 → 몸과 촉수가 길을 따라 휘어 끌려온다
function drawJelly(c, s, k, t, w, ox = s.x, oy = s.y, unit = 1) {
  const im = IM.jelly;
  if (!im.complete || w <= 0.01) return;
  const R = s.r, N = 40, LEN = R * 1.45;
  const depth = Math.sin(t * 0.41 + k * 1.9);                 // 앞으로 왔다 뒤로 갔다
  const size = 0.85 + 0.15 * depth;
  const pts = [];
  let tt = t, prev = jellyPath(s, k, tt), acc = 0, j = 0;
  pts.push([prev, tt]);
  while (pts.length < N + 1 && j++ < 4000) {                   // 길을 거슬러 올라가며 같은 간격으로 점을 찍는다
    tt -= 0.012;
    const q = jellyPath(s, k, tt);
    acc += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q;
    if (acc >= (LEN * size) / N) { pts.push([q, tt]); acc = 0; }
  }
  const iw = im.naturalWidth, ih = im.naturalHeight, y0 = 0.05, y1 = 0.99;
  c.save();
  c.globalCompositeOperation = 'lighten';                    // 겹치는 띠끼리 밝기가 더해지지 않게
  c.globalAlpha = w * (0.8 + 0.2 * depth);
  for (let n = pts.length - 2; n >= 0; n--) {                  // 꼬리부터 그려 머리가 위에 오게
    const [q] = pts[n], [q2] = pts[n + 1];
    const ang = Math.atan2(q[1] - q2[1], q[0] - q2[0]) + Math.PI / 2;
    const u = n / N, sy = y0 + (y1 - y0) * u;
    const bell = u < 0.4 ? 1 + 0.13 * Math.sin(t * 3.2 - u * 7 + k) : 1 + 0.05 * Math.sin(t * 2.1 - u * 9 + k);
    const wd = R * 1.5 * size * bell, hg = (LEN * size / N) * 1.9;
    c.save();
    c.translate(ox + q[0] * unit, oy + q[1] * unit);
    c.rotate(ang);
    c.scale(unit, unit);
    c.drawImage(im.cv, 0, sy * ih, iw, ((y1 - y0) / N) * ih * 1.9, -wd / 2, -hg / 2, wd, hg);
    c.restore();
  }
  c.restore();
}
// ── 구를 가득 채우는 해파리 (광각으로 바짝 찍은 느낌) ──
// 갓(정면에서 본 둥근 원)을 구 표면에 크게 입히고, 눈알의 눈동자처럼 구 위를 굴러다니게 한다.
// 갓이 한쪽으로 쏠리면 반대편으로 뒤에 있던 촉수가 드러난다 — 몸은 앞, 다리는 뒤.
const fine = {};
function bellData() {
  const im = IM.bell;
  if (!im.complete) return null;
  if (!im.small) {
    const N = 220, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'); x.drawImage(im.cv, 0, 0, N, N);
    im.small = { N, d: x.getImageData(0, 0, N, N).data };
  }
  return im.small;
}
// 유리구슬 수조 속 보름달물해파리 (참고: 보름달물해파리 관찰 자료 · 둥근 해파리 수조 "크라이젤")
//  · 박동은 2초에 한 번쯤(약 0.5Hz). 빠르게 오므리고 더 오래 걸려 편다. 갓 지름은 조금만(1/7쯤) 줄고 그만큼 살짝 높아진다
//  · 갓은 납작한 접시 모양. 헤엄친다기보다 둥근 수조의 느린 물살을 타고 떠다닌다 — 조용하고 느리다
//  · 몸 전체가 구슬 안에 있다: 갓도 촉수도 유리 밖으로 나가지 못하고, 촉수가 유리에 닿으면 유리를 따라 눕는다
const PULSE = 2.0, TANK = 0.92;                                 // 유리 안쪽 반지름 (구 반지름 = 1)
const squeeze = (f) => { f -= Math.floor(f); return f < 0.3 ? ease(f / 0.3) : 1 - ease((f - 0.3) / 0.7); };   // 0 = 폄, 1 = 오므림
const surge = (tt) => { const n = Math.floor(tt / PULSE), f = tt / PULSE - n; return n + (f < 0.36 ? 0.6 * ease(f / 0.36) : 0.6 + 0.4 * (f - 0.36) / 0.64); };
function jellyBody(k, tt) {
  // 수조 안을 한 바퀴 24초쯤으로 천천히 도는 길 (비스듬히 누운 원 — 앞 유리 쪽으로 다가왔다 뒤로 물러난다)
  const ph = k * 2.1;
  const at = (u) => {
    const th = u * 0.52 + ph, r = 0.15 + 0.03 * Math.sin(u * 0.31 + ph);
    const x = Math.cos(th) * r, z0 = Math.sin(th) * r, y0 = 0.07 * Math.sin(th * 2 + ph) - 0.06;
    return [x, y0 * 0.88 - z0 * 0.47, y0 * 0.47 + z0 * 0.88];   // 원을 28도쯤 기울임
  };
  const u = surge(tt);
  let c = at(u), c2 = at(u + 0.04);
  let h = [c2[0] - c[0], c2[1] - c[1] - 0.012, c2[2] - c[2]];   // 가는 방향 + 살짝 위로 (갓 꼭대기가 위·앞을 향함)
  if (FREE) {                                                    // 풀려남: 벽 위의 길을 따라간다. 갓 꼭대기가 가는 쪽, 느릴 땐 위쪽을 향함
    const q = freePos(tt), d = freeDir(tt), sp = Math.min(1, d[2] * 6);
    c = [q[0], q[1], 0]; h = [d[0] * sp, d[1] * sp - (1 - sp) - 0.25, 0.3];
  }
  const hl = Math.hypot(h[0], h[1], h[2]) || 1; h = [h[0] / hl, h[1] / hl, h[2] / hl];
  let e1 = [h[2], 0, -h[0]];
  const l1 = Math.hypot(e1[0], e1[2]);
  e1 = l1 > 1e-3 ? [e1[0] / l1, 0, e1[2] / l1] : [1, 0, 0];
  const e2 = [h[1] * e1[2] - h[2] * e1[1], h[2] * e1[0] - h[0] * e1[2], h[0] * e1[1] - h[1] * e1[0]];
  return { c, h, e1, e2, f: tt / PULSE };
}
// 갓 표면의 한 점 (az: 둘레 각, b: 0 꼭대기 → 1 가장자리)
function bellPoint(Bd, az, b) {
  const q = squeeze(Bd.f - 0.025 * Math.cos(az));
  const Rb = 0.84 - 0.11 * q, hg = 0.34 + 0.11 * q;
  const curl = b > 0.8 ? ((b - 0.8) / 0.2) ** 2 : 0;
  const rad = Rb * Math.sin(b * 1.5708) ** 0.8 * (1 - 0.1 * q * curl);
  const ax = hg * (1 - b * b) - 0.04 * q * curl;
  const ca = Math.cos(az) * rad, sa = Math.sin(az) * rad;
  return [Bd.c[0] + Bd.h[0] * ax + Bd.e1[0] * ca + Bd.e2[0] * sa, Bd.c[1] + Bd.h[1] * ax + Bd.e1[1] * ca + Bd.e2[1] * sa, Bd.c[2] + Bd.h[2] * ax + Bd.e1[2] * ca + Bd.e2[2] * sa];
}
// 풀려난 생물의 길: 빛을 맞은 뒤 구를 빠져나와 벽 전체를 천천히 돈다. 한 바퀴 끝(s._hit 가 줄어듦)에는 구로 돌아온다
let FREE = null;                                                // 풀려난 생물을 그리는 동안: { s, k, p0 } (p0 = 지금 있는 벽 위 자리)
function wallPath(s, k, tt) {
  if (tt <= hitAt(k)) return [s.x, s.y];
  const jet = !(s.layers || []).includes('comb');               // 해파리·앵무조개·문어는 물을 뿜어 박동마다 나아감, 빗해파리는 미끄러지듯
  const tau = Math.max(0, (jet ? surge(tt) * PULSE : tt) - hitAt(k)), amp = ease(tau / 7) * (s._hit == null ? 1 : s._hit), ph = k * 2.3, m = s.r * 0.9;
  const x = s.x + amp * (W * 0.36 * Math.sin(tau * 0.085 + ph) + 90 * Math.sin(tau * 0.21 + ph * 2));
  const y = s.y + amp * (H * 0.26 * Math.sin(tau * 0.11 + ph * 1.7) + 45 * Math.cos(tau * 0.26 + ph));
  return [Math.min(W - m, Math.max(m, x)), Math.min(H - m - 40, Math.max(m, y))];
}
// 풀려난 생물 기준 좌표(구 반지름 = 1)에서, 시각 tt 의 자리와 그때 가는 방향
function freePos(tt) { const q = wallPath(FREE.s, FREE.k, tt); return [(q[0] - FREE.p0[0]) / FREE.s.r, (q[1] - FREE.p0[1]) / FREE.s.r]; }
function freeDir(tt) { const a = freePos(tt - 0.25), b = freePos(tt + 0.25), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); return L < 1e-4 ? [0, -1, 0] : [dx / L, dy / L, L]; }
// 유리 안에 가둔다: 밖으로 나간 점은 유리 안쪽 면으로 끌어온다
const inTank = (p) => { if (FREE) return p; const L = Math.hypot(p[0], p[1], p[2]); if (L <= TANK) return p; const k = TANK / L; return [p[0] * k, p[1] * k, p[2] * k]; };
// 가까운 카메라(광각): 앞 유리 쪽으로 오면 커 보인다. 구의 윤곽이 화면의 원과 딱 맞도록 맞춤 → 구 안의 것은 절대 원 밖으로 안 나감
const CAM = 1.3, CAMN = CAM / Math.sqrt(CAM * CAM - 1);
const proj = (p) => { const z = CAM / (CAM - p[2]) / CAMN; return [p[0] * z, p[1] * z, z]; };
// 구 안 그림들. 모두 같은 약속: ox 는 구 중심이 (0,0), 반지름이 1 인 좌표. 구 안의 3차원 점은 inTank → proj 로 화면에 옮긴다.
const DRAW = {
  // 보름달물해파리
  jelly(ox, s, k, t) {
    const B = bellData(); if (!B) return;
    const Bd = jellyBody(k, t);
    // 1) 촉수: 갓 가장자리에서 뒤로 늘어진다. 마디마다 조금 전의 몸을 따라가(뒤늦게 따라옴) 느리게 출렁이고, 유리에 닿으면 유리를 따라 눕는다
    const TN = 14, KN = 12, LAG = 0.16;
    const past = []; for (let i = 0; i < KN; i++) past.push(jellyBody(k, t - i * LAG));
    for (let j = 0; j < TN; j++) {
      const az = (j / TN) * 6.2832 + 0.2;
      ox.beginPath();
      for (let i = 0; i < KN; i++) {
        const P0 = bellPoint(past[i], az, 1), hp = past[i].h, tr = 0.075 * i;
        const sway = 0.018 * (i / KN) * Math.sin(t * 1.1 - i * 0.6 + j * 1.9);
        const q = proj(inTank([P0[0] - hp[0] * tr + sway, P0[1] - hp[1] * tr + 0.010 * i, P0[2] - hp[2] * tr + sway * 0.7]));
        i ? ox.lineTo(q[0], q[1]) : ox.moveTo(q[0], q[1]);
      }
      ox.strokeStyle = 'rgba(190,225,255,0.75)'; ox.lineWidth = 0.024; ox.stroke();
    }
    // 굵은 입팔 네 가닥: 갓 한가운데 아래에서 나와 천천히 따라온다
    for (let j = 0; j < 4; j++) {
      ox.beginPath();
      for (let i = 0; i < 9; i++) {
        const Bp = jellyBody(k, t - i * LAG * 1.2), az = j * 1.5708 + 0.4, rr = 0.07 + 0.01 * i, tr = 0.05 * i;
        const wv = 0.02 * Math.sin(t * 1.3 - i * 0.8 + j * 2) * (i / 9);
        const P0 = inTank([Bp.c[0] - Bp.h[0] * tr + (Bp.e1[0] * Math.cos(az) + Bp.e2[0] * Math.sin(az)) * rr + wv, Bp.c[1] - Bp.h[1] * tr + (Bp.e1[1] * Math.cos(az) + Bp.e2[1] * Math.sin(az)) * rr + 0.008 * i, Bp.c[2] - Bp.h[2] * tr + (Bp.e1[2] * Math.cos(az) + Bp.e2[2] * Math.sin(az)) * rr]);
        const q = proj(P0);
        i ? ox.lineTo(q[0], q[1]) : ox.moveTo(q[0], q[1]);
      }
      ox.strokeStyle = 'rgba(120,170,240,0.4)'; ox.lineWidth = 0.085; ox.stroke();
    }
    // 2) 갓: 반투명한 접시 모양 돔 — 작은 면으로 나눠 겹쳐 칠한다 (앞·뒤 면이 겹쳐 비친다)
    const AN = 30, BN = 9, V = [];
    for (let bi = 0; bi <= BN; bi++) { const row = []; for (let ai = 0; ai <= AN; ai++) row.push(proj(inTank(bellPoint(Bd, (ai / AN) * 6.2832, bi / BN)))); V.push(row); }
    for (let bi = 0; bi < BN; bi++) for (let ai = 0; ai < AN; ai++) {
      const b = (bi + 0.5) / BN, az = ((ai + 0.5) / AN) * 6.2832;
      const ix = Math.min(B.N - 1, ((0.5 + Math.cos(az) * b * 0.45) * B.N) | 0), iy = Math.min(B.N - 1, ((0.5 + Math.sin(az) * b * 0.45) * B.N) | 0);
      const ti = (iy * B.N + ix) * 4, g = 0.42;
      const p0 = V[bi][ai], p1 = V[bi][ai + 1], p2 = V[bi + 1][ai + 1], p3 = V[bi + 1][ai];
      ox.fillStyle = `rgb(${B.d[ti] * g | 0},${B.d[ti + 1] * g | 0},${B.d[ti + 2] * g | 0})`;
      ox.beginPath(); ox.moveTo(p0[0], p0[1]); ox.lineTo(p1[0], p1[1]); ox.lineTo(p2[0], p2[1]); ox.lineTo(p3[0], p3[1]); ox.closePath(); ox.fill();
    }
    ox.beginPath(); V[BN].forEach((q, i) => (i ? ox.lineTo(q[0], q[1]) : ox.moveTo(q[0], q[1])));
    ox.strokeStyle = 'rgba(210,235,255,0.7)'; ox.lineWidth = 0.028; ox.stroke();
  },

  // 공을 움켜쥔 문어 (실사 그림 한 장). 그림 속 공이 매핑한 구와 겹치게 놓고, 문어가 공을 쥔 채 이리저리 기어 다니게 한다:
  //  · 몸 전체가 공 둘레를 따라 이쪽저쪽으로 돈다 (머리가 먼저 가고, 머리에서 먼 다리일수록 늦게 따라온다)
  //  · 다리는 물결치듯 꿈틀거리고, 숨 쉬듯 조였다 풀린다
  octoimg(ox, s, k, t) {
    const im = IM.octo; if (!im.complete) return;
    if (im.px) im.px.a = octoSkin(im, t, FREE ? 1 : 0.45);            // 다리를 뼈대로 움직인 그림 (쥐고 있을 땐 살살)
    if (!im.px) {                                                   // 작은 그림으로 줄여 두고, 그림 속 남색 공은 지운다
      const N = 420, c = document.createElement('canvas'); c.width = c.height = N;
      const x = c.getContext('2d'); x.filter = 'brightness(1.6) contrast(1.1)'; x.drawImage(im.cv, 0, 0, N, N);
      const a = x.getImageData(0, 0, N, N).data;
      for (let i = 0; i < a.length; i += 4) if (a[i + 2] > a[i] * 1.1 && a[i] < 120) { a[i] = a[i + 1] = a[i + 2] = 0; }
      x.filter = 'none';
      x.putImageData(new ImageData(a, N, N), 0, 0);
      im.px = { N, a, a0: a, cv: c };
    }
    const { N, a } = im.px;
    const CX = 0.495, CY = 0.578, RF = 0.265, HEAD = -1.38;         // 그림 속 공의 중심·반지름, 머리가 있는 방향(라디안)
    const grip = (tt) => 0.85 * Math.sin(tt * 0.27 + k) + 0.4 * Math.sin(tt * 0.61 + 1.3) + 0.12 * Math.sin(tt * 1.5);   // 공 둘레로 이리저리
    // 풀려난 뒤: 크기와 비율은 그대로. 몸을 가는 쪽으로 조금 기울이고 느긋하게 좌우로 흔든다
    const swim = (tt) => { const d = freeDir(tt); return 0.28 * Math.sin(tt * 0.5 + k) + 0.3 * d[0] * Math.min(1, d[2] * 6); };
    const free = !!FREE, rot = free ? swim : grip, sq = free ? squeeze(t / PULSE) : 0;
    const pad = s._pad || s.pad || 1, cvs = ox.canvas, n = cvs.width, m = cvs.height;
    const img = ox.getImageData(0, 0, n, m), d = img.data;
    const r0 = rot(t), br = 1 + 0.02 * Math.sin(t * 1.4);
    for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {
      const X = ((q + 0.5) / n * 2 - 1) * pad, Y = ((r + 0.5) / m * 2 - 1) * pad;
      const rr = Math.hypot(X, Y), th = Math.atan2(Y, X);
      // 머리에서 먼 곳일수록 조금 전의 회전을 따른다 (다리가 뒤늦게 끌려옴)
      let da = th - r0 - HEAD; da = Math.atan2(Math.sin(da), Math.cos(da));
      const lag = (free ? 0.9 : 1.3) * Math.abs(da) / Math.PI + (free ? 0.5 : 0.25) * Math.max(0, rr - 1);
      let ts = th - rot(t - lag);
      // 꿈틀거림: 다리를 따라 흐르는 물결 + 조였다 풀림
      ts += (free ? 0.075 : 0.05) * Math.sin(rr * 4.2 - t * 2.1 + th * 2) * Math.min(1, rr * 0.8);
      // 물을 뿜을 때 다리가 안으로 모였다가 다시 펴진다 (머리 쪽은 거의 그대로)
      const rs = rr * (1 + 0.13 * sq * Math.min(1, Math.max(0, rr - 0.55))) / (br * (1 + 0.03 * Math.sin(th * 3 + t * 1.7) * Math.min(1, rr)));
      const u = CX + Math.cos(ts) * rs * RF, v = CY + Math.sin(ts) * rs * RF;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const si = (((v * N) | 0) * N + ((u * N) | 0)) * 4, R = a[si], G = a[si + 1], B = a[si + 2];
      if (R + G + B < 60) continue;                                 // 그림의 검은 곳은 비워 둔다 (뒤의 방울·바다눈이 보임)
      const i = (r * n + q) * 4;
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
    }
    ox.putImageData(img, 0, 0);
  },

  octoswim(ox, s, k, t) {
    const im = IM.octoswim; if (!im.complete || !FREE) return;
    const iw = im.naturalWidth, ih = im.naturalHeight, LEN = 2.5, N = 34, seg = LEN / N, wd0 = LEN * iw / ih;
    // 머리에서 꼬리 쪽으로, 지나온 길을 거슬러 같은 간격으로 점을 찍는다. 느려서 길이 모자라면 마지막 방향으로 곧게 잇는다
    const pts = [[0, 0]]; let prev = [0, 0], acc = 0, tt = t, dir = null;
    for (let j = 0; j < 500 && pts.length <= N; j++) { tt -= 0.03; const q = freePos(tt); const d = Math.hypot(q[0] - prev[0], q[1] - prev[1]); acc += d; if (d > 1e-5) dir = [(q[0] - prev[0]) / d, (q[1] - prev[1]) / d]; prev = q; if (acc >= seg) { pts.push(q); acc = 0; } }
    if (!dir) dir = [0, 1];
    while (pts.length <= N) { const L = pts[pts.length - 1]; pts.push([L[0] + dir[0] * seg, L[1] + dir[1] * seg + 0.004]); }
    ox.globalCompositeOperation = 'lighten'; ox.filter = 'brightness(1.5) contrast(1.1)';
    for (let n = N - 1; n >= 0; n--) {
      const a = pts[n], b = pts[n + 1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2, u = n / N;
      const pulse = u < 0.35 ? 1 + 0.09 * Math.sin(t * 3.1 - u * 6) : 1 + 0.05 * Math.sin(t * 3.1 - u * 9), sway = 0.035 * u * Math.sin(t * 2.2 - u * 7);
      ox.save(); ox.translate((a[0] + b[0]) / 2 + sway * Math.cos(ang), (a[1] + b[1]) / 2 + sway * Math.sin(ang)); ox.rotate(ang);
      ox.drawImage(im.cv, 0, u * ih, iw, ih / N + 2, -wd0 * pulse / 2, -seg * 0.75, wd0 * pulse, seg * 1.5);
      ox.restore();
    }
    ox.filter = 'none';
  },

  bubble(ox, s, k, t) {
    const pop = s._pop || 0, since = s._since == null ? -1 : s._since;
    if (pop > 0 && since < 3.2) {                                    // 터진 자리에서 작은 방울들이 흩어져 올라간다
      for (let j = 0; j < 22; j++) {
        const an = hash(j, 171 + k) * 6.2832, d = 0.25 + since * (0.25 + 0.4 * hash(j, 172)), x = Math.cos(an) * Math.min(d, 0.95), y = Math.sin(an) * Math.min(d, 0.95) - since * 0.22;
        if (x * x + y * y > 0.96) continue;
        ox.strokeStyle = `rgba(215,240,255,${0.9 * (1 - since / 3.2)})`; ox.lineWidth = 0.014; ox.beginPath(); ox.arc(x, y, 0.02 + 0.045 * hash(j, 173), 0, 7); ox.stroke();
      }
    }
    if (pop >= 1) return;
    const R = 0.955 * (1 + 0.03 * pop), ph = k * 1.7; ox.globalAlpha = 1 - pop;
    const rad = (a) => R * (1 + 0.016 * Math.sin(2 * a + t * 2.3 + ph) + 0.011 * Math.sin(3 * a - t * 3.1 + ph) + 0.006 * Math.sin(5 * a + t * 4.3));   // 출렁이는 윤곽
    const ring = (k0 = 1) => { ox.beginPath(); for (let i = 0; i <= 72; i++) { const a = (i / 72) * 6.2832, r = rad(a) * k0; i ? ox.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ox.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ox.closePath(); };
    const bob = 0.012 * Math.sin(t * 1.1 + ph);
    ox.save(); ox.translate(0.008 * Math.sin(t * 0.9 + ph), bob);
    const rg = ox.createRadialGradient(0, 0, R * 0.76, 0, 0, R);
    rg.addColorStop(0, 'rgba(120,190,255,0)'); rg.addColorStop(0.7, 'rgba(120,190,255,0.09)'); rg.addColorStop(1, 'rgba(200,235,255,0.5)');
    ring(); ox.fillStyle = rg; ox.fill();
    ox.strokeStyle = 'rgba(215,240,255,0.8)'; ox.lineWidth = 0.02; ox.stroke();
    ox.lineCap = 'round';
    // 테를 따라 도는 밝은 띠 둘 (방울이 도는 느낌)
    for (const [sp, len, al] of [[0.55, 0.9, 0.55], [-0.37, 0.5, 0.4]]) {
      const a0 = t * sp + ph * (sp > 0 ? 1 : 2);
      ox.beginPath(); for (let i = 0; i <= 14; i++) { const a = a0 + (i / 14) * len, r = rad(a) * 0.985; i ? ox.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ox.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ox.strokeStyle = `rgba(255,255,255,${al})`; ox.lineWidth = 0.035; ox.stroke();
    }
    // 겉면을 미끄러지는 초승달 빛: 자리와 길이가 계속 바뀐다
    const ha = 3.9 + 0.7 * Math.sin(t * 0.8 + ph) + 0.25 * Math.sin(t * 2.1), hl = 0.5 + 0.3 * Math.sin(t * 1.7 + ph), hr = 0.78 + 0.05 * Math.sin(t * 1.3);
    ox.strokeStyle = 'rgba(255,255,255,0.9)'; ox.lineWidth = 0.055 + 0.015 * Math.sin(t * 2.9); ox.beginPath(); ox.arc(0, 0, hr, ha - hl, ha + hl * 0.5); ox.stroke();
    ox.strokeStyle = 'rgba(255,255,255,0.7)'; ox.lineWidth = 0.045; ox.beginPath(); ox.arc(0, 0, hr, ha + hl * 0.5 + 0.12, ha + hl * 0.5 + 0.22); ox.stroke();
    // 맞은편의 옅은 되비침 (반대로 미끄러짐)
    const ba = 0.8 - 0.5 * Math.sin(t * 0.8 + ph);
    ox.strokeStyle = 'rgba(170,215,255,0.4)'; ox.lineWidth = 0.035; ox.beginPath(); ox.arc(0, 0, 0.84, ba - 0.3, ba + 0.35); ox.stroke();
    // 아귀의 빛을 맞은 방울: 표면이 초롱 빛 색(따뜻한 노랑)으로 물들고 반짝인다
    const glow = s._hit || 0;
    if (glow > 0.01) {
      const sinceH = Math.max(0, s._since || 0), flash = Math.exp(-sinceH / 0.6), beat = 0.75 + 0.25 * Math.sin(t * 2.4 + ph);
      const gg = ox.createRadialGradient(0, 0, R * 0.5, 0, 0, R);                       // 가장자리로 갈수록 짙어지는 빛 (둥근 표면)
      gg.addColorStop(0, `rgba(${tint(k)},0)`); gg.addColorStop(0.75, `rgba(${tint(k)},${(0.16 + 0.3 * flash) * glow})`); gg.addColorStop(1, `rgba(${tint(k, 0.2)},${(0.65 * beat + 0.35 * flash) * glow})`);
      ring(); ox.fillStyle = gg; ox.fill();
      ox.strokeStyle = `rgba(${tint(k, 0.25)},${(0.75 * beat + 0.25) * glow})`; ox.lineWidth = 0.03 + 0.03 * flash; ox.stroke();
      if (sinceH < 1.2) { ox.strokeStyle = `rgba(${tint(k, 0.45)},${(1 - sinceH / 1.2) * glow})`; ox.lineWidth = 0.05; ring(0.55 + 0.4 * (sinceH / 1.2)); ox.stroke(); }   // 맞는 순간 번지는 빛의 고리
      for (let i = 0; i < 30; i++) {                                                   // 표면을 따라 도는 반짝임 (구의 앞쪽에 온 것만 또렷이)
        const lon = hash(i, 241 + k) * 6.2832 + t * 0.35, lat = Math.acos(2 * hash(i, 242 + k) - 1);
        const x = Math.sin(lat) * Math.cos(lon) * R * 0.97, y = Math.cos(lat) * R * 0.97, z = Math.sin(lat) * Math.sin(lon);
        const tw = Math.max(0, Math.sin(t * (2.2 + 3 * hash(i, 243)) + i * 1.7)) ** 5 * (z > 0 ? 1 : 0.3) * glow;
        if (tw < 0.05) continue;
        const r = 0.035 + 0.085 * tw;
        ox.strokeStyle = `rgba(${tint(k, 0.45)},${tw})`; ox.lineWidth = 0.022;
        ox.beginPath(); ox.moveTo(x - r, y); ox.lineTo(x + r, y); ox.moveTo(x, y - r); ox.lineTo(x, y + r); ox.stroke();
        ox.fillStyle = `rgba(${tint(k, 0.8)},${tw})`; ox.beginPath(); ox.arc(x, y, r * 0.3, 0, 7); ox.fill();
      }
    }
    // 겉면에 흐르는 무지갯빛 얼룩 (비눗방울처럼)
    for (let j = 0; j < 3; j++) {
      const a = t * (0.3 + 0.12 * j) + j * 2.1 + ph, rr = 0.55 + 0.2 * Math.sin(t * 0.7 + j * 1.9);
      ox.fillStyle = `hsla(${(190 + 60 * Math.sin(t * 0.5 + j * 2)) | 0},90%,70%,0.13)`;
      ox.beginPath(); ox.ellipse(Math.cos(a) * rr, Math.sin(a) * rr, 0.2, 0.09, a + 1.57, 0, 7); ox.fill();
    }
    ox.restore();
  },

  // 바다눈: 위에서 끝없이 내려오는 흰 부스러기. 수조의 느린 물살에 살짝 휘돌고, 가까운 것은 크고 밝다
  snow(ox, s, k, t) {
    for (let i = 0; i < 260; i++) {
      const v = 0.035 + 0.06 * hash(i, 3), y = ((hash(i, 1) * 1.84 + t * v) % 1.84) - 0.92;
      const r0 = 0.9 * Math.sqrt(hash(i, 2)), a0 = hash(i, 4) * 6.2832 + 0.12 * t + 0.5 * y;      // 물살 따라 천천히 돎
      const x = Math.cos(a0) * r0 + 0.03 * Math.sin(t * 0.7 + i), z = Math.sin(a0) * r0;
      if (x * x + y * y + z * z > TANK * TANK) continue;
      const q = proj([x, y, z]), near = (z + 1) / 2;
      const big = hash(i, 5) > 0.9 ? 1.9 : 1, rad = (0.006 + 0.01 * hash(i, 6)) * big * q[2] * (0.6 + 0.8 * near);
      ox.fillStyle = `rgba(215,230,255,${0.25 + 0.75 * near})`;
      ox.beginPath(); ox.arc(q[0], q[1], rad, 0, 7);
      if (big > 1) { ox.arc(q[0] + rad * 0.9, q[1] + rad * 0.5, rad * 0.7, 0, 7); ox.arc(q[0] - rad * 0.6, q[1] + rad * 0.8, rad * 0.6, 0, 7); }   // 뭉친 덩어리
      ox.fill();
    }
  },

  // 빛나는 플랑크톤: 평소엔 거의 안 보이다가, 물이 흔들리면(보이지 않는 무언가가 지나가면) 파랗게 번쩍이고 금방 꺼진다
  plankton(ox, s, k, t) {
    const mover = (m, tt) => [0.6 * Math.sin(tt * 0.5 + m * 2.1), 0.5 * Math.sin(tt * 0.37 + m * 1.3 + 1), 0.55 * Math.cos(tt * 0.43 + m * 0.7)];
    const M = [];
    if ((s.layers || []).includes('jelly')) {                          // 해파리 몸과 갓 가장자리가 물을 흔든다
      for (let j = 0; j < 9; j++) {
        const Bp = jellyBody(k, t - j * 0.16), w = Math.exp(-(j * 0.16) / 0.6);
        M.push([Bp.c, w]);
        for (const az of [0, 2.1, 4.2]) M.push([bellPoint(Bp, az + j * 0.3, 1), w]);
      }
    } else for (let m = 0; m < 3; m++) for (let j = 0; j < 9; j++) M.push([mover(m, t - j * 0.13), Math.exp(-(j * 0.13) / 0.55)]);
    const wave = (t % 4.2) / 4.2, wc = [0.4 * Math.sin(Math.floor(t / 4.2) * 2.4), 0.3 * Math.cos(Math.floor(t / 4.2) * 1.7), 0.2];    // 가끔 퍼지는 빛의 물결
    for (let i = 0; i < 420; i++) {
      const r0 = 0.9 * Math.cbrt(hash(i, 11)), th = Math.acos(2 * hash(i, 12) - 1), a0 = hash(i, 13) * 6.2832 + 0.05 * t;
      const P = [r0 * Math.sin(th) * Math.cos(a0) + 0.02 * Math.sin(t * 0.6 + i), r0 * Math.cos(th) + 0.02 * Math.cos(t * 0.5 + i * 2), r0 * Math.sin(th) * Math.sin(a0)];
      let f = 0;
      for (const [mp, w] of M) { const d = Math.hypot(P[0] - mp[0], P[1] - mp[1], P[2] - mp[2]); if (d < 0.42) f = Math.max(f, w * (1 - d / 0.42)); }
      const dw = Math.abs(Math.hypot(P[0] - wc[0], P[1] - wc[1], P[2] - wc[2]) - wave * 1.9);
      if (dw < 0.16) f = Math.max(f, (1 - dw / 0.16) * (1 - wave * 0.8));
      f = Math.min(1, f * (0.6 + 0.8 * hash(i, 14)));
      const q = proj(P), near = (P[2] + 1) / 2, b = ((s.layers || []).includes('jelly') ? 0.07 : 0.2) + f;
      const rad = (0.011 + 0.034 * f) * q[2] * (0.6 + 0.6 * near);
      ox.fillStyle = `rgba(${40 + 215 * f * f | 0},${150 + 105 * f | 0},255,${Math.min(1, b * (0.5 + 0.5 * near))})`;
      ox.beginPath(); ox.arc(q[0], q[1], rad, 0, 7); ox.fill();
      if (f > 0.3) { ox.fillStyle = `rgba(40,140,255,${0.22 * f})`; ox.beginPath(); ox.arc(q[0], q[1], rad * 3.2, 0, 7); ox.fill(); }   // 번지는 빛
    }
  },

  // 빗해파리: 투명한 달걀꼴 몸에 여덟 줄의 빗판. 줄을 따라 무지개빛이 물결처럼 흘러내리고, 가는 촉수 두 가닥을 길게 끈다
  comb(ox, s, k, t) {
    const body = (tt) => {
      const c = [0.1 * Math.sin(tt * 0.23 + k), 0.07 * Math.sin(tt * 0.31 + 1) - 0.1, 0.14 * Math.cos(tt * 0.19 + k)];
      if (FREE) { const q = freePos(tt); c[0] += q[0]; c[1] += q[1]; c[2] = 0; }
      const al = 0.5 * Math.sin(tt * 0.21) + 0.25, be = tt * 0.17 + k;                       // 천천히 기울고 돈다
      const h = [Math.sin(al) * Math.cos(be), -Math.cos(al), Math.sin(al) * Math.sin(be)];   // 입 쪽이 위
      let e1 = [h[2], 0, -h[0]]; const l1 = Math.hypot(e1[0], e1[2]) || 1; e1 = [e1[0] / l1, 0, e1[2] / l1];
      const e2 = [h[1] * e1[2] - h[2] * e1[1], h[2] * e1[0] - h[0] * e1[2], h[0] * e1[1] - h[1] * e1[0]];
      return { c, h, e1, e2 };
    };
    const Bd = body(t), A = 0.74, Bw = 0.52;
    const pt = (Bx, az, u) => {                                      // u: -1(뒤끝) .. 1(입)
      const rad = Bw * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.12 * u), ax = A * u;
      const ca = Math.cos(az) * rad, sa = Math.sin(az) * rad;
      return [Bx.c[0] + Bx.h[0] * ax + Bx.e1[0] * ca + Bx.e2[0] * sa, Bx.c[1] + Bx.h[1] * ax + Bx.e1[1] * ca + Bx.e2[1] * sa, Bx.c[2] + Bx.h[2] * ax + Bx.e1[2] * ca + Bx.e2[2] * sa];
    };
    // 촉수 두 가닥 (뒤끝 가까이에서 나와 길게 끌림, 잔가지가 달림)
    for (const sd of [-1, 1]) {
      ox.beginPath(); const pts = [];
      for (let i = 0; i < 14; i++) {
        const Bp = body(t - i * 0.22), P0 = pt(Bp, sd * 1.5708, -0.55), tr = 0.07 * i;
        const q = proj(inTank([P0[0] - Bp.h[0] * tr + 0.03 * Math.sin(t * 0.9 - i * 0.6 + sd) * (i / 14), P0[1] - Bp.h[1] * tr + 0.012 * i, P0[2] - Bp.h[2] * tr]));
        pts.push(q); i ? ox.lineTo(q[0], q[1]) : ox.moveTo(q[0], q[1]);
      }
      ox.strokeStyle = 'rgba(200,225,255,0.7)'; ox.lineWidth = 0.018; ox.stroke();
      ox.beginPath();
      for (let i = 2; i < 14; i++) { const q = pts[i], w = 0.05 + 0.02 * Math.sin(t * 1.4 + i); ox.moveTo(q[0], q[1]); ox.lineTo(q[0] + sd * w, q[1] + w * 0.8); }
      ox.strokeStyle = 'rgba(190,215,255,0.4)'; ox.lineWidth = 0.011; ox.stroke();
    }
    // 투명한 몸: 아주 옅은 면을 겹쳐 칠해 가장자리만 밝게
    const AN = 22, UN = 10, V = [];
    for (let ui = 0; ui <= UN; ui++) { const row = []; for (let ai = 0; ai <= AN; ai++) row.push(proj(inTank(pt(Bd, (ai / AN) * 6.2832, -1 + (2 * ui) / UN)))); V.push(row); }
    ox.fillStyle = 'rgba(120,180,235,0.16)';
    for (let ui = 0; ui < UN; ui++) for (let ai = 0; ai < AN; ai++) {
      const p0 = V[ui][ai], p1 = V[ui][ai + 1], p2 = V[ui + 1][ai + 1], p3 = V[ui + 1][ai];
      ox.beginPath(); ox.moveTo(p0[0], p0[1]); ox.lineTo(p1[0], p1[1]); ox.lineTo(p2[0], p2[1]); ox.lineTo(p3[0], p3[1]); ox.closePath(); ox.fill();
    }
    // 빗판 여덟 줄: 줄을 따라 무지개색 토막이 입 쪽에서 뒤끝으로 흘러간다
    for (let j = 0; j < 8; j++) {
      const az = (j / 8) * 6.2832 + 0.39;
      for (let n = 0; n < 22; n++) {
        const u0 = 0.82 - (n / 22) * 1.6, u1 = u0 - 1.6 / 22 * 0.72;
        const a = proj(inTank(pt(Bd, az, u0))), b = proj(inTank(pt(Bd, az, u1)));
        const mid = pt(Bd, az, u0), front = (mid[2] - Bd.c[2]) > -0.05 ? 1 : 0.4;          // 뒤쪽 줄은 흐리게
        const hue = ((n / 22) * 2.2 - t * 0.9 + j * 0.11) % 1, flick = 0.55 + 0.45 * Math.sin(n * 1.3 - t * 7 + j);
        ox.strokeStyle = `hsla(${((hue + 1) % 1) * 360},100%,${55 + 15 * flick}%,${front * (0.55 + 0.45 * flick)})`;
        ox.lineWidth = 0.062; ox.beginPath(); ox.moveTo(a[0], a[1]); ox.lineTo(b[0], b[1]); ox.stroke();
      }
    }
  },

  // 앵무조개: 줄무늬 나선 껍데기. 물을 뿜어 껍데기 쪽으로(뒷걸음질로) 꿀렁꿀렁 나아가며 앞뒤로 까딱인다
  nautilus(ox, s, k, t) {
    const im = IM.nautilus; if (!im.complete) return;
    const jet = (tt) => { const n = Math.floor(tt / 2.4), f = tt / 2.4 - n; return n + (f < 0.3 ? 0.7 * ease(f / 0.3) : 0.7 + 0.3 * (f - 0.3) / 0.7); };   // 뿜을 때 쑥, 그 뒤 미끄러짐
    const u = jet(t) * 0.5, x = 0.13 * Math.sin(u), y = 0.09 * Math.sin(u * 1.7 + 1) + 0.03 * Math.sin(t * 2.6);
    const zc = 0.25 * Math.cos(u * 0.8), sc = 2.15 * CAM / (CAM - zc) / CAMN;
    const rock = 0.16 * Math.sin(t * 2.6) * Math.exp(-((t / 2.4) % 1) * 2.2) + 0.08 * Math.sin(u * 1.3);     // 뿜을 때마다 까딱
    ox.save();
    ox.translate(FREE ? 0 : x, FREE ? 0.03 * Math.sin(t * 2.6) : y); ox.rotate(rock); if (FREE ? freeDir(t)[0] < 0 : Math.cos(u) < 0) ox.scale(-1, 1);
    ox.filter = 'brightness(1.25) contrast(1.15)';
    ox.drawImage(im.cv, -sc / 2, -sc / 2, sc, sc);
    ox.restore(); ox.filter = 'none';
  },

  // 구를 꽉 쥔 문어: 머리는 구 위 뒤쪽에 얹혀 있고, 여덟 다리가 구 겉면을 타고 내려와 감싸 쥔다. 다리가 천천히 조였다 풀며 끝이 말린다
  octo(ox, s, k, t) {
    ox.globalCompositeOperation = 'source-over';
    const grip = 0.5 + 0.5 * Math.sin(t * 0.5);                      // 0 = 느슨, 1 = 꽉
    // 다리: 구 겉면 위의 길 (머리 아래에서 나와 구불구불 내려가며 구를 감싼다). 뒤쪽으로 넘어간 부분은 안 보임
    const arms = [];
    for (let j = 0; j < 8; j++) {
      const f = (j + 0.5) / 8 - 0.5, phi0 = f * 3.3, len = 1.5 + 0.7 * hash(j, 31) + 0.2 * grip, dir = j % 2 ? 1 : -1;
      const pts = [];
      for (let i = 0; i <= 30; i++) {
        const u = i / 30;
        let th = 0.06 + u * (len + 0.5);
        let ph = phi0 * (1 + 0.25 * u) + dir * (0.32 + 0.2 * hash(j, 32)) * Math.sin(u * (3.2 + 2 * hash(j, 33)) + j * 2.1 + 0.25 * Math.sin(t * 0.6 + j)) * (0.4 + u);
        if (u > 0.72) {                                             // 끝은 돌돌 말린다 (꽉 쥘수록 더)
          const v = (u - 0.72) / 0.28, ang = v * (2.6 + 1.6 * grip), rr = 0.2 * (1 - v * 0.75);
          th += rr * (Math.sin(ang) - ang * 0.25); ph += dir * rr * (1 - Math.cos(ang)) / Math.max(0.35, Math.sin(th));
        }
        const P = [Math.sin(th) * Math.sin(ph), -Math.cos(th), Math.sin(th) * Math.cos(ph)];
        pts.push([P[0], P[1], P[2], (0.3 * (1 - u) ** 1.2 + 0.045) * (1 - 0.07 * grip)]);
      }
      arms.push({ pts, front: Math.cos(phi0) });
    }
    arms.sort((a, b) => a.front - b.front);                            // 옆 다리부터, 가운데 다리가 맨 위
    for (const arm of arms) {
      for (const [col, wk, dx] of [['#3d0c16', 1.18, 0], ['#c53a36', 1, 0], ['#f0786a', 0.45, -0.25]]) {     // 어두운 테 → 몸 색 → 밝은 등줄
        for (let i = 0; i < arm.pts.length - 1; i++) {
          const a = arm.pts[i], b = arm.pts[i + 1];
          if (a[2] < 0.02 || b[2] < 0.02) continue;
          ox.strokeStyle = col; ox.lineWidth = a[3] * wk * (0.55 + 0.45 * a[2]);       // 가장자리로 갈수록 눌려 가늘어짐
          ox.beginPath(); ox.moveTo(a[0] + dx * a[3] * 0.4, a[1] + dx * a[3] * 0.4); ox.lineTo(b[0] + dx * b[3] * 0.4, b[1] + dx * b[3] * 0.4); ox.stroke();
        }
      }
      // 빨판: 다리 한쪽 가장자리를 따라 유리에 붙은 연한 점
      ox.fillStyle = '#ffd9cc';
      for (let i = 2; i < arm.pts.length - 2; i += 2) {
        const a = arm.pts[i], b = arm.pts[i + 1];
        if (a[2] < 0.15) continue;
        const nx = -(b[1] - a[1]), ny = b[0] - a[0], nl = Math.hypot(nx, ny) || 1;
        ox.beginPath(); ox.arc(a[0] + (nx / nl) * a[3] * 0.3, a[1] + (ny / nl) * a[3] * 0.3, a[3] * 0.16 * a[2], 0, 7); ox.fill();
      }
    }
  },
};
const layersOf = (s) => s.layers || (DRAW[s.show] ? [s.show] : null);
function jellyCells(s, k, t, layers, tag = '', free = false) {
  const style = s.style || 'color';
  const cw = style === '01' ? 7 : 6, ch = style === '01' ? 10 : 8;
  const pad = free ? Math.max(2.6, s.pad || 1) : s.pad || 1;
  const n = Math.ceil((s.r * 2 * pad) / cw), m = Math.ceil((s.r * 2 * pad) / ch);
  const key = s.id + n + 'x' + m + tag;
  FREE = free ? { s, k, p0: wallPath(s, k, t) } : null; s._pad = pad;
  if (!fine[key]) { const o = document.createElement('canvas'); o.width = n; o.height = m; fine[key] = [o, o.getContext('2d', { willReadFrequently: true })]; }
  const [oc, ox] = fine[key];
  ox.setTransform(1, 0, 0, 1, 0, 0); ox.globalAlpha = 1; ox.globalCompositeOperation = 'source-over'; ox.filter = 'none'; ox.fillStyle = '#000'; ox.fillRect(0, 0, n, m);
  ox.setTransform(n / (2 * pad), 0, 0, m / (2 * pad), n / 2, m / 2);
  ox.lineCap = 'round'; ox.lineJoin = 'round';
  for (const name of layers || layersOf(s) || []) {
    ox.save();
    if (name !== 'octoimg' && !free) { ox.beginPath(); ox.arc(0, 0, 1, 0, 7); ox.clip(); }      // 구 안의 것은 구 안에만
    ox.globalCompositeOperation = 'lighter'; ox.filter = 'none'; DRAW[name](ox, s, k, t);
    ox.restore();
  }
  FREE = null;
  ox.setTransform(1, 0, 0, 1, 0, 0); ox.globalCompositeOperation = 'source-over';
  return { oc, n, m, cw, ch, style, pad, d: ox.getImageData(0, 0, n, m).data };
}
// 구 하나를 더 촘촘한 글자로 다시 그린다. style '01' = H-3 (숫자 0·1 두 가지, 뒤에 흐릿한 원본), 'dot' = H-1 (자잘한 점·기호, 한 가지 보랏빛 파랑)
function fineJelly(s, k, t, w, opt = {}) {
  const { oc, n, m, cw, ch, style, d, pad: pad0 } = jellyCells(s, k, t, opt.layers, opt.tag, !!opt.free);
  const free = !!opt.free, pad = free ? Math.max(pad0, 1.001) : pad0, off = opt.off || [0, 0];
  const E = s.r * pad0, X0 = Math.round((s.x + off[0] - E) / cw) * cw, Y0 = Math.round((s.y + off[1] - E) / ch) * ch;   // 그리는 네모 (글자 칸에 맞춤)
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 3, 0, 7);
  if (free) { /* 풀려난 생물: 구를 가리지 않고 벽 위에 그대로 그린다 */ } else if (opt.bare) { if (pad <= 1) ctx.clip(); } else if (pad > 1) ctx.fill(); else { ctx.clip(); ctx.fillRect(X0, Y0, E * 2, E * 2); }
  ctx.globalAlpha = (style === '01' ? 0.30 : 0.24) * w; ctx.imageSmoothingEnabled = true;
  ctx.filter = style === '01' ? 'grayscale(1)' : 'none';
  ctx.globalCompositeOperation = pad > 1 ? 'lighter' : 'source-over';
  ctx.drawImage(oc, X0, Y0, E * 2, E * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none'; ctx.globalAlpha = 1;
  ctx.font = `bold ${ch}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
  const DOT = ".:-=+*#";
  for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {
    const i = (r * n + q) * 4, mx = Math.max(d[i], d[i + 1], d[i + 2]);
    if (mx < 30) continue;
    const lum = Math.min(1, (mx - 30) / 190);
    let chr, col;
    if (style === '01') {
      chr = lum > 0.5 ? '0' : '1';
      const v = Math.round((120 + 135 * lum) * w);
      col = `rgb(${v},${v},${v})`;
    } else if (style === 'color') {
      chr = RAMP[Math.max(1, Math.min(RAMP.length - 1, (lum * (RAMP.length - 1)) | 0))];
      const kk = Math.min(255, 90 + lum * 200) / mx * w;
      col = `rgb(${Math.min(255, d[i] * kk) | 0},${Math.min(255, d[i + 1] * kk) | 0},${Math.min(255, d[i + 2] * kk) | 0})`;
    } else {
      chr = DOT[Math.min(DOT.length - 1, (lum * DOT.length) | 0)];
      const v = (0.55 + 0.45 * lum) * w;
      col = `rgb(${165 * v | 0},${180 * v | 0},${255 * v | 0})`;
    }
    if (pad > 1) { ctx.fillStyle = '#000'; ctx.fillRect(X0 + q * cw, Y0 + r * ch, cw, ch); }      // 뒤의 배경 글자를 가린다 (그림이 있는 칸만)
    ctx.fillStyle = col;
    ctx.fillText(chr, X0 + q * cw, Y0 + r * ch);
  }
  ctx.restore();
}

// ── 문어 다리 뼈대 ──
// 다리 넷의 중심선(그림 1024 기준)을 뼈 사슬로 삼는다. 그림을 그물망으로 나눠, 꼭짓점마다 가까운 뼈를 따라 움직이게 한다.
// 찢어짐을 줄이는 장치: (1) 뼈에서 먼 곳(머리·몸통)은 움직이지 않음 (2) 꼭짓점은 가장 가까운 다리 하나만 따름
// (3) 다리끼리 맞닿는 곳의 꼭짓점은 덜 움직임 (4) 뿌리는 작게, 끝으로 갈수록 크게
const OCTO_ARMS = [
  [[470, 290], [340, 290], [235, 370], [195, 490], [215, 590], [175, 650]],
  [[505, 320], [440, 400], [385, 500], [325, 590], [240, 620]],
  [[610, 330], [635, 470], [620, 620], [600, 780], [640, 895], [700, 850]],
  [[690, 320], [780, 400], [822, 520], [805, 640], [790, 730], [845, 700]],
];
function octoSkin(im, t, amp) {
  const px = im.px, N = px.N, sc = N / 1024, G = 30, cs = N / G;
  if (!px.mesh) {
    const segD = (x, y, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy))); return Math.hypot(x - a[0] - vx * u, y - a[1] - vy * u); };
    const V = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const x = (i * cs) / sc, y = (j * cs) / sc;                       // 1024 기준
      let best = -1, bd = 1e9, second = 1e9;
      const ds = OCTO_ARMS.map((arm) => arm.slice(0, -1).map((q, n) => segD(x, y, q, arm[n + 1])));
      ds.forEach((d, ai) => { const mn = Math.min(...d); if (mn < bd) { second = bd; bd = mn; best = ai; } else if (mn < second) second = mn; });
      const w = ds[best].map((d) => Math.exp(-((d / 42) ** 2))), sum = w.reduce((p, c) => p + c, 0) || 1;
      const near = 1 - Math.min(1, Math.max(0, (bd - 50) / 60));         // 뼈에서 50~110 떨어지면 점점 안 움직임
      const crowd = Math.min(1, Math.max(0.25, (second - bd) / 70 + 0.25)); // 다른 다리가 가까우면 덜 움직임
      V.push({ x: i * cs, y: j * cs, arm: best, w: w.map((q) => q / sum), k: near * near * (3 - 2 * near) * crowd });
    }
    const has = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let any = false;
      for (let y = Math.floor(j * cs); y < (j + 1) * cs && !any; y += 2) for (let x = Math.floor(i * cs); x < (i + 1) * cs; x += 2) { const q = (y * N + x) * 4; if (px.a0[q] + px.a0[q + 1] + px.a0[q + 2] > 60) { any = true; break; } }
      has.push(any);
    }
    const out = document.createElement('canvas'); out.width = out.height = N;
    px.mesh = { V, has, out, ox: out.getContext('2d', { willReadFrequently: true }), P: V.map(() => [0, 0]) };
  }
  const { V, has, out, ox, P } = px.mesh;
  // 뼈 사슬: 마디마다 조금씩 꺾는다. 물결이 뿌리에서 끝으로 흘러간다
  const pose = OCTO_ARMS.map((arm, ai) => {
    const J = [], A = []; let ang = 0, cur = [arm[0][0] * sc, arm[0][1] * sc];
    for (let n = 0; n < arm.length - 1; n++) {
      const deg = [1.5, 3.5, 6, 9, 12][Math.min(n, 4)] * amp;
      ang += (deg * Math.PI / 180) * (Math.sin((t * 6.2832) / 4.5 + ai * 1.7 - n * 0.85) + 0.35 * Math.sin((t * 6.2832) / 2.1 + ai * 2.3 - n * 1.1));
      J.push(cur.slice()); A.push(ang);
      const dx = (arm[n + 1][0] - arm[n][0]) * sc, dy = (arm[n + 1][1] - arm[n][1]) * sc, c = Math.cos(ang), sn = Math.sin(ang);
      cur = [cur[0] + dx * c - dy * sn, cur[1] + dx * sn + dy * c];
    }
    return { J, A };
  });
  V.forEach((v, n) => {
    if (v.k < 0.002) { P[n][0] = v.x; P[n][1] = v.y; return; }
    const arm = OCTO_ARMS[v.arm], ps = pose[v.arm]; let X = 0, Y = 0;
    for (let b = 0; b < v.w.length; b++) {
      if (v.w[b] < 0.002) continue;
      const rx = v.x - arm[b][0] * sc, ry = v.y - arm[b][1] * sc, c = Math.cos(ps.A[b]), sn = Math.sin(ps.A[b]);
      X += v.w[b] * (ps.J[b][0] + rx * c - ry * sn); Y += v.w[b] * (ps.J[b][1] + rx * sn + ry * c);
    }
    P[n][0] = v.x + (X - v.x) * v.k; P[n][1] = v.y + (Y - v.y) * v.k;
  });
  ox.setTransform(1, 0, 0, 1, 0, 0); ox.fillStyle = '#000'; ox.fillRect(0, 0, N, N);
  const tri = (s0, s1, s2, d0, d1, d2) => {                              // 그림의 세모를 옮겨 그린다 (가장자리를 살짝 넓혀 틈이 안 보이게)
    const ux = s1[0] - s0[0], uy = s1[1] - s0[1], vx = s2[0] - s0[0], vy = s2[1] - s0[1], det = ux * vy - uy * vx;
    const Ux = d1[0] - d0[0], Uy = d1[1] - d0[1], Vx = d2[0] - d0[0], Vy = d2[1] - d0[1];
    const m11 = (Ux * vy - Vx * uy) / det, m12 = (Vx * ux - Ux * vx) / det, m21 = (Uy * vy - Vy * uy) / det, m22 = (Vy * ux - Uy * vx) / det;
    const gx = (d0[0] + d1[0] + d2[0]) / 3, gy = (d0[1] + d1[1] + d2[1]) / 3, e = 1.06;
    ox.save(); ox.beginPath(); ox.moveTo(gx + (d0[0] - gx) * e, gy + (d0[1] - gy) * e); ox.lineTo(gx + (d1[0] - gx) * e, gy + (d1[1] - gy) * e); ox.lineTo(gx + (d2[0] - gx) * e, gy + (d2[1] - gy) * e); ox.closePath(); ox.clip();
    ox.transform(m11, m21, m12, m22, d0[0] - m11 * s0[0] - m12 * s0[1], d0[1] - m21 * s0[0] - m22 * s0[1]);
    ox.drawImage(px.cv, 0, 0); ox.restore();
  };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    if (!has[j * G + i]) continue;
    const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1;
    const sa = [V[a].x, V[a].y], sb = [V[b].x, V[b].y], scv = [V[c].x, V[c].y], sd = [V[d].x, V[d].y];
    tri(sa, sb, scv, P[a], P[b], P[c]); tri(sd, scv, sb, P[d], P[c], P[b]);
  }
  return ox.getImageData(0, 0, N, N).data;
}

// ── 사각형 면 ──
// 그림 불러오기에 보물상자 질감 추가 (가장자리의 생성 표식을 피하려고 가운데 부분만 쓴다)
for (const n of ['chest_front', 'chest_side', 'chest_top', 'gold', 'chest_classic', 'chest_real', 'old/gold']) IM[n] = img(n);
// 그림 전체를 쓴다. 오른쪽 아래 구석(생성 표식을 지운 자리)은 왼쪽 아래 구석을 뒤집어 메운다 — 질감 그림이 좌우 대칭이라 티가 안 난다
const tex = (c, im, x, y, w, h) => {
  if (!im.complete) return;
  if (!im.fixed) {
    const f = document.createElement('canvas'); f.width = im.naturalWidth; f.height = im.naturalHeight;
    const g = f.getContext('2d'), W = f.width, H = f.height, cw = W * 0.14, ch = H * 0.24;
    g.drawImage(im.cv, 0, 0);
    g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(im.cv, 0, H - ch, cw, ch, 0, H - ch, cw, ch); g.restore();
    im.fixed = f;
  }
  c.drawImage(im.fixed, x, y, w, h);
};
// 보물상자가 열린 정도 (0 닫힘 → 1 활짝): 12초 주기로 3초에 열리기 시작, 10초에 닫힘
const chestOpen = (t) => { const tt = t % 12; return ease((tt - 3) / 2.2) * (1 - ease((tt - 10) / 1.5)); };
// 각 면의 그림. c 는 W×H 크기의 평평한 캔버스 — 면의 왼쪽 위가 (0,0)
const FACES = {
  // 음파 탐지 화면: 초록 선이 돌며 훑고, 지나간 자리의 물체가 반짝였다 사라진다. 큰 물체 하나가 천천히 다가온다
  sonar(c, W, H, t) {
    c.fillStyle = '#01140c'; c.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = W * 0.46, a = t * 1.5;
    c.strokeStyle = 'rgba(40,220,120,0.55)'; c.lineWidth = 2;
    for (let k = 1; k <= 4; k++) { c.beginPath(); c.arc(cx, cy, (R * k) / 4, 0, 7); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
    for (let k = 0; k < 36; k++) { const b = (k / 36) * 6.2832; c.beginPath(); c.moveTo(cx + Math.cos(b) * R * 0.96, cy + Math.sin(b) * R * 0.96); c.lineTo(cx + Math.cos(b) * R, cy + Math.sin(b) * R); c.stroke(); }
    for (let i = 0; i < 46; i++) {                                    // 훑는 선과 그 뒤의 잔상
      const b = a - i * 0.03;
      c.strokeStyle = `rgba(90,255,150,${0.9 * (1 - i / 46) ** 1.6})`; c.lineWidth = i ? 5 : 3;
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(b) * R, cy + Math.sin(b) * R); c.stroke();
    }
    const lit = (ang) => { let d = (a - ang) % 6.2832; if (d < 0) d += 6.2832; return Math.exp(-d / 1.4); };
    for (let k = 0; k < 9; k++) {                                     // 작은 물체들
      const ang = hash(k, 71) * 6.2832 + 0.05 * Math.sin(t * 0.3 + k), rr = R * (0.25 + 0.7 * hash(k, 72)), l = lit(ang);
      c.fillStyle = `rgba(160,255,190,${l})`; c.beginPath(); c.arc(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 4 + 5 * hash(k, 73), 0, 7); c.fill();
    }
    const ba = 0.9 + 0.1 * Math.sin(t * 0.2), br = R * (0.9 - 0.75 * ((t % 30) / 30)), bl = lit(ba);     // 다가오는 큰 것
    c.save(); c.translate(cx + Math.cos(ba) * br, cy + Math.sin(ba) * br); c.rotate(ba + 1.57);
    c.fillStyle = `rgba(210,255,220,${0.25 + 0.75 * bl})`; c.beginPath(); c.ellipse(0, 0, 26, 9, 0, 0, 7); c.fill();
    c.strokeStyle = `rgba(120,255,170,${bl})`; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 34 + 30 * (1 - bl), 0, 7); c.stroke();
    c.restore();
  },
  // 잠수정 창: 징 박힌 쇠테 너머로 고래가 지나간다. 물방울이 오르고 유리에 빛이 스친다
  porthole(c, W, H, t, s) {
    c.fillStyle = '#39434b'; c.fillRect(0, 0, W, H);
    for (let k = 0; k < 14; k++) { c.strokeStyle = 'rgba(20,26,30,0.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, (k / 14) * H); c.lineTo(W, (k / 14) * H + 6 * Math.sin(k)); c.stroke(); }   // 쇠판 이음매
    const cx = W / 2, cy = H / 2, R = W * 0.36;
    c.fillStyle = '#7b8a94'; c.beginPath(); c.arc(cx, cy, R * 1.24, 0, 7); c.fill();
    c.fillStyle = '#4c5961'; c.beginPath(); c.arc(cx, cy, R * 1.1, 0, 7); c.fill();
    for (let k = 0; k < 12; k++) { const b = (k / 12) * 6.2832; c.fillStyle = '#c3d0d8'; c.beginPath(); c.arc(cx + Math.cos(b) * R * 1.17, cy + Math.sin(b) * R * 1.17, W * 0.018, 0, 7); c.fill(); }
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip();
    const g = c.createLinearGradient(0, cy - R, 0, cy + R); g.addColorStop(0, '#0d5c8c'); g.addColorStop(1, '#010a16'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 4; k++) { const x0 = cx - R + (k / 4) * R * 2 + 20 * Math.sin(t * 0.3 + k); c.fillStyle = 'rgba(120,200,255,0.10)'; c.beginPath(); c.moveTo(x0, cy - R); c.lineTo(x0 + 26, cy - R); c.lineTo(x0 - 50, cy + R); c.lineTo(x0 - 90, cy + R); c.fill(); }
    const im = IM.whale; c.globalAlpha = s && !GALLERY ? s._hit : 1;
    if (im.complete) { const ww = R * 3.0, wh = ww * im.naturalHeight / im.naturalWidth, px = cx + R * 2.4 - ((t * 26) % (R * 4.8)); c.filter = 'brightness(1.7) contrast(1.15)'; c.drawImage(im.cv, px - ww / 2, cy - wh / 2 + 8 * Math.sin(t * 0.7), ww, wh); c.filter = 'none'; }
    c.globalAlpha = 1;
    for (let k = 0; k < 9; k++) { const x = cx - R + hash(k, 81) * R * 2 + 5 * Math.sin(t * 2 + k), y = cy + R - ((t * (22 + 20 * hash(k, 82)) + hash(k, 83) * 400) % (R * 2)); c.fillStyle = 'rgba(200,235,255,0.7)'; c.beginPath(); c.arc(x, y, 2.5 + 3 * hash(k, 84), 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-over'; c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.arc(cx, cy, R * 0.86, 3.5 + 0.2 * Math.sin(t * 0.5), 4.3); c.stroke();
    c.strokeStyle = '#1a2228'; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
  },
  // 절벽(위 면): 바위 결 위로 빛나는 모래가 쏟아져 내린다. 아래 모서리를 넘어 바닥 면으로 이어진다
  cliffWall(c, W, H, t) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1622'); g.addColorStop(1, '#152a3a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let k = 0; k < 16; k++) {                                    // 바위 결
      c.strokeStyle = `rgba(${70 + 40 * hash(k, 91) | 0},${100 + 40 * hash(k, 92) | 0},130,0.55)`; c.lineWidth = 2 + 4 * hash(k, 93);
      c.beginPath(); for (let x = 0; x <= W; x += 20) { const y = (k / 16) * H + 12 * Math.sin(x * 0.02 + k * 1.7) + 8 * hash(k, (x / 20) | 0); x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    }
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 230; i++) {
      const f = sandAt(i, t); if (f.y > 1) continue;
      c.strokeStyle = `rgba(${150 + 105 * f.w | 0},${225 + 30 * f.w | 0},255,${0.35 + 0.65 * f.w})`; c.lineWidth = 2 + 2.5 * f.w;
      c.beginPath(); c.moveTo(f.x * W, f.y * H); c.lineTo(f.x * W, f.y * H - 12 - 22 * f.v); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  },
  // 바닥(아래 면): 모서리를 넘어온 모래가 바닥에 퍼지며 쌓이고, 떨어진 자리에서 잔물결이 번진다
  cliffFloor(c, W, H, t) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#142636'); g.addColorStop(1, '#03080f'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const pg = c.createRadialGradient(W * 0.5, 0, 4, W * 0.5, 0, W * 0.5); pg.addColorStop(0, `rgba(170,235,255,${0.75 + 0.2 * Math.sin(t * 2)})`); pg.addColorStop(1, 'rgba(60,150,220,0)');
    c.fillStyle = pg; c.fillRect(0, 0, W, H * 0.6);                    // 쌓인 빛 무더기
    for (let k = 0; k < 4; k++) { const rr = (((t * 0.35 + k / 4) % 1)) * W * 0.6; c.strokeStyle = `rgba(140,220,255,${0.5 * (1 - rr / (W * 0.6))})`; c.lineWidth = 3; c.beginPath(); c.ellipse(W * 0.5, 0, rr, rr * 0.75, 0, 0, Math.PI); c.stroke(); }
    for (let i = 0; i < 230; i++) {
      const f = sandAt(i, t); if (f.y <= 1) continue;
      const d = (f.y - 1) / 0.3, x = (f.x + (f.x - 0.5) * d * 1.1) * W, y = d * H * 0.95, a = (1 - d) * (0.4 + 0.6 * f.w);
      c.fillStyle = `rgba(${150 + 105 * f.w | 0},${225 + 30 * f.w | 0},255,${a})`; c.beginPath(); c.arc(x, y, 3 + 3 * f.w, 0, 7); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  },
  // 보물상자 윗면(뚜껑): 뚜껑이 뒤쪽 모서리를 축으로 젖혀지며 안의 보물이 드러난다. 금빛이 번지고 보물이 반짝인다
  chestTop(c, W, H, t) {
    const o = chestOpen(t);
    c.fillStyle = '#120a04'; c.fillRect(0, 0, W, H);
    if (o > 0.01) {
      c.filter = `brightness(${0.5 + 0.6 * o})`; tex(c, IM.gold, 0, 0, W, H); c.filter = 'none';
      c.globalCompositeOperation = 'lighter';
      const rg = c.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W * 0.7); rg.addColorStop(0, `rgba(255,220,110,${0.55 * o})`); rg.addColorStop(1, 'rgba(255,170,40,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H);
      for (let k = 0; k < 16; k++) {                                   // 반짝임
        const tw = Math.max(0, Math.sin(t * (2.5 + 2 * hash(k, 101)) + k * 2.3)) ** 6 * o, x = hash(k, 102) * W, y = (0.15 + 0.85 * hash(k, 103)) * H, r = 6 + 16 * tw;
        c.strokeStyle = `rgba(255,255,230,${tw})`; c.lineWidth = 3; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
      }
      for (let k = 0; k < 8; k++) { const y = H - ((t * (30 + 25 * hash(k, 111)) + hash(k, 112) * H) % H), x = hash(k, 113) * W + 6 * Math.sin(t * 2 + k); c.fillStyle = `rgba(210,240,255,${0.6 * o})`; c.beginPath(); c.arc(x, y, 3 + 4 * hash(k, 114), 0, 7); c.fill(); }   // 올라가는 공기방울
      c.globalCompositeOperation = 'source-over';
    }
  },
  // 뚜껑 면: 닫혀 있을 땐 윗면을 덮고, 열리면 세워져 안쪽(어두운 나무)이 보인다
  chestLid(c, W, H, t) {
    const o = chestOpen(t), inner = o * 1.95 > 1.5708;                // 90도를 넘으면 안쪽 면이 우리를 향한다
    c.fillStyle = '#1a0f07'; c.fillRect(0, 0, W, H);
    c.filter = inner ? 'brightness(0.55)' : `brightness(${1.15 - 0.3 * o})`;
    tex(c, IM.chest_top, 0, 0, W, H); c.filter = 'none';
    if (inner) {                                                      // 안쪽 면: 아래(상자 쪽)에서 금빛이 비쳐 올라온다
      c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,200,90,0)'); g.addColorStop(1, `rgba(255,215,110,${0.75 + 0.15 * Math.sin(t * 3)})`);
      c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
    }
  },
  chestFront(c, W, H, t) { chestSideFace(c, W, H, t, IM.chest_front, 0); },
  chestSide(c, W, H, t) { chestSideFace(c, W, H, t, IM.chest_side, 1); },
};
// ── 정석 보물상자 (만화풍 그림 한 장) ──
// 그림 좌표(1024 기준): 뚜껑과 몸통의 이음매는 왼쪽 뒤(100,428) → 앞 모서리(395,537) → 오른쪽(920,452)
function chestParts() {
  const im = IM.chest_real; if (!im.complete) return null;
  if (im.parts) return im.parts;
  const N = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const srcC = mk(), sg = srcC.getContext('2d'); sg.drawImage(im.cv, 0, 0, N, N);
  const src = sg.getImageData(0, 0, N, N), a = src.data;
  // 자물쇠 떼어 내기: 자물쇠 둘레의 타원 안에서 회색·흰색·검정(채도 낮은) 점만
  const lockC = mk(), lg = lockC.getContext('2d'), lk = lg.createImageData(N, N), la = lk.data;
  const inLock = () => false;                                     // 실사 상자는 자물쇠를 따로 떼지 않는다 (색이 상자와 같아 가려낼 수 없음)
  for (let y = 440; y < 720; y++) for (let x = 580; x < 765; x++) {
    if (!inLock(x, y)) continue;
    const i = (y * N + x) * 4, mx = Math.max(a[i], a[i + 1], a[i + 2]), mn = Math.min(a[i], a[i + 1], a[i + 2]);
    if (mx < 40 || (mx - mn) / mx < 0.28) { la[i] = a[i]; la[i + 1] = a[i + 1]; la[i + 2] = a[i + 2]; la[i + 3] = 255; }
  }
  // 자물쇠가 있던 자리는 왼쪽 옆의 판자·금띠를 (판자 기울기만큼 내려서) 가져와 메운다
  for (let y = 440; y < 720; y++) for (let x = 580; x < 765; x++) {
    const i = (y * N + x) * 4; if (!la[i + 3]) continue;
    const j = ((y + 25) * N + (x - 158)) * 4; a[i] = a[j]; a[i + 1] = a[j + 1]; a[i + 2] = a[j + 2];
  }
  lg.putImageData(lk, 0, 0); sg.putImageData(src, 0, 0);
  const cut = (poly) => { const c = mk(), g = c.getContext('2d'); g.beginPath(); poly.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.closePath(); g.clip(); g.drawImage(srcC, 0, 0); return c; };
  const seam = [[82, 410], [345, 480], [945, 408]];
  im.parts = { lid: cut([[0, 0], [N, 0], [N, 408], ...seam.slice().reverse(), [0, 410]]), base: cut([[0, N], [N, N], [N, 408], ...seam.slice().reverse(), [0, 410]]), lock: lockC };
  return im.parts;
}
FACES.chestClassic = function (c, W, H, t, s) {
  const P = chestParts();
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  if (!P) return;
  const endT = 1e9, since = s ? s._since : -1;
  const tt = GALLERY || !s ? t % 12 : since < 0 ? 1 : t >= endT ? 10 + Math.min(1.9, ((t - endT) / 1.5) * 1.9) : Math.min(9, 2.1 + since);
  const o = ease((tt - 3.4) / 2.0) * (1 - ease((tt - 10) / 1.5));                         // 뚜껑이 열린 정도
  const SC = 0.5, OX = W / 2 - 512 * SC, OY = H - 905 * SC;                               // 상자를 아래쪽에 놓고 위에 뚜껑이 올라갈 자리를 둔다
  const shake = tt > 2.1 && tt < 3.4 ? 7 * Math.sin((tt - 2.1) * 38) * ((tt - 2.1) / 1.3) : 0;
  c.save(); c.translate(OX + shake * SC, OY); c.scale(SC, SC); c.filter = 'brightness(2.1) contrast(1.2) saturate(1.15)';
  // 뚜껑: 그림 속 뚜껑을 입체(반원통 지붕 + 왼쪽 마구리)로 보고, 뒤쪽 긴 모서리(경첩)를 축으로 실제로 돌린다.
  // 좌표: a = 긴 쪽(0 왼쪽 → 1 오른쪽), k = 깊이(0 뒤 → 1 앞), h = 높이. 그림에서의 방향은 아래 세 벡터.
  const th = o * 1.25, cs = Math.cos(th), sn = Math.sin(th);
  const O = [82, 410], WD = [600, -72], DK = [263, 70], UP = [0, -550];
  const scr = (a, k, h) => [O[0] + a * WD[0] + k * DK[0] + h * UP[0], O[1] + a * WD[1] + k * DK[1] + h * UP[1]];
  const rot = (a, k, h) => scr(a, k * cs - h * sn, k * sn + h * cs);
  // 그림의 세모 하나를 다른 자리의 세모로 옮겨 그리기 (네모 칸으로 잘라서)
  const warp = (s0, s1, s2, d0, d1, d2, d3) => {
    const ux = s1[0] - s0[0], uy = s1[1] - s0[1], vx = s2[0] - s0[0], vy = s2[1] - s0[1], det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-6) return;
    const Ux = d1[0] - d0[0], Uy = d1[1] - d0[1], Vx = d2[0] - d0[0], Vy = d2[1] - d0[1];
    const m11 = (Ux * vy - Vx * uy) / det, m12 = (Vx * ux - Ux * vx) / det, m21 = (Uy * vy - Vy * uy) / det, m22 = (Vy * ux - Uy * vx) / det;
    c.save(); c.beginPath(); c.moveTo(d0[0], d0[1]); c.lineTo(d1[0], d1[1]); c.lineTo(d3[0], d3[1]); c.lineTo(d2[0], d2[1]); c.closePath(); c.clip();
    c.transform(m11, m21, m12, m22, d0[0] - m11 * s0[0] - m12 * s0[1], d0[1] - m21 * s0[0] - m22 * s0[1]);
    c.drawImage(P.lid, 0, 0); c.restore();
  };
  const drawLid = () => {
    if (th < 0.01) { c.drawImage(P.lid, 0, 0); return; }
    const AN = 8, FN = 12, kf = (f) => 0.5 - 0.5 * Math.cos(f), hf = (f) => 0.5 * Math.sin(f), cells = [];
    for (let fi = 0; fi < FN; fi++) for (let ai = 0; ai < AN; ai++) {
      const f0 = (fi / FN) * Math.PI, f1 = ((fi + 1) / FN) * Math.PI, a0 = ai / AN, a1 = (ai + 1) / AN;
      const km = kf((f0 + f1) / 2), hm = hf((f0 + f1) / 2);
      cells.push({ f0, f1, a0, a1, near: km * cs - hm * sn });
    }
    cells.sort((x, y) => x.near - y.near);                            // 뒤쪽 칸부터
    for (const q of cells) {
      const S = [scr(q.a0, kf(q.f0), hf(q.f0)), scr(q.a1, kf(q.f0), hf(q.f0)), scr(q.a0, kf(q.f1), hf(q.f1))];
      const D = [rot(q.a0, kf(q.f0), hf(q.f0)), rot(q.a1, kf(q.f0), hf(q.f0)), rot(q.a0, kf(q.f1), hf(q.f1)), rot(q.a1, kf(q.f1), hf(q.f1))];
      const area = (D[1][0] - D[0][0]) * (D[2][1] - D[0][1]) - (D[1][1] - D[0][1]) * (D[2][0] - D[0][0]);
      if (area > 0) warp(S[0], S[1], S[2], D[0], D[1], D[2], D[3]);  // 바깥면이 보이는 칸: 그림을 옮겨 그림
      else {                                                          // 안쪽이 보이는 칸: 뚜껑 속 (어두운 나무, 아래에서 금빛이 비침)
        const g = 0.25 + 0.75 * (q.f0 / Math.PI) * o;
        c.fillStyle = `rgb(${22 + 95 * g * o | 0},${30 + 75 * g * o | 0},${34 + 20 * g | 0})`;
        c.beginPath(); c.moveTo(D[0][0], D[0][1]); c.lineTo(D[1][0], D[1][1]); c.lineTo(D[3][0], D[3][1]); c.lineTo(D[2][0], D[2][1]); c.closePath(); c.fill();
        c.strokeStyle = c.fillStyle; c.lineWidth = 2; c.stroke();
      }
    }
    // 뚜껑 테두리 (금띠): 이음매 네모가 돌아간 자리
    const R = [rot(0, 0, 0), rot(1, 0, 0), rot(1, 1, 0), rot(0, 1, 0)];
    for (const [col, lw] of [['#0a1216', 30], ['#3f6a72', 18]]) { c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.beginPath(); R.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath(); c.stroke(); }
    // 왼쪽 마구리(아치 면): 평평한 면이라 통째로 옮긴다
    c.save(); c.beginPath();
    for (let i = 0; i <= 24; i++) { const f = (i / 24) * Math.PI, q = rot(0, kf(f) * 1.03 - 0.015, hf(f) * 1.06); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }
    c.closePath(); c.clip();
    const s0 = scr(0, 0, 0), s1 = scr(0, 1, 0), s2 = scr(0, 0, 0.5), d0 = rot(0, 0, 0), d1 = rot(0, 1, 0), d2 = rot(0, 0, 0.5);
    const ux = s1[0] - s0[0], uy = s1[1] - s0[1], vx = s2[0] - s0[0], vy = s2[1] - s0[1], det = ux * vy - uy * vx;
    const Ux = d1[0] - d0[0], Uy = d1[1] - d0[1], Vx = d2[0] - d0[0], Vy = d2[1] - d0[1];
    const m11 = (Ux * vy - Vx * uy) / det, m12 = (Vx * ux - Ux * vx) / det, m21 = (Uy * vy - Vy * uy) / det, m22 = (Vy * ux - Uy * vx) / det;
    c.transform(m11, m21, m12, m22, d0[0] - m11 * s0[0] - m12 * s0[1], d0[1] - m21 * s0[0] - m22 * s0[1]);
    c.drawImage(P.lid, 0, 0); c.restore();
  };
  if (o > 0.12) drawLid();                                                                // 열리면 뚜껑은 보물 뒤로
  if (o > 0.02) {                                                                         // 상자 속: 금화 더미와 금빛
    const top = [[82, 410], [682, 338], [945, 408], [345, 480]];
    c.save(); c.beginPath(); top.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath();
    c.ellipse(512, 405 - 40 * o, 315, 62 + 55 * o, -0.1, 0, 7); c.clip();                // 가운데가 수북하게
    c.filter = `brightness(${0.7 + 0.5 * o})`; tex(c, IM['old/gold'], 60, 215, 900, 340); c.filter = 'none';
    c.restore();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(512, 430, 10, 512, 380, 520); g.addColorStop(0, `rgba(255,225,120,${0.6 * o})`); g.addColorStop(1, 'rgba(255,180,40,0)');
    c.fillStyle = g; c.fillRect(0, -200, 1024, 800);
    for (let k = 0; k < 7; k++) { const x = 250 + 520 * hash(k, 131), w = 26 + 30 * hash(k, 132), hgt = (260 + 200 * hash(k, 133)) * o * (0.8 + 0.2 * Math.sin(t * 2 + k)); const lg = c.createLinearGradient(0, 430, 0, 430 - hgt); lg.addColorStop(0, `rgba(255,230,140,${0.35 * o})`); lg.addColorStop(1, 'rgba(255,230,140,0)'); c.fillStyle = lg; c.beginPath(); c.moveTo(x - w / 2, 440); c.lineTo(x + w / 2, 440); c.lineTo(x + w + 40 * (hash(k, 134) - 0.5), 440 - hgt); c.lineTo(x - w + 40 * (hash(k, 134) - 0.5), 440 - hgt); c.fill(); }   // 위로 뻗는 빛줄기
    for (let k = 0; k < 14; k++) { const tw = Math.max(0, Math.sin(t * (2.5 + 2 * hash(k, 141)) + k * 2.3)) ** 6 * o, x = 220 + 600 * hash(k, 142), y = 350 + 140 * hash(k, 143), r = 10 + 30 * tw; c.strokeStyle = `rgba(255,255,235,${tw})`; c.lineWidth = 6; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke(); }
    for (let k = 0; k < 9; k++) { const y = 430 - ((t * (60 + 50 * hash(k, 151)) + hash(k, 152) * 600) % 600), x = 220 + 600 * hash(k, 153) + 12 * Math.sin(t * 2 + k); c.fillStyle = `rgba(210,240,255,${0.65 * o * (1 - (430 - y) / 600)})`; c.beginPath(); c.arc(x, y, 7 + 9 * hash(k, 154), 0, 7); c.fill(); }   // 공기방울
    c.globalCompositeOperation = 'source-over';
  }
  c.drawImage(P.base, 0, 0);
  if (o <= 0.12) drawLid();
  // 자물쇠: 열리기 직전에 덜컥거리다 떨어진다. 닫힌 뒤 다시 걸린다
  const fall = ease((tt - 3.0) / 0.7), back = tt > 11.4 ? ease((tt - 11.4) / 0.5) : 0, wig = tt > 2.1 && tt < 3.0 ? 0.12 * Math.sin((tt - 2.1) * 34) * ((tt - 2.1) / 0.9) : 0;
  const la = tt < 3.0 ? 1 : tt < 11.4 ? 1 - fall : back;
  if (la > 0.01) { c.save(); c.globalAlpha = la; c.translate(672, 470 + (tt >= 3.0 && tt < 11.4 ? fall * fall * 420 : 0)); c.rotate(wig + (tt >= 3.0 && tt < 11.4 ? fall * 0.9 : 0)); c.drawImage(P.lock, -672, -470); c.restore(); }
  c.restore();
  // 심해 색감으로 맞춘다: 채도를 낮추고 푸른 물빛을 입힌 뒤 살짝 어둡게. 열렸을 때의 금빛만 은은히 남는다
  c.globalCompositeOperation = 'saturation'; c.fillStyle = 'rgba(128,128,128,0.12)'; c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'multiply'; c.fillStyle = 'rgb(225,238,255)'; c.fillRect(0, 0, W, H);
  c.fillStyle = `rgba(0,10,25,${0.08 - 0.06 * o})`; c.globalCompositeOperation = 'source-over'; c.fillRect(0, 0, W, H);
};

// 떨어지는 모래 알갱이 하나 (x: 0..1, y: 0..1 = 절벽, 1..1.3 = 바닥). 가운데로 몰린 줄기 + 흩날리는 것
function sandAt(i, t) {
  const core = hash(i, 61) < 0.65, v = 0.25 + 0.35 * hash(i, 62);
  const y = ((hash(i, 63) + t * v) % 1.3), x0 = core ? 0.5 + (hash(i, 64) - 0.5) * 0.16 : hash(i, 64);
  return { x: x0 + 0.012 * Math.sin(t * 2 + i) * (1 + y), y, v, w: core ? 0.6 + 0.4 * hash(i, 65) : 0.3 * hash(i, 65) };
}
// 보물상자 옆면들: 나무 질감 + 열리면 위쪽 모서리에서 금빛이 흘러내리고 공기방울이 오른다
function chestSideFace(c, W, H, t, im, which) {
  const o = chestOpen(t);
  c.fillStyle = '#1a0f07'; c.fillRect(0, 0, W, H);
  c.filter = `brightness(${which ? 0.9 : 1.1})`; tex(c, im, 0, 0, W, H); c.filter = 'none';
  c.globalCompositeOperation = 'lighter';
  if (o > 0.01) {
    const g = c.createLinearGradient(0, 0, 0, H * 0.75); g.addColorStop(0, `rgba(255,215,110,${(0.8 + 0.15 * Math.sin(t * 3)) * o})`); g.addColorStop(1, 'rgba(255,170,40,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H * 0.75);
    for (let k = 0; k < 7; k++) { const y = H - ((t * (40 + 30 * hash(k, 121 + which)) + hash(k, 122) * H) % H), x = hash(k, 123 + which) * W; c.fillStyle = `rgba(210,240,255,${0.7 * o})`; c.beginPath(); c.arc(x, y, 3 + 4 * hash(k, 124), 0, 7); c.fill(); }
  } else if (!which) {                                                // 닫혀 있을 때: 자물쇠가 가끔 반짝
    const tw = Math.max(0, Math.sin(t * 1.7)) ** 12, x = W * 0.5, y = H * 0.2, r = 10 + 26 * tw;
    c.strokeStyle = `rgba(255,240,180,${tw})`; c.lineWidth = 3; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
}
// 네모(0..1) → 네 꼭짓점 면으로 옮기는 변환과 그 거꾸로
function homography(P) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = P;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  const A = e - f * h, B = c * h - b, C = b * f - c * e, D = f * g - d, E = a - c * g, F = c * d - a * f, G = d * h - e * g, Hh = b * g - a * h, I = a * e - b * d;
  return (x, y) => { const w = G * x + Hh * y + I; return [(A * x + B * y + C) / w, (D * x + E * y + F) / w]; };
}
// 면 하나를 촘촘한 글자로: 면 안의 그림을 평평한 캔버스에 그린 뒤, 화면의 글자 칸마다 그 칸이 면의 어디인지 거꾸로 찾아 색을 가져온다
function fineQuad(s, k, t, w) {
  const FW = s.fw || 300, FH = s.fh || 300, cw = 6, ch = 8;
  if (!s._cv) { s._cv = document.createElement('canvas'); s._cv.width = FW; s._cv.height = FH; s._cx = s._cv.getContext('2d', { willReadFrequently: true }); }
  const fx = s._cx; fx.setTransform(1, 0, 0, 1, 0, 0); fx.globalCompositeOperation = 'source-over'; fx.filter = 'none'; fx.lineCap = 'butt';
  FACES[s.face](fx, FW, FH, t, s);
  const ar = Math.abs((s.pts[1][0] - s.pts[0][0]) * (s.pts[3][1] - s.pts[0][1]) - (s.pts[3][0] - s.pts[0][0]) * (s.pts[1][1] - s.pts[0][1]));
  if (ar < 600) return;
  const d = fx.getImageData(0, 0, FW, FH).data, inv = homography(s.pts);
  const xs = s.pts.map((q) => q[0]), ys = s.pts.map((q) => q[1]);
  const q0 = Math.floor(Math.min(...xs) / cw), q1 = Math.ceil(Math.max(...xs) / cw), r0 = Math.floor(Math.min(...ys) / ch), r1 = Math.ceil(Math.max(...ys) / ch);
  ctx.font = `bold ${ch}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
  for (let r = r0; r < r1; r++) for (let q = q0; q < q1; q++) {
    const [u, v] = inv((q + 0.5) * cw, (r + 0.5) * ch);
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    ctx.fillStyle = '#000'; ctx.fillRect(q * cw, r * ch, cw, ch);
    const i = (((v * FH) | 0) * FW + ((u * FW) | 0)) * 4, R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B);
    if (mx < 24) continue;
    const lum = Math.min(1, (mx - 24) / 200), bb = 0.3 * lum * w;
    ctx.fillStyle = `rgb(${R * bb | 0},${G * bb | 0},${B * bb | 0})`; ctx.fillRect(q * cw, r * ch, cw, ch);       // 밝은 칸은 바탕도 은은히
    const kk = Math.min(255, 90 + lum * 200) / mx * w;
    ctx.fillStyle = `rgb(${Math.min(255, R * kk) | 0},${Math.min(255, G * kk) | 0},${Math.min(255, B * kk) | 0})`;
    ctx.fillText(RAMP[Math.max(1, Math.min(RAMP.length - 1, (lum * (RAMP.length - 1)) | 0))], q * cw, r * ch);
  }
}

// ── 마지막: 상어 ──
// 저 멀리 어둠 속에서 정면으로 다가오며 점점 커지고, 입을 크게 벌려 화면 전체를 삼킨다. 삼킨 뒤는 완전한 검정 → 다음 효과로 넘어가는 자리
IM.shark1 = img('shark_closed'); IM.shark2 = img('shark_open');
const SHARK_MOUTH = [0.5, 0.52];                                 // 입 벌린 그림에서 입 한가운데 (그림 크기에 대한 비율)
function sharkCut(im) {                                          // 바깥 검은 배경만 투명하게 (입 안의 검정은 그대로 둬서 뒤를 가리게)
  if (im.cut2) return im.cut2;
  const N = 320, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'); x.drawImage(im.cv, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N), a = d.data, seen = new Uint8Array(N * N), st = [];
  const dark = (i) => Math.max(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]) < 30;
  for (let i = 0; i < N; i++) for (const q of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!seen[q] && dark(q)) { seen[q] = 1; st.push(q); }
  while (st.length) { const q = st.pop(), X = q % N, Y = (q / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = X + dx, ny = Y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const r = ny * N + nx; if (!seen[r] && dark(r)) { seen[r] = 1; st.push(r); } } }
  for (let q = 0; q < N * N; q++) if (seen[q]) a[q * 4 + 3] = 0;
  x.putImageData(d, 0, 0); im.cut2 = c; return c;
}
// 배경의 공기방울: 바닥 몇 군데에서 줄지어 올라오고, 여기저기서 하나씩도 올라온다. 흔들리며 오르고 올라갈수록 커진다
function drawBubbles(c, t) {
  c.save(); c.globalCompositeOperation = 'lighter';
  const bub = (x, y, r, a) => {
    if (a <= 0.02) return;
    c.lineWidth = Math.max(3, r * 0.28);
    c.strokeStyle = `rgba(190,232,255,${a})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();          // 둥근 테
    c.fillStyle = `rgba(90,170,225,${a * 0.22})`; c.fill();                                              // 옅게 비치는 속
    c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = Math.max(2.5, r * 0.2); c.lineCap = 'round';
    c.beginPath(); c.arc(x, y, r * 0.6, 3.5, 4.5); c.stroke();                                           // 왼쪽 위 반짝임
  };
  for (let k = 0; k < 6; k++) {
    const x0 = (0.08 + 0.84 * hash(k, 221)) * W, sp = 0.06 + 0.035 * hash(k, 222);
    for (let j = 0; j < 7; j++) {
      const ph = (t * sp + j / 7 + hash(k, 223)) % 1, y = H - 70 - ph * (H - 40);
      bub(x0 + 30 * Math.sin(ph * 12 + j * 1.7 + k) * (0.4 + ph), y, (9 + 13 * hash(j, 224 + k)) * (0.6 + 0.8 * ph), 0.9 * Math.min(1, ph * 8) * Math.min(1, (1 - ph) * 5));
    }
  }
  for (let i = 0; i < 16; i++) {
    const ph = (t * (0.045 + 0.04 * hash(i, 231)) + hash(i, 232)) % 1, y = H - 50 - ph * (H - 20);
    bub(hash(i, 233) * W + 20 * Math.sin(ph * 10 + i), y, (7 + 10 * hash(i, 234)) * (0.6 + 0.7 * ph), 0.8 * Math.min(1, ph * 8) * Math.min(1, (1 - ph) * 5));
  }
  c.restore();
}
// 공기방울만 벽 전체에 작은 글자로 그린다 (굵은 배경 글자로는 동그란 모양이 안 나와서)
let bubCv = null;
function fineBubbles(t) {
  const cw = 5, ch = 8, n = Math.ceil(W / cw), m = Math.ceil(H / ch);
  if (!bubCv) { bubCv = document.createElement('canvas'); bubCv.width = n; bubCv.height = m; }
  const x = bubCv.getContext('2d', { willReadFrequently: true });
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, n, m);
  x.setTransform(n / W, 0, 0, m / H, 0, 0);
  drawBubbles(x, t);
  const d = x.getImageData(0, 0, n, m).data, nr = RAMP.length - 1;
  ctx.font = `bold ${ch}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
  for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {
    const i = (r * n + q) * 4, al = d[i + 3] / 255;
    if (al < 0.1) continue;
    const R = d[i] * al, G = d[i + 1] * al, B = d[i + 2] * al, mx = Math.max(R, G, B);
    if (mx < 24) continue;
    const lum = Math.min(1, (mx - 24) / 190);
    ctx.fillStyle = '#000'; ctx.fillRect(q * cw, r * ch, cw, ch);                                        // 뒤의 굵은 글자를 가려 방울이 또렷하게
    const k = Math.min(255, 90 + lum * 200) / mx;
    ctx.fillStyle = `rgb(${Math.min(255, R * k) | 0},${Math.min(255, G * k) | 0},${Math.min(255, B * k) | 0})`;
    ctx.fillText(RAMP[Math.max(1, Math.min(nr, (lum * nr) | 0))], q * cw, r * ch);
  }
}
// 화면 아래쪽 띠(모래 바닥)만 작은 글자로 다시 그린다 — 언덕의 굴곡이 계단처럼 보이지 않게
let floorCv = null;
function fineFloor(t) {
  const cw = 5, ch = 8, SH = 136, n = Math.ceil(W / cw), m = SH / ch;
  if (!floorCv) { floorCv = document.createElement('canvas'); floorCv.width = n; floorCv.height = m; }
  const x = floorCv.getContext('2d', { willReadFrequently: true });
  x.setTransform(n / W, 0, 0, m / SH, 0, -(H - SH) * (m / SH)); x.globalAlpha = 1; x.filter = 'none';
  scene(x, t);
  const d = x.getImageData(0, 0, n, m).data, top = H - SH, nr = RAMP.length - 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, top, W, SH);
  ctx.font = `bold ${ch}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
  for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {
    const i = (r * n + q) * 4, R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B);
    if (mx < 30) continue;
    const lum = Math.pow((mx - 30) / 225, 1.15), chr = RAMP[Math.min(nr, (lum * nr + hash(q, r) * 0.7) | 0)];
    if (chr === ' ') continue;
    if (lum > 0.12) { const b = 0.34 * lum * 255 / mx; ctx.fillStyle = `rgb(${R * b | 0},${G * b | 0},${B * b | 0})`; ctx.fillRect(q * cw, top + r * ch, cw, ch); }
    const k = Math.min(255, 70 + lum * 230) / mx;
    ctx.fillStyle = `rgb(${Math.min(255, R * k) | 0},${Math.min(255, G * k) | 0},${Math.min(255, B * k) | 0})`;
    ctx.fillText(chr, q * cw, top + r * ch);
  }
}
let sharkCv = null;
function sharkFinale(t, last) {
  const t0 = NV() * SEG + 1.2, u = (t - t0) / 7.2;
  if (u <= 0 || !IM.shark1.complete || !IM.shark2.complete) return;
  const gw = 8, gh = 12, n = Math.ceil(W / gw), m = Math.ceil(H / gh);
  if (!sharkCv) { sharkCv = document.createElement('canvas'); sharkCv.width = n; sharkCv.height = m; }
  const x = sharkCv.getContext('2d', { willReadFrequently: true });
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, n, m);
  if (u < 1 && !last) {
    const uu = Math.min(1, u), size = H * 0.07 * Math.pow(150, uu * uu * 0.55 + uu * 0.45);   // 멀리서는 천천히, 가까워질수록 확 커짐
    const open = ease((uu - 0.42) / 0.33);                                                 // 입을 벌리는 정도
    const cx = W / 2 + 70 * Math.sin(t * 1.5) * (1 - uu) ** 2, cy = H * 0.5 + 25 * Math.sin(t * 1.1) * (1 - uu);   // 멀리서는 좌우로 살랑
    const my = 0.5 + (SHARK_MOUTH[1] - 0.5) * open;                                         // 입을 벌리면 입 한가운데가 화면 가운데로
    x.setTransform(n / W, 0, 0, m / H, 0, 0);
    x.filter = `brightness(${1.3 + 0.5 * uu}) contrast(1.15)`;                                           // 멀리 있을 땐 어둠에 묻혀 흐릿
    x.globalAlpha = ease(uu / 0.12) * (1 - open); x.drawImage(sharkCut(IM.shark1), cx - size * 0.6, cy - size * 1.2 * 0.52, size * 1.2, size * 1.2);
    x.globalAlpha = ease(uu / 0.12) * open; x.drawImage(sharkCut(IM.shark2), cx - size * SHARK_MOUTH[0], cy - size * my, size, size);
    x.globalAlpha = 1; x.filter = 'none';
    const d = x.getImageData(0, 0, n, m).data;
    ctx.font = `bold ${gh}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
    for (let r = 0; r < m; r++) for (let q = 0; q < n; q++) {
      const i = (r * n + q) * 4, al = d[i + 3] / 255;
      if (al < 0.35) continue;
      ctx.fillStyle = '#000'; ctx.fillRect(q * gw, r * gh, gw, gh);                         // 상어(입 안의 어둠 포함)가 뒤의 모든 것을 가린다
      const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B);
      if (mx < 26) continue;
      const lum = Math.min(1, (mx - 26) / 200), kk = Math.min(255, 80 + lum * 190) / mx;
      ctx.fillStyle = `rgb(${Math.min(255, R * kk) | 0},${Math.min(255, G * kk) | 0},${Math.min(255, B * kk) | 0})`;
      ctx.fillText(RAMP[Math.max(1, Math.min(RAMP.length - 1, (lum * (RAMP.length - 1)) | 0))], q * gw, r * gh);
    }
  }
  const f = ease((u - 0.86) / 0.14);                                                        // 삼켜짐: 전부 어둠
  if (f > 0 && last) { ctx.fillStyle = `rgba(0,0,0,${f})`; ctx.fillRect(0, 0, W, H); }
}

function frame(now, tGiven) {
  if (!S.length && !opts.ui) { ctx.setTransform(1, 0, 0, 1, 0, 0); }
  const FIX = new URLSearchParams(location.search).get('t');
  const t = tGiven != null ? tGiven : FIX != null ? +FIX : (now / 1000) % loopLen();
  S.forEach((q, k) => { q._hit = hit(k, t); q._since = GALLERY ? -1 : WAKE ? 30 : t - hitAt(k); });
  if (!showAscii) { ctx.setTransform(1, 0, 0, 1, 0, 0); scene(ctx, t); requestAnimationFrame(frame); return; }
  // 1) 원본을 글자 칸 수만큼 작은 그림으로
  sx.setTransform(cols / W, 0, 0, rows / H, 0, 0);
  scene(sx, t);
  const d = sx.getImageData(0, 0, cols, rows).data;
  // 2) 칸마다 밝기 → 문자, 색 → 글자색
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.font = `bold ${Math.round(CH * 0.95)}px Consolas, "Courier New", monospace`;
  ctx.textBaseline = 'top';
  const n = RAMP.length - 1;
  for (let r = 0; r < rows; r++) {
    for (let q = 0; q < cols; q++) {
      const i = (r * cols + q) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
      const mx = Math.max(R, G, B);
      if (mx < 30) continue;
      const lum = Math.pow((mx - 30) / 225, 1.15);
      const ch = RAMP[Math.min(n, (lum * n + hash(q, r) * 0.7) | 0)];
      if (ch === ' ') continue;
      const k = Math.min(255, 70 + lum * 230) / mx;      // 색은 살리고 밝기는 글자 진하기와 함께
      if (lum > 0.12) {                                  // 밝은 칸은 바탕도 은은히 칠해 덩어리감을 준다
        const b = 0.34 * lum * 255 / mx;
        ctx.fillStyle = `rgb(${R * b | 0},${G * b | 0},${B * b | 0})`;
        ctx.fillRect(q * CW, r * CH, CW, CH);
      }
      ctx.fillStyle = `rgb(${Math.min(255, R * k) | 0},${Math.min(255, G * k) | 0},${Math.min(255, B * k) | 0})`;
      ctx.fillText(ch, q * CW, r * CH);
    }
  }
  if (!GALLERY) fineFloor(t);                               // 모래 바닥은 촘촘한 글자로
  if (!GALLERY) fineBubbles(t);                             // 공기방울도 촘촘한 글자로
  if (!GALLERY && !WAKE && opts.shark !== false) sharkFinale(t, false);          // 상어는 배경 바로 앞, 생물과 상자보다 뒤
  if (GALLERY) { ctx.font = 'bold 20px "Malgun Gothic", sans-serif'; ctx.textBaseline = 'top'; ctx.fillStyle = '#9fd'; ctx.textAlign = 'center'; S.forEach((s) => { if (s.label) ctx.fillText(s.label, s.lx != null ? s.lx : s.x + (s.pad ? 400 : 0), s.ly != null ? s.ly : s.y + (s.pad ? 0 : s.r + 8)); }); ctx.textAlign = 'left'; }
  // 방울: 생물은 끝까지 방울 안에 있다. 빛을 맞으면 방울 표면이 그 빛 색으로 반짝인다 (DRAW.bubble 이 s._hit 를 보고 그림)
  S.forEach((s, k) => { if (layersOf(s)) { s._pop = 0; fineJelly(s, k, t, 1); } });
  S.forEach((s, k) => { if (s.face) { if (s.dyn) s.pts = s.dyn(t); fineQuad(s, k, t, 1); } });
  if (!GALLERY && !WAKE && opts.shark !== false) sharkFinale(t, true);
  requestAnimationFrame(frame);
}
if (opts.ui) requestAnimationFrame(frame);

// 조작
if (opts.ui) {
const $ = (id) => document.getElementById(id);
$('bAscii').onclick = () => { showAscii = true; $('bAscii').className = 'on'; $('bSrc').className = ''; };
$('bSrc').onclick = () => { showAscii = false; $('bSrc').className = 'on'; $('bAscii').className = ''; };
$('bOutline').onclick = () => { showOutline = !showOutline; $('bOutline').className = showOutline ? 'on' : ''; };
$('cell').onchange = (e) => setCell(+e.target.value);
const SHOW = new URLSearchParams(location.search).get('show');
if (SHOW) { document.body.classList.add('show'); showOutline = false; addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen(); }); addEventListener('dblclick', () => document.documentElement.requestFullscreen()); }
let drag = null;
const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
cv.onpointerdown = (e) => { const [x, y] = pos(e); const s = [...S].reverse().find((s) => inside(s, x, y)); if (s) { drag = { s, dx: s.x - x, dy: s.y - y }; cv.setPointerCapture(e.pointerId); } };
cv.onpointermove = (e) => { if (!drag) return; const [x, y] = pos(e), nx = x + drag.dx, ny = y + drag.dy, mx = nx - drag.s.x, my = ny - drag.s.y; const grp = S.filter((q) => q === drag.s || q.follow === drag.s.id); for (const q of grp) { q.x += mx; q.y += my; if (q.pts) q.pts = q.pts.map((v) => [v[0] + mx, v[1] + my]); } };
cv.onpointerup = () => { drag = null; };
}

// 면 바꾸기: defs = [{ id, role: 'jelly'|'naut'|'octo'|'comb'|'chest', x, y, r }  또는  { id, role: 'chest', pts: [[x,y]×4] }] (벽 좌표)
const PRESET = {
  jelly: { layers: ['plankton', 'jelly', 'bubble'] },
  naut: { layers: ['snow', 'nautilus', 'bubble'] },
  octo: { layers: ['snow', 'bubble', 'octoimg'], pad: 2.2 },
  comb: { layers: ['snow', 'comb', 'bubble'] },
};
function setSurfaces(defs) {
  S.length = 0;
  for (const d of defs) {
    if (d.role === 'chest' && d.pts) S.push(quad(d.id, 'chestClassic', d.pts, { fw: 520, fh: 660 }));
    else if (PRESET[d.role]) S.push({ id: d.id, kind: 'circle', x: d.x, y: d.y, r: d.r, ...PRESET[d.role], layers: PRESET[d.role].layers.slice() });
  }
}
return { canvas: cv, W, H, S, setSurfaces, loopLen, render: (t, o) => { if (o && 'shark' in o) opts.shark = o.shark; frame(0, t); }, setOutline: (v) => { showOutline = !!v; } };
}
