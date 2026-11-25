// 속 빈 상자 착시 — 면이 상자 속으로 뚫린 구멍처럼 보이게, 안쪽 벽·바닥·천장을 원근으로 그린다.
// 소실점이 천천히 흔들려(보는 사람이 움직이는 것처럼) 깊이가 살아나고, 빛 고리가 안쪽으로 흘러가며
// 공 하나가 바닥에 튀며 굴러다닌다. 프로젝션 매핑의 대표적인 "벽이 뚫린" 착시.
import { TAU, clamp, mod, pal, mix, scale, css, faceShade, readParams, hash, WHITE } from './_shared.js';

const PARAMS = [
  { key: 'depth', label: '깊이', type: 'range', min: 0.2, max: 0.85, step: 0.01, default: 0.55 },
  { key: 'sway', label: '시점 흔들림', type: 'range', min: 0, max: 1, step: 0.05, default: 0.45 },
  { key: 'lines', label: '빛 고리 수', type: 'range', min: 0, max: 10, step: 1, default: 4 },
  { key: 'speed', label: '속도', type: 'range', min: 0, max: 2, step: 0.05, default: 0.6 },
  { key: 'ball', label: '튀는 공', type: 'checkbox', default: true },
];

const tri = (x) => 1 - Math.abs(2 * (x - Math.floor(x)) - 1); // 0→1→0 삼각파

export default {
  id: 'hollow',
  name: '속 빈 상자 착시',
  desc: '면이 상자 속으로 뚫린 것처럼 안쪽 벽이 보이고 공이 튐',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    if (!(w > 2 && h > 2)) return;
    const bi = f.boxIndex || 0;
    const K = 1 / (1 - p.depth) - 1;
    const sc = (z) => 1 / (1 + K * z);
    const ph = bi * 1.7;
    const vx = 0.5 + p.sway * 0.22 * Math.sin(t * 0.35 + ph);
    const vy = 0.5 + p.sway * 0.16 * Math.sin(t * 0.27 + 1.3 + ph);
    const P = (u, v, z) => { const s = sc(z); return [(vx + (u - vx) * s) * w, (vy + (v - vy) * s) * h]; };
    const col = pal(f.palette, bi);
    const shade = faceShade(f.face, 0.2);

    const poly = (pts) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    };
    // 벽 하나: 입구 쪽이 밝고 안으로 갈수록 어두워짐
    const wall = (pts, level, a, b) => {
      const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      g.addColorStop(0, css(scale(col, level * shade)));
      g.addColorStop(1, css(scale(col, level * 0.35 * shade)));
      ctx.fillStyle = g;
      poly(pts);
      ctx.fill();
    };

    ctx.save();
    const o = [P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)];
    const k = [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)];
    const mid = (A, B) => [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    wall([o[0], o[1], k[1], k[0]], 0.22, mid(o[0], o[1]), mid(k[0], k[1]));  // 천장
    wall([o[3], o[2], k[2], k[3]], 0.62, mid(o[3], o[2]), mid(k[3], k[2]));  // 바닥 (위에서 빛이 와서 가장 밝음)
    wall([o[0], o[3], k[3], k[0]], 0.38, mid(o[0], o[3]), mid(k[0], k[3]));  // 왼쪽 벽
    wall([o[1], o[2], k[2], k[1]], 0.3, mid(o[1], o[2]), mid(k[1], k[2]));   // 오른쪽 벽
    ctx.fillStyle = css(scale(col, 0.16 * shade));                         // 안쪽 벽
    poly(k);
    ctx.fill();

    const lw = Math.max(1, Math.min(w, h) / 180);
    ctx.lineJoin = 'round';
    // 바닥·천장의 세로줄 (깊이 방향)
    ctx.strokeStyle = css(col, 0.22 * shade);
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const u = i / 4;
      for (const v of [0, 1]) { const A = P(u, v, 0), B = P(u, v, 1); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
      for (const uu of [0, 1]) { const A = P(uu, u, 0), B = P(uu, u, 1); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
    }
    ctx.stroke();

    // 안쪽으로 흘러 들어가는 빛 고리
    const n = Math.round(p.lines);
    for (let i = 0; i < n; i++) {
      const z = mod(i / n + t * p.speed * 0.12, 1);
      const fade = Math.sin(Math.PI * z);
      if (fade < 0.02) continue;
      const A = P(0, 0, z), B = P(1, 1, z);
      ctx.strokeStyle = css(mix(col, WHITE, 0.3), clamp(fade * 0.9) * shade);
      ctx.lineWidth = lw * (2.2 * sc(z) + 0.4);
      ctx.strokeRect(A[0], A[1], B[0] - A[0], B[1] - A[1]);
    }

    // 상자 안쪽 모서리 (구조가 또렷하게)
    ctx.strokeStyle = css(mix(col, WHITE, 0.2), 0.55 * shade);
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { ctx.moveTo(o[i][0], o[i][1]); ctx.lineTo(k[i][0], k[i][1]); }
    poly(k);
    ctx.stroke();

    if (p.ball) {
      const r1 = hash(bi + 3, 1), r2 = hash(bi + 3, 2);
      const sp = Math.max(0.05, p.speed);
      const rad = 0.09;
      const x = rad + (1 - 2 * rad) * tri(t * sp * 0.11 + r1);
      const z = 0.12 + 0.72 * tri(t * sp * 0.08 + r2);
      const bounce = Math.abs(Math.sin(Math.PI * (t * sp * 0.55 + r1)));
      const y = 1 - rad - 0.55 * bounce;
      const s = sc(z);
      const R = rad * Math.min(w, h) * s;
      const [bx, by] = P(x, y, z);
      // 바닥 그림자 (높이 뜰수록 옅고 작게)
      const [sx, sy] = P(x, 1, z);
      ctx.fillStyle = css([0, 0, 0], 0.45 * (1 - 0.6 * bounce));
      ctx.beginPath();
      ctx.ellipse(sx, sy, R * (1.1 - 0.3 * bounce), R * 0.28 * (1.1 - 0.3 * bounce), 0, 0, TAU);
      ctx.fill();
      const bc = pal(f.palette, bi + 1);
      const g = ctx.createRadialGradient(bx - R * 0.35, by - R * 0.4, R * 0.1, bx, by, R);
      g.addColorStop(0, css(mix(bc, WHITE, 0.85), shade));
      g.addColorStop(0.55, css(bc, shade));
      g.addColorStop(1, css(scale(bc, 0.35), shade));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, R, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  },
};
