// 격자 창문 — 면을 칸으로 나눠 창문처럼. 쌓인 박스 전체를 아래→위로 훑는 느린 물결에
// 칸마다 고정된 무작위 시차를 얹어, 부드럽게 켜졌다 꺼짐 (깜빡임 없음).
// 칸 수는 "보통 박스 한 변에 들어가는 칸 수". 실제 칸 크기는 모든 면에서 같아서 창문이 정사각에 가깝고,
// 이웃 면이 공유하는 변에는 같은 수의 칸이 놓여 모서리에서 줄이 맞는다.
import {
  ASPECT, fract, clamp, smoothstep, pal, scale, css, faceShade, cornersOf, quadFrame, bilinear, baseAlpha, readParams,
} from './_shared.js';

const PARAMS = [
  { key: 'cells', label: '칸 수 (박스 한 변)', type: 'range', min: 2, max: 16, step: 1, default: 5 },
  { key: 'gap', label: '칸 사이 틈', type: 'range', min: 0, max: 0.45, step: 0.01, default: 0.14 },
  { key: 'density', label: '켜지는 비율', type: 'range', min: 0.05, max: 1, step: 0.05, default: 0.55 },
  { key: 'speed', label: '속도', type: 'range', min: 0.02, max: 1, step: 0.01, default: 0.15 },
  { key: 'scatter', label: '흩어짐', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
  { key: 'base', label: '꺼진 칸 밝기', type: 'range', min: 0, max: 0.3, step: 0.01, default: 0.04 },
];

// 한 주기(0..1) 안에서 앞쪽 duty 만큼 켜짐, 양 끝 fw 동안 부드럽게
function windowLevel(c, duty, fw) {
  if (duty >= 0.999) return 1;
  return smoothstep(0, fw, c) * (1 - smoothstep(duty - fw, duty, c));
}

export default {
  id: 'grid',
  name: '격자 창문',
  desc: '면을 칸으로 나눠 창문처럼 불이 하나둘 켜졌다 꺼짐',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    const C = cornersOf(f);
    const q = quadFrame(C);
    const B = f.bounds && Number.isFinite(f.bounds.minX) ? f.bounds : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    const bw = Math.max(1e-6, B.maxX - B.minX), bh = Math.max(1e-6, B.maxY - B.minY);
    // 보통 박스 한 변 길이 ≈ √(무더기 넓이 / 박스 수) / 1.5  → 칸 한 변 = 그 길이 / cells
    const edge = Math.sqrt((bw * ASPECT * bh) / Math.max(1, f.boxCount || 1)) / 1.5;
    const cell = Math.max(1e-4, edge / p.cells);
    const nu = clamp(Math.round(q.eu / cell), 1, 32), nv = clamp(Math.round(q.ev / cell), 1, 32);
    const cw = w / nu, ch = h / nv;
    const g = Math.min(cw, ch) * p.gap;
    const col = scale(pal(f.palette, f.boxIndex || 0), faceShade(f.face, 0.3));
    // 켜지고 꺼지는 데 약 0.6 초 (짧은 주기에서는 켜진 시간의 절반까지만)
    const fw = clamp(0.6 * p.speed, 0.02, Math.max(0.02, p.density / 2));
    const seed = 1000 + (f.i || 0) * 4096;
    const a0 = baseAlpha(ctx);

    ctx.save();
    // 꺼진 칸: 창틀 모양만 은은하게
    if (p.base > 0) {
      ctx.fillStyle = css(col, p.base);
      ctx.beginPath();
      for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) ctx.rect(a * cw + g / 2, b * ch + g / 2, cw - g, ch - g);
      ctx.fill();
    }
    ctx.fillStyle = css(col);
    for (let b = 0; b < nv; b++) {
      for (let a = 0; a < nu; a++) {
        const [ox, oy] = bilinear(C, (a + 0.5) / nu, (b + 0.5) / nv);
        const xb = (ox - B.minX) / bw, yb = (oy - B.minY) / bh;
        // 물결: 아래쪽 칸이 먼저, 왼쪽이 조금 먼저
        const spatial = (1 - yb) * 0.85 + xb * 0.3;
        const r = f.rand(seed + b * 64 + a);
        const lv = windowLevel(fract(t * p.speed - spatial + r * p.scatter), p.density, fw);
        if (lv < 0.003) continue;
        ctx.globalAlpha = a0 * lv;
        ctx.fillRect(a * cw + g / 2, b * ch + g / 2, cw - g, ch - g);
      }
    }
    ctx.restore();
  },
};
