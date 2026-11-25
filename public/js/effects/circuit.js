// 회로 신호 — 면 위에 기판(PCB) 배선이 깔리고, 빛 신호가 배선을 따라 달려가 끝의 패드를 반짝 켠다.
// 배선은 면 id 로 정해지는 난수 걷기(45° 모따기 꺾임)라 면마다 다르고, 매 프레임 같다.
import { clamp, mod, pal, mix, css, faceShade, readParams, hashStr, seq, hash, baseAlpha, WHITE } from './_shared.js';

const PARAMS = [
  { key: 'grid', label: '배선 촘촘함', type: 'range', min: 4, max: 14, step: 1, default: 8 },
  { key: 'traces', label: '배선 수', type: 'range', min: 2, max: 16, step: 1, default: 9 },
  { key: 'speed', label: '신호 속도', type: 'range', min: 0.1, max: 2, step: 0.05, default: 0.7 },
  { key: 'tail', label: '신호 꼬리', type: 'range', min: 0.05, max: 0.8, step: 0.01, default: 0.3 },
  { key: 'base', label: '배선 밝기', type: 'range', min: 0, max: 0.6, step: 0.01, default: 0.16 },
  { key: 'width', label: '선 굵기', type: 'range', min: 0.5, max: 3, step: 0.1, default: 1.2 },
];

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const cache = new Map(); // 면 id·크기·설정 → 배선 (계산만 캐시, 그림은 매번 같음)

function build(seed, w, h, grid, count) {
  const cell = Math.max(w, h) / grid;
  const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell));
  const sx = w / nx, sy = h / ny;
  const used = new Set();
  const key = (i, j) => i * 997 + j;
  const inside = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny; // 칸 가운데에 마디 → 패드가 테두리에 잘리지 않음
  const rnd = seq(seed);
  const traces = [];
  for (let k = 0; k < count * 3 && traces.length < count; k++) {
    let i = Math.floor(rnd() * nx), j = Math.floor(rnd() * ny);
    if (used.has(key(i, j))) continue;
    let d = Math.floor(rnd() * 4);
    const nodes = [[i, j]];
    used.add(key(i, j));
    const steps = 3 + Math.floor(rnd() * (nx + ny + 2));
    for (let s = 0; s < steps; s++) {
      const r = rnd();
      const tryDirs = r < 0.62 ? [d, (d + 1) % 4, (d + 3) % 4] : r < 0.81 ? [(d + 1) % 4, d, (d + 3) % 4] : [(d + 3) % 4, d, (d + 1) % 4];
      let moved = false;
      for (const nd of tryDirs) {
        const ni = i + DIRS[nd][0], nj = j + DIRS[nd][1];
        if (!inside(ni, nj) || used.has(key(ni, nj))) continue;
        i = ni; j = nj; d = nd; moved = true;
        used.add(key(i, j));
        nodes.push([i, j]);
        break;
      }
      if (!moved) break;
    }
    if (nodes.length < 3) continue;
    // 같은 방향으로 이어지는 마디는 합치고, 꺾이는 곳은 45° 로 모따기
    const turn = [nodes[0]];
    for (let q = 1; q < nodes.length - 1; q++) {
      const a = nodes[q - 1], b = nodes[q], c = nodes[q + 1];
      if ((b[0] - a[0]) !== (c[0] - b[0]) || (b[1] - a[1]) !== (c[1] - b[1])) turn.push(b);
    }
    turn.push(nodes[nodes.length - 1]);
    const P = turn.map(([a, b]) => [(a + 0.5) * sx, (b + 0.5) * sy]);
    const cut = Math.min(sx, sy) * 0.32;
    const pts = [P[0]];
    for (let q = 1; q < P.length - 1; q++) {
      const a = P[q - 1], b = P[q], c = P[q + 1];
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const k1 = Math.min(cut, l1 / 2.2) / Math.max(l1, 1e-9), k2 = Math.min(cut, l2 / 2.2) / Math.max(l2, 1e-9);
      pts.push([b[0] - (b[0] - a[0]) * k1, b[1] - (b[1] - a[1]) * k1]);
      pts.push([b[0] + (c[0] - b[0]) * k2, b[1] + (c[1] - b[1]) * k2]);
    }
    pts.push(P[P.length - 1]);
    const cum = [0];
    for (let q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]));
    traces.push({ pts, cum, len: cum[cum.length - 1], ci: traces.length, rest: 0.25 + rnd() * 1.4, off: rnd() });
  }
  return { traces, cell: Math.min(sx, sy) };
}

function get(f, p) {
  const sid = (f.surface && f.surface.id) || f.i || 0;
  const k = `${sid}|${f.w}|${f.h}|${p.grid}|${p.traces}`;
  let v = cache.get(k);
  if (!v) {
    v = build(hashStr(sid), f.w, f.h, Math.round(p.grid), Math.round(p.traces));
    if (cache.size > 96) cache.clear();
    cache.set(k, v);
  }
  return v;
}

