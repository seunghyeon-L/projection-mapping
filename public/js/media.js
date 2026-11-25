// media.js — 업로드된 이미지·영상 요소 캐시. 효과는 f.media(name) 으로 "그릴 준비가 된" 요소만 받는다.
// 영상은 음소거·반복 재생, 한동안 안 쓰이면 일시정지, 오래 안 쓰이면 메모리에서 해제.

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v']);

export function mediaType(name) {
  const m = /\.([^.]+)$/.exec(String(name || ''));
  const ext = m ? m[1].toLowerCase() : '';
  return IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : null;
}

export function mediaUrl(name) {
  return '/media/' + encodeURIComponent(name);
}

// 그릴 수 있는 원본 크기 (없으면 0)
export function mediaSize(el) {
  if (!el) return { w: 0, h: 0 };
  return { w: el.videoWidth || el.naturalWidth || el.width || 0, h: el.videoHeight || el.naturalHeight || el.height || 0 };
}

const PAUSE_AFTER = 3000;   // ms 동안 안 쓰인 영상은 일시정지
const RELEASE_AFTER = 60000; // ms 동안 안 쓰이고 재생 목록에도 없는 요소는 해제
const RETRY_AFTER = 10000;  // 로드 실패 후 다시 시도까지
const SNAP_MAX = 1280;      // 영상 예비 프레임의 최대 변(px)
const SNAP_EVERY = 2000;    // 평소 예비 프레임 갱신 간격(ms) — 끝 무렵에는 매 프레임

// still: true → 영상을 재생하지 않고 한 장면만 (조작 화면 미리보기가 출력 창에 해독·연결을 양보할 때)
export class MediaCache {
  constructor({ still = false } = {}) {
    this.still = !!still;
    this.map = new Map(); // name → { kind, el, used, pinned, failedAt, snap, snapCtx, snapAt, snapT }
    this.timer = typeof setInterval === 'function' && typeof document !== 'undefined'
      ? setInterval(() => this.sweep(), 1000) : 0;
  }

  _create(name) {
    const kind = mediaType(name);
    if (!kind || typeof document === 'undefined') return null;
    if (kind === 'image' && typeof Image === 'undefined') return null;
    const e = { kind, el: null, used: 0, pinned: 0, failedAt: 0, snap: null, snapCtx: null, snapAt: 0, snapT: -1 };
    if (kind === 'image') {
      const img = new Image();
      img.decoding = 'async';
      img.onerror = () => { e.failedAt = performance.now(); };
      img.src = mediaUrl(name);
      e.el = img;
    } else {
      const v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.onerror = () => { e.failedAt = performance.now(); };
      if (this.still) {
        // 첫 장면 한 장만 (목록 썸네일과 같은 방식)
        v.preload = 'metadata';
        v.src = mediaUrl(name) + '#t=0.1';
      } else {
        // 재생은 get() 이 실제로 그릴 때 시작한다 (미리 불러 두기만 할 때는 처음 장면에서 멈춰 있게)
        v.loop = true;
        v.preload = 'auto';
        v.src = mediaUrl(name);
      }
      e.el = v;
    }
    this.map.set(name, e);
    return e;
  }

  _play(v) {
    try {
      const p = v.play();
      if (p && p.catch) p.catch(() => { /* 자동재생 거부 등 — 다음 프레임에 다시 시도 */ });
    } catch { /* 무시 */ }
  }

  // 지금 프레임을 작은 캔버스에 복사해 둔다. 반복 재생이 처음으로 되감기는 순간(탐색 중)이나 잠깐 끊길 때
  // 영상 요소는 그릴 프레임이 없어(readyState < 2) 면이 한두 프레임 검게 깜빡이므로, 그동안 이걸 대신 쓴다.
  _snap(e, now) {
    const v = e.el;
    if (e.snap && v.currentTime === e.snapT) return; // 같은 프레임
    const d = v.duration;
    const nearEnd = Number.isFinite(d) && d > 0 && v.currentTime > d - 0.4;
    if (e.snap && !nearEnd && now - e.snapAt < SNAP_EVERY) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    const k = Math.min(1, SNAP_MAX / Math.max(vw, vh, 1));
    const w = Math.max(1, Math.round(vw * k)), h = Math.max(1, Math.round(vh * k));
    try {
      if (!e.snap) {
        e.snap = document.createElement('canvas');
        e.snapCtx = e.snap.getContext('2d');
      }
      if (e.snap.width !== w || e.snap.height !== h) { e.snap.width = w; e.snap.height = h; }
      e.snapCtx.drawImage(v, 0, 0, w, h);
      e.snapAt = now;
      e.snapT = v.currentTime;
    } catch { /* 무시 — 다음에 다시 */ }
  }

