// 문 포털 — 문 면에 테마별 반복 영상을 꽉 채워 재생 (할로윈 = 박쥐 떼, 크리스마스 = 하늘을 건너는 겨울 고래)
//   영상은 2:3 세로(1080×1620, 6초 반복). 문 면 비율이 달라도 가운데를 기준으로 꽉 채운다(cover).
//   장면 설정의 '면별' 표에서 문 면을 '문 · 포털 영상'으로 고르면 나온다.
import { smoothstep } from './_shared.js';

const BASE = '/_sian/door/';
const DOOR_VIDEO = { halloween: 'door_hw_bats.mp4', winter: 'door_xm_whale.mp4' };
const vids = {};

function doorVideo(theme) {
  if (typeof document === 'undefined') return null;
  const name = DOOR_VIDEO[theme] || DOOR_VIDEO.halloween;
  for (const k in vids) if (k !== name && !vids[k].paused) vids[k].pause();   // 안 보이는 테마 영상은 멈춤
  let v = vids[name];
  if (!v) {
    v = document.createElement('video');
    Object.assign(v, { src: BASE + name, muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
    v.play().catch(() => {});
    vids[name] = v;
  }
  if (v.error) return null;
  if (v.paused && v.readyState >= 2) v.play().catch(() => {});
  return v.readyState >= 2 && v.videoWidth ? v : null;
}

export function drawDoor(f, theme, age) {
  const { ctx, w, h } = f;
  const v = doorVideo(theme);
  const a = smoothstep(0, 0.8, age);
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (v) {
    const vr = v.videoWidth / v.videoHeight;
    let dw = w, dh = w / vr;
    if (dh < h) { dh = h; dw = h * vr; }
    ctx.globalAlpha = a;
    ctx.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.globalAlpha = 1;
  }
  // 문틀 안쪽 그림자: 영상이 문 너머로 깊게 이어져 보이게
  const m = Math.min(w, h) * 0.08;
  const edge = (x0, y0, x1, y1, x, y, ww, hh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, ww, hh);
  };
  edge(0, 0, m, 0, 0, 0, m, h);
  edge(w, 0, w - m, 0, w - m, 0, m, h);
  edge(0, 0, 0, m, 0, 0, w, m);
  ctx.restore();
}
