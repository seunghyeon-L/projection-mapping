// 리사주 곡선 — 오실로스코프처럼 빛나는 선이 면 위에 리사주 도형을 그리며 모양이 천천히 꼬였다 풀린다.
// 희미한 전체 곡선 위로 밝은 머리가 꼬리를 끌며 곡선을 따라 달린다.
import { TAU, clamp, pal, mix, css, faceShade, readParams, baseAlpha, WHITE } from './_shared.js';

const PARAMS = [
  { key: 'ratio', label: '모양', type: 'select', default: '3:2', options: [
    { value: '1:2', label: '8자' },
    { value: '3:2', label: '매듭' },
    { value: '3:4', label: '그물' },
    { value: '5:4', label: '촘촘한 그물' },
  ] },
  { key: 'speed', label: '꼬이는 속도', type: 'range', min: 0, max: 1, step: 0.02, default: 0.2 },
  { key: 'run', label: '빛 머리 속도', type: 'range', min: 0, max: 2, step: 0.05, default: 0.5 },
  { key: 'size', label: '크기', type: 'range', min: 0.4, max: 1, step: 0.01, default: 0.82 },
  { key: 'width', label: '선 굵기', type: 'range', min: 0.5, max: 4, step: 0.1, default: 1.4 },
];

const N = 320;      // 곡선 표본 수
const TAIL = 90;    // 머리 꼬리 표본 수

export default {
  id: 'lissajous',
  name: '리사주 곡선',
  desc: '오실로스코프처럼 빛나는 선이 꼬였다 풀리는 도형을 그림',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    if (!(w > 2 && h > 2)) return;
    const [a, b] = String(p.ratio).split(':').map(Number);
    const bi = f.boxIndex || 0;
    const delta = t * p.speed * 0.6 + bi * 0.9;       // 위상 차이 → 모양이 천천히 바뀜
    const rx = (w / 2) * p.size, ry = (h / 2) * p.size;
    const cx = w / 2, cy = h / 2;
    const at = (s) => [cx + rx * Math.sin(a * s + delta), cy + ry * Math.sin(b * s)];
    const col = pal(f.palette, bi);
    const shade = faceShade(f.face, 0.25);
    const lw = Math.max(1, Math.min(w, h) / 160) * p.width;
    const a0 = baseAlpha(ctx);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 전체 곡선 (희미한 자국)
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const [x, y] = at((i / N) * TAU);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = css(col, 0.16 * shade);
    ctx.lineWidth = lw * 3;
    ctx.stroke();
    ctx.strokeStyle = css(col, 0.4 * shade);
    ctx.lineWidth = lw * 0.7;
    ctx.stroke();

    // 달리는 빛 머리: 꼬리를 몇 토막으로 나눠 뒤로 갈수록 옅고 가늘게
    const head = t * p.run * 1.3 + bi * 2.1;
    const seg = 6;
    ctx.lineCap = 'butt'; // 토막 이음매에 둥근 끝이 겹쳐 생기는 혹 방지
    for (let k = 0; k < seg; k++) {
      const f0 = k / seg, f1 = (k + 1) / seg;
      const fade = 1 - f0;
      ctx.beginPath();
      const i0 = Math.floor(f0 * TAIL), i1 = Math.ceil(f1 * TAIL);
      for (let i = i0; i <= i1; i++) {
        const [x, y] = at(head - (i / TAIL) * 1.6);
        if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = css(mix(col, WHITE, 0.5 * fade), clamp(fade * fade) * shade);
      ctx.globalAlpha = a0 * 0.3;
      ctx.lineWidth = lw * (2 + 4 * fade);
      ctx.stroke();
      ctx.globalAlpha = a0;
      ctx.lineWidth = lw * (0.6 + 1.4 * fade);
      ctx.stroke();
    }
    const [hx, hy] = at(head);
    ctx.fillStyle = css(mix(col, WHITE, 0.8), shade);
    ctx.beginPath();
    ctx.arc(hx, hy, lw * 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  },
};
