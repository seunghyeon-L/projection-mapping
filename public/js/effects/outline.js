// 테두리 빛 — 면의 둘레를 따라 꼬리 달린 빛이 달린다. 은은한 테두리는 항상 깔려 있다.
// '양쪽으로' 모드: 박스 세 면이 만나는 앞쪽 꼭짓점에서 동시에 출발해 변을 타고 맞은편 꼭짓점에서 만난다.
// 변마다 같은 시간이 걸리므로, 이웃 면이 공유하는 변 위에서는 두 면의 빛이 정확히 겹쳐 한 줄로 보인다.
import {
  clamp, lerp, mod, fract, smoothstep, pal, mix, css, WHITE, ASPECT,
  cornersOf, quadFrame, pxPerUnit, signedArea, baseAlpha, readParams,
} from './_shared.js';

const PARAMS = [
  { key: 'lap', label: '한 번 도는 시간(초)', type: 'range', min: 1, max: 12, step: 0.1, default: 3.5 },
  { key: 'tail', label: '꼬리 길이', type: 'range', min: 0.05, max: 1, step: 0.05, default: 0.45 },
  { key: 'width', label: '선 굵기', type: 'range', min: 1, max: 12, step: 0.5, default: 3 },
  { key: 'base', label: '은은한 테두리', type: 'range', min: 0, max: 0.6, step: 0.02, default: 0.16 },
  { key: 'way', label: '흐름', type: 'select', default: 'both', options: [
    { value: 'both', label: '꼭짓점에서 양쪽으로' },
    { value: 'one', label: '한 방향으로 돌기' },
  ] },
  { key: 'stagger', label: '박스 간 시차', type: 'range', min: 0, max: 1, step: 0.05, default: 0.3 },
];

// 출발 꼭짓점: 정육면체를 비스듬히 볼 때 세 면이 만나는 앞 꼭짓점
const START_SCORE = {
  left: (x, y) => x - 0.5 * y,   // 오른쪽 위
  right: (x, y) => -x - 0.5 * y, // 왼쪽 위
  top: (x, y) => y,              // 가장 아래
  front: (x, y) => -x - y,       // 왼쪽 위
  flat: (x, y) => -x - y,
};
function startCorner(face, C, k = ASPECT) {
  const fn = START_SCORE[face] || START_SCORE.flat;
  let best = 0, bv = -Infinity;
  for (let i = 0; i < C.length; i++) {
    const v = fn(C[i][0] * k, C[i][1]);
    if (v > bv) { bv = v; best = i; }
  }
  return best;
}

// 경로 위 위치 s(0..1) → 점. 변마다 같은 시간 배분.
function at(pts, s) {
  const n = pts.length - 1;
  const x = clamp(s) * n;
  const k = Math.min(n - 1, Math.floor(x));
  const u = x - k;
  return [lerp(pts[k][0], pts[k + 1][0], u), lerp(pts[k][1], pts[k + 1][1], u)];
}

// 구간 [a,b] 를 변 단위로 나눠, 각 조각에 꼬리 밝기를 따라가는 그라데이션 선을 긋는다
function strokeRange(ctx, pts, a, b, alphaAt, color, width) {
  const n = pts.length - 1;
  ctx.lineWidth = width;
  for (let k = 0; k < n; k++) {
    const lo = Math.max(a, k / n), hi = Math.min(b, (k + 1) / n);
    if (hi - lo < 1e-5) continue;
    const p0 = at(pts, lo), p1 = at(pts, hi);
    const g = ctx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
    for (let i = 0; i <= 3; i++) g.addColorStop(i / 3, css(color, alphaAt(lerp(lo, hi, i / 3))));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
  }
}

