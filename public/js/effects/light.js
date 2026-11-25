// 움직이는 조명 — 가상의 방향광이 보는 사람 쪽에서 박스 무더기를 비추며 시계바늘처럼 천천히 돈다
// (위 → 오른쪽 → 아래 → 왼쪽). 뒤로 돌아가지 않으므로 어두운 반 바퀴가 없다.
// 면마다 법선과 빛 방향의 내적으로 밝기를 정해(램버트), 블록의 입체가 바뀌어 보이게 한다.
// 반대편에서 약한 보조광(팔레트의 다른 색)이 그림자 쪽을 받쳐 준다. 면 안에는 빛 쪽이 밝은 부드러운 그라데이션.
import {
  TAU, ASPECT, clamp, lerp, palSample, palLen, scale, css, cornersOf, quadFrame,
  fieldOnCanvas, gradientAlong, readParams,
} from './_shared.js';

const PARAMS = [
  { key: 'period', label: '한 바퀴(초)', type: 'range', min: 4, max: 60, step: 1, default: 18 },
  { key: 'front', label: '정면에서 비추는 정도', type: 'range', min: 0, max: 1, step: 0.05, default: 0.4 },
  { key: 'ambient', label: '기본 밝기', type: 'range', min: 0, max: 0.5, step: 0.01, default: 0.06 },
  { key: 'falloff', label: '면 안 명암', type: 'range', min: 0, max: 1, step: 0.05, default: 0.55 },
  { key: 'fill', label: '반대편 보조광', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
  { key: 'reverse', label: '반대로 돌기', type: 'checkbox', default: false },
];

// 면 법선 (보는 사람 기준: x 오른쪽, y 위, z 보는 사람 쪽). 박스 모서리를 위에서 비스듬히 내려다보는
// 등각(isometric) 시점 — 데모·"박스 추가"가 만드는 모양 — 에서는 세 면 모두 보는 사람 쪽을 조금씩 향한다.
// 그래서 정면에서 비추면 세 면이 고르게 밝고, 위/옆에서 비추면 깊이가 제대로 살아난다.
const NORMAL = {
  top: [0, 0.8165, 0.5774],
  left: [-0.7071, -0.4082, 0.5774],
  right: [0.7071, -0.4082, 0.5774],
  front: [0, 0, 1],
  flat: [0, 0, 1],
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const WRAP = 0.2; // 명암 경계를 살짝 부드럽게

export default {
  id: 'light',
  name: '움직이는 조명',
  desc: '조명이 박스 둘레를 천천히 돌며 면마다 명암이 바뀌어 입체가 살아 움직임',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    const sgn = p.reverse ? -1 : 1;
    // th: 화면에서 빛이 오는 방향 (0 = 위, 시계 방향). 왼쪽 위에서 시작.
    const th = -Math.PI / 4 + (sgn * TAU * t) / p.period;
    // 정면 성분 zf 가 클수록 명암이 순해짐. 아주 느리게 조금 숨쉼.
    const zf = clamp(lerp(0.15, 0.85, p.front) + 0.05 * Math.sin((TAU * t) / (p.period * 1.7)), 0.05, 0.95);
    const r = Math.sqrt(1 - zf * zf);
    const L = [r * Math.sin(th), r * Math.cos(th), zf];
    const n = NORMAL[f.face] || NORMAL.flat;

    const dk = clamp((dot(n, L) + WRAP) / (1 + WRAP));
    const key = Math.pow(dk, 1.3);
    // 보조광: 화면 반대편에서, 정면 쪽으로 더 기울어 부드럽게
    const Lf = [-r * Math.sin(th) * 0.8, -r * Math.cos(th) * 0.8, 0.6];
    const lfl = Math.hypot(Lf[0], Lf[1], Lf[2]);
    const dfill = clamp(dot(n, Lf) / lfl);

    // 빛 색은 팔레트를 따라 아주 천천히 바뀜, 보조광은 팔레트 반대편 색
    const cx = t / (p.period * 2);
    const kc = palSample(f.palette, cx);
    const fc = palSample(f.palette, cx + palLen(f.palette) / 2);
    const Ik = p.ambient + (1 - p.ambient) * key;
    const If = p.fill * 0.45 * dfill;

    // 화면에서 빛이 오는 쪽(그쪽이 더 밝음) — 무더기 전체에 이어지는 하나의 선형 필드
    const sx = L[0], sy = -L[1];
    const sl = Math.hypot(sx, sy);
    const fo = p.falloff * clamp(sl * 1.6);
    const B = f.bounds && Number.isFinite(f.bounds.minX) ? f.bounds : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    const R = Math.max(1e-3, 0.5 * Math.hypot((B.maxX - B.minX) * ASPECT, B.maxY - B.minY));
    const color = (m) => {
      const a = scale(kc, Ik * m), b = scale(fc, If);
      return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    };

    let g = null;
    if (fo > 0.001 && sl > 1e-4) {
      const dx = sx / sl / R, dy = sy / sl / R;
      const s0 = ((B.minX + B.maxX) / 2) * ASPECT * dx + ((B.minY + B.maxY) / 2) * dy;
      const C = cornersOf(f);
      g = gradientAlong(ctx, w, h, fieldOnCanvas(quadFrame(C), w, h, dx, dy));
      if (g) {
        const m = (s) => 1 - fo * 0.7 * clamp((1 - (s - s0)) / 2);
        g.grad.addColorStop(0, css(color(m(g.sA))));
        g.grad.addColorStop(1, css(color(m(g.sB))));
      }
    }
    ctx.fillStyle = g ? g.grad : css(color(1 - fo * 0.35));
    ctx.fillRect(0, 0, w, h);
  },
};
