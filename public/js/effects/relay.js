// 신호 주고받기 (전체) — 면들이 서로 빛 신호를 주고받는다.
// 보내는 면이 먼저 차오르듯 밝아지고, 빛 덩어리가 받는 면으로 날아가 닿는 순간 그 면이 번쩍 켜지며
// 고리가 퍼져 옆 면까지 번진다. 받은 면은 잠시 잔광이 남았다가 다음 면에게 다시 보낸다.
import { TAU, clamp, smoothstep, smoother, pal, mix, css, readParams, WHITE } from './_shared.js';
import { facesPx, polyPath, hopOrder, nodeAt } from './_faces.js';

const PARAMS = [
  { key: 'hop', label: '한 번 주고받는 시간(초)', type: 'range', min: 0.4, max: 3, step: 0.05, default: 1.1 },
  { key: 'target', label: '보내는 상대', type: 'select', default: 'near', options: [
    { value: 'near', label: '주로 가까운 면' },
    { value: 'any', label: '아무 면에게나' },
  ] },
  { key: 'glow', label: '받은 뒤 잔광', type: 'range', min: 0, max: 1, step: 0.05, default: 0.55 },
  { key: 'base', label: '기본 밝기', type: 'range', min: 0, max: 0.3, step: 0.01, default: 0.05 },
  { key: 'ring', label: '퍼지는 고리', type: 'checkbox', default: true },
];

const SEND = 0.18, ARRIVE = 0.68; // 한 번 주고받기 안에서: 떠나는 때, 닿는 때 (0..1)

export default {
  id: 'relay',
  name: '신호 주고받기',
  desc: '면들이 서로 빛 신호를 주고받으며 받은 면이 번쩍 켜짐',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, t } = f;
    const F = facesPx(f);
    if (!F.length) return;
    const seq = hopOrder(F, p.target === 'near');
    const hop = p.hop;
    const k = Math.floor(t / hop);
    const u = t / hop - k;
    const rs = F.map((x) => x.r).sort((a, b) => a - b);
    const rMin = rs[Math.floor(rs.length / 2)]; // 가운데 크기 면 기준 (납작한 윗면 하나 때문에 다 작아지지 않게)
    const decay = 0.25 + p.glow * 1.6;  // 잔광이 사라지는 시간(초)

    // 면마다 밝기·색: 기본 + 최근에 받은 신호의 잔광 + 지금 보내려고 차오르는 빛
    const lvl = F.map(() => p.base);
    const col = F.map(() => pal(f.palette, 0));
    const rings = [];
    if (seq) {
      for (let j = 5; j >= 0; j--) {
        const kk = k - j;
        const to = nodeAt(seq, kk + 1);
        const ta = (kk + ARRIVE) * hop;
        if (t < ta) continue;
        const e = Math.exp(-(t - ta) / decay);
        if (e * 1.0 > lvl[to]) { lvl[to] = Math.max(lvl[to], e); col[to] = pal(f.palette, kk + 1); }
        if (p.ring && t - ta < 1.6) rings.push({ c: F[to].c, a: t - ta, col: pal(f.palette, kk + 1) });
      }
      const from = nodeAt(seq, k);
      const charge = smoother(u / SEND) * (1 - smoothstep(SEND, SEND + 0.12, u));
      lvl[from] = Math.max(lvl[from], 0.35 + 0.65 * charge);
    } else {
      lvl[0] = 0.4 + 0.4 * Math.sin(t * 2) ** 2; // 면이 하나뿐이면 혼자 숨쉬기
    }

    ctx.save();
    ctx.lineJoin = 'round';
    const lw = Math.max(1, rMin * 0.04);
    for (let i = 0; i < F.length; i++) {
      polyPath(ctx, F[i].P);
      ctx.fillStyle = css(col[i], clamp(lvl[i]));
      ctx.fill();
      ctx.strokeStyle = css(mix(col[i], WHITE, 0.3), clamp(0.25 + 0.75 * lvl[i]));
      ctx.lineWidth = lw * 2;
      ctx.stroke();
    }

    // 닿은 자리에서 퍼지는 고리 (옆 면까지 번짐)
    for (const R of rings) {
      const rad = rMin * 0.4 + R.a * rMin * 3.2;
      const a = clamp(1 - R.a / 1.6) ** 1.5;
      if (a < 0.02) continue;
      ctx.strokeStyle = css(mix(R.col, WHITE, 0.4), a);
      ctx.lineWidth = lw * (1 + 4 * a);
      ctx.beginPath();
      ctx.arc(R.c[0], R.c[1], rad, 0, TAU);
      ctx.stroke();
    }

    // 날아가는 빛 덩어리 (면 위를 지날 때만 보임 — 면 사이 틈에서는 잠깐 사라졌다 나타남)
    if (seq && u > SEND && u < ARRIVE + 0.02) {
      const A = F[nodeAt(seq, k)].c, B = F[nodeAt(seq, k + 1)].c;
      const e = smoother((u - SEND) / (ARRIVE - SEND));
      const e0 = smoother(Math.max(0, (u - SEND) / (ARRIVE - SEND) - 0.22));
      const hx = A[0] + (B[0] - A[0]) * e, hy = A[1] + (B[1] - A[1]) * e;
      const tx = A[0] + (B[0] - A[0]) * e0, ty = A[1] + (B[1] - A[1]) * e0;
      const c = pal(f.palette, k + 1);
      if (Math.hypot(hx - tx, hy - ty) > 1) {
        const g = ctx.createLinearGradient(tx, ty, hx, hy);
        g.addColorStop(0, css(c, 0));
        g.addColorStop(1, css(mix(c, WHITE, 0.5), 1));
        ctx.strokeStyle = g;
        ctx.lineCap = 'round';
        ctx.lineWidth = rMin * 0.22;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
      }
      const hr = rMin * 0.45;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
      hg.addColorStop(0, css(WHITE, 1));
      hg.addColorStop(0.3, css(c, 0.9));
      hg.addColorStop(1, css(c, 0));
      ctx.fillStyle = hg;
      ctx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
    }
    ctx.restore();
  },
};
