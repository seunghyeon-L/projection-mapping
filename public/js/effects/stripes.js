// 흐르는 줄무늬 — 띠가 흘러간다.
// '박스 모서리를 넘어' 모드: 윗면에서는 앞쪽 모서리(옆면과 맞닿은 변)를 향해 모서리와 나란한 띠가
// 흘러오고, 모서리를 넘는 순간 옆면에서 그대로 아래로 이어진다. 공유 변에서 두 면의 위치값이 0 으로
// 같으므로 띠가 정확히 이어져, 박스 위로 쏟아져 흘러내리는 하나의 흐름처럼 읽힌다.
import {
  clamp, pal, palLen, scale, css, BLACK, faceShade, cornersOf, quadFrame, pxPerUnit,
  edgeNormalsY, fieldOnCanvas, gradientAlong, addStops, colorAt, clipPoly, readParams,
} from './_shared.js';

const PARAMS = [
  { key: 'layout', label: '흐름 모양', type: 'select', default: 'box', options: [
    { value: 'box', label: '박스 모서리를 넘어 흐름' },
    { value: 'screen', label: '화면 전체 한 방향' },
  ] },
  { key: 'dir', label: '방향', type: 'select', default: 'down', options: [
    { value: 'down', label: '위에서 아래로' },
    { value: 'up', label: '아래에서 위로' },
  ] },
  { key: 'spacing', label: '줄 간격', type: 'range', min: 0.02, max: 0.3, step: 0.005, default: 0.07 },
  { key: 'width', label: '줄 굵기', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.45 },
  { key: 'speed', label: '속도', type: 'range', min: 0, max: 2, step: 0.05, default: 0.35 },
  { key: 'soft', label: '경계 부드러움', type: 'range', min: 0, max: 1, step: 0.05, default: 0.2 },
];

// 패턴 좌표 x 의 정수 칸 k 마다 띠 하나 [k, k+duty]. 띠 색은 팔레트를 차례로.
function bandKeys(palette, xa, xb, duty, e, shade, solid) {
  const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
  const one = palLen(palette) === 1;
  if (hi - lo > 300) { // 너무 촘촘하면 평균 밝기로 (안전장치)
    const c = scale(pal(palette, 0), shade * (solid ? 0.7 : duty));
    return [[lo, c], [hi, c]];
  }
  const keys = [];
  for (let k = Math.floor(lo) - 1; k <= Math.ceil(hi) + 1; k++) {
    let c = scale(pal(palette, k), shade);
    if (solid) {
      if (one && (k & 1)) c = scale(c, 0.35); // 한 색 팔레트는 밝고 어두운 띠를 번갈아
      keys.push([k + e, c], [k + 1 - e, c]);
    } else {
      keys.push([k, BLACK], [k + e, c], [k + duty - e, c], [k + duty, BLACK]);
    }
  }
  return keys;
}

// 윗면이면 화면 아래를 향한 변(앞 모서리), 옆면이면 위를 향한 변(윗 모서리)을 1~2개 고른다
function pickEdges(C, sign) {
  const ny = edgeNormalsY(C);
  const score = ny.map((v) => -sign * v);
  const order = [0, 1, 2, 3].sort((a, b) => score[b] - score[a]);
  let pick = order.filter((k) => score[k] > 0.35).slice(0, 2);
  if (!pick.length) pick = [order[0]];
  if (pick.length === 2 && Math.abs(pick[0] - pick[1]) === 2) pick = [pick[0]];
  return pick;
}

export default {
  id: 'stripes',
  name: '흐르는 줄무늬',
  desc: '줄무늬가 윗면에서 모서리를 넘어 옆면으로 이어 흘러내림',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    const C = cornersOf(f);
    const q = quadFrame(C);
    const P = p.spacing;
    const phi = (p.dir === 'up' ? -1 : 1) * p.speed * t;
    const X = (s) => s / P - phi; // 물리 위치 s → 패턴 좌표 (띠는 +s 쪽으로 흐름)
    const shade = faceShade(f.face, 0.3);
    const solid = p.width >= 0.999;
    // 경계 폭: 최소 약 0.7px (계단 없이 또렷하게)
    const eMin = 0.7 / Math.max(P * pxPerUnit(q, w, h), 1e-6);
    const e = solid
      ? clamp(Math.max(p.soft * 0.5, eMin), 0, 0.5)
      : clamp(Math.max(p.soft * 0.5 * Math.min(p.width, 1 - p.width), eMin), 0, p.width / 2);
    const paint = (grad, xa, xb) => {
      addStops(grad, bandKeys(f.palette, xa, xb, p.width, e, shade, solid), xa, xb);
      ctx.fillStyle = grad;
    };

    if (p.layout === 'screen') {
      const g = gradientAlong(ctx, w, h, fieldOnCanvas(q, w, h, 0, 1));
      if (g) paint(g.grad, X(g.sA), X(g.sB));
      else {
        const x = X(q.c[1]);
        ctx.fillStyle = css(colorAt(bandKeys(f.palette, x, x, p.width, e, shade, solid), x));
      }
      ctx.fillRect(0, 0, w, h);
      return;
    }

    // 박스 모드: 윗면 s = −(가장 가까운 앞 모서리까지 거리), 옆면 s = +(윗 모서리에서 내려온 거리)
    const sign = f.face === 'top' ? -1 : 1;
    const edges = pickEdges(C, sign);
    const E = [q.ev, q.eu, q.ev, q.eu];                        // 변 → 맞은편 변까지 물리 거리
    const G = [[0, 0, 0, h], [w, 0, 0, 0], [0, h, 0, 0], [0, 0, w, 0]]; // 변에서 맞은편으로
    const D = [
      (x, y) => (y / h) * q.ev,
      (x, y) => (1 - x / w) * q.eu,
      (x, y) => (1 - y / h) * q.ev,
      (x, y) => (x / w) * q.eu,
    ];
    const use = (k) => paint(ctx.createLinearGradient(...G[k]), X(0), X(sign * E[k]));

    use(edges[edges.length - 1]);
    ctx.fillRect(0, 0, w, h);
    if (edges.length === 2) {
      // 첫 번째 모서리가 더 가까운 쪽만 덮어 그림 (경계에 이음매가 생기지 않도록 위에 덧칠)
      const [k1, k2] = edges;
      const poly = clipPoly([[0, 0], [w, 0], [w, h], [0, h]], (x, y) => D[k1](x, y) - D[k2](x, y));
      if (poly.length >= 3) {
        use(k1);
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
      }
    }
  },
};