export default {
  id: 'outline',
  name: '테두리 빛',
  desc: '면의 테두리를 따라 꼬리 달린 빛이 달림. 한 박스의 면들은 함께 움직임',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h } = f;
    const C = cornersOf(f);
    const q = quadFrame(C);
    const lw = Math.max(1, p.width * 0.0016 * pxPerUnit(q, w, h));
    const ins = lw / 2;
    // 삼각형·다각형 면은 그 모양의 둘레를, 사각형은 캔버스 둘레를 (선 굵기 절반만큼 안쪽으로)
    const shape = Array.isArray(f.shape) && f.shape.length >= 3 ? f.shape : null;
    let P;
    if (shape) {
      const mx = shape.reduce((a, q) => a + q[0], 0) / shape.length, my = shape.reduce((a, q) => a + q[1], 0) / shape.length;
      P = shape.map(([x, y]) => {
        const dx = mx - x, dy = my - y, L = Math.hypot(dx, dy) || 1, k = Math.min(ins * 1.4, L * 0.5) / L;
        return [x + dx * k, y + dy * k];
      });
    } else {
      P = [[ins, ins], [w - ins, ins], [w - ins, h - ins], [ins, h - ins]];
    }
    const N = P.length;
    const col = pal(f.palette, f.boxIndex || 0);
    const hot = mix(col, WHITE, 0.45);
    const both = p.way !== 'one';
    const tail = p.tail;
    const bc = Math.max(1, f.boxCount || 1);
    const qh = fract(f.t / p.lap - (p.stagger * (f.boxIndex || 0)) / bc);
    const a0 = baseAlpha(ctx);

    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    if (p.base > 0) {
      ctx.strokeStyle = css(col, p.base);
      ctx.lineWidth = lw;
      ctx.beginPath();
      P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.stroke();
    }

    const s0 = shape ? startCorner(f.face, P, 1) : startCorner(f.face, C);
    const range = (n) => Array.from({ length: n + 1 }, (_, k) => k);
    const paths = [];
    if (both) {
      // 양쪽으로 둘레 절반씩 — 홀수 꼭짓점이어도 두 빛이 같은 꼭짓점에서 동시에 만남 (변마다 같은 시간)
      paths.push(range(Math.ceil(N / 2)).map((k) => P[mod(s0 + k, N)]));
      paths.push(range(Math.floor(N / 2)).map((k) => P[mod(s0 - k, N)]));
    } else {
      let area = 0;
      if (shape) for (let i = 0; i < N; i++) area += P[i][0] * P[(i + 1) % N][1] - P[(i + 1) % N][0] * P[i][1];
      const d = (shape ? area : signedArea(C)) >= 0 ? 1 : -1; // 화면에서 시계 방향
      paths.push(range(N).map((k) => P[mod(s0 + d * k, N)]));
    }

    for (const pts of paths) {
      // o=1: 앞 바퀴의 꼬리가 끝 꼭짓점으로 빨려 들어가는 부분 (끊김 없이 이어짐)
      for (const o of [0, 1]) {
        const head = qh + o;
        const lo = Math.max(0, head - tail), hi = Math.min(1, head);
        if (hi - lo < 1e-5) continue;
        const env = both ? smoothstep(0, 0.1, head) : 1; // 새 빛은 출발점에서 부드럽게 자라남
        const ramp = (s) => { const r = clamp((s - head + tail) / tail); return env * r * r; };
        strokeRange(ctx, pts, lo, hi, (s) => 0.22 * ramp(s), col, lw * 3.4); // 번짐
        strokeRange(ctx, pts, lo, hi, ramp, hot, lw);                         // 심
      }
      // 머리의 빛 번짐 (양쪽 모드에서는 도착하며 사그라듦)
      const he = both ? smoothstep(0, 0.1, qh) * (1 - smoothstep(0.8, 1, qh)) : 1;
      if (he > 0.01) {
        const [x, y] = at(pts, qh);
        const r = lw * 7;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, css(hot, 0.5 * he));
        g.addColorStop(1, css(hot, 0));
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a0;
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
  },
};
