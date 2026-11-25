// 면끼리 주고받는 효과(전체 모드)가 같이 쓰는 도구 — 면 위치를 출력 px 로 정리하고,
// "누가 누구에게 넘기는가" 순서를 정한다. 순서는 면 배치로만 정해지는 64칸짜리 고리라
// 같은 시각이면 언제 그려도 같은 그림(상태 없음, 계산 결과만 캐시).
import { isPoly, frameOf, hash, hashStr, quadFrame } from './_shared.js';

// 켜진 면들: P(꼭짓점 px), c(중심 px), r(중심에서 가장 가까운 변까지 = 면 안에 들어가는 원 반지름),
// au·av(면의 가로·세로 축 벡터 px), id
export function facesPx(f) {
  const toPx = typeof f.toPx === 'function' ? f.toPx : ([x, y]) => [x * f.w, y * f.h];
  const list = Array.isArray(f.surfaces) ? f.surfaces : [];
  const out = [];
  for (const s of list) {
    if (!s || !isPoly(s.corners)) continue;
    const P = s.corners.map(toPx);
    if (P.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) continue;
    const c = [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length];
    let r = Infinity;
    for (let k = 0; k < P.length; k++) {
      const a = P[k], b = P[(k + 1) % P.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > 1e-6) r = Math.min(r, Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L);
    }
    if (!(r > 0.5) || !Number.isFinite(r)) continue;
    const q = quadFrame(frameOf(P)); // 삼각형·다각형은 감싸는 상자의 축
    out.push({ id: String(s.id ?? out.length), P, c, r, au: q.au, av: q.av, i: out.length });
  }
  return out;
}

export function polyPath(ctx, P) {
  ctx.beginPath();
  ctx.moveTo(P[0][0], P[0][1]);
  for (let k = 1; k < P.length; k++) ctx.lineTo(P[k][0], P[k][1]);
  ctx.closePath();
}

const CYCLE = 64;
const cache = new Map();

// 주고받는 순서 (면 번호 배열, 길이 64, 앞뒤가 같은 면인 적 없음 — 고리의 끝과 처음도).
// near: 주로 가까운 면에게 넘김(바로 전 면에게 되돌려 주는 건 피함), 아니면 아무 면에게나.
export function hopOrder(faces, near) {
  const n = faces.length;
  if (n < 2) return null;
  const key = (near ? 'n|' : 'r|') + faces.map((F) => `${F.id}:${Math.round(F.c[0])},${Math.round(F.c[1])}`).join(';');
  let seq = cache.get(key);
  if (seq) return seq;
  const seed = hashStr(key);
  const dist = (a, b) => Math.hypot(faces[a].c[0] - faces[b].c[0], faces[a].c[1] - faces[b].c[1]);
  seq = [Math.floor(hash(seed, 0, 1) * n)];
  for (let j = 1; j < CYCLE; j++) {
    const cur = seq[j - 1], prev = j > 1 ? seq[j - 2] : -1;
    let cand = [];
    for (let m = 0; m < n; m++) if (m !== cur) cand.push(m);
    if (near) {
      cand.sort((a, b) => dist(cur, a) - dist(cur, b));
      const noBack = cand.filter((m) => m !== prev);
      const pool = (noBack.length ? noBack : cand).slice(0, 2);
      cand = hash(seed, j, 7) < 0.15 ? cand : pool;   // 가끔은 먼 면에게도
    }
    if (j === CYCLE - 1) { const ok = cand.filter((m) => m !== seq[0]); if (ok.length) cand = ok; }
    seq.push(cand[Math.floor(hash(seed, j, 3) * cand.length)]);
  }
  if (cache.size > 32) cache.clear();
  cache.set(key, seq);
  return seq;
}

export function nodeAt(seq, k) {
  return seq ? seq[((k % CYCLE) + CYCLE) % CYCLE] : 0;
}
