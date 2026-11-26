// 고양이 마녀 (할로윈) — 고양이 마녀가 벽 아래를 걸어 다니며 매핑한 면을 하나씩 찾아가 지팡이로 마법을 쏜다.
// 맞은 원 면(구체)에는 풍선 쇼의 할로윈 캐릭터(눈알·분홍 얼굴·슬라임 …)가 나타난다.
// 사각형 면은 둘 중 하나: 형광 격자가 차오른 뒤 슬라임 줄기가 흐르거나(혼자 있는 사각형의 기본),
// 손그림 마법진이 둥글게 그려지며 나타난다(꼭짓점을 맞대고 이어 붙인 사각형 묶음의 기본 — 한 번 맞으면 이어진 면을 따라 차례로 켜짐).
// 마법진 그림 3장(magic/mc_1~3_clean.png: 고양이 얼굴·초승달·호박)은 Gemini 에 cat_ref.png 를 그림체 견본으로 넣어 뽑았다.
// 걷기 = Rive 로 만든 부위 애니메이션(cat.riv)을 1/60초 간격 48장으로 구워 둔 그림(cat_walk_rive.png, 굽기: _cat_bake.html),
// 마법 쏘기 = 스프라이트 시트 10장(cat_castanim.png, 일부러 뚝뚝 끊김). 그림은 모두 /_sian/halloween/ 에 있어 인터넷 없이 돈다.
// 고양이는 가장 큰 사각형(배경 = 벽 전체) 안에서만 보인다 — 전체 효과는 면 안에만 그려지므로 벽을 덮는 큰 사각형 면이 같은 레이어에 있어야 한다.
import { TAU, clamp, smoother, css, readParams, WHITE } from './_shared.js';
import { solveHomography, applyH } from '../homography.js';
import { drawCharacter, drawWall, KINDS, WINTER_KINDS, CHOICES, PARAMS as BALLOON_PARAMS } from './balloon.js';

const PARAMS = [
  { key: 'size', label: '고양이 키(벽 높이 대비)', type: 'range', min: 0.12, max: 0.6, step: 0.01, default: 0.3 },
  { key: 'speed', label: '걷는 빠르기', type: 'range', min: 0.4, max: 2.5, step: 0.05, default: 1 },
  { key: 'bg', label: '배경', type: 'select', default: 'graveyard', options: [
    { value: 'graveyard', label: '언덕 위 묘지' }, { value: 'pumpkin', label: '호박밭' }, { value: 'town', label: '마을 지붕' }, { value: 'none', label: '없음(검정)' }] },
  { key: 'floor', label: '바닥 올리기(벽 높이 대비)', type: 'range', min: -0.1, max: 0.5, step: 0.01, default: 0 },
  { key: 'hold', label: '다 쏜 뒤 머무는 시간(초)', type: 'range', min: 0, max: 30, step: 0.5, default: 6 },
  { key: 'theme', label: '자동 캐릭터 묶음', type: 'select', default: 'halloween', options: [
    { value: 'halloween', label: '할로윈' }, { value: 'winter', label: '겨울' }] },
];

const ROLES = [
  ...CHOICES.filter((c) => c.value !== 'grid' && c.value !== 'off').map((c) => ({ value: c.value, label: '구체 · ' + c.label })),
  { value: 'wall', label: '사각형 · 형광 격자' },
  { value: 'magic', label: '사각형 · 마법진' },
  { value: 'bg', label: '배경(고양이가 걷는 벽)' },
  { value: 'skip', label: '쏘지 않음' },
];
const ROLE_SET = new Set(ROLES.map((r) => r.value));

// 그림 정보
const BASE = '/_sian/halloween/';
const WALK = { file: 'cat_walk_rive.png', fw: 262, fh: 368.5, cols: 8, n: 48, fps: 60, foot: [153, 327], body: 286 }; // 굽은 그림은 원본(524×737)의 절반
const CAST = { file: 'cat_castanim.png', fw: 560, fh: 440, foot: [248, 416], body: 348, star: [425, 268],
  hold: [0.45, 0.2, 0.06, 0.06, 0.06, 0.42, 0.16, 0.16, 0.16, 0.35] };
