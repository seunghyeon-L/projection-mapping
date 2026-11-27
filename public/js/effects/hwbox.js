// 할로윈·크리스마스 상자 — 사각형 면을 "속이 빈 상자"로 보이게 한다 (인스타 릴스 레퍼런스: 면마다 보라색 통로가 안쪽으로 깊어지고, 테두리는 색 타일 띠).
// 같은 박스의 옆면 두 개(왼면·오른면)를 한 줄로 이어 붙여, 그 안에서 마녀 고양이가 쥐를 쫓아 음양(태극)처럼 빙글빙글 돈다.
// 캐릭터는 모서리를 넘어 옆면으로 이어지므로, 실제 상자 모서리에 비추면 상자 속을 도는 것처럼 입체로 보인다.
// 면 모드(balloon.js 가 부름): f.face 'left' / 'right' = 박스 추가로 만든 옆면, 'top' = 윗면(통로만), 그 밖은 f.strip(같은 박스 번호끼리 가로로 이은 띠).
import { TAU, smoother, hash, css, mix } from './_shared.js';
import { solveHomography, applyH } from '../homography.js';
import { giftVideo } from './hwsanta.js';

const PICS = {};
function pic(name) {
  if (typeof Image === 'undefined') return null;          // 테스트(노드)에는 그림이 없음
  const src = TH.base + name;
  let im = PICS[src];
  if (!im) { im = new Image(); im.src = src; PICS[src] = im; }
  return im.complete && im.naturalWidth ? im : null;
}
// tall = 그림(외곽 상자) 높이 ÷ 면 높이. 릴스 고양이 0.65 · 노란 친구 0.5 에 맞춤
// (쥐 그림은 위로 뻗은 꼬리 때문에 몸보다 상자가 커서 0.6 이면 몸통이 릴스 노란 친구와 비슷)
// fwd = 그림 속 캐릭터가 바라보는 방향(라디안, 0 = 오른쪽, 화면 y 아래): 고양이는 오른쪽으로 앞발을 뻗음, 쥐는 코가 왼쪽 약간 아래
// lean = 고양이가 가는 방향에서 안쪽(쥐 쪽)으로 더 트는 각
// 크리스마스 고양이·쥐는 할로윈 그림과 같은 자세로 뽑아서 치수·각도를 그대로 쓴다
const CAT = { file: 'cat_fly.png', tall: 0.64, fwd: 0, lean: 0.52 };
const MOUSE = { file: 'mouse_run.png', tall: 0.6, fwd: Math.PI - 0.14 };
const WHITE = [255, 255, 255];

// 테마별 그림 폴더 · 상자 속 색 · 테두리 타일 색 · 띠 상자 차례
export const THEMES = {
  halloween: {
    base: '/_sian/halloween/box/',
    deep: [26, 6, 70], wall: [88, 34, 200], line: [214, 190, 255],
    inner: [[70, 24, 170], [96, 40, 210], [84, 32, 196]],             // 바닥 · 왼쪽 뒷벽 · 오른쪽 뒷벽
    tiles: [[255, 226, 40], [124, 232, 52], [255, 38, 214], [40, 220, 255], [255, 140, 30], [176, 120, 255]],
    bands: ['pumpkin', 'slime', 'witch'],
  },
  winter: {
    base: '/_sian/winter/box/',
    // 선물 상자 속: 진한 빨강 벽에 금빛 선
    deep: [48, 4, 12], wall: [150, 18, 32], line: [255, 214, 120],
    inner: [[120, 12, 26], [168, 22, 38], [148, 16, 32]],
    gift: true,                                                       // 겉은 포장지 테두리 + 금색 리본 + 리본 매듭
    tiles: [[228, 38, 50], [20, 152, 92], [255, 198, 56], [255, 244, 222], [176, 214, 240], [255, 110, 140]],   // 빨강 · 초록 · 금색 · 크림
    bands: ['pine', 'chimney', 'snow'],                                 // 옆 상자 = 초록 트리 띠, 위 작은 상자 = 굴뚝 (산타가 나오는 곳)
    // 그림 크기가 할로윈 그림과 달라서(고양이 597px·쥐 621px 높이) 같은 픽셀 배율이 되게 키를 환산: 0.64×597/645, 0.6×621/590
    catTall: 0.59, mouseTall: 0.63,
  },
};
let TH = THEMES.halloween;
export function setBoxTheme(name) { TH = THEMES[name] || THEMES.halloween; return TH; }
const BOIL = 5;                                           // 손그림 선이 꿈틀거리는 속도

