// 데이터 비 — 0과 1(또는 16진수, ARCHIVE 글자)이 줄줄이 흘러내린다. 맨 앞 글자는 하얗게 빛나고 꼬리는 사라진다.
// 줄마다 속도·출발이 달라도 모두 시각 t 로만 정해져서(상태 없음) 언제 그려도 같은 그림.
import { clamp, mod, pal, mix, css, faceShade, readParams, hashStr, hash, WHITE } from './_shared.js';

const PARAMS = [
  { key: 'cols', label: '줄 수', type: 'range', min: 6, max: 40, step: 1, default: 16 },
  { key: 'speed', label: '속도', type: 'range', min: 0.2, max: 3, step: 0.05, default: 1 },
  { key: 'length', label: '꼬리 길이', type: 'range', min: 4, max: 30, step: 1, default: 14 },
  { key: 'chars', label: '글자', type: 'select', default: 'bin', options: [
    { value: 'bin', label: '0과 1' },
    { value: 'hex', label: '16진수' },
    { value: 'word', label: 'ARCHIVE 글자' },
  ] },
  { key: 'head', label: '맨 앞 글자 하얗게', type: 'checkbox', default: true },
];

const SETS = { bin: '01', hex: '0123456789ABCDEF', word: 'ARCHIVE' };

export default {
  id: 'rain',
  name: '데이터 비',
  desc: '0과 1 같은 글자가 줄줄이 흘러내리는 디지털 비',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    if (!(w > 2 && h > 2)) return;
    const set = SETS[p.chars] || SETS.bin;
    const cols = Math.round(p.cols);
    const cell = w / cols;
    if (!(cell > 1.5)) return;
    const rows = Math.ceil(h / cell);
    const len = Math.round(p.length);
    const seed = hashStr((f.surface && f.surface.id) || f.i || 0);
    const shade = faceShade(f.face, 0.3);
    const col0 = pal(f.palette, f.boxIndex || 0);

    ctx.save();
    ctx.font = `bold ${Math.max(1, Math.round(cell * 0.86))}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < cols; c++) {
      const r1 = hash(seed, c, 1), r2 = hash(seed, c, 2);
      const v = p.speed * (5 + 7 * r1);              // 칸/초
      const span = rows + len + 2 + Math.floor(r2 * rows * 0.8); // 한 바퀴 (화면 밖 쉬는 구간 포함)
      const head = mod(t * v + r2 * span, span);     // 맨 앞 글자의 줄 위치 (칸)
      const hr = Math.floor(head);
      const x = (c + 0.5) * cell;
      const colr = p.chars === 'word' ? col0 : mix(col0, pal(f.palette, c), 0.35);
      for (let k = 0; k < len; k++) {
        const row = hr - k;
        if (row < 0) break;
        if (row >= rows) continue;
        const fade = 1 - k / len;
        const a = (k === 0 ? 1 : 0.15 + 0.85 * fade * fade) * shade;
        if (a < 0.02) continue;
        // 글자는 칸마다 가끔 바뀜 (맨 앞은 더 자주)
        const tick = Math.floor(t * (k === 0 ? 14 : 2.5 + 3 * hash(seed, c, row)));
        const ch = p.chars === 'word'
          ? set[mod(row, set.length)]
          : set[Math.floor(hash(seed ^ tick, c, row) * set.length)];
        ctx.fillStyle = k === 0 && p.head ? css(mix(colr, WHITE, 0.75), a) : css(colr, clamp(a));
        ctx.fillText(ch, x, (row + 0.5) * cell);
      }
    }
    ctx.restore();
  },
};