const CAST_LEN = CAST.hold.reduce((a, b) => a + b, 0);
const FIRE_AT = CAST.hold.slice(0, 5).reduce((a, b) => a + b, 0);   // 6번째 장(별이 터지는 그림)이 나오는 때
const FLY = 0.5;                                                    // 마법이 날아가는 시간
const STEP = 0.8;                                                   // 걸음 한 주기(초) — Rive 애니메이션 길이

// 배경: Gemini 에 고양이 마녀 그림(cat_ref.png)을 그림체 견본으로 넣어 뽑은 할로윈 밤 (표식은 bg/unwm.py 로 지움).
// feet = 고양이 발이 닿는 높이(그림 높이 대비) — 땅 선보다 조금 아래, 어두운 땅 띠 위.
const BGS = {
  graveyard: { file: 'bg/graveyard.png', feet: 0.895 },
  pumpkin: { file: 'bg/pumpkin.png', feet: 0.9 },
  town: { file: 'bg/town.png', feet: 0.965 },
};

const MAGIC = ['magic/mc_1_bold.png', 'magic/mc_2_bold.png', 'magic/mc_3_bold.png'];
const CHAIN = 0.45;                                                 // 이어진 마법진이 다음 면으로 번지는 간격(초)

const img = {};
function image(name) {
  if (!img[name]) { const i = new Image(); i.src = BASE + name; img[name] = i; }
  return img[name].complete && img[name].naturalWidth ? img[name] : null;
}

