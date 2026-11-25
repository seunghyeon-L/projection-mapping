// 글리치 — 평소엔 주사선이 흐르는 차분한 화면인데, 가끔 신호가 깨지며 가로 조각이 밀리고
// 빨강·초록·파랑이 어긋나 번진다(RGB 분리). 깨짐은 짧게 몰아쳐 오고 다시 잠잠해진다.
// 무작위처럼 보이지만 시각을 짧은 칸으로 나눈 해시라 같은 시각엔 늘 같은 그림.
import { clamp, pal, rgb, css, faceShade, readParams, hashStr, hash, baseAlpha } from './_shared.js';

const PARAMS = [
  { key: 'often', label: '깨지는 빈도', type: 'range', min: 0, max: 1, step: 0.05, default: 0.35 },
  { key: 'amount', label: '깨지는 세기', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.55 },
  { key: 'level', label: '평소 밝기', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
  { key: 'slices', label: '조각 수', type: 'range', min: 4, max: 24, step: 1, default: 12 },
  { key: 'scan', label: '주사선', type: 'checkbox', default: true },
];

const RATE = 12; // 한 초에 깨짐 모양이 바뀌는 횟수

export default {
  id: 'glitch',
  name: '글리치',
  desc: '신호가 깨진 듯 가로 조각이 밀리고 색이 어긋나 번짐',
  mode: 'surface',
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h, t } = f;
    if (!(w > 1 && h > 1)) return;
    const seed = hashStr((f.surface && f.surface.id) || f.i || 0);
    const box = f.boxIndex || 0;
    const shade = faceShade(f.face, 0.3);
    const a0 = baseAlpha(ctx);

    // 몰아치기: 0.5초 칸마다 "이번엔 깨질까"를 정하고, 깨지는 칸 안에서 세기가 올라갔다 내려감
    const slot = Math.floor(t * 2);
    const inSlot = t * 2 - slot;
    const burst = hash(box * 131 + 7, slot) < p.often * 0.7 ? Math.sin(Math.PI * inSlot) : 0;
    const k = Math.floor(t * RATE);
    const g = clamp(burst * p.amount * (0.4 + 0.6 * hash(seed, k, 3)));

    const base = rgb(pal(f.palette, box));
    const alt = rgb(pal(f.palette, box + 1));
    const lv = p.level * shade;

    ctx.save();
    // 평소 화면: 아주 천천히 숨 쉬는 바탕
    const breathe = 0.85 + 0.15 * Math.sin(t * 1.3 + box);
    ctx.fillStyle = css(base, lv * breathe * (1 - 0.6 * g));
    ctx.fillRect(0, 0, w, h);

    if (g > 0.01) {
      // 가로 조각: 높이도 제각각, 일부만 옆으로 밀림. 빨강·초록·파랑 판을 따로 밀어 더해서 가장자리가 번짐
      ctx.globalCompositeOperation = 'lighter';
      const n = Math.round(p.slices);
      let y = 0;
      for (let i = 0; i < n && y < h; i++) {
        const sh = (h / n) * (0.4 + 1.2 * hash(seed, k, i * 3 + 11));
        const r = hash(seed, k, i * 3 + 12);
        if (r < 0.55) { y += sh; continue; }          // 이 조각은 멀쩡
        const dx = (hash(seed, k, i * 3 + 13) - 0.5) * w * 0.5 * g;
        const split = w * 0.035 * g * (0.5 + r);
        const c = r > 0.9 ? alt : base;
        const lvl = clamp(lv + 0.5 * g) * (r > 0.8 ? 1 : 0.75);
        ctx.globalAlpha = a0;
        ctx.fillStyle = css([c[0], 0, 0], lvl); ctx.fillRect(dx - split, y, w, sh);
        ctx.fillStyle = css([0, c[1], 0], lvl); ctx.fillRect(dx, y, w, sh);
        ctx.fillStyle = css([0, 0, c[2]], lvl); ctx.fillRect(dx + split, y, w, sh);
        y += sh;
      }
      // 깨진 블록 몇 개 (다른 색 덩어리)
      const blocks = Math.round(2 + 6 * g);
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < blocks; i++) {
        const bw = w * (0.05 + 0.3 * hash(seed, k, 200 + i)), bh = h * (0.02 + 0.08 * hash(seed, k, 300 + i));
        const bx = hash(seed, k, 400 + i) * (w - bw), by = hash(seed, k, 500 + i) * (h - bh);
        const dark = hash(seed, k, 600 + i) < 0.4;
        ctx.fillStyle = dark ? css([0, 0, 0], 0.9) : css(i & 1 ? alt : [255, 255, 255], clamp(0.5 + 0.5 * g) * shade);
        ctx.fillRect(bx, by, bw, bh);
      }
    }

    if (p.scan) {
      // 주사선: 가는 검은 줄 + 천천히 내려가는 밝은 띠 하나
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a0;
      const gap = Math.max(3, h / 60);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      for (let yy = 0; yy < h; yy += gap) ctx.rect(0, yy, w, gap * 0.4);
      ctx.fill();
      const bandY = ((t * 0.18 + hash(seed, 9)) % 1) * (h * 1.3) - h * 0.15;
      const gr = ctx.createLinearGradient(0, bandY - h * 0.08, 0, bandY + h * 0.08);
      gr.addColorStop(0, css(base, 0));
      gr.addColorStop(0.5, css(base, 0.22 * shade));
      gr.addColorStop(1, css(base, 0));
      ctx.fillStyle = gr;
      ctx.fillRect(0, bandY - h * 0.08, w, h * 0.16);
    }
    ctx.restore();
  },
};
