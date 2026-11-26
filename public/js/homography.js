// homography.js — 4점 원근 변환(호모그래피) 유틸.
// 행렬은 길이 9 배열(행 우선): [a b c / d e f / g h i]  →  (x,y) ↦ ((ax+by+c)/w, (dx+ey+f)/w), w = gx+hy+i
// 브라우저와 Node 양쪽에서 import 가능(의존성 없음).

const TINY = 1e-12;

// 단위 정사각형 (0,0),(1,0),(1,1),(0,1) → 사각형 q 로 보내는 행렬 (Heckbert 닫힌 해).
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(dx3) > TINY || Math.abs(dy3) > TINY) {
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < TINY) return null; // 세 점이 한 줄 등 퇴화
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  const M = [
    x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
    y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
    g, h, 1,
  ];
  // 넓이가 0 인 사각형(모든 점이 한 점/한 줄)은 퇴화
  const det = M[0] * (M[4] - M[5] * h) - M[1] * (M[3] - M[5] * g) + M[2] * (M[3] * h - M[4] * g);
  const s = Math.max(1, Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1), Math.abs(x2), Math.abs(y2), Math.abs(x3), Math.abs(y3));
  if (!Number.isFinite(det) || Math.abs(det) < TINY * s * s) return null;
  return M;
}

function mul(A, B) {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return C;
}

function normalize(H) {
  if (!H || H.some((v) => !Number.isFinite(v))) return null;
  const s = H[8];
  if (Math.abs(s) < TINY) return H;
  return H.map((v) => v / s);
}

export function invertH(H) {
  if (!H) return null;
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const scale = Math.max(...H.map(Math.abs), 1);
  if (!Number.isFinite(det) || Math.abs(det) < TINY * scale * scale * scale) return null;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((v) => v / det);
  return normalize(inv);
}

// src4 의 네 점을 dst4 의 네 점으로 보내는 3x3 (길이 9, 행 우선). 퇴화하면 null.
export function solveHomography(src4, dst4) {
  const S = squareToQuad(src4);
  const D = squareToQuad(dst4);
  if (!S || !D) return null;
  const Si = invertH(S);
  if (!Si) return null;
  return normalize(mul(D, Si));
}

export function applyH(H, [x, y]) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

const fmt = (v) => {
  if (Math.abs(v) < 1e-14) return '0';
  return String(v);
};

// CSS transform 문자열: 요소 박스 (0,0),(w,0),(w,h),(0,h) → dst4px. transform-origin: 0 0 으로 쓸 것.
// 퇴화(선분/점) 사각형이면 'scale(0)' 을 돌려준다(안 보이게).
export function matrix3dFor(w, h, dst4px) {
  const D = squareToQuad(dst4px);
  if (!D || !(w > 0) || !(h > 0)) return 'scale(0)';
  // D · diag(1/w, 1/h, 1)
  const H = normalize([D[0] / w, D[1] / h, D[2], D[3] / w, D[4] / h, D[5], D[6] / w, D[7] / h, D[8]]);
  if (!H) return 'scale(0)';
  // CSS matrix3d 는 열 우선 4x4
  const m = [
    H[0], H[3], 0, H[6],
    H[1], H[4], 0, H[7],
    0, 0, 1, 0,
    H[2], H[5], 0, H[8],
  ];
  return 'matrix3d(' + m.map(fmt).join(',') + ')';
}

// 점이 사각형(임의 다각형) 안에 있는지 — 짝홀 규칙 광선 투사.
export function pointInQuad([x, y], quad) {
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const [xi, yi] = quad[i], [xj, yj] = quad[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 부호 있는 넓이. y 가 아래로 증가하는 화면 좌표에서 TL,TR,BR,BL(시계 방향)이면 양수.
export function quadArea(quad) {
  let a = 0;
  for (let i = 0; i < quad.length; i++) {
    const [x0, y0] = quad[i], [x1, y1] = quad[(i + 1) % quad.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

// 볼록 사각형인지(꼬이거나 오목하면 false). 방향(거울상)은 상관없음.
export function isConvexQuad(quad) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4], [cx, cy] = quad[(i + 2) % 4];
    const cr = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cr) < 1e-12) continue;
    const s = cr > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return sign !== 0;
}

// ───────── 삼각형·다각형 면 ─────────
// 면 꼭짓점은 3~16개. 사각형은 원근(호모그래피)을 그대로 쓰고, 그 밖의 모양은 꼭짓점을 감싸는
// 축 정렬 상자를 "틀"로 삼아 효과를 그린 뒤 다각형 모양으로 잘라 낸다(그림이 늘 똑바로 서 있게).
export const MIN_POINTS = 3;
export const MAX_POINTS = 16;

export function surfaceFrame(pts) {
  if (pts.length === 4) return pts;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

// 변끼리 엇갈려 꼬였는지 (이웃한 변은 건너뜀)
export function selfIntersects(pts) {
  const n = pts.length;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      const c = pts[j], d = pts[(j + 1) % n];
      const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
      if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    }
  }
  return false;
}

// 그릴 수 있는 면인지 (px 좌표). 사각형은 볼록해야 하고(원근 변환), 그 밖은 꼬이지 않고 넓이가 있으면 됨.
export function surfaceValid(px) {
  if (!Array.isArray(px) || px.length < MIN_POINTS) return false;
  if (px.length === 4) return isConvexQuad(px) && Math.abs(quadArea(px)) > 4;
  return Math.abs(quadArea(px)) > 4 && !selfIntersects(px);
}

// ───────── 원(타원) 면 ─────────
// 원 면은 꼭짓점 4개(원근 사각형) 안에 꽉 차는 타원. 사각형을 원근으로 맞추면 원도 같이 기울어진다.
export const ELLIPSE_STEPS = 48;
const UNIT_SQ4 = [[0, 0], [1, 0], [1, 1], [0, 1]];

// 단위 정사각형 안의 원 (0..1), 맨 위에서 시계 방향
export function unitCircle(n = ELLIPSE_STEPS) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)];
  });
}

// 사각형 네 꼭짓점 → 그 안의 타원 둘레 점들 (같은 좌표계). 퇴화하면 네 꼭짓점 그대로.
export function ellipsePoints(quad, n = ELLIPSE_STEPS) {
  const H = solveHomography(UNIT_SQ4, quad);
  if (!H) return quad.map(([x, y]) => [x, y]);
  return unitCircle(n).map((p) => applyH(H, p));
}

// 면의 실제 모양 (원이면 타원 둘레 점, 아니면 꼭짓점)
export function surfaceOutline(s, n = ELLIPSE_STEPS) {
  if (s && s.shape === 'ellipse' && Array.isArray(s.corners) && s.corners.length === 4) return ellipsePoints(s.corners, n);
  return s && Array.isArray(s.corners) ? s.corners : [];
}