// 이 면이 상자 띠(높이 1)에서 차지하는 구간: x0 부터 len 만큼, 띠 전체 길이 W
function segOf(f) {
  if (f.face === 'left') return { x0: 0, len: 1, W: 2 };
  if (f.face === 'right') return { x0: 1, len: 1, W: 2 };
  const s = f.strip;
  if (s && s.dir === 'h' && s.H > 0 && s.W > s.len + 1e-6) return { x0: s.off / s.H, len: s.len / s.H, W: s.W / s.H };
  const a = f.w / Math.max(1, f.h);
  return { x0: 0, len: a, W: a };
}

/* ───── 상자 속(직육면체 안쪽) ─────
   같은 박스의 앞면 두 개(왼·오른)를 상자의 겉면으로 보고, 두 면의 꼭짓점 8개로 프로젝터 시점의 카메라(3×4 행렬)를 푼다.
   상자 좌표: x = 왼면의 왼쪽(0)→모서리(1), z = 모서리(0)→오른면의 오른쪽(1), y = 바닥(0)→위(1).
   왼면은 z=0 평면, 오른면은 x=1 평면. 그러면 안쪽 세 면 — 왼쪽 뒷벽(x=0) · 오른쪽 뒷벽(z=1) · 바닥(y=0) — 을 두 면을 통해 들여다보게 그릴 수 있다. */