  _entry(name, now) {
    let e = this.map.get(name);
    if (e && e.failedAt) {
      if (now - e.failedAt < RETRY_AFTER) return null;
      this.forget(name); // 다시 시도
      e = null;
    }
    return e || this._create(name);
  }

  // 그릴 준비가 됐으면 요소(또는 영상의 예비 프레임), 아니면 null.
  get(name) {
    if (!name || typeof name !== 'string') return null;
    const now = performance.now();
    const e = this._entry(name, now);
    if (!e) return null;
    e.used = now;
    const el = e.el;
    if (e.kind === 'image') return el.complete && el.naturalWidth > 0 ? el : null;
    if (this.still) return el.readyState >= 2 && el.videoWidth > 0 ? el : null;
    if (el.paused && !el.ended) this._play(el);
    if (el.readyState >= 2 && el.videoWidth > 0) {
      this._snap(e, now);
      return el;
    }
    return e.snap && e.snapAt ? e.snap : null;
  }

  // 곧 쓸 파일을 미리 불러 둔다 (다음 장면). 영상은 처음 장면에서 멈춰 대기 — 지금 화면에 쓰이는 중이면 건드리지 않음.
  prime(name) {
    if (!name || typeof name !== 'string') return;
    const now = performance.now();
    const e = this._entry(name, now);
    if (!e) return;
    e.pinned = now;
    if (e.kind !== 'video' || this.still || now - e.used < 500) return;
    try {
      if (!e.el.paused) e.el.pause();
      if (e.el.currentTime > 0.05) e.el.currentTime = 0;
    } catch { /* 무시 */ }
  }

  // 장면이 새로 시작할 때 영상을 처음부터 (지금 다른 장면이 그리는 중이면 그대로 둠)
  restart(name) {
    const e = this.map.get(name);
    if (!e || e.kind !== 'video' || this.still) return;
    if (performance.now() - e.used < 300) return;
    try { if (e.el.currentTime > 0.05) e.el.currentTime = 0; } catch { /* 무시 */ }
  }

  // 재생 목록이 쓰는 파일: 한동안 안 쓰여도 메모리에서 해제하지 않음 (한 바퀴가 길어도 다시 불러오느라 늦지 않게)
  pin(names) {
    const now = performance.now();
    for (const name of names || []) {
      const e = this.map.get(name);
      if (e) e.pinned = now;
    }
  }

  forget(name) {
    const e = this.map.get(name);
    if (!e) return;
    this.map.delete(name);
    e.snap = null; e.snapCtx = null;
    if (e.kind === 'video') {
      try { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); } catch { /* 무시 */ }
    } else {
      e.el.onerror = null;
      e.el.src = '';
    }
  }

  // 서버 목록에 없는 파일은 해제 (삭제됐거나 이름이 바뀜)
  prune(names) {
    const keep = new Set(names);
    for (const name of [...this.map.keys()]) if (!keep.has(name)) this.forget(name);
  }

  sweep() {
    const now = performance.now();
    for (const [name, e] of [...this.map]) {
      if (now - e.used > RELEASE_AFTER && now - e.pinned > RELEASE_AFTER) this.forget(name);
      else if (e.kind === 'video' && now - e.used > PAUSE_AFTER && !e.el.paused) {
        try { e.el.pause(); } catch { /* 무시 */ }
      }
    }
  }
}

// 페이지마다 하나 공유
export const mediaCache = new MediaCache();
