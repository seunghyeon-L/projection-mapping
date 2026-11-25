// 빛 훑기 (전체) — 부드러운 빛 띠가 비스듬히 무더기 전체를 훑고 지나간다.
// 띠는 바깥에서 출발해 바깥에서 멈추므로(사인 이징) 들어오고 나가는 순간이 보이지 않는다.
// 가운데는 흰빛이 도는 또렷한 심, 양옆은 코사인 제곱으로 스러지는 번짐. 옆면은 살짝 어둡게.
import { lerp, easeSine, pal, mix, scale, css, WHITE, boundsPx, shadeGlobal, readParams } from './_shared.js';

const PARAMS = [
  { key: 'angle', label: '기울기(도)', type: 'range', min: -90, max: 90, step: 1, default: 20 },
  { key: 'width', label: '빛 폭', type: 'range', min: 0.03, max: 0.6, step: 0.01, default: 0.16 },
  { key: 'passes', label: '지나가는 횟수', type: 'range', min: 1, max: 6, step: 1, default: 2 },
  { key: 'pingpong', label: '왕복', type: 'checkbox', default: true },
  { key: 'base', label: '바탕 밝기', type: 'range', min: 0, max: 0.4, step: 0.01, default: 0.05 },
  { key: 'depth', label: '면 입체감', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
];

export default {
  id: 'sweep',
  name: '빛 훑기',
  desc: '부드러운 빛줄기가 비스듬히 박스 전체를 훑고 지나감',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx } = f;
    const B = boundsPx(f);
    const a = (p.angle * Math.PI) / 180;
    const nx = Math.cos(a), ny = Math.sin(a); // 띠가 움직이는 방향 (띠는 이와 수직)
    const ds = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([x, y]) => x * nx + y * ny);
    const dmin = Math.min(...ds), dmax = Math.max(...ds);
    const hw = Math.max(2, p.width * Math.hypot(B.w, B.h) * 0.5);

    const L = Math.max(0.1, (f.dur || 10) / Math.round(p.passes));
    const j = Math.floor(f.t / L);
    let e = easeSine(f.t / L - j);
    if (p.pingpong && j & 1) e = 1 - e;
    const pos = lerp(dmin - hw, dmax + hw, e);
    const c = pal(f.palette, j);

    // 바탕빛 + 빛 띠를 한 그라데이션에 더해 한 번에 칠함 (검정 위이므로 불투명 색의 합 = 빛의 합)
    const base = scale(pal(f.palette, 0), p.base);
    const g = ctx.createLinearGradient(nx * (pos - hw), ny * (pos - hw), nx * (pos + hw), ny * (pos + hw));
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12) * 2 - 1;
      const soft = Math.cos((x * Math.PI) / 2) ** 2;
      const core = Math.exp(-((x / 0.22) ** 2));
      const band = scale(mix(c, WHITE, 0.45 * core), 0.82 * soft + 0.18 * core);
      g.addColorStop(i / 12, css([base[0] + band[0], base[1] + band[1], base[2] + band[2]]));
    }
    ctx.fillStyle = g;
    ctx.fillRect(B.x0 - 2, B.y0 - 2, B.w + 4, B.h + 4); // 무더기 영역만 (렌더러가 면 모양으로 잘라 줌)

    shadeGlobal(f, p.depth);
  },
};