const area = (c) => Math.abs(c.reduce((a, p, i) => { const q = c[(i + 1) % c.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// 면 → 역할과 위치 (출력 px)
function targetsOf(list, roles, theme, w, h) {
  const px = (c) => c.map(([x, y]) => [x * w, y * h]);
  const valid = list.filter((s) => s && Array.isArray(s.corners) && s.corners.length >= 3);
  const quads = valid.filter((s) => s.corners.length === 4 && s.shape !== 'ellipse');
  let bg = null;
  for (const s of quads) if (!roles?.[s.id] && (!bg || area(s.corners) > area(bg.corners))) bg = s;
  if (bg && area(bg.corners) < 0.25) bg = null;                       // 작은 사각형은 배경이 아니라 쏠 면
  const auto = theme === 'winter' ? WINTER_KINDS : KINDS;
  let nBall = 0, ground = null;
  const out = [];
  for (const s of valid) {
    const pick = roles && ROLE_SET.has(roles[s.id]) ? roles[s.id] : null;
    const c = px(s.corners);
    const ball = s.shape === 'ellipse' && c.length === 4;
    const role = pick || (s === bg ? 'bg' : ball ? auto[nBall++ % auto.length] : 'quad');
    if (role === 'bg') { const b = Math.max(...c.map((p) => p[1])); ground = ground == null ? b : Math.max(ground, b); continue; }
    if (role === 'skip') continue;
    const cx = c.reduce((a, p) => a + p[0], 0) / c.length, cy = c.reduce((a, p) => a + p[1], 0) / c.length;
    out.push({ id: s.id, role, c, cx, cy, ball: role !== 'wall' && role !== 'magic' && role !== 'quad' });
  }
  // 사각형끼리 꼭짓점이 맞닿으면 한 묶음. 자동(quad)은 묶음이면 마법진, 혼자면 형광 격자.
  const qs = out.filter((g) => !g.ball);
  const tol = Math.min(w, h) * 0.03;
  const touch = (a, b) => a.c.some((p) => b.c.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol));
  const grp = new Map();
  for (const g of qs) {
    if (grp.has(g)) continue;
    const set = [g]; grp.set(g, set);
    for (let k = 0; k < set.length; k++) for (const o of qs) if (!grp.has(o) && touch(set[k], o)) { grp.set(o, set); set.push(o); }
  }
  for (const g of qs) if (g.role === 'quad') g.role = grp.get(g).length > 1 ? 'magic' : 'wall';
  // 마법진 면들은 묶음마다 과녁 하나로 합친다 (고양이는 한 번만 쏜다)
  const done = new Set(), res = [];
  for (const g of out) {
    if (g.role !== 'magic') { res.push(g); continue; }
    if (done.has(g)) continue;
    const faces = grp.get(g).filter((o) => o.role === 'magic');
    faces.forEach((o) => done.add(o));
    const pts = faces.flatMap((o) => o.c);
    // 켜지는 차례: 가장 왼쪽 아래 면부터, 맞닿은 면을 따라 번짐
    const order = [faces.reduce((a, b) => (b.cx - b.cy < a.cx - a.cy ? b : a))];
    const cost = (a) => Math.min(...order.map((o) => Math.hypot(o.cx - a.cx, o.cy - a.cy) - (touch(o, a) ? 1e6 : 0)));
    while (order.length < faces.length) order.push(faces.filter((o) => !order.includes(o)).sort((a, b) => cost(a) - cost(b))[0]);
    res.push({ id: g.id, role: 'magic', faces: order, ball: false,
      cx: pts.reduce((a, p) => a + p[0], 0) / pts.length, cy: pts.reduce((a, p) => a + p[1], 0) / pts.length });
  }
  res.sort((a, b) => a.cx - b.cx || a.cy - b.cy);                     // 왼쪽부터 차례로
  return { list: res, ground };
}

// 고양이 일정: 걷기(from→to) · 쏘기(target) 를 차례로
function planOf(targets, w, catH, speed) {
  const v = catH * 0.4 * speed;                                         // 초당 걷는 거리
  const reach = catH * 0.8;                                             // 과녁보다 이만큼 왼쪽에 서서 쏜다
  const segs = [];
  let x = -catH * 0.9, t = 0;
  const walk = (to) => { const d = Math.abs(to - x); if (d < 1) return; segs.push({ kind: 'walk', t0: t, t1: t + d / v, x0: x, x1: to }); t += d / v; x = to; };
  for (const g of targets) {
    walk(clamp(g.cx - reach, catH * 0.65, w - catH * 0.9));
    segs.push({ kind: 'cast', t0: t, t1: t + CAST_LEN, x0: x, x1: x, target: g, hit: t + FIRE_AT + FLY });
    g.hit = t + FIRE_AT + FLY;
    t += CAST_LEN + 0.25;
    segs.push({ kind: 'idle', t0: t - 0.25, t1: t, x0: x, x1: x });
  }
  walk(w + catH * 0.9);
  return { segs, end: t };
}

let cache = { key: '', plan: null, tg: null };

export default {
  id: 'catwitch',
  name: '고양이 마녀 (할로윈)',
  desc: '고양이 마녀가 벽 아래를 걸어 다니며 매핑한 면에 지팡이로 마법을 쏨. 맞은 구체엔 할로윈 캐릭터, 사각형엔 형광 격자·슬라임 또는 이어지는 마법진',
  mode: 'global',
  params: PARAMS,
  perSurface: {
    key: 'roles', label: '면별 역할', hint: '자동 = 원은 차례로 할로윈 캐릭터, 가장 큰 사각형은 배경, 혼자 있는 사각형은 형광 격자, 꼭짓점을 맞대고 이어 붙인 사각형들은 마법진', empty: '면이 없어요.',
    options: ROLES,
    filter: (s) => !!s,
  },
  loopLen(f) { return cache.plan ? cache.plan.end + readParams(PARAMS, f && f.params).hold : 0; },
  draw(f) {
    const p = readParams(PARAMS, f.params);
    const { ctx, w, h } = f;
    if (!(w > 2 && h > 2)) return;
    if (typeof document === 'undefined') return;                        // 브라우저 밖(테스트)에서는 그림을 못 불러온다
    const roles = f.params && typeof f.params.roles === 'object' ? f.params.roles : null;
    const list = Array.isArray(f.surfaces) ? f.surfaces : [];
    const key = JSON.stringify([w, h, p.size, p.speed, p.theme, roles, list.map((s) => s && [s.id, s.shape, s.corners])]);
    if (key !== cache.key) {
      const tg = targetsOf(list, roles, p.theme, w, h);
      const catH = h * p.size;
      cache = { key, tg, catH, plan: planOf(tg.list, w, catH, p.speed) };
      globalThis.__catwitch = cache;                                  // 확인용 (_catfx.html 이 시간표를 보여 줌)
    }
    const { tg, catH, plan } = cache;
    const loop = plan.end + p.hold;
    const t = ((f.t % loop) + loop) % loop;
    const fade = 1 - smoother((t - (loop - 1)) / 1);                    // 끝나기 1초 전부터 모두 사라짐
    const fadeIn = smoother(t / 1);
    const bgDef = BGS[p.bg];
    const bgImg = bgDef ? image(bgDef.file) : null;
    let ground = (tg.ground != null ? tg.ground : h) - h * 0.03;
    if (bgDef) {
      // 벽 전체에 꽉 차게(비율 유지, 넘치는 쪽은 잘림) — 출력 화면 기준
      const iw = bgImg ? bgImg.naturalWidth : 1376, ih = bgImg ? bgImg.naturalHeight : 768;
      const k = Math.max(w / iw, h / ih), ox = (w - iw * k) / 2, oy = (h - ih * k) / 2;
      ground = oy + ih * k * bgDef.feet;
      if (bgImg) { ctx.save(); ctx.globalAlpha = fade * fadeIn; ctx.drawImage(bgImg, ox, oy, iw * k, ih * k); ctx.restore(); }
    }
    ground -= h * p.floor;

    // 1) 맞은 면
    const bp = readParams(BALLOON_PARAMS, { stem: true });
    for (const g of tg.list) {
      if (t < g.hit) continue;
      ctx.save();
      ctx.globalAlpha = fade;
      if (g.ball) drawBall(ctx, g, t);
      else if (g.role === 'magic') drawMagic(ctx, g, t);
      else drawQuad(ctx, g, t, bp);
      ctx.restore();
    }
    // 2) 고양이와 날아가는 마법
    const seg = plan.segs.find((s) => t >= s.t0 && t < s.t1) || null;
    if (seg) drawCat(ctx, seg, t, plan, catH, ground);
    for (const s of plan.segs) if (s.kind === 'cast' && t >= s.t0 + FIRE_AT && t < s.hit + 0.15) drawBolt(ctx, s, t, catH, ground);
  },
};

// 구체: 맞으면 번쩍이며 캐릭터가 부풀어 나타난다
function drawBall(ctx, g, t) {
  const [tl, tr, br, bl] = g.c;
  const ex = [((tr[0] + br[0]) - (tl[0] + bl[0])) / 4, ((tr[1] + br[1]) - (tl[1] + bl[1])) / 4];
  const ey = [((bl[0] + br[0]) - (tl[0] + tr[0])) / 4, ((bl[1] + br[1]) - (tl[1] + tr[1])) / 4];
  ctx.transform(ex[0], ex[1], ey[0], ey[1], g.cx, g.cy);
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.clip();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const age = t - g.hit;
  drawCharacter(ctx, g.role, t, hashIdx(g.id), age);
  const flash = Math.exp(-age / 0.16);
  if (flash > 0.01) { ctx.fillStyle = css(WHITE, 0.95 * flash); ctx.fillRect(-1.1, -1.1, 2.2, 2.2); }
}

// 사각형: 풍선 쇼의 벽(아래에서 차오르는 형광 격자 → 슬라임 줄기)을 면 모양에 맞춰 그린다
function drawQuad(ctx, g, t, bp) {
  const [tl, tr, , bl] = g.c;
  ctx.beginPath(); g.c.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
  const W = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]), H = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  if (W < 2 || H < 2) return;
  ctx.transform((tr[0] - tl[0]) / W, (tr[1] - tl[1]) / W, (bl[0] - tl[0]) / H, (bl[1] - tl[1]) / H, tl[0], tl[1]);
  drawWall({ ctx, w: W, h: H, t, i: 0, n: 1 }, { ...bp, wallAt: g.hit, swapAt: g.hit + 2.5 });
  const flash = Math.exp(-(t - g.hit) / 0.16);
  if (flash > 0.01) { ctx.fillStyle = css(WHITE, 0.8 * flash); ctx.fillRect(0, 0, W, H); }
}

// 마법진 묶음: 맞은 면부터 이어진 면을 따라 차례로, 시계 방향으로 둥글게 그려지며 나타난다
function drawMagic(ctx, g, t) {
  g.faces.forEach((face, k) => {
    const t0 = g.hit + k * CHAIN;
    if (k > 0 && t >= t0 - CHAIN && t < t0) {                         // 앞 면에서 다음 면으로 번지는 반짝이
      const a = g.faces[k - 1], u = (t - (t0 - CHAIN)) / CHAIN;
      const r0 = Math.min(...face.c.map((p) => Math.hypot(p[0] - face.cx, p[1] - face.cy))) * 0.14;
      for (let j = 0; j < 6; j++) {
        const uu = clamp(u - j * 0.06), x = a.cx + (face.cx - a.cx) * uu, y = a.cy + (face.cy - a.cy) * uu;
        ctx.fillStyle = css(BOLT_COL[j % 3], 1 - j / 6);
        star(ctx, x, y, r0 * (1 - j / 7), r0 * 0.4 * (1 - j / 7), 4);
      }
    }
    if (t < t0) return;
    const pic = image(MAGIC[k % MAGIC.length]); if (!pic) return;
    const age = t - t0;
    const tex = magicTex(k, pic, age);
    ctx.save();
    ctx.beginPath(); face.c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
    ctx.fillStyle = '#000'; ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    warpQuad(ctx, tex, face.c);
    ctx.globalCompositeOperation = 'source-over';
    const flash = Math.exp(-age / 0.16);
    if (flash > 0.01) { ctx.fillStyle = css(WHITE, 0.8 * flash); ctx.fill(); }
    ctx.restore();
  });
}

// 마법진 한 장: 위에서부터 시계 방향으로 쓸며 그려지고(0.9초), 그 뒤엔 천천히 숨 쉬듯 밝아졌다 어두워짐
const TEX = 512, texCanvas = [];
function magicTex(k, pic, age) {
  let c = texCanvas[k];
  if (!c) { c = document.createElement('canvas'); c.width = c.height = TEX; texCanvas[k] = c; }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#000'; x.fillRect(0, 0, TEX, TEX);
  const sweep = smoother(age / 0.9) * TAU, drawing = sweep < TAU - 1e-3;
  x.save();
  if (drawing) { x.beginPath(); x.moveTo(TEX / 2, TEX / 2); x.arc(TEX / 2, TEX / 2, TEX, -Math.PI / 2, -Math.PI / 2 + sweep); x.closePath(); x.clip(); }
  x.globalAlpha = age < 0.9 ? 1 : 0.72 + 0.28 * Math.cos((age - 0.9) * 2.4 + k);
  x.drawImage(pic, 0, 0, TEX, TEX);
  x.restore();
  if (drawing) {                                                    // 쓸고 지나가는 빛줄기
    const a = -Math.PI / 2 + sweep;
    x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 6; x.lineCap = 'round';
    x.beginPath(); x.moveTo(TEX / 2, TEX / 2); x.lineTo(TEX / 2 + Math.cos(a) * TEX * 0.72, TEX / 2 + Math.sin(a) * TEX * 0.72); x.stroke();
  }
  return c;
}

// 정사각형 그림을 사각형 면에 원근대로 붙인다 (격자로 잘라 세모마다 평행 변환)
function warpQuad(ctx, src, quad, N = 8) {
  const S = src.width, Hm = solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], quad);
  if (!Hm) return;
  const P = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(applyH(Hm, [i / N, j / N]));
  const at = (i, j) => P[j * (N + 1) + i];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const s00 = [i / N * S, j / N * S], s10 = [(i + 1) / N * S, j / N * S], s01 = [i / N * S, (j + 1) / N * S], s11 = [(i + 1) / N * S, (j + 1) / N * S];
    tri(ctx, src, s00, s10, s11, at(i, j), at(i + 1, j), at(i + 1, j + 1));
    tri(ctx, src, s00, s11, s01, at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
}
function tri(ctx, src, s0, s1, s2, d0, d1, d2) {
  const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3;
  const grow = (p) => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy) || 1; return [p[0] + dx / L * 0.7, p[1] + dy / L * 0.7]; };
  const e0 = grow(d0), e1 = grow(d1), e2 = grow(d2);                 // 이음매가 안 보이게 살짝 키워서 자름
  const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
  if (!den) return;
  const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
  const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
  const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
  const d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
  const e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - d * s0[1];
  ctx.save();
  ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.closePath(); ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}