const camCache = new Map();
function quadCenter(c) { return [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4]; }
function pairOf(f) {
  const me = f.surface, list = f.peers;
  if (!me || !Array.isArray(list)) return null;
  const quads = list.filter((s) => s && s.box === me.box && s.shape !== 'ellipse' && Array.isArray(s.corners) && s.corners.length === 4 && s.face !== 'top');
  if (quads.length < 2 || !quads.includes(me)) return null;
  let L = quads.find((s) => s.face === 'left'), R = quads.find((s) => s.face === 'right');
  if (!L || !R) { const by = [...quads].sort((a, b) => quadCenter(a.corners)[0] - quadCenter(b.corners)[0]); L = by[0]; R = by[by.length - 1]; }
  if (me !== L && me !== R) return null;
  return { L, R, side: me === L ? 0 : 1 };
}
// 점 대응(3D → 2D) 으로 3×4 카메라 (p34 = 1, 최소제곱)
function solveCamera(pairs) {
  const N = 11, A = Array.from({ length: N }, () => new Float64Array(N)), b = new Float64Array(N);
  const add = (row, rhs) => { for (let i = 0; i < N; i++) { b[i] += row[i] * rhs; for (let j = 0; j < N; j++) A[i][j] += row[i] * row[j]; } };
  for (const [[X, Y, Z], [u, v]] of pairs) {
    add([X, Y, Z, 1, 0, 0, 0, 0, -u * X, -u * Y, -u * Z], u);
    add([0, 0, 0, 0, X, Y, Z, 1, -v * X, -v * Y, -v * Z], v);
  }
  for (let i = 0; i < N; i++) A[i][i] += 1e-9;
  for (let c = 0; c < N; c++) {                            // 가우스 소거
    let p = c; for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-14) return null;
    for (let r = 0; r < N; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      if (!k) continue;
      for (let j = c; j < N; j++) A[r][j] -= k * A[c][j];
      b[r] -= k * b[c];
    }
  }
  const p = Array.from(b, (v, i) => v / A[i][i]);
  return [...p, 1];
}
// 기준 그림: 위에서 살짝 내려다본, 모서리를 정면으로 둔 상자의 두 면 (왼쪽 면 x 0..1, 오른쪽 면 x 1..2)
const CAN_L = [[0, 0.08], [1, 0], [1, 1], [0, 0.86]], CAN_R = [[1, 0], [2, 0.08], [2, 0.86], [1, 1]];
let CAN_P = null;
function canonCamera() {
  if (!CAN_P) {
    const l = CAN_L, r = CAN_R;
    CAN_P = solveCamera([
      [[0, 1, 0], l[0]], [[1, 1, 0], l[1]], [[1, 0, 0], l[2]], [[0, 0, 0], l[3]],
      [[1, 1, 0], r[0]], [[1, 1, 1], r[1]], [[1, 0, 1], r[2]], [[1, 0, 0], r[3]],
    ]);
  }
  return CAN_P;
}
function boxCamera(f, pr) {
  const key = JSON.stringify([pr.L.corners, pr.R.corners, f.corners, f.w, f.h]);
  let c = camCache.get(key);
  if (c !== undefined) return c;
  // 안쪽은 늘 '모서리를 정면으로 본' 기준 그림으로 계산하고(안쪽 뒤 모서리가 두 면 이음매 바로 뒤에 오게),
  // 면마다 그 기준 면 → 실제 면으로 옮겨 그림. 실제 면 각도가 한쪽으로 치우쳐도 릴스처럼 안쪽 세 면(왼벽 · 오른벽 · 바닥)이 보임.
  const P = canonCamera();
  const Hl = solveHomography(f.surface === pr.R ? CAN_R : CAN_L, [[0, 0], [1, 0], [1, 1], [0, 1]]);   // 기준 그림 → 이 면 캔버스(0..1)
  c = P && Hl ? { P, Hl, w: f.w, h: f.h } : null;
  if (camCache.size > 64) camCache.clear();
  camCache.set(key, c);
  return c;
}
// 상자 좌표 → 이 면 캔버스 px
function proj(c, [X, Y, Z]) {
  const P = c.P, wq = P[8] * X + P[9] * Y + P[10] * Z + P[11];
  const o = [(P[0] * X + P[1] * Y + P[2] * Z + P[3]) / wq, (P[4] * X + P[5] * Y + P[6] * Z + P[7]) / wq];
  const q = applyH(c.Hl, o);
  return [q[0] * c.w, q[1] * c.h];
}
// 안쪽 세 면: 평면 위 좌표 (a, b) ∈ [0,1]² → 상자 좌표
const INNER = [
  { id: 'floor', at: (a, b) => [a, 0, b], k: 0 },     // 바닥 (색은 테마의 inner[k])
  { id: 'backL', at: (a, b) => [0, b, a], k: 1 },     // 왼쪽 뒷벽 (x=0)
  { id: 'backR', at: (a, b) => [a, b, 1], k: 2 },     // 오른쪽 뒷벽 (z=1)
];
function polyOn(ctx, c, pl, pts) {
  ctx.beginPath();
  pts.forEach(([a, b], k) => { const q = proj(c, pl.at(a, b)); if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
  ctx.closePath();
}
function lineOn(ctx, c, pl, a0, b0, a1, b1, seg = 1) {
  for (let k = 0; k <= seg; k++) {
    const q = proj(c, pl.at(a0 + (a1 - a0) * k / seg, b0 + (b1 - b0) * k / seg));
    if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
  }
}
// style 'nest' = 보라 벽에 안쪽으로 겹친 사각 틀(릴스 본편), 'grid' = 노란 격자(켜질 때)
function interior(ctx, c, t, seed, open, style) {
  const m = Math.min(c.w, c.h);
  ctx.fillStyle = css(TH.deep);
  ctx.fillRect(0, 0, c.w, c.h);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const tq = Math.floor(t * BOIL);
  for (const pl of INNER) {
    polyOn(ctx, c, pl, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (style === 'grid') { ctx.fillStyle = css([18, 14, 4]); ctx.fill(); }
    else { ctx.fillStyle = css(mix(TH.deep, TH.inner[pl.k], open)); ctx.fill(); }
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    if (style === 'grid') {
      const n = 7;
      for (let k = 0; k <= n; k++) { const u = k / n; lineOn(ctx, c, pl, u, 0, u, 1); lineOn(ctx, c, pl, 0, u, 1, u); }
      ctx.strokeStyle = css([255, 226, 40], 0.35); ctx.lineWidth = Math.max(2, m * 0.02); ctx.stroke();
      ctx.strokeStyle = css([255, 240, 120]); ctx.lineWidth = Math.max(1, m * 0.008); ctx.stroke();
    } else {
      // 가운데로 빨려 드는 겹친 사각 틀 (손그림처럼 살짝 떨림)
      const ph = (t * 0.3 + hash(seed, INNER.indexOf(pl), 9)) % 1;
      for (let k = 0; k < 6; k++) {
        const d = ((k + ph) / 6) * 0.48 * open;
        const j = (n) => (hash(seed * 7 + INNER.indexOf(pl), k * 9 + n, tq) - 0.5) * 0.012;
        lineOn(ctx, c, pl, d + j(0), d + j(1), 1 - d + j(2), d + j(3));
        lineOn(ctx, c, pl, 1 - d + j(2), d + j(3), 1 - d + j(4), 1 - d + j(5));
        lineOn(ctx, c, pl, 1 - d + j(4), 1 - d + j(5), d + j(6), 1 - d + j(7));
        lineOn(ctx, c, pl, d + j(6), 1 - d + j(7), d + j(0), d + j(1));
      }
      // 모서리에서 가운데로 가는 사선
      lineOn(ctx, c, pl, 0, 0, 0.48, 0.48); lineOn(ctx, c, pl, 1, 0, 0.52, 0.48);
      lineOn(ctx, c, pl, 1, 1, 0.52, 0.52); lineOn(ctx, c, pl, 0, 1, 0.48, 0.52);
      ctx.strokeStyle = css(TH.line, 0.75); ctx.lineWidth = Math.max(1, m * 0.008); ctx.stroke();
      // 짧은 흰 긁힌 선
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = hash(seed, k, 31 + INNER.indexOf(pl)), b = hash(seed, k, 41 + INNER.indexOf(pl));
        lineOn(ctx, c, pl, a, b, a + 0.04, b + 0.09);
      }
      ctx.strokeStyle = css(WHITE, 0.5); ctx.lineWidth = Math.max(1, m * 0.007); ctx.stroke();
    }
    ctx.restore();
  }
  // 안쪽 모서리(뒤 세로 모서리 · 바닥 가장자리) 굵은 흰 선
  ctx.beginPath();
  const E = [[[0, 0, 1], [0, 1, 1]], [[0, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 1]], [[0, 0, 0], [0, 1, 0]], [[1, 0, 1], [1, 1, 1]]];
  for (const [p0, p1] of E) { const a = proj(c, p0), b = proj(c, p1); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
  ctx.strokeStyle = css(style === 'grid' ? [255, 240, 120] : WHITE, 0.95);
  ctx.lineWidth = Math.max(1.5, m * 0.014);
  ctx.stroke();
}

/* ───── 상자마다 무엇을 그릴지 ─────
   길쭉한 사각형(긴 변이 짧은 변의 2.6배 이상): 세로로 길면 기둥 = 슬라임 폭포, 가로로 길면 파이프.
   그 밖은 박스 크기 순서로: 가장 큰 박스 = 고양이와 쥐, 그다음부터 호박 · 슬라임 · 마녀 띠 상자 차례로.
   장면 설정의 '면별' 표에서 고르면(params.chars[면 id]) 그게 먼저 — 같은 박스의 다른 면에서 골라도 박스 전체에 적용. */
export const BOX_CHOICES = [
  { value: 'box_chase', label: '상자 · 고양이와 쥐' },
  { value: 'box_pumpkin', label: '상자 · 호박 띠 (흐름)' },
  { value: 'box_slime', label: '상자 · 슬라임 띠 (흐름)' },
  { value: 'box_witch', label: '상자 · 마녀 띠 (흐름)' },
  { value: 'box_candy', label: '크리스마스 상자 · 사탕 띠 (흐름)' },
  { value: 'box_pine', label: '크리스마스 상자 · 트리 띠 (흐름)' },
  { value: 'box_snow', label: '크리스마스 상자 · 눈 띠 (흐름)' },
  { value: 'box_chimney', label: '크리스마스 상자 · 굴뚝' },
  { value: 'fall', label: '기둥 (할로윈 돌기둥 · 크리스마스 눈 굴뚝)' },
  { value: 'pipe', label: '파이프' },
  { value: 'spiral', label: '삼각 나선 기둥 (유령·박쥐 / 사탕 줄무늬)' },
  { value: 'door', label: '문 · 포털 영상 (할로윈 박쥐 / 크리스마스 고래)' },
];
export function boxStyle(f, chars) {
  const me = f.surface;
  const pickOf = (s) => (chars && s && typeof chars[s.id] === 'string' ? chars[s.id] : '');
  let pick = pickOf(me);
  if (!pick && me && Array.isArray(f.peers)) {
    for (const s of f.peers) if (s !== me && s.box === me.box && s.shape !== 'ellipse') { pick = pickOf(s); if (pick) break; }
  }
  if (pick === 'pipe') return { kind: 'pipe', pal: 'witch' };
  if (pick === 'fall') return { kind: 'fall' };
  if (pick === 'box_chase') return { kind: 'chase' };
  if (pick === 'box_chimney') return { kind: 'chimney' };
  if (pick === 'spiral') return { kind: 'spiral' };
  if (pick === 'door') return { kind: 'door' };
  if (pick && pick.startsWith('box_')) return { kind: 'band', pal: pick.slice(4) };
  // 삼각형 면이 있는 박스 = 삼각기둥 → 나선 기둥 (앞 두 면 + 위 삼각형)
  if (me && Array.isArray(f.peers) && hasTri(f.peers, me.box)) return { kind: 'spiral' };
  // 박스의 면이 모두 길쭉할 때만 기둥·파이프 (상자의 좁게 보이는 옆면은 상자의 일부)
  const a = f.w / Math.max(1, f.h);
  if ((a < 1 / PIPE_ASPECT || a > PIPE_ASPECT) && allThin(f)) {
    return a < 1 ? { kind: 'fall' } : { kind: 'pipe', pal: 'witch' };     // 세로로 긴 기둥 → 슬라임 폭포, 가로로 긴 관 → 파이프 (릴스 파이프는 푸른 보라)
  }
  const b = boxRank(f);
  const pal = TH.bands[(b - 1) % 3];
  return b === 0 ? { kind: 'chase' } : pal === 'chimney' ? { kind: 'chimney' } : { kind: 'band', pal };
}
const PIPE_ASPECT = 2.6;
const hasTri = (list, box) => list.some((s) => s && s.box === box && s.shape !== 'ellipse' && Array.isArray(s.corners) && s.corners.length === 3);
// 큰 박스부터 0, 1, 2 … (파이프·원·윗면 제외). 릴스처럼 가장 큰 상자에 고양이와 쥐가 들어간다.
function quadArea(c) { let s = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; }
// 면의 [가로, 세로] 길이 (위·아래 변 합, 왼·오른 변 합)
const fr = (c) => [Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[3][0], c[2][1] - c[3][1]), Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1])];
// 출력 화면의 가로세로 비 (0..1 좌표의 가로를 이만큼 늘이면 px 비율): 이 면의 캔버스 px 비율 ÷ 0..1 좌표 비율
function aspectK(f) { const [mw, mh] = fr(f.surface.corners); return mw > 0 && mh > 0 ? (f.w / f.h) / (mw / mh) : 1; }
// 면이 화면에서 보이는 가로 ÷ 세로
function faceLen(c, k) { const [w, h] = fr(c.map((p) => [p[0] * k, p[1]])); return w / Math.max(1e-9, h); }
// 같은 박스 두 면을 한 줄로: 면마다 화면에서 보이는 실제 너비(높이 1 기준)대로 → 좁게 보이는 옆면은 좁게
function pairSeg(f, pr) {
  const k = aspectK(f), a = faceLen(pr.L.corners, k), b = faceLen(pr.R.corners, k);
  return pr.side ? { x0: a, len: b, W: a + b } : { x0: 0, len: a, W: a + b };
}
const isThin = (c, k) => { const r = faceLen(c, k); return r > PIPE_ASPECT || r < 1 / PIPE_ASPECT; };
const boxQuads = (list, box) => list.filter((s) => s && s.box === box && s.shape !== 'ellipse' && s.face !== 'top' && Array.isArray(s.corners) && s.corners.length === 4);
function allThin(f) {
  if (!f.surface || !Array.isArray(f.peers)) return true;
  const k = aspectK(f);
  return boxQuads(f.peers, f.surface.box).every((s) => isThin(s.corners, k));
}
function boxRank(f) {
  const me = f.surface, list = f.peers;
  if (!me || !Array.isArray(list)) return f.boxIndex | 0;
  const k = aspectK(f);
  const size = new Map();
  for (const s of list) {
    if (!s || s.shape === 'ellipse' || s.face === 'top' || !Array.isArray(s.corners) || s.corners.length !== 4) continue;
    size.set(s.box, (size.get(s.box) || 0) + quadArea(s.corners));
  }
  for (const b of [...size.keys()]) if (hasTri(list, b) || boxQuads(list, b).every((s) => isThin(s.corners, k))) size.delete(b);   // 기둥·파이프는 순위에서 뺌
  const order = [...size.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).map((e) => e[0]);
  const r = order.indexOf(me.box);
  return r < 0 ? f.boxIndex | 0 : r;
}
// 띠 상자: 같은 박스 두 면이면 한 줄로 이어서
export function bandSeg(f) {
  const pr = pairOf(f);
  return pr ? pairSeg(f, pr) : segOf(f);
}

