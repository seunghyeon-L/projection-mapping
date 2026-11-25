// 이퀄라이저 (전체) — 음악에 맞춰 뛰는 막대 그래프가 박스 무더기 전체에 걸쳐 펼쳐진다.
// 실제 소리는 듣지 않고, 박자(BPM)에 맞춘 킥·하이햇·느린 흐름을 섞어 음악처럼 움직이게 만든다.
// 막대 끝의 작은 꼭지(피크)는 천천히 떨어지는데, 이것도 지난 시각들을 되짚어 계산(상태 없음).
import { clamp, pal, palLen, css, boundsPx, shadeGlobal, readParams, hash } from './_shared.js';

const PARAMS = [
  { key: 'bars', label: '막대 수', type: 'range', min: 8, max: 48, step: 1, default: 24 },
  { key: 'bpm', label: '박자 (BPM)', type: 'range', min: 60, max: 160, step: 1, default: 112 },
  { key: 'height', label: '높이', type: 'range', min: 0.3, max: 1, step: 0.01, default: 0.85 },
  { key: 'mode', label: '모양', type: 'select', default: 'bottom', options: [
    { value: 'bottom', label: '아래에서 위로' },
    { value: 'center', label: '가운데에서 위아래로' },
  ] },
  { key: 'led', label: 'LED 칸 나누기', type: 'checkbox', default: true },
];

const fract = (x) => x - Math.floor(x);

function level(i, n, t, bpm) {
  const x = n > 1 ? i / (n - 1) : 0;
  const beat = (t * bpm) / 60;
  const kick = Math.exp(-fract(beat) * 6);
  const snare = Math.floor(beat) % 2 === 1 ? Math.exp(-fract(beat) * 5) : 0;
  const hat = Math.exp(-fract(beat * 2 + 0.5) * 9);
  const flow = (0.5 + 0.5 * Math.sin(t * (1.3 + 3 * x) + i * 1.7)) * (0.5 + 0.5 * Math.sin(t * 0.7 + i * 0.31));
  const jitter = hash(i, Math.floor(beat * 4)) * 0.12;
  const v = 0.06 + kick * 0.8 * Math.pow(1 - x, 1.6) + hat * 0.42 * Math.pow(x, 1.2)
    + snare * 0.4 * Math.exp(-(((x - 0.45) / 0.22) ** 2)) + 0.28 * flow + jitter;
  return clamp(v);
}

export default {
  id: 'eq',
  name: '이퀄라이저',
  desc: '음악에 맞춰 뛰는 막대 그래프가 박스 전체에 펼쳐짐',
  mode: 'global',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, t } = f;
    const B = boundsPx(f);
    const n = Math.round(p.bars);
    const slot = B.w / n;
    const bw = slot * 0.74;
    const center = p.mode === 'center';
    const base = center ? B.cy : B.y1;
    const full = (center ? B.h / 2 : B.h) * p.height;

    // 아래(또는 가운데)는 첫 색 → 위로 갈수록 팔레트 끝 색
    const np = palLen(f.palette);
    const grad = (dir) => {
      const g = ctx.createLinearGradient(0, base, 0, base + dir * full);
      for (let k = 0; k < np; k++) g.addColorStop(np > 1 ? k / (np - 1) : 0, css(pal(f.palette, k)));
      if (np === 1) g.addColorStop(1, css(pal(f.palette, 0)));
      return g;
    };
    const up = grad(-1), down = center ? grad(1) : null;

    const peaks = [];
    ctx.save();
    for (let i = 0; i < n; i++) {
      const L = level(i, n, t, p.bpm) * full;
      const x = B.x0 + i * slot + (slot - bw) / 2;
      if (L > 0.5) {
        ctx.fillStyle = up;
        ctx.fillRect(x, base - L, bw, L);
        if (down) { ctx.fillStyle = down; ctx.fillRect(x, base, bw, L); }
      }
      // 피크: 지난 1.2초 중 (높이 − 떨어진 거리)의 최댓값
      let pk = 0;
      for (let s = 0; s <= 12; s++) {
        const tau = s * 0.1;
        pk = Math.max(pk, level(i, n, Math.max(0, t - tau), p.bpm) - 0.9 * tau * tau);
      }
      peaks.push([x, Math.max(pk * full, L) + full * 0.02]);
    }
    if (p.led) {
      // LED 칸: 막대 위로 가는 검은 가로줄
      const rows = 18;
      const step = full / rows;
      ctx.fillStyle = '#000';
      for (let r = 1; r <= rows; r++) {
        const y = base - r * step;
        ctx.fillRect(B.x0, y - step * 0.12, B.w, step * 0.24);
        if (center) ctx.fillRect(B.x0, base + r * step - step * 0.12, B.w, step * 0.24);
      }
    }
    // 피크 꼭지는 LED 줄 위에 (줄에 잘리지 않게)
    const ph = Math.max(1, full * 0.018);
    ctx.fillStyle = css(pal(f.palette, np - 1), 0.95);
    for (const [x, P] of peaks) {
      ctx.fillRect(x, base - P - ph, bw, ph);
      if (down) ctx.fillRect(x, base + P, bw, ph);
    }
    ctx.restore();
    shadeGlobal(f, 0.25);
  },
};