// 경로에서 길이 a..b 구간을 그리는 경로로
function subPath(ctx, tr, a, b) {
  const { pts, cum } = tr;
  let started = false;
  for (let q = 1; q < pts.length; q++) {
    const s0 = cum[q - 1], s1 = cum[q];
    if (s1 < a) continue;
    if (s0 > b) break;
    const seg = Math.max(1e-9, s1 - s0);
    const u0 = clamp((a - s0) / seg), u1 = clamp((b - s0) / seg);
    const p0 = pts[q - 1], p1 = pts[q];
    if (!started) { ctx.moveTo(p0[0] + (p1[0] - p0[0]) * u0, p0[1] + (p1[1] - p0[1]) * u0); started = true; }
    ctx.lineTo(p0[0] + (p1[0] - p0[0]) * u1, p0[1] + (p1[1] - p0[1]) * u1);
  }
  return started;
}
function pointAt(tr, s) {
  const { pts, cum } = tr;
  for (let q = 1; q < pts.length; q++) {
    if (cum[q] >= s) {
      const u = clamp((s - cum[q - 1]) / Math.max(1e-9, cum[q] - cum[q - 1]));
      return [pts[q - 1][0] + (pts[q][0] - pts[q - 1][0]) * u, pts[q - 1][1] + (pts[q][1] - pts[q - 1][1]) * u];
    }
  }
  return pts[pts.length - 1];
}

export default {
  id: 'circuit',
  name: '회로 신호',
  desc: '기판 배선이 깔리고 빛 신호가 배선을 따라 달려가 끝을 반짝 켬',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    if (!(w > 2 && h > 2)) return;
    const { traces, cell } = get(f, p);
    if (!traces.length) return;
    const shade = faceShade(f.face, 0.3);
    const lw = Math.max(1, cell * 0.07 * p.width);
    const pad = lw * 1.9;
    const v = p.speed * cell * 3;
    const tailPx = p.tail * Math.max(w, h) * 0.5;
    const seed = hashStr((f.surface && f.surface.id) || f.i || 0);

    const a0 = baseAlpha(ctx); // 장면 전환 페이드를 존중
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const tr of traces) {
      const col = pal(f.palette, tr.ci + (f.boxIndex || 0));
      const cyc = (tr.len + tailPx) / v + tr.rest;
      const time = mod(t + tr.off * cyc + hash(seed, tr.ci) * 0.5, cyc);
      const d = time * v;                       // 신호 머리 위치 (px)
      const arrived = d > tr.len ? (d - tr.len) / v : -1;      // 끝에 닿은 뒤 지난 초
      const flash = arrived >= 0 ? Math.exp(-arrived * 2.2) : 0;
      const leave = d < cell ? 1 - d / cell : 0;              // 출발할 때 시작 패드가 살짝 켜짐

      // 늘 깔린 희미한 배선
      if (p.base > 0.004) {
        ctx.strokeStyle = css(col, p.base * shade);
        ctx.lineWidth = lw;
        ctx.beginPath();
        subPath(ctx, tr, 0, tr.len);
        ctx.stroke();
      }
      // 양 끝 패드 (속이 빈 고리, 신호가 닿으면 꽉 찬 빛)
      const [ax, ay] = tr.pts[0], [bx, by] = tr.pts[tr.pts.length - 1];
      ctx.lineWidth = Math.max(1, lw * 0.8);
      ctx.strokeStyle = css(col, clamp(p.base * 1.6 + leave * 0.6) * shade);
      ctx.beginPath(); ctx.arc(ax, ay, pad, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = css(mix(col, WHITE, flash * 0.6), clamp(p.base * 1.6 + flash) * shade);
      ctx.beginPath(); ctx.arc(bx, by, pad, 0, Math.PI * 2); ctx.stroke();
      if (flash > 0.01) {
        ctx.fillStyle = css(mix(col, WHITE, 0.5 * flash), flash * shade);
        ctx.beginPath(); ctx.arc(bx, by, pad * (1 + 0.6 * flash), 0, Math.PI * 2); ctx.fill();
      }

      // 달리는 신호
      const a = Math.max(0, d - tailPx), b = Math.min(tr.len, d);
      if (b - a > 0.5) {
        const [tx, ty] = pointAt(tr, a), [hx, hy] = pointAt(tr, b);
        const g = (Math.abs(hx - tx) + Math.abs(hy - ty)) > 0.5 ? ctx.createLinearGradient(tx, ty, hx, hy) : null;
        if (g) {
          g.addColorStop(0, css(col, 0));
          g.addColorStop(0.75, css(col, 0.85 * shade));
          g.addColorStop(1, css(mix(col, WHITE, 0.55), shade));
        }
        ctx.strokeStyle = g || css(col, shade);
        ctx.globalAlpha = a0 * 0.28;
        ctx.lineWidth = lw * 3.6;
        ctx.beginPath(); subPath(ctx, tr, a, b); ctx.stroke();
        ctx.globalAlpha = a0;
        ctx.lineWidth = lw * 1.25;
        ctx.beginPath(); subPath(ctx, tr, a, b); ctx.stroke();
        if (d <= tr.len) {
          ctx.fillStyle = css(mix(col, WHITE, 0.7), shade);
          ctx.beginPath(); ctx.arc(hx, hy, lw * 1.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  },
};