// 켜질 때: 상자 속이 노란 격자로 보임 (짝이 없으면 아무것도 안 함 → 부른 쪽이 평면 격자)
export function drawBoxGrid(f) {
  const pr = pairOf(f);
  const c = pr && boxCamera(f, pr);
  if (!c) return false;
  f.ctx.save();
  interior(f.ctx, c, f.t, f.i | 0, 1, 'grid');
  f.ctx.restore();
  return true;
}

// age: 상자가 나타난 뒤 지난 시간(초). 처음 0.5초 동안 안쪽이 열린다.
export function drawChaseBox(f, age) {
  const { ctx, w, h, t } = f;
  const open = smoother(age / 0.5);
  if (f.face === 'top') return;                           // 레퍼런스처럼 앞의 두 면만 쓴다 (윗면은 비워 둠)
  const pr = pairOf(f);
  const cam = pr && boxCamera(f, pr);
  ctx.save();
  // 크리스마스 선물 상자: 안에 갇힌 쿠키 친구가 벽을 쾅쾅 치는 영상(블렌더/제미나이로 만든 것)을 두 면에 걸쳐 재생
  const gv = TH.gift ? giftVideo() : null;
  if (gv) {
    const seg = pr ? pairSeg(f, pr) : segOf(f);
    const sx = w / seg.len;
    const vr = gv.videoWidth / gv.videoHeight;               // 띠(W × 1)를 꽉 채우게(cover)
    const vw = Math.max(seg.W, vr), vh = vw / vr;
    ctx.drawImage(gv, (-seg.x0 + (seg.W - vw) / 2) * sx, ((1 - vh) / 2) * h, vw * sx, vh * h);
  } else if (cam) interior(ctx, cam, t, f.i | 0, open, 'nest');
  else tunnel(ctx, w, h, t, f.i | 0, open);
  if (!TH.gift) {                                         // 고양이와 쥐는 할로윈에서만 (크리스마스 선물 상자 속은 쿠키 영상)
    const seg = pr ? pairSeg(f, pr) : segOf(f);
    ctx.save();
    ctx.scale(w / seg.len, h);
    ctx.translate(-seg.x0, 0);
    chase(ctx, t, seg.W, open, w / seg.len, h);
    ctx.restore();
  }
  if (TH.gift) {
    const seg = pr ? pairSeg(f, pr) : segOf(f);
    // 실제 모서리(두 면이 만나는 곳) = 왼쪽 면의 끝. 면이 하나뿐이면 오른쪽 가장자리에 붙여서(가운데면 속 진저맨을 가림)
    const corner = pr ? (pr.side ? seg.x0 : seg.len) : seg.W - 0.055;
    // 두 면 너비가 비슷하면 모서리가 띠 가운데(= 진저맨 자리)라 리본이 가림 → 진짜 선물처럼 면마다 가운데로 리본, 매듭만 모서리 꼭대기에
    const near = pr && Math.abs(corner - seg.W / 2) < 0.18 * seg.W;
    const ribbons = near ? [corner / 2, corner + (seg.W - corner) / 2] : [corner];
    giftWrap(ctx, w, h, t, seg, open, corner, ribbons, near ? 0.42 : 0.62);
  } else tiles(ctx, w, h, t, f.i | 0);
  ctx.restore();
}

