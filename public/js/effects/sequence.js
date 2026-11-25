// 순차 점등 — 박스가 하나씩 켜진다(면도 윗면→왼쪽→오른쪽 순으로 살짝 엇갈려).
// 모두 켜진 채 잠시 머문 뒤 꺼지고, 어둠 속에서 다음 반복이 시작된다.
import { lerp, smoother, pal, fillFace, readParams } from './_shared.js';

const PARAMS = [
  { key: 'order', label: '켜는 순서', type: 'select', default: 'up', options: [
    { value: 'up', label: '아래 박스부터' },
    { value: 'down', label: '위 박스부터' },
    { value: 'random', label: '무작위' },
  ] },
  { key: 'cycles', label: '장면 안 반복', type: 'range', min: 1, max: 4, step: 1, default: 1 },
  { key: 'trail', label: '지난 박스 밝기', type: 'range', min: 0, max: 1, step: 0.05, default: 0.6 },
  { key: 'off', label: '끄는 방식', type: 'select', default: 'together', options: [
    { value: 'together', label: '한꺼번에' },
    { value: 'order', label: '켠 순서대로' },
  ] },
  { key: 'fade', label: '페이드 길이', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.5 },
  { key: 'depth', label: '면 입체감', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
];

const FACE_ORDER = { top: 0, flat: 0, left: 1, front: 1, right: 2 };
// 한 반복 안의 구간 (0..1)
const LIGHT_END = 0.6, HOLD_END = 0.78, OFF_END = 0.94;

// 반복마다 새로 섞는 무작위 순서에서 이 박스의 자리
function randomRank(f, boxIndex, n, cycle) {
  const idx = [];
  for (let j = 0; j < n; j++) idx.push([f.rand(7919 + cycle * 131 + j), j]);
  idx.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return Math.max(0, idx.findIndex((e) => e[1] === boxIndex));
}

export default {
  id: 'sequence',
  name: '순차 점등',
  desc: '박스가 아래부터 하나씩 차례로 켜지고, 다 켜지면 함께 꺼짐',
  mode: 'surface',
  // 장면이 길이에서 끝나 물러날 때(크로스페이드) 렌더러가 끝 모습(모두 꺼짐)에서 멈춰 둔다 — 다음 회차로 다시 켜지지 않게
  holdEnd: true,
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const n = Math.max(1, f.boxCount || 1);
    const bi = Math.min(n - 1, Math.max(0, f.boxIndex || 0));
    const L = Math.max(0.5, (f.dur || 10) / Math.round(p.cycles));
    const cycle = Math.floor(f.t / L);
    const tau = f.t / L - cycle;

    const rank = p.order === 'down' ? n - 1 - bi : p.order === 'random' ? randomRank(f, bi, n, cycle) : bi;
    const slot = LIGHT_END / n;
    // 페이드 길이: 칸 길이에 비례하되 최소 0.3 초
    const fadeLen = Math.max(slot * lerp(0.35, 1.4, p.fade), 0.3 / L);
    const start = rank * slot + (FACE_ORDER[f.face] || 0) * slot * 0.2;
    const on = smoother((tau - start) / fadeLen);

    // 다음 박스가 켜지면 지난 박스는 trail 밝기로 물러났다가, 모두 켜진 뒤 다시 함께 밝아짐
    let focus = 1;
    const next = (rank + 1) * slot;
    if (next < LIGHT_END - 1e-9) {
      const dim = smoother((tau - next) / slot);
      const back = smoother((tau - LIGHT_END) / ((HOLD_END - LIGHT_END) * 0.7));
      focus = lerp(1, p.trail, dim * (1 - back));
    }

    let off;
    if (p.off === 'order') {
      const span = OFF_END - HOLD_END;
      const s0 = HOLD_END + (rank / n) * span * 0.6;
      off = smoother((tau - s0) / (span * 0.4 + 1e-6));
    } else {
      off = smoother((tau - HOLD_END) / (OFF_END - HOLD_END));
    }

    fillFace(f, pal(f.palette, bi), on * focus * (1 - off), p.depth);
  },
};
