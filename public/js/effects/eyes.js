// 서로 바라보기 (전체) — 면마다 커다란 눈이 하나씩 생긴다. 한 면이 "말을 하면"(배경이 웅웅 울리며 빛남)
// 다른 면들의 눈동자가 일제히 그쪽으로 돌아가고, 말하는 면은 방금 말한 면을 바라본다.
// 가끔 저마다 눈을 깜빡이고, 이따금 다 같이 깜빡인다. 눈은 면의 기울기를 따라 그려져 면에 붙어 보인다.
import { TAU, clamp, lerp, smoother, pal, mix, css, readParams, hash, BLACK, WHITE } from './_shared.js';
import { facesPx, polyPath, hopOrder, nodeAt } from './_faces.js';

const PARAMS = [
  { key: 'hop', label: '말하는 면이 바뀌는 시간(초)', type: 'range', min: 1, max: 6, step: 0.1, default: 2.4 },
  { key: 'size', label: '눈 크기', type: 'range', min: 0.4, max: 1, step: 0.01, default: 0.8 },
  { key: 'look', label: '바라보는 것', type: 'select', default: 'speaker', options: [
    { value: 'speaker', label: '말하는 면' },
    { value: 'wander', label: '떠다니는 빛' },
  ] },
  { key: 'blink', label: '눈 깜빡임', type: 'checkbox', default: true },
];

export default {
  id: 'eyes',
  name: '서로 바라보기',
  desc: '면마다 눈이 생겨 말하는 면을 다 같이 쳐다봄',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, t } = f;
    const F = facesPx(f);
    if (!F.length) return;
    const seq = hopOrder(F, false);
    const k = Math.floor(t / p.hop);
    const u = t / p.hop - k;
    const spk = (j) => (seq ? nodeAt(seq, j) : 0);
    const cur = spk(k);
    const wander = p.look === 'wander';

    // 떠다니는 빛 (바라볼 대상) — 무더기 전체를 천천히 돌아다님
    let wx = 0, wy = 0;
    if (wander) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const Fc of F) for (const [x, y] of Fc.P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      wx = (x0 + x1) / 2 + ((x1 - x0) / 2) * 0.9 * Math.sin(t * 0.43);
      wy = (y0 + y1) / 2 + ((y1 - y0) / 2) * 0.9 * Math.sin(t * 0.61 + 1.1);
    }
    // 면 i 가 j 번째 차례에 바라보는 곳: 말하는 면은 직전에 말한 면을, 나머지는 말하는 면을
    const tgtAt = (i, j) => {
      const s = spk(j);
      return (i === s ? F[spk(j - 1)] : F[s]).c;
    };
    const ease = smoother(u / 0.16);
    const sync = p.blink ? (t / (p.hop * 7)) % 1 : 1;   // 일곱 번에 한 번 다 같이 깜빡

    ctx.save();
    for (let i = 0; i < F.length; i++) {
      const Fc = F[i];
      const speaking = !wander && seq && i === cur;
      // 배경: 말하는 면은 말소리처럼 웅웅 울리며 빛남
      const talk = speaking ? (0.5 + 0.5 * Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 3.7)) * smoother(u / 0.1) * (1 - smoother((u - 0.85) / 0.15)) : 0;
      polyPath(ctx, Fc.P);
      ctx.fillStyle = css(pal(f.palette, k), 0.05 + 0.4 * talk);
      ctx.fill();

      // 눈은 면의 축(au, av)을 따라 — 면에 그린 것처럼 기울어짐
      const [a0, a1] = Fc.au, [b0, b1] = Fc.av;
      const eu = Math.hypot(a0, a1), ev = Math.hypot(b0, b1);
      const det = a0 * b1 - b0 * a1;
      if (!(eu > 1 && ev > 1) || !(Math.abs(det) > 1e-6)) continue;
      const R = Math.min(Fc.r * 0.95, 0.42 * Math.min(eu, ev)) * p.size;
      const ru = R / eu, rv = R / ev;

      // 바라보는 방향 → 면 안 좌표
      let T;
      if (wander) T = [wx, wy];
      else if (seq) { const A = tgtAt(i, k - 1), B = tgtAt(i, k); T = [lerp(A[0], B[0], ease), lerp(A[1], B[1], ease)]; }
      else T = [Fc.c[0] + Math.sin(t) * 100, Fc.c[1]];
      const dx = T[0] - Fc.c[0], dy = T[1] - Fc.c[1];
      const lu = (b1 * dx - b0 * dy) / det, lv = (-a1 * dx + a0 * dy) / det;
      const pu = lu * eu, pv = lv * ev, Lp = Math.hypot(pu, pv);
      const m = R * 0.42 * clamp(Math.hypot(dx, dy) / (R * 1.5));
      const ix = Lp > 1e-6 ? ((pu / Lp) * m) / eu : 0, iy = Lp > 1e-6 ? ((pv / Lp) * m) / ev : 0;

      // 깜빡임
      let open = 1;
      if (p.blink) {
        const b = (t / (3.2 + 3 * hash(i, 11)) + hash(i, 12)) % 1;
        if (b < 0.045) open = Math.min(open, 1 - Math.sin((Math.PI * b) / 0.045));
        if (sync < 0.02) open = Math.min(open, 1 - Math.sin((Math.PI * sync) / 0.02));
      }
      open = Math.max(0.06, open);

      let iris = pal(f.palette, i + 1);
      if (iris[0] > 200 && iris[1] > 200 && iris[2] > 200) iris = [70, 150, 255]; // 흰 눈동자는 안 보이므로
      const dil = speaking ? 0.8 : 1;   // 말하는 면은 눈동자가 조금 작아짐(집중)
      ctx.save();
      ctx.transform(a0, a1, b0, b1, Fc.c[0], Fc.c[1]);
      ctx.beginPath();
      ctx.ellipse(0, 0, ru, rv * open, 0, 0, TAU);
      ctx.fillStyle = css(WHITE, speaking ? 1 : 0.9);
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = css(iris);
      ctx.beginPath(); ctx.ellipse(ix, iy, ru * 0.5, rv * 0.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = css(mix(iris, BLACK, 0.92));
      ctx.beginPath(); ctx.ellipse(ix, iy, ru * 0.24 * dil, rv * 0.24 * dil, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = css(WHITE, 0.9);
      ctx.beginPath(); ctx.ellipse(ix - ru * 0.13, iy - rv * 0.15, ru * 0.08, rv * 0.08, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (wander) {
      const r = Math.min(...F.map((x) => x.r)) * 0.35;
      const g = ctx.createRadialGradient(wx, wy, 0, wx, wy, r);
      g.addColorStop(0, css(WHITE, 1));
      g.addColorStop(0.35, css(pal(f.palette, 0), 0.8));
      g.addColorStop(1, css(pal(f.palette, 0), 0));
      ctx.fillStyle = g;
      ctx.fillRect(wx - r, wy - r, r * 2, r * 2);
    }
    ctx.restore();
  },
};
