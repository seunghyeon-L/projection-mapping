// 사각 터널 — 면 모양을 닮은 사각 고리들이 면 가운데로 끝없이 빨려 든다.
// 고리 간격이 지수적으로 좁아져 원근감이 생기고, 가운데로 갈수록 어둠 속으로 사라진다
// (가장자리에서 들어오고 가운데에서 스러지므로 툭 나타나는 고리가 없다).
import { clamp, smoothstep, pal, palLen, palSample, mix, scale, css, faceShade, readParams } from './_shared.js';

const PARAMS = [
  { key: 'speed', label: '속도', type: 'range', min: 0, max: 2, step: 0.05, default: 0.45 },
  { key: 'count', label: '고리 수', type: 'range', min: 3, max: 24, step: 1, default: 9 },
  { key: 'thick', label: '고리 굵기', type: 'range', min: 0.08, max: 1, step: 0.02, default: 0.5 },
  { key: 'dir', label: '방향', type: 'select', default: 'in', options: [
    { value: 'in', label: '안으로 빨려듦' },
    { value: 'out', label: '밖으로 퍼짐' },
  ] },
  { key: 'depth', label: '안쪽 어둠', type: 'range', min: 0, max: 1, step: 0.05, default: 0.65 },
  { key: 'offset', label: '박스 간 시차', type: 'range', min: 0, max: 1, step: 0.05, default: 0 },
];

const SMIN = 0.025; // 이보다 작은 고리는 그리지 않음 (이미 어둠 속)

export default {
  id: 'tunnel',
  name: '사각 터널',
  desc: '면 가운데로 사각 고리들이 끝없이 빨려 드는 터널',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h } = f;
    const lam = Math.log(1 / SMIN) / p.count;
    const phi = (p.dir === 'out' ? -1 : 1) * p.speed * f.t + p.offset * (f.boxIndex || 0);
    const thin = Math.exp(-lam * clamp(p.thick, 0.01, 1));
    // 가장 바깥 고리는 "안쪽 변"까지 캔버스 밖(1.02)에 있을 때부터 그린다 → 굵은 고리도 테두리에서 툭 나타나지 않음
    const kLo = Math.ceil(-phi - Math.log(1.02 / thin) / lam);
    const kHi = Math.floor(-phi + Math.log(1 / (0.9 * SMIN)) / lam);
    const shade = faceShade(f.face, 0.25);
    const nPal = palLen(f.palette);
    const one = nPal === 1;
    const depthSpan = Math.min(2, nPal - 1) * 0.8; // 깊이에 따라 팔레트를 따라가는 폭
    const cx = w / 2, cy = h / 2;
    const deep = scale(pal(f.palette, 0), 0.16 * p.depth);

    for (let k = kLo; k <= kHi; k++) {
      const so = Math.exp(-lam * (k + phi));
      const si = so * thin;
      const sm = Math.sqrt(so * si);
      const edge = smoothstep(SMIN, SMIN * 3, sm);  // 가장 안쪽에서 완전히 사라짐
      const fog = Math.pow(sm, p.depth * 1.3) * edge;
      if (edge < 0.004) continue;
      // 밝고 어두운 고리를 번갈아 리듬을 준다 (한 색 팔레트는 굵은 고리일 때만 — 구조가 보이도록)
      const alt = (k & 1) ? (one ? (p.thick > 0.85 ? 0.45 : 1) : 0.6) : 1;
      // 색은 고리 번호가 아니라 깊이를 따라: 가장자리는 팔레트 첫 색, 안쪽으로 갈수록 다음 색으로 천천히
      // (보라 → 분홍 → 가운데 근처에서만 노랑. 고리마다 색이 바뀌는 사탕 줄무늬가 되지 않게)
      const depthF = clamp(Math.log(Math.max(sm, 1e-6)) / Math.log(SMIN));
      const base = one ? pal(f.palette, 0) : palSample(f.palette, depthF * depthSpan);
      // 깊어질수록 검정이 아니라 팔레트 첫 색의 깊은 톤으로 가라앉음 (노랑이 탁한 올리브가 되지 않게)
      const c = mix(deep, scale(base, alt), clamp(fog / Math.max(1e-3, edge)));
      ctx.fillStyle = css(scale(c, edge * shade));
      ctx.beginPath();
      ctx.rect(cx - (so * w) / 2, cy - (so * h) / 2, so * w, so * h);
      ctx.rect(cx - (si * w) / 2, cy - (si * h) / 2, si * w, si * h);
      ctx.fill('evenodd');
    }
  },
};