function hashIdx(id) { let k = 0; for (const ch of String(id)) k = (k * 31 + ch.charCodeAt(0)) % 997; return k; }

function castFrame(u) { let acc = 0; for (let i = 0; i < CAST.hold.length; i++) { acc += CAST.hold[i]; if (u < acc) return i; } return CAST.hold.length - 1; }

// 걸은 시간의 합 (다리는 걸을 때만 움직인다)
function walkedBefore(plan, t) {
  let s = 0;
  for (const g of plan.segs) if (g.kind === 'walk') s += Math.max(0, Math.min(t, g.t1) - g.t0);
  return s;
}

function drawCat(ctx, seg, t, plan, catH, ground) {
  if (seg.kind === 'walk') {
    const sheet = image(WALK.file); if (!sheet) return;
    const u = (t - seg.t0) / (seg.t1 - seg.t0), x = seg.x0 + (seg.x1 - seg.x0) * u;
    const fr = Math.floor(((walkedBefore(plan, t) % STEP) / STEP) * WALK.n) % WALK.n;
    const k = catH / WALK.body;
    ctx.save(); ctx.translate(x, ground); ctx.scale(seg.x1 < seg.x0 ? -k : k, k);
    ctx.drawImage(sheet, (fr % WALK.cols) * WALK.fw, Math.floor(fr / WALK.cols) * WALK.fh, WALK.fw, WALK.fh, -WALK.foot[0], -WALK.foot[1], WALK.fw, WALK.fh);
    ctx.restore();
  } else {
    const sheet = image(CAST.file); if (!sheet) return;
    const fr = seg.kind === 'cast' ? castFrame(t - seg.t0) : CAST.hold.length - 1;
    const k = catH / CAST.body;
    ctx.save(); ctx.translate(seg.x0, ground); ctx.scale(k, k);
    ctx.drawImage(sheet, fr * CAST.fw, 0, CAST.fw, CAST.fh, -CAST.foot[0], -CAST.foot[1], CAST.fw, CAST.fh);
    ctx.restore();
  }
}

