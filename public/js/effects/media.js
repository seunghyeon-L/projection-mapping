// 이미지·영상 — 면마다(또는 무더기 전체에 펼쳐서) 미디어를 붙인다.
// params.file 이 기본, params.bySurface[면 id] 가 있으면 그 면만 덮어쓴다. 준비 안 됐으면 아무것도 안 그림.
// 켄번스: 장면 길이 동안 아주 천천히 확대·이동 (길게 머물면 다시 천천히 돌아옴 — 튀지 않음).
import { ASPECT, TAU, cornersOf, quadFrame, readParams, boundsPx, isPoly, frameOf } from './_shared.js';

const PARAMS = [
  { key: 'file', label: '파일', type: 'media', default: '' },
  { key: 'fit', label: '맞춤', type: 'select', default: 'cover', options: [
    { value: 'cover', label: '꽉 채우기' },
    { value: 'contain', label: '전체 보이기' },
    { value: 'stretch', label: '늘려 맞추기' },
  ] },
  { key: 'layout', label: '배치', type: 'select', default: 'face', options: [
    { value: 'face', label: '면마다 따로' },
    { value: 'span', label: '박스 전체에 펼치기' },
    { value: 'box', label: '박스별로 펼치기' },
  ] },
  { key: 'scale', label: '크기', type: 'range', min: 0.5, max: 1.5, step: 0.01, default: 1 },
  { key: 'kenburns', label: '천천히 움직이기', type: 'checkbox', default: true },
  { key: 'amount', label: '움직임 정도', type: 'range', min: 0, max: 0.3, step: 0.01, default: 0.08 },
];

function sizeOf(m) {
  const w = m.videoWidth || m.naturalWidth || m.width || 0;
  const h = m.videoHeight || m.naturalHeight || m.height || 0;
  return [Number(w) || 0, Number(h) || 0];
}

// 상자 (bw, bh) 안에 그림 (iw, ih) 을 맞춘 크기
function fitSize(fit, iw, ih, bw, bh) {
  if (fit === 'stretch') return [bw, bh];
  const s = fit === 'contain' ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih);
  return [iw * s, ih * s];
}

