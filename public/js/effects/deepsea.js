// 심해 (아스키) — 검은 벽 전체를 문자로 된 깊은 바다로 채운다.
// 원 면 = 공기방울(안에 해파리·앵무조개·문어·빗해파리가 갇혀 있음), 사각형 면 = 보물상자, 가장 큰 사각형 = 배경(벽 전체).
// 아귀가 면을 차례로 찾아가 초롱 빛을 쏘면 방울이 터져 생물이 풀려나고 상자가 열린다. 마지막엔 상어가 다가와 모두 삼킨다.
// 그림은 js/deepsea/engine.js 가 1600×900 캔버스에 그리고, 여기서는 그 한 장을 출력 화면에 옮겨 그린다.
// 주의: 벽 전체(면 밖)에도 그리려면 벽을 덮는 큰 사각형 면이 같은 레이어에 있어야 한다 — 전체 효과는 면 안에만 보인다.
import { readParams } from './_shared.js';
import { createDeepSea } from '../deepsea/engine.js';

const PARAMS = [
  { key: 'speed', label: '빠르기', type: 'range', min: 0.5, max: 2, step: 0.05, default: 1 },
  { key: 'bright', label: '밝기', type: 'range', min: 0.6, max: 1.8, step: 0.05, default: 1 },
  { key: 'shark', label: '마지막에 상어', type: 'checkbox', default: true },
];

const ROLES = [
  { value: 'jelly', label: '방울 · 해파리' },
  { value: 'naut', label: '방울 · 앵무조개' },
  { value: 'octo', label: '방울 · 문어' },
  { value: 'comb', label: '방울 · 빗해파리' },
  { value: 'chest', label: '보물상자' },
  { value: 'bg', label: '배경(아무것도 안 놓음)' },
];
const ROLE_SET = new Set(ROLES.map((r) => r.value));
const AUTO_CIRCLE = ['jelly', 'naut', 'octo', 'comb'];
const EW = 1600, EH = 900;

let engine = null, sig = '';

const area = (c) => Math.abs(c.reduce((a, p, i) => { const q = c[(i + 1) % c.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// 면 목록 → 엔진이 쓰는 면 정의 (벽 좌표 1600×900)
function buildDefs(list, roles, map) {
  const quads = list.filter((s) => s && Array.isArray(s.corners) && s.corners.length === 4 && s.shape !== 'ellipse');
  let bg = null;
  for (const s of quads) if (!bg || area(s.corners) > area(bg.corners)) bg = s;
  if (quads.length < 2 && bg && area(bg.corners) < 0.25) bg = null;      // 사각형이 하나뿐이고 작으면 배경이 아니라 상자
  let nCircle = 0;
  const defs = [];
  for (const s of list) {
    if (!s || !Array.isArray(s.corners) || s.corners.length < 3) continue;
    const pick = roles && ROLE_SET.has(roles[s.id]) ? roles[s.id] : null;
    const c = s.corners.map(map);
    const isCircle = s.shape === 'ellipse' && c.length === 4;
    const role = pick || (isCircle ? AUTO_CIRCLE[nCircle++ % AUTO_CIRCLE.length] : c.length === 4 && s !== bg ? 'chest' : 'bg');
    if (role === 'bg') continue;
    const cx = c.reduce((a, p) => a + p[0], 0) / c.length, cy = c.reduce((a, p) => a + p[1], 0) / c.length;
    if (role === 'chest') {
      if (c.length === 4) defs.push({ id: s.id, role, pts: c });
    } else {
      let per = 0;
      c.forEach((p, i) => { const q = c[(i + 1) % c.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
      defs.push({ id: s.id, role, x: cx, y: cy, r: Math.max(20, per / (c.length * 2)) });
    }
  }
  return defs;
}

export default {
  id: 'deepsea',
  name: '심해 (아스키)',
  desc: '문자로 된 깊은 바다. 아귀가 빛을 쏘면 방울 속 생물이 풀려나고 보물상자가 열리며, 마지막엔 상어가 모두 삼킴',
  mode: 'global',
  params: PARAMS,
  perSurface: {
    key: 'roles', label: '면별 역할', hint: '자동 = 원은 방울, 가장 큰 사각형은 배경, 나머지 사각형은 보물상자', empty: '면이 없어요.',
    options: ROLES,
    filter: (s) => !!s,
  },
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h } = f;
    if (!(w > 2 && h > 2)) return;
    if (typeof document === 'undefined') return;                        // 브라우저 밖(테스트)에서는 그릴 수 없다
    if (!engine) {
      const cv = document.createElement('canvas');
      cv.width = EW; cv.height = EH;
      engine = createDeepSea({ canvas: cv, ui: false, assetBase: '/_sian/ascii/' });
      engine.setOutline(false);
    }
    const list = Array.isArray(f.surfaces) ? f.surfaces : [];
    const roles = f.params && typeof f.params.roles === 'object' ? f.params.roles : null;
    // 출력 화면에 꽉 차게(비율 유지, 넘치는 쪽은 잘림) 놓는다 — 원이 찌그러지지 않게
    const k = Math.max(w / EW, h / EH), ox = (w - EW * k) / 2, oy = (h - EH * k) / 2;
    const defs = buildDefs(list, roles, ([x, y]) => [(x * w - ox) / k, (y * h - oy) / k]);
    const next = JSON.stringify(defs.map((d) => [d.id, d.role, Math.round(d.x || 0), Math.round(d.y || 0), Math.round(d.r || 0), (d.pts || []).map((q) => q.map(Math.round))]));
    if (next !== sig) { sig = next; engine.setSurfaces(defs); }
    engine.shark = p.shark;
    const loop = engine.loopLen();
    const t = ((f.t * p.speed) % loop + loop) % loop;
    engine.render(t, { shark: p.shark });
    ctx.save();
    if (p.bright !== 1) ctx.filter = `brightness(${p.bright})`;
    ctx.drawImage(engine.canvas, ox, oy, EW * k, EH * k);
    ctx.restore();
  },
};