// 지팡이 별에서 과녁까지 휘어 날아가는 별 + 반짝이 꼬리
const BOLT_COL = [[255, 226, 40], [255, 38, 214], [124, 232, 52], [255, 255, 255]];
function drawBolt(ctx, s, t, catH, ground) {
  const k = catH / CAST.body;
  const a = [s.x0 + (CAST.star[0] - CAST.foot[0]) * k, ground + (CAST.star[1] - CAST.foot[1]) * k];
  const b = [s.target.cx, s.target.cy];
  const lift = Math.min(catH * 0.8, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.35);
  const at = (u) => {
    const m = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - lift];
    const q = 1 - u;
    return [q * q * a[0] + 2 * q * u * m[0] + u * u * b[0], q * q * a[1] + 2 * q * u * m[1] + u * u * b[1]];
  };
  const u = clamp((t - (s.t0 + FIRE_AT)) / FLY);
  const R = catH * 0.07;
  ctx.save();
  ctx.lineCap = 'round';
  // 꼬리: 지나온 길 위의 반짝이들 (뚝뚝 끊기는 손그림 느낌으로 1/12초마다 바뀜)
  const tq = Math.floor(t * 12);
  for (let j = 0; j < 14; j++) {
    const uu = u - j * 0.035; if (uu <= 0) break;
    const [x, y] = at(uu);
    const r = R * (1 - j / 14) * (0.5 + 0.5 * ((tq * 7 + j * 13) % 5) / 4);
    const col = BOLT_COL[(j + tq) % BOLT_COL.length];
    ctx.fillStyle = css(col, 0.9 * (1 - j / 14));
    star(ctx, x + Math.sin(j * 2.1 + tq) * R * 0.6, y + Math.cos(j * 1.7 + tq) * R * 0.6, r, r * 0.4, 4);
  }
  if (u < 1) {
    const [x, y] = at(u);
    ctx.fillStyle = css([255, 226, 40]); ctx.strokeStyle = css([60, 16, 70]); ctx.lineWidth = Math.max(1.5, R * 0.18);
    star(ctx, x, y, R * 1.3, R * 0.55, 5, t * 9, true);
  } else {
    // 맞는 순간: 터지는 별 조각
    const e = clamp((t - s.hit) / 0.15);
    for (let j = 0; j < 10; j++) {
      const ang = (j / 10) * TAU + 0.3;
      ctx.fillStyle = css(BOLT_COL[j % 3], 1 - e);
      star(ctx, b[0] + Math.cos(ang) * catH * 0.5 * e, b[1] + Math.sin(ang) * catH * 0.5 * e, R * 0.8, R * 0.3, 4);
    }
  }
  ctx.restore();
}

function star(ctx, x, y, R, r, n, rot = -Math.PI / 2, stroke = false) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n, rr = i % 2 ? r : R;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  if (stroke) ctx.stroke();
}
