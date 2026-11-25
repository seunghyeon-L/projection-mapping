// 차오르기 (전체) — 빛의 수면이 무더기 아래에서부터 천천히 차올랐다가 잠시 머물고 빠져나간다.
// 수면은 느린 두 사인의 합으로 잔잔히 일렁이고, 수면선은 번지는 빛으로 또렷하게 빛난다.
import { TAU, lerp, fract, easeSine, pal, mix, scale, css, WHITE, boundsPx, shadeGlobal, readParams } from './_shared.js';

const PARAMS = [
  { key: 'cycles', label: '장면 안 반복', type: 'range', min: 1, max: 4, step: 1, default: 1 },
  { key: 'height', label: '최고 높이', type: 'range', min: 0.2, max: 1, step: 0.05, default: 1 },
  { key: 'hold', label: '가득 찬 채 머묾', type: 'range', min: 0, max: 0.6, step: 0.05, default: 0.2 },
  { key: 'wave', label: '물결 크기', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
  { key: 'glow', label: '수면 빛', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
  { key: 'depth', label: '면 입체감', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
];

const EMPTY = 0.08; // 한 반복 끝의 빈 시간 비율
const N = 56;       // 수면 꼭짓점 수

export default {
  id: 'fill',
  name: '차오르기',
  desc: '빛이 물처럼 아래에서부터 일렁이며 차올랐다가 빠져나감',
  mode: 'global',
  // 장면이 길이에서 끝나 물러날 때 렌더러가 끝 모습(빠져나간 뒤)에서 멈춰 둔다 — 페이드 중 다시 차오르지 않게
  holdEnd: true,
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    const B = boundsPx(f);
    const L = Math.max(0.5, (f.dur || 10) / Math.round(p.cycles));
    const tau = fract(t / L);
    const rise = Math.max(0.05, (1 - p.hold - EMPTY) / 2);
    let lev;
    if (tau < rise) lev = easeSine(tau / rise);
    else if (tau < rise + p.hold) lev = 1;
    else if (tau < 2 * rise + p.hold) lev = 1 - easeSine((tau - rise - p.hold) / rise);
    else lev = 0;
    if (lev <= 0.0005) return;

    const A = p.wave * 0.022 * h;           // 물결 높이(px)
    const pad = 2 * A + 3;                  // 시작·끝에서 수면이 완전히 숨도록
    const yB = B.y1 + pad;
    const yT = B.y1 - p.height * B.h - (p.height >= 0.999 ? pad : 0);
    const Y = lerp(yB, yT, lev);
    const l1 = Math.max(40, B.w * 0.62), l2 = Math.max(25, B.w * 0.27);
    const xa = B.x0 - 6, xb = B.x1 + 6;
    const surf = (x, ph, yy) =>
      yy + A * (0.62 * Math.sin((TAU * x) / l1 + 0.85 * t + ph) + 0.38 * Math.sin((TAU * x) / l2 - 0.55 * t + 1.7 + ph * 1.3));
    const curve = (ph, yy, close) => {
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const x = lerp(xa, xb, i / N);
        const y = surf(x, ph, yy);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      if (close) {
        const bottom = Math.max(h, B.y1) + 2;
        ctx.lineTo(xb, bottom);
        ctx.lineTo(xa, bottom);
        ctx.closePath();
      }
    };
    const c0 = pal(f.palette, 0), c1 = pal(f.palette, 1);

    ctx.save();
    // 몸통: 수면 가까이가 가장 밝고 깊을수록 은은하게
    curve(0, Y, true);
    const top = Y - A;
    const g = ctx.createLinearGradient(0, top, 0, Math.max(top + 1, B.y1));
    g.addColorStop(0, css(mix(c0, WHITE, 0.2 * p.glow)));
    g.addColorStop(0.18, css(scale(c0, 0.92)));
    g.addColorStop(1, css(scale(mix(c0, c1, 0.5), 0.55)));
    ctx.fillStyle = g;
    ctx.fill();
    // 수면의 빛줄기: 좁은 번짐 + 또렷한 한 줄 (더해지는 빛)
    if (p.glow > 0) {
      const hot = mix(c0, WHITE, 0.6);
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = 'lighter';
      curve(0, Y, false);
      for (const [wk, ak] of [[0.008, 0.16], [0.0028, 0.8]]) {
        ctx.strokeStyle = css(hot, ak * p.glow);
        ctx.lineWidth = Math.max(1, wk * h);
        ctx.stroke();
      }
    }
    ctx.restore();

    shadeGlobal(f, p.depth);
  },
};