/* 속이 빈 상자: 테두리에서 가운데로 깊어지는 사각 틀들 (천천히 안쪽으로 빨려 들어감) */
function tunnel(ctx, w, h, t, seed, open) {
  const cx = w / 2, cy = h / 2;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(cx, cy));
  g.addColorStop(0, css(TH.deep));
  g.addColorStop(0.55, css(mix(TH.deep, TH.wall, 0.6)));
  g.addColorStop(1, css(TH.wall));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const m = Math.min(w, h), tq = Math.floor(t * BOIL);
  const jit = (k) => (hash(seed, k, tq) - 0.5) * m * 0.008;
  const depth = (d) => 1 - 1 / (1 + 0.42 * d);           // 원근: 안쪽 틀일수록 촘촘
  const ph = (t * 0.35) % 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // 모서리에서 안쪽으로 가는 대각선
  const inner = depth(7) * open;
  ctx.beginPath();
  for (const [sx, sy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    ctx.moveTo(sx * w, sy * h);
    ctx.lineTo(cx + (sx * w - cx) * (1 - inner), cy + (sy * h - cy) * (1 - inner));
  }
  ctx.strokeStyle = css(TH.line, 0.8);
  ctx.lineWidth = Math.max(1, m * 0.012);
  ctx.stroke();
  // 사각 틀
  for (let k = 0; k < 8; k++) {
    const d = k + 1 - ph;
    const q = depth(d) * open;
    if (q <= 0.001) continue;
    const x0 = cx * q, y0 = cy * q, x1 = w - cx * q, y1 = h - cy * q;
    const fade = Math.min(1, d) * (1 - q * 0.55);
    ctx.beginPath();
    ctx.moveTo(x0 + jit(k * 8), y0 + jit(k * 8 + 1));
    ctx.lineTo(x1 + jit(k * 8 + 2), y0 + jit(k * 8 + 3));
    ctx.lineTo(x1 + jit(k * 8 + 4), y1 + jit(k * 8 + 5));
    ctx.lineTo(x0 + jit(k * 8 + 6), y1 + jit(k * 8 + 7));
    ctx.closePath();
    ctx.strokeStyle = css(k % 3 === 0 ? WHITE : TH.line, 0.9 * fade);
    ctx.lineWidth = Math.max(1, m * (0.018 - 0.0015 * k));
    ctx.stroke();
  }
  // 벽에 그어진 짧은 흰 선 (릴스의 긁힌 자국)
  ctx.beginPath();
  for (let k = 0; k < 14; k++) {
    const side = k % 4, u = hash(seed, k, 3), d = 0.6 + 2.4 * hash(seed, k, 4);
    const q = depth(d) * open, q2 = depth(d + 0.5) * open;
    const pt = (qq) => {
      const x0 = cx * qq, y0 = cy * qq, x1 = w - cx * qq, y1 = h - cy * qq;
      return side === 0 ? [x0 + (x1 - x0) * u, y0] : side === 1 ? [x1, y0 + (y1 - y0) * u] : side === 2 ? [x0 + (x1 - x0) * u, y1] : [x0, y0 + (y1 - y0) * u];
    };
    const a = pt(q), b = pt(q2);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.strokeStyle = css(WHITE, 0.55);
  ctx.lineWidth = Math.max(1, m * 0.01);
  ctx.stroke();
}

/* 색 타일 띠 테두리: 불빛이 둘레를 따라 돈다 */
function tiles(ctx, w, h, t, seed) {
  const b = Math.max(3, Math.min(w, h) * 0.055);
  const step = Math.floor(t * 5);
  const run = (len, put) => {
    const n = Math.max(2, Math.round(len / (b * 1.25)));
    const sz = len / n;
    for (let k = 0; k < n; k++) put(k * sz, sz, TH.tiles[(k + step + seed) % TH.tiles.length]);
  };
  ctx.fillStyle = css([12, 4, 30]);
  ctx.fillRect(0, 0, w, b); ctx.fillRect(0, h - b, w, b); ctx.fillRect(0, 0, b, h); ctx.fillRect(w - b, 0, b, h);
  const g = b * 0.14;
  run(w, (x, s, c) => { ctx.fillStyle = css(c); ctx.fillRect(x + g, g, s - 2 * g, b - 2 * g); ctx.fillRect(x + g, h - b + g, s - 2 * g, b - 2 * g); });
  run(h - 2 * b, (y, s, c) => { ctx.fillStyle = css(c); ctx.fillRect(g, b + y + g, b - 2 * g, s - 2 * g); ctx.fillRect(w - b + g, b + y + g, b - 2 * g, s - 2 * g); });
  ctx.strokeStyle = css(WHITE, 0.85);
  ctx.lineWidth = Math.max(1, b * 0.12);
  ctx.strokeRect(b, b, w - 2 * b, h - 2 * b);
}

/* 선물 상자 겉: 포장지 테두리 + 두 면이 만나는 모서리를 따라 내려오는 금색 리본 + 모서리 꼭대기 리본 매듭 (띠 좌표 — 두 면에 걸쳐 이어짐) */
const RIBBON = [255, 198, 56], RIBBON_HI = [255, 236, 140], RIBBON_LO = [214, 120, 20];
function giftWrap(ctx, w, h, t, seg, open, corner, ribbons = [corner], bowW = 0.62) {
  const wrap = pic('wrap.png'), bow = pic('bow.png');
  const b = Math.min(w, h) * 0.085;                       // 포장지 테두리 두께
  // 두 면짜리면 두 면이 맞붙은 쪽은 테두리 없이 창이 이어짐 (왼쪽 면 = 오른쪽 테두리 없음, 오른쪽 면 = 왼쪽 테두리 없음)
  const paired = seg.len < seg.W - 1e-6, right = seg.x0 > 1e-6;
  const bl = paired && right ? 0 : b, br = paired && !right ? 0 : b;
  // 포장지 테두리 (안쪽 창 둘레)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.rect(bl, b, w - bl - br, h - 2 * b);
  ctx.clip('evenodd');
  if (wrap) {
    const pat = ctx.createPattern(wrap, 'repeat');
    const k = (h * 0.45) / wrap.naturalHeight;               // 무늬 크기: 면 높이의 45%가 그림 한 장
    pat.setTransform(new DOMMatrix([k, 0, 0, k, -seg.x0 * (w / seg.len), 0]));
    ctx.fillStyle = pat;
  } else ctx.fillStyle = css([200, 24, 36]);
  ctx.fillRect(0, 0, w, h);
  // 테두리 위아래 가운데로 가로 리본 줄
  const rb = b * 0.42;
  ribbonBand(ctx, 0, (b - rb) / 2, w, rb, false);
  ribbonBand(ctx, 0, h - b + (b - rb) / 2, w, rb, false);
  ctx.restore();
  // 창 테두리 선
  ctx.strokeStyle = css(RIBBON_HI, 0.9);
  ctx.lineWidth = Math.max(1, b * 0.08);
  ctx.beginPath();
  if (br) { ctx.moveTo(w - br, b); ctx.lineTo(w - br, h - b); } else { ctx.moveTo(w, b); ctx.lineTo(w, b); }
  ctx.moveTo(w - br, b); ctx.lineTo(bl, b);
  if (bl) ctx.lineTo(bl, h - b); else ctx.moveTo(bl, h - b);
  ctx.lineTo(w - br, h - b);
  if (br) ctx.lineTo(w - br, b);
  ctx.stroke();
  // 세로 리본: 보통은 두 면이 만나는 모서리를 따라, 두 면이 비슷하면 면마다 가운데 — 이 면에 걸친 부분만
  const sx = w / seg.len, mid = corner, half = 0.055;      // 리본 반폭 (띠 높이 단위)
  for (const rx of ribbons) {
    const x0 = (rx - half - seg.x0) * sx, x1 = (rx + half - seg.x0) * sx;
    if (x1 > 0 && x0 < w) ribbonBand(ctx, x0, 0, x1 - x0, h, true);
  }
  // 리본 매듭: 모서리 꼭대기에, 살짝 통통 (켜질 때 톡 나타남)
  if (bow) {
    const bw = bowW * sx * open, bh = bw * bow.naturalHeight / bow.naturalWidth;
    const bob = 1 + 0.04 * Math.sin(t * 3.2);
    const cx = (mid - seg.x0) * sx, cy = h * 0.02 + bh * 0.42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(0.04 * Math.sin(t * 1.6));
    ctx.scale(bob, 2 - bob);
    ctx.drawImage(bow, -bw / 2, -bh * 0.42, bw, bh);
    ctx.restore();
  }
}
// 금색 리본 띠 (vertical = 세로) — 가운데 밝은 줄, 양끝 어두운 테
function ribbonBand(ctx, x, y, w, h, vertical) {
  const g = vertical ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, css(RIBBON_LO));
  g.addColorStop(0.18, css(RIBBON));
  g.addColorStop(0.5, css(RIBBON_HI));
  g.addColorStop(0.82, css(RIBBON));
  g.addColorStop(1, css(RIBBON_LO));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = css([60, 30, 10], 0.8);
  ctx.lineWidth = Math.max(1, (vertical ? w : h) * 0.06);
  ctx.beginPath();
  if (vertical) { ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + h); }
  else { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.moveTo(x, y + h); ctx.lineTo(x + w, y + h); }
  ctx.stroke();
}

