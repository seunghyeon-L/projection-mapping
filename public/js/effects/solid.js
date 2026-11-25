// 단색 — 박스마다 팔레트 색. 아래 박스부터 위로 번지는 느린 숨쉬기.
import { TAU, lerp, pal, fillFace, readParams } from './_shared.js';

const PARAMS = [
  { key: 'assign', label: '색 배정', type: 'select', default: 'box', options: [
    { value: 'box', label: '박스마다' },
    { value: 'face', label: '면마다' },
    { value: 'one', label: '모두 같은 색' },
  ] },
  { key: 'breathe', label: '숨쉬기', type: 'checkbox', default: true },
  { key: 'period', label: '숨 주기(초)', type: 'range', min: 2, max: 20, step: 0.5, default: 7 },
  { key: 'low', label: '가장 어두울 때', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
  { key: 'spread', label: '박스 간 시차', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
  { key: 'depth', label: '면 입체감', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
];

const FACE_IDX = { top: 0, left: 1, right: 2, front: 1, flat: 0 };

export default {
  id: 'solid',
  name: '단색',
  desc: '박스마다 팔레트 색으로 채우고, 숨쉬듯 천천히 밝아졌다 어두워짐',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const bi = f.boxIndex || 0;
    const bc = Math.max(1, f.boxCount || 1);
    const k = p.assign === 'one' ? 0 : p.assign === 'face' ? bi + (FACE_IDX[f.face] || 0) : bi;
    let level = 1;
    if (p.breathe) {
      // 바닥 박스가 먼저 차오르고 위 박스가 뒤따름 (코사인 — 끝에서 멈칫하지 않음)
      const ph = f.t / p.period - (p.spread * bi) / bc;
      level = lerp(p.low, 1, 0.5 - 0.5 * Math.cos(TAU * ph));
    }
    fillFace(f, pal(f.palette, k), level, p.depth);
  },
};
