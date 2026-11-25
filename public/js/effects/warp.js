// 워프 별 (전체) — 우주선이 광속으로 달리는 것처럼, 한 점에서 별빛 줄기가 사방으로 뻗어 나온다.
// 박스 무더기 전체가 하나의 창문이 되어 별이 면과 면을 넘어 이어진다.
// 별마다 방향·속도·출발이 해시로 정해져 있고 위치는 시각 t 로만 계산(상태 없음).
import { TAU, clamp, mod, pal, palLen, mix, css, boundsPx, shadeGlobal, readParams, hash, WHITE } from './_shared.js';

const PARAMS = [
  { key: 'count', label: '별 수', type: 'range', min: 40, max: 200, step: 10, default: 130 },
  { key: 'speed', label: '속도', type: 'range', min: 0, max: 2, step: 0.05, default: 0.6 },
  { key: 'streak', label: '빛줄기 길이', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
  { key: 'cx', label: '중심 가로 위치', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5 },
  { key: 'cy', label: '중심 세로 위치', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5 },
];

const LEVELS = 3; // 밝기 단계 (같은 단계·같은 색은 한 번에 그림)

export default {
  id: 'warp',
  name: '워프 별',
  desc: '한 점에서 별빛 줄기가 사방으로 뻗는 광속 비행 (박스 전체에 이어짐)',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx } = f;
    const B = boundsPx(f);
    const ox = B.x0 + p.cx * B.w, oy = B.y0 + p.cy * B.h;
    let R = 2;
    for (const [x, y] of [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]]) R = Math.max(R, Math.hypot(x - ox, y - oy));
    const n = Math.round(p.count);
    const nc = Math.min(4, palLen(f.palette));
    const buckets = Array.from({ length: nc * LEVELS }, () => []);

    for (let i = 0; i < n; i++) {
      const ang = hash(i, 1) * TAU;
      const sp = 0.5 + hash(i, 2);
      const r0 = R * (0.03 + 0.13 * hash(i, 4));
      // d: 1(멀리, 중심 근처) → 0(코앞, 화면 밖). 1/d 로 펼쳐 가까울수록 빨라짐
      const d = 1 - mod(t0(f.t, p.speed) * sp + hash(i, 3), 1) * 0.985;
      const r = r0 / d;
      if (r > R * 1.05 + 4) continue;
      const rt = r0 / Math.min(1, d + 0.02 + p.streak * 0.25);
      const bright = clamp((1 - d) * 1.6) * clamp((1 - d) * 12);
      if (bright < 0.03) continue;
      const lv = Math.min(LEVELS - 1, Math.floor(bright * LEVELS));
      const cs = Math.cos(ang), sn = Math.sin(ang);
      buckets[(i % nc) * LEVELS + lv].push([ox + cs * rt, oy + sn * rt, ox + cs * r, oy + sn * r]);
    }

    ctx.save();
    // 가운데의 은은한 빛 (별이 쏟아져 나오는 곳)
    const glow = ctx.createRadialGradient(ox, oy, 0, ox, oy, R * 0.35);
    glow.addColorStop(0, css(pal(f.palette, 0), 0.32));
    glow.addColorStop(1, css(pal(f.palette, 0), 0));
    ctx.fillStyle = glow;
    ctx.fillRect(ox - R * 0.35, oy - R * 0.35, R * 0.7, R * 0.7);
    ctx.lineCap = 'round';
    const lw = Math.max(1, Math.min(B.w, B.h) / 480);
    for (let c = 0; c < nc; c++) {
      const col = pal(f.palette, c);
      for (let lv = 0; lv < LEVELS; lv++) {
        const list = buckets[c * LEVELS + lv];
        if (!list.length) continue;
        const k = (lv + 1) / LEVELS;
        ctx.strokeStyle = css(mix(col, WHITE, 0.45 * k), 0.35 + 0.65 * k);
        ctx.lineWidth = lw * (0.7 + 1.6 * k);
        ctx.beginPath();
        for (const [x0, y0, x1, y1] of list) {
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1 + (x1 === x0 && y1 === y0 ? 0.5 : 0), y1);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    shadeGlobal(f, 0.25);
  },
};

// 속도 0 이어도 멈춘 별이 보이도록 아주 느리게
function t0(t, speed) { return t * Math.max(0.01, speed) * 0.22; }
