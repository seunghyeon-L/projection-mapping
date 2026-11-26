// editor.js — 면 모서리 드래그 편집 오버레이 (출력 화면 편집 모드 + 조작 화면 미리보기에서 공용).
// 컨테이너 위에 SVG 하나를 덮는다. 히트 판정은 JS 로 직접(요소들은 pointer-events:none) → 그림을 가리지 않음.
//  · 모서리 핸들 드래그 = 그 모서리 이동, 면 안쪽 드래그 = 면 전체 이동
//  · Shift = 미세(×0.25), ⌘/Ctrl = 겹친 모서리 함께 이동
//  · 자석: 끌다가 다른 면 꼭짓점 가까이 가면 저절로 딱 붙는다. Alt(Option)를 누른 채 끌면 안 붙음. S 키로도 붙일 수 있다
//  · 면은 삼각형·사각형·다각형(꼭짓점 3~16개): 변을 더블클릭하거나 + 키로 꼭짓점 추가, Delete 로 삭제
//  · 원 면은 바깥 사각형 꼭짓점 4개로 맞춘다 (꼭짓점 추가·삭제 없음)
//  · 레이어: 위 레이어의 면을 먼저 잡는다. 숨긴 레이어의 면은 보이지도 잡히지도 않는다(선택된 면 빼고)
//  · 키보드: 방향키 1px(Shift ×10), Tab/Shift+Tab 모서리 순환, [ ] 면 순환, Esc 선택 해제
// 선택은 BroadcastChannel('mapping-sel') 로 다른 창과 공유.

import { pointInQuad, surfaceValid, surfaceOutline, MIN_POINTS, MAX_POINTS } from './homography.js';

const NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#ffb020';
const BAD = '#ff4d4d';
const HIT_SEL = 14;   // 선택된 면 모서리 잡는 반경(px)
const HIT_OTHER = 10; // 다른 면 모서리
const SNAP = 12;      // 끌 때 저절로 붙는 자석 반경(화면 px). Alt 를 누르면 꺼짐
const SNAP_KEY = 40;  // S 키로 붙일 때 찾는 반경(출력 px)
const EDGE_HIT = 9;   // 변 더블클릭으로 꼭짓점 넣을 때 변까지 거리(화면 px)
const MOVE_THRESHOLD = 2; // 이만큼 움직여야 드래그로 봄(px)
const COINCIDE = 1.5; // 겹친 모서리로 보는 거리(px)
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export class Editor {
  // keyGate(): false 를 돌려주면 키보드(방향키·Tab·[ ]·Esc)를 받지 않는다
  //   — 조작 화면은 "미리보기를 누른 뒤"에만 키보드 편집을 허용해 ←/→ 장면 이동과 겹치지 않게 한다.
  constructor(container, store, { role = 'output', onSelect, keyGate } = {}) {
    this.container = container;
    this.store = store;
    this.role = role === 'preview' ? 'preview' : 'output';
    this.onSelect = typeof onSelect === 'function' ? onSelect : null;
    this.keyGate = typeof keyGate === 'function' ? keyGate : null;
    this.enabled = false;
    this.sel = { surfaceId: null, corner: -1 };
    this.drag = null;
    this.snapPt = null;
    this.hover = null;
    this.id = Math.random().toString(36).slice(2);
    this._renderQueued = false;
    this._inSelect = false;

    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mapping-editor');
    svg.setAttribute('preserveAspectRatio', 'none');
    Object.assign(svg.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '10',
      overflow: 'visible', touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', display: 'none',
    });
    this.svg = svg;
    container.appendChild(svg);

    // 포인터
    svg.addEventListener('pointerdown', (e) => this._down(e));
    svg.addEventListener('pointermove', (e) => this._move(e));
    svg.addEventListener('pointerup', (e) => this._up(e, false));
    svg.addEventListener('pointercancel', (e) => this._up(e, true));
    svg.addEventListener('lostpointercapture', (e) => { if (this.drag && e.pointerId === this.drag.pointerId) this._up(e, true); });
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('dblclick', (e) => this._dbl(e));
    svg.addEventListener('pointerleave', () => { if (!this.drag && this.hover) { this.hover = null; this._queue(); } });

    // 키보드 — 캡처 단계에서 먼저 받아, 처리한 키는 다른 단축키로 새지 않게
    this._onKey = (e) => this._key(e);
    addEventListener('keydown', this._onKey, true);

    // 상태·크기 변화 → 다시 그리기
    this.unsub = store.subscribe(() => {
      const st = store.get();
      if (this.sel.surfaceId && !st.surfaces.some((s) => s.id === this.sel.surfaceId)) {
        this._setSel(null, -1, 'state', true);
      }
      this._queue();
    });
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this._queue()) : null;
    if (this.ro) this.ro.observe(container);

    // 선택 공유
    this.chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mapping-sel') : null;
    if (this.chan) {
      this.chan.onmessage = (e) => {
        const m = e.data || {};
        if (m.from === this.id) return;
        if (m.type === 'sel') this._setSel(m.surfaceId || null, Number.isInteger(m.corner) ? m.corner : -1, 'remote', false);
        else if (m.type === 'req' && this.sel.surfaceId) this._post();
      };
      try { this.chan.postMessage({ type: 'req', from: this.id }); } catch { /* 무시 */ }
    }
  }

  setEnabled(on) {
    on = !!on;
    if (on === this.enabled) return;
    this.enabled = on;
    this.svg.style.display = on ? 'block' : 'none';
    if (!on && this.drag) this._up({ pointerId: this.drag.pointerId }, true);
    this._queue();
  }

  select(surfaceId, corner = -1) {
    this._setSel(surfaceId || null, surfaceId ? (Number.isInteger(corner) ? corner : -1) : -1, 'api', true);
  }

  get selection() {
    return { surfaceId: this.sel.surfaceId, corner: this.sel.corner };
  }

  destroy() {
    removeEventListener('keydown', this._onKey, true);
    if (this.unsub) this.unsub();
    if (this.ro) this.ro.disconnect();
    if (this.chan) this.chan.close();
    this.svg.remove();
  }

  // ───────────────────────── 선택 ─────────────────────────
  _setSel(surfaceId, corner, source, broadcast) {
    if (!Number.isInteger(corner) || corner < -1 || corner >= MAX_POINTS) corner = -1;
    if (this.sel.surfaceId === surfaceId && this.sel.corner === corner) return;
    this.sel = { surfaceId, corner };
    if (broadcast) this._post();
    this._queue();
    if (this.onSelect && !this._inSelect) {
      this._inSelect = true;
      try { this.onSelect({ ...this.sel }, source); } catch (err) { console.error(err); } finally { this._inSelect = false; }
    }
  }

  _post() {
    if (!this.chan) return;
    try { this.chan.postMessage({ type: 'sel', surfaceId: this.sel.surfaceId, corner: this.sel.corner, from: this.id }); } catch { /* 무시 */ }
  }

  // ───────────────────────── 좌표 ─────────────────────────
  _rect() {
    const r = this.container.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width || 1, h: r.height || 1 };
  }

  // 화면 px 거리 (정규화 좌표 두 점)
  _dpx(a, b, R) {
    return Math.hypot((a[0] - b[0]) * R.w, (a[1] - b[1]) * R.h);
  }

  // 보이는 면들, 쌓인 순서대로(아래 레이어 → 위 레이어, 같은 레이어 안에서는 목록 순서)
  _enabledSurfaces(st) {
    const layers = Array.isArray(st.layers) ? st.layers : [];
    const li = new Map(layers.map((l, i) => [l.id, i]));
    const hidden = new Set(layers.filter((l) => l.visible === false).map((l) => l.id));
    const order = (x) => (li.has(x.layer) ? li.get(x.layer) : 0);
    return st.surfaces
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => (s.enabled && !hidden.has(s.layer)) || s.id === this.sel.surfaceId)
      .sort((a, b) => order(a.s) - order(b.s) || a.i - b.i)
      .map(({ s }) => s);
  }

  // 포인터 위치(정규화)에서 무엇을 잡는지
  _hit(p, R) {
    const st = this.store.get();
    const list = this._enabledSurfaces(st);
    const selS = list.find((s) => s.id === this.sel.surfaceId);
    // 1) 선택된 면의 모서리
    if (selS) {
      let best = -1, bd = HIT_SEL;
      selS.corners.forEach((c, i) => { const d = this._dpx(p, c, R); if (d <= bd) { bd = d; best = i; } });
      if (best >= 0) return { surfaceId: selS.id, corner: best };
    }
    // 2) 다른 면 모서리 — 가까운 것, 포인터가 안쪽에 있는 면을 조금 우대
    let hit = null, score = Infinity;
    for (let k = list.length - 1; k >= 0; k--) {
      const s = list[k];
      if (!s.enabled) continue;
      const inside = pointInQuad(p, surfaceOutline(s));
      s.corners.forEach((c, i) => {
        const d = this._dpx(p, c, R);
        if (d > HIT_OTHER) return;
        const sc = d - (inside ? 6 : 0);
        if (sc < score) { score = sc; hit = { surfaceId: s.id, corner: i }; }
      });
    }
    if (hit) return hit;
    // 3) 면 안쪽 — 선택된 면 우선, 아니면 위에 그려진(배열 뒤쪽) 면
    if (selS && pointInQuad(p, surfaceOutline(selS))) return { surfaceId: selS.id, corner: -1 };
    for (let k = list.length - 1; k >= 0; k--) {
      if (list[k].enabled && pointInQuad(p, surfaceOutline(list[k]))) return { surfaceId: list[k].id, corner: -1 };
    }
    return null;
  }

  // ───────────────────────── 포인터 ─────────────────────────
  _down(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.drag) return;
    const R = this._rect();
    const p = [(e.clientX - R.left) / R.w, (e.clientY - R.top) / R.h];
    const hit = this._hit(p, R);
    if (!hit) { this._setSel(null, -1, 'pointer', true); return; }
    this._setSel(hit.surfaceId, hit.corner, 'pointer', true);
    const s = this.store.get().surfaces.find((x) => x.id === hit.surfaceId);
    if (!s) return;
    // ⌘/Ctrl: 이 모서리와 겹쳐 있는 다른 면 모서리도 같이 끌기
    const linked = [];
    if (hit.corner >= 0 && (e.metaKey || e.ctrlKey)) {
      const c = s.corners[hit.corner];
      for (const o of this.store.get().surfaces) {
        if (o.id === s.id) continue;
        o.corners.forEach((oc, i) => { if (this._dpx(c, oc, R) <= COINCIDE) linked.push({ surfaceId: o.id, corner: i }); });
      }
    }
    this.drag = {
      pointerId: e.pointerId,
      surfaceId: s.id,
      corner: hit.corner,
      start: s.corners.map((c) => [c[0], c[1]]),
      linked,
      acc: [0, 0],
      last: [e.clientX, e.clientY],
      moved: false,
      alt: e.altKey,
      R,
      pending: false,
      result: null,
    };
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
    e.preventDefault();
  }

  _move(e) {
    const d = this.drag;
    if (!d) { this._hover(e); return; }
    if (e.pointerId !== d.pointerId) return;
    const R = d.R;
    const k = e.shiftKey ? 0.25 : 1;
    d.acc[0] += ((e.clientX - d.last[0]) / R.w) * k;
    d.acc[1] += ((e.clientY - d.last[1]) / R.h) * k;
    d.last = [e.clientX, e.clientY];
    d.alt = e.altKey;
    if (!d.moved && Math.hypot(d.acc[0] * R.w, d.acc[1] * R.h) < MOVE_THRESHOLD) return;
    d.moved = true;
    if (!d.pending) {
      d.pending = true;
      requestAnimationFrame(() => {
        if (this.drag !== d) return;
        d.pending = false;
        this._apply(d, true);
      });
    }
  }

  _up(e, cancelled) {
    const d = this.drag;
    if (!d || (e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
    this.drag = null;
    this.snapPt = null;
    try { this.svg.releasePointerCapture(d.pointerId); } catch { /* 무시 */ }
    if (d.moved) this._apply(d, false); // 끝: 저장되는 업데이트 한 번
    this._queue();
  }

  // 드래그 결과 계산 → store 반영
  _apply(d, transient) {
    const st = this.store.get();
    const R = d.R;
    const others = [];
    const skip = new Set([d.surfaceId, ...d.linked.map((l) => l.surfaceId + ':' + l.corner)]);
    for (const s of st.surfaces) {
      if (!s.enabled || s.id === d.surfaceId) continue;
      s.corners.forEach((c, i) => { if (!skip.has(s.id + ':' + i)) others.push(c); });
    }
    let corners;
    this.snapPt = null;
    if (d.corner >= 0) {
      const base = d.start[d.corner];
      let p = [base[0] + d.acc[0], base[1] + d.acc[1]];
      if (!d.alt) { // 자석: 저절로 (Alt(Option)를 누르고 있으면 끔)
        let best = null, bd = SNAP;
        for (const q of others) { const dd = this._dpx(p, q, R); if (dd <= bd) { bd = dd; best = q; } }
        if (best) { p = [best[0], best[1]]; this.snapPt = p; }
      }
      corners = d.start.map((c, i) => (i === d.corner ? p : [c[0], c[1]]));
    } else {
      let dx = d.acc[0], dy = d.acc[1];
      if (!d.alt) {
        let best = null, bd = SNAP;
        for (const c of d.start) {
          const m = [c[0] + dx, c[1] + dy];
          for (const q of others) {
            const dd = this._dpx(m, q, R);
            if (dd <= bd) { bd = dd; best = [q[0] - m[0], q[1] - m[1], q]; }
          }
        }
        if (best) { dx += best[0]; dy += best[1]; this.snapPt = best[2]; }
      }
      corners = d.start.map((c) => [c[0] + dx, c[1] + dy]);
    }
    const lim = (v) => Math.min(2, Math.max(-1, v));
    corners = corners.map(([x, y]) => [lim(x), lim(y)]);
    const moved = d.corner >= 0 ? corners[d.corner] : null;
    this.store.update((draft) => {
      const s = draft.surfaces.find((x) => x.id === d.surfaceId);
      if (s) s.corners = corners;
      if (moved) {
        for (const l of d.linked) {
          const o = draft.surfaces.find((x) => x.id === l.surfaceId);
          if (o) o.corners[l.corner] = [moved[0], moved[1]];
        }
      }
    }, { transient });
  }

  _hover(e) {
    if (!this.enabled) return;
    const R = this._rect();
    const p = [(e.clientX - R.left) / R.w, (e.clientY - R.top) / R.h];
    const hit = this._hit(p, R);
    const key = hit ? hit.surfaceId + ':' + hit.corner : '';
    this.svg.style.cursor = !hit ? 'default' : hit.corner >= 0 ? 'crosshair' : 'move';
    if (key !== (this.hover || '')) { this.hover = key || null; this._queue(); }
  }

  // ───────────────────────── 키보드 ─────────────────────────
  _key(e) {
    if (!this.enabled || e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.keyGate && !this.keyGate()) return;
    if (isTyping(document.activeElement) || isTyping(e.target)) return;
    const st = this.store.get();
    const sel = this.sel;
    const s = sel.surfaceId && st.surfaces.find((x) => x.id === sel.surfaceId);
    let handled = false;

    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      const list = st.surfaces.filter((x) => x.enabled);
      if (list.length) {
        const i = s ? list.findIndex((x) => x.id === s.id) : -1;
        const dir = e.code === 'BracketRight' ? 1 : -1;
        const ni = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
        this._setSel(list[ni].id, -1, 'key', true);
        handled = true;
      }
    } else if (s && e.key === 'Escape') {
      this._setSel(null, -1, 'key', true);
      handled = true;
    } else if (s && e.key === 'Tab') {
      const c = sel.corner, n = s.corners.length;
      const nc = e.shiftKey ? (c <= 0 ? n - 1 : c - 1) : (c >= n - 1 ? 0 : c + 1);
      this._setSel(s.id, nc, 'key', true);
      handled = true;
    } else if (s && e.code === 'KeyS' && !e.shiftKey) {
      handled = this._snapKey(s, sel.corner, st);
    } else if (s && (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd')) {
      this._insertPoint(s, sel.corner);
      handled = true;
    } else if (s && sel.corner >= 0 && (e.key === 'Delete' || e.key === 'Backspace')) {
      this._removePoint(s, sel.corner);
      handled = true;
    } else if (s && e.key.startsWith('Arrow')) {
      const k = e.shiftKey ? 10 : 1;
      const dx = (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) * k / st.output.w;
      const dy = (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0) * k / st.output.h;
      const corner = sel.corner;
      // key: 같은 모서리를 연달아(누르고 있기 포함) 옮기면 되돌리기 한 단계로 묶이게
      this.store.update((draft) => {
        const t = draft.surfaces.find((x) => x.id === s.id);
        if (!t) return;
        t.corners = t.corners.map(([x, y], i) => (corner < 0 || i === corner ? [x + dx, y + dy] : [x, y]));
      }, { key: `nudge:${s.id}:${corner}` });
      handled = true;
    }
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  // ───────────────────────── 꼭짓점 붙이기·넣기·빼기 ─────────────────────────
  // S 키: 고른 꼭짓점을 가장 가까운 다른 면 꼭짓점에 붙임 (면 전체를 골랐으면 면을 옮겨 가장 가까운 한 쌍을 붙임)
  _snapKey(s, corner, st) {
    const ow = st.output.w || 1920, oh = st.output.h || 1080;
    const dOut = (a, b) => Math.hypot((a[0] - b[0]) * ow, (a[1] - b[1]) * oh);
    const others = [];
    for (const o of st.surfaces) if (o.enabled && o.id !== s.id) for (const c of o.corners) others.push(c);
    let best = null, bd = SNAP_KEY;
    const mine = corner >= 0 ? [[corner, s.corners[corner]]] : s.corners.map((c, i) => [i, c]);
    for (const [, c] of mine) for (const q of others) {
      const d = dOut(c, q);
      if (d > 1e-6 && d <= bd) { bd = d; best = [q[0] - c[0], q[1] - c[1], q]; }
    }
    if (!best) return true; // 가까운 꼭짓점 없음 — 키는 먹되 아무것도 안 함
    this.store.update((draft) => {
      const t = draft.surfaces.find((x) => x.id === s.id);
      if (!t) return;
      t.corners = t.corners.map(([x, y], i) => (corner < 0 ? [x + best[0], y + best[1]] : i === corner ? [best[2][0], best[2][1]] : [x, y]));
    });
    this.snapFlash = { pt: best[2], until: performance.now() + 600 };
    this._queue();
    setTimeout(() => this._queue(), 650);
    return true;
  }

  // 꼭짓점 넣기: after 번 꼭짓점과 다음 꼭짓점 사이(가운데 또는 at 위치). after < 0 이면 가장 긴 변에.
  _insertPoint(s, after, at = null) {
    const n = s.corners.length;
    if (n >= MAX_POINTS || s.shape === 'ellipse') return;
    let k = after;
    if (k < 0) {
      let best = 0, bl = -1;
      for (let i = 0; i < n; i++) {
        const a = s.corners[i], b = s.corners[(i + 1) % n];
        const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (l > bl) { bl = l; best = i; }
      }
      k = best;
    }
    const a = s.corners[k], b = s.corners[(k + 1) % n];
    const p = at || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    this.store.update((draft) => {
      const t = draft.surfaces.find((x) => x.id === s.id);
      if (t) t.corners.splice(k + 1, 0, [p[0], p[1]]);
    });
    this._setSel(s.id, k + 1, 'key', true);
  }

  _removePoint(s, corner) {
    if (s.corners.length <= MIN_POINTS || s.shape === 'ellipse') return; // 삼각형보다 줄일 수 없음, 원은 4개 고정
    this.store.update((draft) => {
      const t = draft.surfaces.find((x) => x.id === s.id);
      if (t && t.corners.length > MIN_POINTS) t.corners.splice(corner, 1);
    });
    this._setSel(s.id, Math.min(corner, s.corners.length - 2), 'key', true);
  }

  // 변 더블클릭 → 그 자리에 꼭짓점 넣기 (선택한 면 먼저, 아니면 가장 가까운 면)
  _dbl(e) {
    if (!this.enabled) return;
    const R = this._rect();
    const p = [(e.clientX - R.left) / R.w, (e.clientY - R.top) / R.h];
    const st = this.store.get();
    const list = this._enabledSurfaces(st);
    const order = [...list].sort((a, b) => (b.id === this.sel.surfaceId) - (a.id === this.sel.surfaceId));
    for (const s of order) {
      if (s.shape === 'ellipse') continue;
      const n = s.corners.length;
      let best = -1, bd = EDGE_HIT, bt = 0;
      for (let i = 0; i < n; i++) {
        const a = s.corners[i], b = s.corners[(i + 1) % n];
        const ax = a[0] * R.w, ay = a[1] * R.h, bx = b[0] * R.w, by = b[1] * R.h, px = p[0] * R.w, py = p[1] * R.h;
        const L2 = (bx - ax) ** 2 + (by - ay) ** 2;
        if (L2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2));
        if (t < 0.08 || t > 0.92) continue; // 꼭짓점 바로 옆은 제외
        const d = Math.hypot(px - (ax + (bx - ax) * t), py - (ay + (by - ay) * t));
        if (d <= bd) { bd = d; best = i; bt = t; }
      }
      if (best >= 0) {
        const a = s.corners[best], b = s.corners[(best + 1) % n];
        this._insertPoint(s, best, [a[0] + (b[0] - a[0]) * bt, a[1] + (b[1] - a[1]) * bt]);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
  }

  // ───────────────────────── 그리기 ─────────────────────────
  _queue() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      try { this._render(); } catch (err) { console.error('[mapping] editor render', err); }
    });
  }

  _render() {
    if (!this.enabled) return;
    const st = this.store.get();
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    // 프리뷰가 CSS 로 축소돼 있으면 핸들 크기를 화면 px 기준으로 맞춤
    const R = this._rect();
    const u = w / R.w; // 1 화면 px = u 뷰박스 단위
    const small = this.role === 'preview';
    const fs = (small ? 11 : 15) * u;
    const P = (c) => [c[0] * w, c[1] * h];

    const list = this._enabledSurfaces(st);
    const selId = this.sel.surfaceId;
    let body = '';
    let labels = '';
    let selPart = '';

    for (const s of list) {
      const pts = s.corners.map(P);
      const valid = surfaceValid(pts);
      const isSel = s.id === selId;
      const hov = this.hover && this.hover.startsWith(s.id + ':');
      const ellipse = s.shape === 'ellipse' && pts.length === 4;
      const outline = ellipse ? surfaceOutline(s).map(P) : pts;
      const poly = outline.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ');
      const stroke = isSel ? ACCENT : !valid ? BAD : hov ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.5)';
      const dash = !s.enabled ? ` stroke-dasharray="${f1(6 * u)} ${f1(4 * u)}"` : !valid ? ` stroke-dasharray="${f1(3 * u)} ${f1(3 * u)}"` : '';
      const part = `<polygon points="${poly}" fill="${isSel ? 'rgba(255,176,32,0.08)' : 'none'}" stroke="${stroke}" stroke-width="${f1((isSel ? 2 : 1.25) * u)}" stroke-linejoin="round"${dash}/>`;
      const cx = outline.reduce((a, p) => a + p[0], 0) / outline.length, cy = outline.reduce((a, p) => a + p[1], 0) / outline.length;
      const label = `<text x="${f1(cx)}" y="${f1(cy)}" font-size="${f1(fs)}" font-family='${FONT}' font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${isSel ? ACCENT : '#fff'}" fill-opacity="${isSel ? 1 : 0.85}" stroke="#000" stroke-opacity="0.75" stroke-width="${f1(3 * u)}" paint-order="stroke" stroke-linejoin="round">${esc(s.name)}${valid ? '' : ' ⚠'}</text>`;
      // 프로젝터 화면에서는 면 이름 글자를 빼서 격자만 깨끗하게 보이게 (선택한 면은 위쪽 안내 막대에 이름이 나옴)
      const showLabel = this.role !== 'output';
      if (isSel) {
        selPart = part;
        // 원: 맞추는 바깥 사각형을 점선으로
        if (ellipse) selPart += `<polygon points="${pts.map((q) => f1(q[0]) + ',' + f1(q[1])).join(' ')}" fill="none" stroke="${ACCENT}" stroke-opacity="0.55" stroke-width="${f1(1 * u)}" stroke-dasharray="${f1(4 * u)} ${f1(3 * u)}"/>`;
        selPart += this._selDecor(s, pts, u);
        if (showLabel) labels += label;
      } else {
        body += part;
        // 다른 면의 작은 핸들
        for (const p of pts) body += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(3 * u)}" fill="rgba(255,255,255,0.75)" stroke="rgba(0,0,0,0.6)" stroke-width="${f1(1 * u)}"/>`;
        if (showLabel) labels += label;
      }
    }
    // 자석 표시
    let snap = '';
    const flash = this.snapFlash && performance.now() < this.snapFlash.until ? this.snapFlash.pt : null;
    if ((this.drag && this.snapPt) || flash) {
      const [sx, sy] = P(this.drag && this.snapPt ? this.snapPt : flash);
      snap = `<circle cx="${f1(sx)}" cy="${f1(sy)}" r="${f1(12 * u)}" fill="none" stroke="#4dd0ff" stroke-width="${f1(2 * u)}"/>`;
    }
    // 투명 사각형 하나만 포인터를 받고, 그림 요소들은 포인터를 통과시킨다
    this.svg.innerHTML = `<rect x="0" y="0" width="${w}" height="${h}" fill="transparent" style="pointer-events:all"/>`
      + `<g style="pointer-events:none">${body}${selPart}${labels}${snap}</g>`;
  }

  // 선택된 면: 큰 핸들 4개, 선택 모서리 강조, 위쪽(내용 방향) 표시
  _selDecor(s, pts, u) {
    let out = '';
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    if (pts.length === 4) {
      // 위쪽 변 가운데에서 바깥으로 작은 삼각형 = 내용의 "위" (사각형만 — 다른 모양은 그림이 늘 똑바로 섬)
      const [a, b] = pts;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let nx = mx - cx, ny = my - cy;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const tx = -ny, ty = nx;
      const L = 10 * u, Wd = 6 * u, off = 4 * u;
      const tip = [mx + nx * (off + L), my + ny * (off + L)];
      const b1 = [mx + nx * off + tx * Wd, my + ny * off + ty * Wd];
      const b2 = [mx + nx * off - tx * Wd, my + ny * off - ty * Wd];
      out += `<polygon points="${f1(tip[0])},${f1(tip[1])} ${f1(b1[0])},${f1(b1[1])} ${f1(b2[0])},${f1(b2[1])}" fill="${ACCENT}" fill-opacity="0.9"/>`;
    }
    // 모서리 핸들
    const names = pts.map((_, i) => String(i + 1));
    pts.forEach((p, i) => {
      const on = this.sel.corner === i;
      const r = (on ? 8 : 7) * u;
      out += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(r)}" fill="${on ? '#fff' : 'rgba(255,176,32,0.35)'}" stroke="${on ? ACCENT : '#fff'}" stroke-width="${f1((on ? 2.5 : 1.5) * u)}"/>`;
      out += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${f1(1.4 * u)}" fill="${on ? ACCENT : '#fff'}"/>`;
      // 모서리 번호(바깥쪽으로 살짝)
      let ox = p[0] - cx, oy = p[1] - cy;
      const ol = Math.hypot(ox, oy) || 1;
      ox = (ox / ol) * 16 * u; oy = (oy / ol) * 16 * u;
      out += `<text x="${f1(p[0] + ox)}" y="${f1(p[1] + oy)}" font-size="${f1(10 * u)}" font-family='${FONT}' font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${on ? ACCENT : 'rgba(255,255,255,0.8)'}" stroke="#000" stroke-opacity="0.7" stroke-width="${f1(2.5 * u)}" paint-order="stroke">${names[i]}</text>`;
    });
    return out;
  }
}