// 전체(global) 모드 — "박스 전체에 펼치기". 출력 공간에 그대로 그리므로 원근으로 맞춘 면들 사이 이음매에서
// 그림이 정확히 이어진다 (면 캔버스에 아핀 근사로 그리면 평행사변형이 아닌 실제 면에서 어긋남).
function drawSpanGlobal(f, p, kb, z) {
  const { ctx, w, h } = f;
  const by = p.bySurface && typeof p.bySurface === 'object' ? p.bySurface : null;
  const toPx = typeof f.toPx === 'function' ? f.toPx : ([x, y]) => [x * w, y * h];
  const list = Array.isArray(f.surfaces) ? f.surfaces : [];

  const img = p.file ? f.media(p.file) : null;
  const [iw, ih] = img ? sizeOf(img) : [0, 0];

  if (iw > 0 && ih > 0) {
    // 1) 무더기 전체(bounds)에 한 장
    const B = boundsPx(f);
    let [dw, dh] = fitSize(p.fit, iw, ih, B.w, B.h);
    dw *= z; dh *= z;
    const ang = f.rand(17) * TAU;
    const cx = B.cx + (Math.cos(ang) * kb * Math.max(0, dw - B.w)) / 2;
    const cy = B.cy + (Math.sin(ang) * kb * Math.max(0, dh - B.h)) / 2;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  }

  // 2) 면별로 다른 파일을 지정한 면: 그 면만 잘라 검게 지우고 그 면에 맞춰 (면 모양의 평행사변형 근사)
  if (!by) return;
  list.forEach((s, i) => {
    const own = s && typeof by[s.id] === 'string' ? by[s.id] : '';
    if (!own || !isPoly(s.corners)) return;
    const P = s.corners.map(toPx);           // 실제 모양으로 잘라 냄 (삼각형·다각형 포함)
    if (P.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return;
    ctx.save();
    ctx.beginPath();
    P.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const m = f.media(own);
    const [mw, mh] = m ? sizeOf(m) : [0, 0];
    const q = quadFrame(frameOf(P));                 // px 단위: 중심 c, 축 au·av (다각형은 감싸는 상자)
    const fw = Math.hypot(q.au[0], q.au[1]), fh = Math.hypot(q.av[0], q.av[1]);
    if (mw > 0 && mh > 0 && fw > 0.5 && fh > 0.5) {
      // (0..fw, 0..fh) 상자 → 면 평행사변형
      ctx.transform(q.au[0] / fw, q.au[1] / fw, q.av[0] / fh, q.av[1] / fh,
        q.c[0] - q.au[0] / 2 - q.av[0] / 2, q.c[1] - q.au[1] / 2 - q.av[1] / 2);
      let [dw, dh] = fitSize(p.fit, mw, mh, fw, fh);
      dw *= z; dh *= z;
      const ang = f.rand(17 + i * 31) * TAU;
      const cx = fw / 2 + (Math.cos(ang) * kb * Math.max(0, dw - fw)) / 2;
      const cy = fh / 2 + (Math.sin(ang) * kb * Math.max(0, dh - fh)) / 2;
      ctx.drawImage(m, cx - dw / 2, cy - dh / 2, dw, dh);
    }
    ctx.restore();
  });
}

export default {
  id: 'media',
  name: '이미지·영상',
  desc: '면마다 이미지나 영상을 붙임. 면별로 다른 파일도 지정 가능',
  mode: 'surface',
  // "박스 전체에 펼치기"는 출력 공간(전체 모드)에서 그린다 — 렌더러가 장면마다 물어봄
  modeFor: (params) => (params && params.layout === 'span' ? 'global' : 'surface'),
  params: PARAMS,
  draw(f) {
    const p = readParams(PARAMS, f.params);
    if (!f.surface && Array.isArray(f.surfaces)) {
      // 전체 모드로 불림 (박스 전체에 펼치기)
      if (typeof f.media !== 'function') return;
      const dur = Math.max(1, f.dur || 10);
      const kb = p.kenburns ? 0.5 - 0.5 * Math.cos((Math.PI * f.t) / dur) : 0;
      f.ctx.save();
      try { drawSpanGlobal(f, p, kb, (1 + p.amount * kb) * p.scale); } finally { f.ctx.restore(); }
      return;
    }
    const by = p.bySurface && typeof p.bySurface === 'object' ? p.bySurface : null;
    const sid = f.surface && f.surface.id;
    const own = by && sid != null && typeof by[sid] === 'string' && by[sid] ? by[sid] : '';
    const name = own || p.file;
    if (!name || typeof f.media !== 'function') return;
    const img = f.media(name);
    if (!img) return;
    const [iw, ih] = sizeOf(img);
    if (!(iw > 0 && ih > 0)) return;

    const { ctx, w, h } = f;
    const dur = Math.max(1, f.dur || 10);
    // 0 → 1 (장면 끝) → 0 … 코사인이라 양 끝에서 멈칫하지 않음
    const kb = p.kenburns ? 0.5 - 0.5 * Math.cos((Math.PI * f.t) / dur) : 0;
    const z = (1 + p.amount * kb) * p.scale; // 크기 < 1 이면 가장자리가 덜 잘림 (대신 위아래에 검은 띠)
    const span = p.layout === 'span' && !own;
    const ang = f.rand(span ? 17 : 17 + (f.i || 0) * 31) * TAU;
    const px = Math.cos(ang) * kb, py = Math.sin(ang) * kb; // 이동 방향(-1..1)

    ctx.save();
    const S = f.strip;
    if (p.layout === 'box' && !own && S && S.len > 0.5 && S.W > 0.5 && S.H > 0.5) {
      // 박스별로 펼치기: 같은 박스의 면들을 펼쳐 이은 한 화면(W×H)에 영상 한 장을 맞추고,
      // 이 면은 그중 자기 몫([off, off+len])만 자기 캔버스에 그린다 → 면 모양(원근)대로 펴져서 모서리에서 이어짐
      let [dw, dh] = fitSize(p.fit, iw, ih, S.W, S.H);
      dw *= z; dh *= z;
      const gAng = f.rand(17 + (Number(f.box) || 0) * 31) * TAU; // 묶음 안 면들이 같은 방향으로 움직이게
      const cx = S.W / 2 + (Math.cos(gAng) * kb * Math.max(0, dw - S.W)) / 2;
      const cy = S.H / 2 + (Math.sin(gAng) * kb * Math.max(0, dh - S.H)) / 2;
      if (S.dir === 'h') ctx.transform(w / S.len, 0, 0, h / S.H, (-S.off * w) / S.len, 0);
      else ctx.transform(w / S.W, 0, 0, h / S.len, 0, (-S.off * h) / S.len);
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else if (span) {
      // 무더기 전체(bounds)에 한 장을 맞추고, 이 면의 캔버스로 옮기는 아핀 변환을 건다
      const B = f.bounds && Number.isFinite(f.bounds.minX) ? f.bounds : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
      const bw = Math.max(1e-6, B.maxX - B.minX), bh = Math.max(1e-6, B.maxY - B.minY);
      let [dw, dh] = fitSize(p.fit, iw, ih, bw * ASPECT, bh); // 물리 단위에서 맞춤
      dw = (dw * z) / ASPECT; dh *= z;
      const cx = (B.minX + B.maxX) / 2 + (px * Math.max(0, dw - bw)) / 2;
      const cy = (B.minY + B.maxY) / 2 + (py * Math.max(0, dh - bh)) / 2;
      const q = quadFrame(cornersOf(f));
      const [a, b] = q.au, [c, d] = q.av; // 출력 = c0 + au·(u−½) + av·(v−½)
      const det = a * d - c * b;
      if (Math.abs(det) < 1e-12) { ctx.restore(); return; }
      const i00 = d / det, i01 = -c / det, i10 = -b / det, i11 = a / det;
      ctx.transform(
        w * i00, h * i10, w * i01, h * i11,
        w / 2 - w * (i00 * q.c[0] + i01 * q.c[1]),
        h / 2 - h * (i10 * q.c[0] + i11 * q.c[1]),
      );
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      let [dw, dh] = fitSize(p.fit, iw, ih, w, h);
      dw *= z; dh *= z;
      const cx = w / 2 + (px * Math.max(0, dw - w)) / 2;
      const cy = h / 2 + (py * Math.max(0, dh - h)) / 2;
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    }
    ctx.restore();
  },
};