/* 고양이가 쥐를 쫓아 빙글빙글 — 띠 좌표(가로 W, 세로 1). 가운데를 축으로 음양처럼 마주 보고 돈다 */
function chase(ctx, t, W, open, sx, sy) {
  const cat = pic(CAT.file), mouse = pic(MOUSE.file);
  if (!cat || !mouse || globalThis.__hwNoChar) return;   // __hwNoChar: 확인용(안쪽만 보기)
  const cx = W / 2, cy = 0.5;
  // 음양: 모서리(띠 가운데)를 축으로 두 마리가 반 바퀴 떨어져 한 덩어리로 돈다.
  // 치수는 릴스(11.1초·12.0초 장면)를 재서 맞춤 — 면 너비·높이 = 1:
  //   나란할 때 두 중심 사이 0.97 면 너비 → 가로 반지름 0.48 (면 너비 단위 = 띠 단위)
  //   위아래로 설 때 두 중심 사이 0.55 면 높이 → 세로 반지름 0.28
  //   캐릭터 키(외곽 상자 높이): 고양이 0.62~0.67, 노란 친구 0.46~0.52
  const RX = 0.48 * (W / 2), RY = 0.28;
  // 시계 방향, 4초에 한 바퀴 (화면 y 가 아래로 커지므로 각이 커지면 시계 방향)
  const base = t * (TAU / 4);
  const ac = base;                                        // 고양이 (0 = 오른면)
  const am = base + Math.PI;                              // 쥐: 반 바퀴 앞
  // 가는 방향(화면 px) = 위치를 각으로 미분한 방향
  const heading = (a) => Math.atan2(Math.cos(a) * RY * sy, -Math.sin(a) * RX * sx);
  const put = (im, a, rot, tall) => {
    const x = cx + Math.cos(a) * RX, y = cy + Math.sin(a) * RY;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / sx, 1 / sy);                             // 화면 px 로
    ctx.rotate(rot);
    const k = (tall * open * sy) / im.naturalHeight;       // 그림 높이 = tall × 면 높이
    ctx.scale(k, k);
    ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
    ctx.restore();
  };
  // 쥐는 가는 방향을 보고 도망, 고양이는 가는 방향에서 안쪽(쥐 쪽)으로 조금 더 틀어 쥐를 바라봄
  put(mouse, am, heading(am) - MOUSE.fwd, TH.mouseTall || MOUSE.tall);
  // 시계 방향일 때 안쪽(축 쪽)은 가는 방향에서 각이 커지는 쪽 → +lean
  put(cat, ac, heading(ac) - CAT.fwd + CAT.lean, TH.catTall || CAT.tall);
}
