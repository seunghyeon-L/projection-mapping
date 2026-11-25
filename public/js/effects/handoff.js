// 빛 넘겨주기 (전체) — 빛 한 덩어리가 면에서 면으로 건너간다.
// 한 면에 머물며 숨 쉬다가, 다음 면 쪽 가장자리로 쓸려 나가고 받는 면은 마주 보는 가장자리부터 차오른다.
// 그래서 빛이 틈을 건너 실제로 옮겨 가는 것처럼 보인다. 떠난 면에는 잠시 잔광이 남는다.
import { clamp, smoother, pal, mix, css, readParams, WHITE } from './_shared.js';
import { facesPx, polyPath, hopOrder, nodeAt } from './_faces.js';

const PARAMS = [
  { key: 'hop', label: '한 번 넘기는 시간(초)', type: 'range', min: 0.8, max: 5, step: 0.1, default: 2 },
  { key: 'soft', label: '경계 부드러움', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
  { key: 'trail', label: '떠난 자리 잔광', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
  { key: 'base', label: '기본 밝기', type: 'range', min: 0, max: 0.3, step: 0.01, default: 0.04 },
];

const HOLD = 0.35, MOVE = 0.45; // 한 번 넘기기 안에서: 머무는 몫, 건너가는 몫

// 면 꼭짓점을 방향 d 로 투영한 범위
function span(F, O, d) {
  let a = Infinity, b = -Infinity;
  for (const [x, y] of F.P) {
    const s = (x - O[0]) * d[0] + (y - O[1]) * d[1];
    if (s < a) a = s;
    if (s > b) b = s;
  }
  return [a, b];
}

export default {
  id: 'handoff',
  name: '빛 넘겨주기',
  desc: '빛 덩어리가 면에서 면으로 건너가며 넘겨짐',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, t } = f;
    const F = facesPx(f);
    if (!F.length) return;
    const seq = hopOrder(F, true);
    const k = Math.floor(t / p.hop);
    const u = t / p.hop - k;
    const rs = F.map((x) => x.r).sort((a, b) => a - b);
    const rMin = rs[Math.floor(rs.length / 2)]; // 가운데 크기 면 기준 (납작한 윗면 하나 때문에 다 작아지지 않게)
    const lw = Math.max(1, rMin * 0.04);

    // 바탕 + 떠난 면의 잔광
    const lvl = F.map(() => p.base);
    const col = F.map(() => pal(f.palette, 0));
    if (seq && p.trail > 0) {
      for (let j = 1; j <= 4; j++) {
        const kk = k - j + 1;
        const from = nodeAt(seq, kk);
        const left = (kk + HOLD + MOVE * 0.6) * p.hop;
        if (t < left) continue;
        const e = p.trail * Math.exp(-(t - left) / 1.2);
        if (e > lvl[from]) { lvl[from] = e; col[from] = pal(f.palette, kk); }
      }
    }
    ctx.save();
    ctx.lineJoin = 'round';
    for (let i = 0; i < F.length; i++) {
      polyPath(ctx, F[i].P);
      ctx.fillStyle = css(col[i], clamp(lvl[i]));
      ctx.fill();
      ctx.strokeStyle = css(col[i], clamp(0.2 + lvl[i]));
      ctx.lineWidth = lw * 1.5;
      ctx.stroke();
    }

    // 건너가는 동안 색도 다음 색으로 (머무는 동안은 그대로 — 다음 바퀴와 이어짐)
    const eC = u < HOLD ? 0 : smoother((u - HOLD) / MOVE);
    const c = mix(mix(pal(f.palette, k), pal(f.palette, k + 1), eC), WHITE, 0.08);
    if (!seq) {
      polyPath(ctx, F[0].P);
      ctx.fillStyle = css(c, 0.75 + 0.25 * Math.sin(t * 2));
      ctx.fill();
      ctx.restore();
      return;
    }
    const A = F[nodeAt(seq, k)], B = F[nodeAt(seq, k + 1)];
    const breathe = 0.88 + 0.12 * Math.sin(t * 3.1);
    if (u < HOLD) {
      polyPath(ctx, A.P);
      ctx.fillStyle = css(c, breathe);
      ctx.fill();
    } else {
      const e = clamp((u - HOLD) / MOVE);
      let d = [B.c[0] - A.c[0], B.c[1] - A.c[1]];
      const L = Math.hypot(d[0], d[1]);
      d = L > 1e-6 ? [d[0] / L, d[1] / L] : [1, 0];
      const O = A.c;
      const sa = span(A, O, d), sb = span(B, O, d);
      const sw = Math.max(2, p.soft * rMin * 1.2);
      const e1 = smoother(e / 0.6), e2 = smoother((e - 0.4) / 0.6);
      // 보내는 면: 뒤쪽부터 비워져 앞(받는 면 쪽)으로 쓸려 나감
      const wipe = (F2, cut, keepAfter, a) => {
        if (a < 0.003) return;
        const x0 = O[0] + d[0] * (cut - sw / 2), y0 = O[1] + d[1] * (cut - sw / 2);
        const x1 = O[0] + d[0] * (cut + sw / 2), y1 = O[1] + d[1] * (cut + sw / 2);
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, css(c, keepAfter ? 0 : a));
        g.addColorStop(1, css(c, keepAfter ? a : 0));
        polyPath(ctx, F2.P);
        ctx.fillStyle = g;
        ctx.fill();
      };
      if (e1 < 1) wipe(A, sa[0] - sw / 2 + (sa[1] - sa[0] + sw) * e1, true, breathe);
      if (e2 > 0) wipe(B, sb[0] - sw / 2 + (sb[1] - sb[0] + sw) * e2, false, breathe);
    }
    ctx.restore();
  },
};
