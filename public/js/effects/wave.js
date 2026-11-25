// 물결 (전체) — 한 점에서 느린 동심원 물결이 퍼져 나간다. 물결마다 팔레트 색을 싣고 간다.
// 색 멈춤을 물결 위상에 붙여 두어(물결과 함께 이동) 표본이 흔들려 생기는 반짝임이 없다.
import { TAU, clamp, lerp, smoothstep, palSample, scale, css, boundsPx, shadeGlobal, readParams } from './_shared.js';

const PARAMS = [
  { key: 'cx', label: '중심 가로 위치', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5 },
  { key: 'cy', label: '중심 세로 위치', type: 'range', min: 0, max: 1, step: 0.01, default: 0.7 },
  { key: 'spacing', label: '물결 간격', type: 'range', min: 0.03, max: 0.4, step: 0.01, default: 0.12 },
  { key: 'speed', label: '속도', type: 'range', min: 0, max: 1, step: 0.01, default: 0.22 },
  { key: 'sharp', label: '선명함', type: 'range', min: 1, max: 8, step: 0.5, default: 2.5 },
  { key: 'decay', label: '멀수록 흐려짐', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
];

export default {
  id: 'wave',
  name: '물결',
  desc: '한 점에서 동심원 물결이 천천히 퍼져 나감',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx } = f;
    const B = boundsPx(f);
    const ox = B.x0 + p.cx * B.w, oy = B.y0 + p.cy * B.h;
    let R = 2;
    for (const [x, y] of [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]]) R = Math.max(R, Math.hypot(x - ox, y - oy) + 2);
    const lam = Math.max(4, p.spacing * Math.hypot(B.w, B.h));
    const ph = p.speed * f.t;
    const rings = R / lam;
    const m = clamp(Math.floor(300 / rings), 6, p.sharp > 3 ? 16 : 10); // 물결 한 칸당 표본 수

    // r(px) 에서의 색
    const at = (r) => {
      const x = r / lam - ph;
      let b = Math.pow(0.5 + 0.5 * Math.cos(TAU * x), p.sharp);
      b = lerp(0.3, b, smoothstep(0, lam * 0.6, r)); // 중심은 고른 빛으로 (점이 깜빡이지 않게)
      const a = 1 - p.decay * Math.pow(r / R, 1.2);
      return css(scale(palSample(f.palette, x * 0.5), b * a));
    };
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, R);
    g.addColorStop(0, at(0));
    const j0 = Math.ceil(-ph * m), j1 = Math.floor((rings - ph) * m);
    for (let j = j0; j <= j1; j++) {
      const r = (j / m + ph) * lam;
      const o = r / R;
      if (o > 0 && o < 1) g.addColorStop(o, at(r));
    }
    g.addColorStop(1, at(R));
    ctx.fillStyle = g;
    ctx.fillRect(B.x0 - 2, B.y0 - 2, B.w + 4, B.h + 4); // 무더기 영역만

    shadeGlobal(f, 0.3);
  },
};
