// 매핑 — 조작 화면 (control page)
// 레이아웃: 왼쪽 "레이어" · "면" 목록 | 가운데 미리보기 + 재생 | 오른쪽 "장면" 목록 · 설정 · 미디어
// 상태는 store 한 곳에만 있고, 바꿀 때는 항상 store.update() 를 거친다.
// 화면은 바뀐 부분만 고친다: 입력 중인 칸(포커스)은 건드리지 않고, 60fps 드래그(transient) 땐 패널을 다시 그리지 않는다.

import { createStore, uid, normalizeState, MAX_LAYERS } from './state.js';
import { currentScene, jumpTo, sceneDuration } from './playback.js';
import { Renderer, computeLayout, surfaceInfo, globalInfo, surfacesPath } from './renderer.js';
import { Editor } from './editor.js';
import { pointInQuad } from './homography.js';
import { MediaCache, mediaCache } from './media.js';
import { EFFECTS, EFFECT_MAP, withDefaults } from './effects/index.js';
import { PALETTES, getPalette } from './palettes.js';

/* ───────────────────────── 상수 ───────────────────────── */

const FACE_LABEL = { top: '윗면', left: '왼쪽', right: '오른쪽', front: '정면', flat: '평면' };
const FACES = Object.keys(FACE_LABEL);
const TESTS = [['off', '끔'], ['faces', '면 번호'], ['white', '흰색'], ['full', '전체 흰색'], ['grid', '격자']];
const CORNER_LABEL = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];
const HISTORY_MAX = 50;          // 되돌리기 단계
const COALESCE_MS = 1500;        // 같은 칸을 연달아 고치면 한 단계로 묶음
const MEDIA_EXT = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|m4v)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime,'
  + '.png,.jpg,.jpeg,.gif,.webp,.svg,.mp4,.webm,.mov,.m4v';
const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
const KEY_UNDO = IS_MAC ? '⌘Z' : 'Ctrl+Z';
const KEY_REDO = IS_MAC ? '⇧⌘Z' : 'Ctrl+Shift+Z';
// 새 장면의 기본 팔레트 힌트 (그 팔레트가 있을 때만)
const PALETTE_HINT = { tunnel: 'violet', stripes: 'lime', wave: 'ice', fill: 'warm', grid: 'white', sweep: 'white',
  circuit: 'neon', rain: 'lime', glitch: 'neon', hollow: 'ice', lissajous: 'neon', warp: 'white', eq: 'warm',
  relay: 'neon', handoff: 'violet', eyes: 'neon' };

const ICONS = {
  eye: '<path d="M1.6 8S4 3.8 8 3.8 14.4 8 14.4 8 12 12.2 8 12.2 1.6 8 1.6 8z"/><circle cx="8" cy="8" r="2.1"/>',
  eyeOff: '<path d="M1.6 8S4 3.8 8 3.8 14.4 8 14.4 8 12 12.2 8 12.2 1.6 8 1.6 8z" opacity=".4"/><path d="M2.6 13.4L13.4 2.6"/>',
  trash: '<path d="M2.8 4.3h10.4M6.3 4.3V2.8h3.4v1.5M4.3 4.3l.6 8.9h6.2l.6-8.9"/>',
  plus: '<path d="M8 3.2v9.6M3.2 8h9.6"/>',
  copy: '<rect x="5.3" y="5.3" width="8" height="8" rx="1.6"/><path d="M10.7 5.3V3.9a1.2 1.2 0 0 0-1.2-1.2H3.9a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.4"/>',
  up: '<path d="M4.2 9.8L8 6l3.8 3.8"/>',
  down: '<path d="M4.2 6.2L8 10l3.8-3.8"/>',
  upload: '<path d="M8 10.8V2.8M4.8 6L8 2.8 11.2 6M2.8 13.2h10.4"/>',
  download: '<path d="M8 2.8v8M4.8 7.6L8 10.8l3.2-3.2M2.8 13.2h10.4"/>',
  undo: '<path d="M5.6 3.2l-3 3 3 3"/><path d="M2.6 6.2h6.6a3.6 3.6 0 0 1 0 7.2H6.4"/>',
  redo: '<path d="M10.4 3.2l3 3-3 3"/><path d="M13.4 6.2H6.8a3.6 3.6 0 0 0 0 7.2h2.8"/>',
  play: '<path d="M5 3.1v9.8L12.8 8z" fill="currentColor"/>',
  pause: '<path d="M5.4 3.6v8.8M10.6 3.6v8.8" stroke-width="2.4"/>',
  prev: '<path d="M12 3.6L6 8l6 4.4z" fill="currentColor"/><path d="M4 3.6v8.8" stroke-width="1.8"/>',
  next: '<path d="M4 3.6L10 8l-6 4.4z" fill="currentColor"/><path d="M12 3.6v8.8" stroke-width="1.8"/>',
  external: '<path d="M9.2 2.6h4.2v4.2M13.4 2.6L7.6 8.4"/><path d="M11.6 9.4v3.4a.8.8 0 0 1-.8.8H3.4a.8.8 0 0 1-.8-.8V5.4a.8.8 0 0 1 .8-.8h3.4"/>',
  cube: '<path d="M8 1.9l5.4 3.1v6L8 14.1 2.6 11V5z"/><path d="M2.6 5L8 8.1 13.4 5M8 8.1v6"/>',
  quad: '<path d="M3.2 4.2l9.4-1.4.8 10.2-10.8.6z"/>',
  tri: '<path d="M8 2.4l6 10.8H2z"/>',
  poly: '<path d="M8 1.9l5.4 3.1v6L8 14.1 2.6 11V5z"/>',
  circle: '<circle cx="8" cy="8" r="5.6"/>',
  image: '<rect x="2.2" y="3" width="11.6" height="10" rx="1.6"/><circle cx="6" cy="6.6" r="1.2"/><path d="M2.6 11.8l3.4-3.2 2.4 2.2 2-1.8 3 2.8"/>',
  video: '<rect x="2" y="4" width="8.6" height="8" rx="1.6"/><path d="M10.6 7l3.4-2v6l-3.4-2"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
};

/* ───────────────────────── 작은 도우미 ───────────────────────── */

const $ = (id) => document.getElementById(id);
const LATE_PROPS = new Set(['value', 'checked', 'selected', 'disabled']);

// h('div', {class, text, dataset, onclick, ...attrs}, ...children) — value/checked 는 min/max/type 뒤에 넣는다
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  const late = [];
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (LATE_PROPS.has(k)) late.push([k, v]);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const [k, v] of late) el[k] = v;
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
  return el;
}

function icon(name) {
  const s = document.createElement('span');
  s.className = 'ico';
  s.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return s;
}

function iconBtn(name, title, onclick, cls = '') {
  return h('button', { type: 'button', class: `icon-btn ${cls}`.trim(), title, 'aria-label': title, onclick }, icon(name));
}

function decorateIcons(root) {
  for (const el of root.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon));
}

const isField = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const isTextField = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA'
  || (el.tagName === 'INPUT' && /^(text|number|search|email|url|password|)$/.test(el.type)));

// 포커스 중인 칸은 사용자가 입력 중이므로 값을 덮어쓰지 않는다
function setVal(el, v) {
  if (!el || document.activeElement === el) return;
  const s = String(v ?? '');
  if (el.value !== s) el.value = s;
}
function setText(el, s) {
  s = String(s ?? '');
  if (el && el.textContent !== s) el.textContent = s;
}
function paintRange(el) {
  const min = el.min === '' ? 0 : +el.min;
  const max = el.max === '' ? 100 : +el.max;
  const p = max > min ? ((+el.value - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--p', `${clamp(p, 0, 100).toFixed(2)}%`);
}

// 다시 만들 때 포커스·커서·입력 중인 값을 그대로 옮겨 준다 (data-fk 로 같은 칸을 찾음)
function preserveFocus(root, rebuild) {
  const a = document.activeElement;
  const fk = a && a !== document.body && root.contains(a) ? a.dataset.fk : null;
  const val = fk ? a.value : null;
  let s0 = null, s1 = null;
  try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch { /* number 칸 등 */ }
  rebuild();
  if (!fk) return;
  const el = root.querySelector(`[data-fk="${CSS.escape(fk)}"]`);
  if (!el) return;
  if (val != null && 'value' in el) el.value = val;
  el.focus({ preventScroll: true });
  try { if (s0 != null) el.setSelectionRange(s0, s1); } catch { /* 무시 */ }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round5 = (v) => Math.round(v * 1e5) / 1e5;
const pct = (v) => `${Math.round((+v || 0) * 100)}%`;
function decimals(step) {
  const s = String(step ?? '');
  const i = s.indexOf('.');
  return i < 0 ? 0 : Math.min(4, s.length - i - 1);
}
function fmtNum(v, step) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '–';
  return step == null || step === 'any' ? String(+n.toFixed(3)) : n.toFixed(decimals(step));
}
function fmtSize(b) {
  if (!(b >= 0)) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  if (b < 1073741824) return `${(b / 1048576).toFixed(1)} MB`;
  return `${(b / 1073741824).toFixed(2)} GB`;
}
function fmtTotal(sec) {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return m ? `${m}분 ${String(s % 60).padStart(2, '0')}초` : `${s}초`;
}
function toHex6(v) {
  const s = String(v || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s.slice(1).split('').map((c) => c + c).join('')).toLowerCase();
  return '#ffffff';
}
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/* 상태 도우미 */
const findS = (d, id) => d.surfaces.find((s) => s.id === id);
const findScene = (d, id) => d.scenes.find((s) => s.id === id);
const autoName = (box, face) => `${box}번 ${FACE_LABEL[face] || face}`;
const nextBox = (surfaces) => surfaces.reduce((m, s) => Math.max(m, Math.floor(+s.box) || 0), 0) + 1;
const outSize = (st) => [st.output?.w > 0 ? st.output.w : 1920, st.output?.h > 0 ? st.output.h : 1080];
function mediaItems() {
  const list = Array.isArray(store?.media) ? store.media : [];
  return list
    .map((m) => (typeof m === 'string' ? { name: m, size: 0, type: VIDEO_EXT.test(m) ? 'video' : 'image' } : m))
    .filter((m) => m && m.name);
}

/* ───────────────────────── 앱 상태 ───────────────────────── */

let store = null;
let renderer = null;
let editor = null;
const ui = {
  selScene: null,                           // 오른쪽 설정 패널에 열린 장면 id
  sel: { surfaceId: null, corner: -1 },     // 편집기 선택(미리보기와 공유)
  layer: null,                              // 지금 고른 레이어 — 새로 만드는 면이 여기로 들어감
  pickerOpen: false,
  outWin: null,
  dirty: true,                              // 다음 프레임에 패널 갱신
  stageHot: false,                          // 미리보기를 누른 뒤 → 방향키·Tab·[ ] 는 편집기 몫
  out: { at: 0, fs: false, w: 0, h: 0 },    // 출력 창이 마지막으로 보낸 "살아 있음" 알림
  outAlive: null,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 장면 이름이 비었으면 효과의 한글 이름을 대신 보여 준다
const sceneName = (sc) => (sc && sc.name) || EFFECT_MAP[sc?.effect]?.name || sc?.effect || '(이름 없음)';

boot();

async function boot() {
  decorateIcons(document);
  // 처음 상태는 서버에서만 받는다 — 안 되면 안내를 띄우고 2초마다 다시 시도 (데모로 시작해 서버 매핑을 덮어쓰지 않게)
  for (let i = 0; !store; i++) {
    try {
      store = await createStore();
    } catch (err) {
      if (i === 0) console.error('[control] store', err);
      const b = $('boot');
      b.classList.add('error');
      b.textContent = '서버에 연결할 수 없어요 — 서버(node mapping/server.js)가 켜져 있는지 확인하세요. 2초마다 다시 연결해요…';
      await sleep(2000);
    }
  }

  // 미리보기: Renderer(그림) 위에 Editor(모서리 손잡이)
  const stage = $('stage');
  renderer = new Renderer(stage, store, { role: 'preview' });
  editor = new Editor(stage, store, {
    role: 'preview',
    onSelect: () => pollSelection(store.get()),
    keyGate: () => ui.stageHot,   // 미리보기를 누른 뒤에만 키보드 편집 (아니면 ←/→ 는 장면 이동)
  });
  editor.setEnabled(true);
  renderer.start();

  hist.last = snapOf(store.get());
  hist.lastKey = JSON.stringify(hist.last);
  store.subscribe(onState);
  if (typeof store.onMedia === 'function') store.onMedia(() => { ui.dirty = true; });

  wireTopbar();
  wireLayers();
  wireSurfaces();
  wireSizeBox();
  wireSelBox();
  wireTransport();
  wireScenes();
  wireMedia();
  wirePicker();
  wireHotkeys();
  wireDrop();
  wireStageFocus();
  wireOutputWatch();
  watchSaveStatus();

  new ResizeObserver(() => fitStage()).observe($('stageWrap'));
  const st = store.get();
  ui.selScene = currentScene(st)?.scene?.id ?? st.scenes[0]?.id ?? null;
  render();
  $('boot').remove();
  requestAnimationFrame(tick);
}

// store 알림: 드래그 중(transient)에는 패널을 건드리지 않는다
function onState(state, meta = {}) {
  if (meta.transient) return;
  trackHistory(state, meta);
  if (meta.source === 'local' && !save.external) markSaving(state.rev);
  ui.dirty = true;
}

// 매 프레임: 바뀐 패널 갱신 + 재생 진행 막대/현재 장면 강조 + 편집기 선택 따라가기
function tick(now) {
  requestAnimationFrame(tick);
  try {
    if (ui.dirty) { ui.dirty = false; render(); }
    const st = store.get();
    const cur = currentScene(st);
    updateTransport(st, cur);
    updateLive(st, cur);
    pollSelection(st);
    // 효과 미리보기 카드: 출력 창이 열려 있으면 5fps 로 (프로젝터 프레임 우선)
    if (ui.pickerOpen && now - PV.last > (ui.outAlive ? 200 : 50)) { PV.last = now; drawPreviews(now); }
  } catch (err) {
    console.error('[control] tick', err);
  }
}

function render() {
  const st = store.get();
  if (!st.scenes.some((s) => s.id === ui.selScene)) {
    ui.selScene = currentScene(st)?.scene?.id ?? st.scenes[0]?.id ?? null;
  }
  if (ui.sel.surfaceId && !st.surfaces.some((s) => s.id === ui.sel.surfaceId)) selectSurface(null);
  renderTop(st);
  renderLayers(st);
  renderSurfaces(st);
  renderTransportStatic(st);
  renderScenes(st);
  renderInspector(st);
  renderMedia(st);
  fitStage();
}

/* ───────────────────────── 되돌리기 (로컬 기록) ───────────────────────── */
// 면·장면·전환 시간만 기록한다. 재생 위치·블랙아웃 같은 공연 조작은 되돌리기 대상이 아니다.
// 같은 브라우저의 출력 창(channel)에서 한 모서리 편집도 같은 사람의 작업이므로 기록한다.

const hist = { undo: [], redo: [], last: null, lastKey: '', key: null, at: 0, pending: null, applying: false };
const snapOf = (st) => ({ layers: st.layers, surfaces: st.surfaces, scenes: st.scenes, fade: st.playback?.fade });

// 모든 로컬 변경은 여기로. coalesce 키가 같으면 1.5초 안의 연속 변경을 한 단계로 묶는다.
function commit(mutator, { transient = false, coalesce = null } = {}) {
  hist.pending = coalesce;
  try { store.update(mutator, { transient, key: coalesce }); } finally { hist.pending = null; }
}

function trackHistory(state, meta) {
  const snap = snapOf(state);
  const key = JSON.stringify(snap);
  if (key === hist.lastKey) return;
  const mine = meta.source === 'local' || meta.source === 'channel';
  if (mine && !hist.applying) {
    const now = performance.now();
    // 묶음 키: store 가 meta.key 로 전달 (편집기 방향키 이동·출력 창에서 온 변경 포함)
    const k = meta.key || (meta.source === 'local' ? hist.pending : null);
    const merge = k && k === hist.key && now - hist.at < COALESCE_MS;
    if (!merge && hist.last) {
      hist.undo.push(hist.last);
      if (hist.undo.length > HISTORY_MAX) hist.undo.shift();
    }
    hist.redo.length = 0;
    hist.key = k;
    hist.at = now;
  }
  hist.last = snap;
  hist.lastKey = key;
}

function undo() {
  if (!hist.undo.length) return toast('되돌릴 작업이 없어요');
  hist.redo.push(hist.last);
  applySnap(hist.undo.pop());
}
function redo() {
  if (!hist.redo.length) return toast('다시 실행할 작업이 없어요');
  hist.undo.push(hist.last);
  applySnap(hist.redo.pop());
}
function applySnap(snap) {
  hist.applying = true;
  hist.key = null;
  try {
    store.update((d) => {
      const cur = currentScene(d);
      if (snap.layers) d.layers = structuredClone(snap.layers);
      d.surfaces = structuredClone(snap.surfaces);
      d.scenes = structuredClone(snap.scenes);
      if (snap.fade != null) d.playback.fade = snap.fade;
      reanchor(d, cur);
    });
  } finally {
    hist.applying = false;
  }
}

// 장면 목록/길이가 바뀌어도 지금 나오는 장면이 같은 시점에서 계속 나오도록 재생 기준점을 다시 잡는다
function reanchor(d, cur, now = Date.now()) {
  const n = d.scenes.length;
  if (!n) { d.playback.index = 0; d.playback.startedAt = now; return; }
  const i = cur?.scene ? d.scenes.findIndex((s) => s.id === cur.scene.id) : -1;
  if (i < 0) { jumpTo(d, clamp(cur ? cur.index : (d.playback.index | 0), 0, n - 1), now); return; }
  // 자동 진행 중 지금 장면이 이미 지난 시점보다 짧아졌으면 → 다음 장면을 처음부터 (중간부터 시작하거나 건너뛰지 않게)
  if (d.playback.mode !== 'hold' && cur.t >= sceneDuration(d.scenes[i]) - 0.05) jumpTo(d, i + 1, now);
  else jumpTo(d, i, now - cur.t * 1000);
}

/* ───────────────────────── 미리보기 키보드 · 출력 창 상태 ───────────────────────── */

// 미리보기 안을 누르면 키보드(방향키 이동·Tab·[ ]·Esc)가 편집기로 간다 (파란 테두리로 표시).
// 다른 곳을 누르거나 입력칸으로 가거나 Esc 를 누르면 다시 공연 단축키(←/→ 장면 이동). 목록에서 면을 골라도 그대로.
function wireStageFocus() {
  const wrap = $('stageWrap');
  window.addEventListener('pointerdown', (e) => setStageHot(wrap.contains(e.target)), true);
  document.addEventListener('focusin', (e) => { if (isField(e.target)) setStageHot(false); });
}
function setStageHot(on) {
  on = !!on;
  if (ui.stageHot === on) return;
  ui.stageHot = on;
  $('stageWrap').classList.toggle('hot', on);
}

// 출력 창(output.js)이 1초마다 BroadcastChannel('mapping-out') 으로 보내는 알림 → 상태 칩.
// 출력 창은 이 창과 같은 브라우저 스레드를 나눠 쓰므로, 열려 있는 동안 미리보기를 가볍게 돌려 프로젝터 프레임을 지킨다
// (12fps, 영상은 정지 화면 — 영상 해독과 서버 연결을 출력 창에 양보).
const previewStill = new MediaCache({ still: true });
function wireOutputWatch() {
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel('mapping-out');
    ch.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'hello') { ui.out = { at: performance.now(), fs: !!m.fs, w: +m.w || 0, h: +m.h || 0 }; checkOutput(); }
      else if (m.type === 'bye') { ui.out.at = 0; checkOutput(); }
      // 출력 창에서 누른 Ctrl+Z / Ctrl+Shift+Z (기록은 이 창에 있음)
      else if (m.type === 'undo') undo();
      else if (m.type === 'redo') redo();
    };
    try { ch.postMessage({ type: 'ping' }); } catch { /* 무시 */ }
  }
  setInterval(checkOutput, 1000);
  checkOutput();
}
function checkOutput() {
  const alive = ui.out.at > 0 && performance.now() - ui.out.at < 3500;
  const kind = !alive ? 'none' : ui.out.fs ? 'ok' : 'warn';
  const chip = $('chipOut');
  if (chip.dataset.kind !== kind) {
    chip.dataset.kind = kind;
    chip.className = `chip out ${kind}`;
    chip.textContent = kind === 'none' ? '출력 창 없음' : kind === 'warn' ? '출력 창 열림 · 전체화면 아님' : '프로젝터 출력 중';
  }
  chip.title = kind === 'none' ? '"출력 화면 열기"로 프로젝터용 창을 여세요'
    : kind === 'warn' ? '출력 창을 프로젝터 화면으로 옮긴 뒤 그 창을 더블클릭(또는 F)'
      : `출력 창 ${ui.out.w}×${ui.out.h} 전체화면`;
  if (alive !== ui.outAlive) {
    ui.outAlive = alive;
    renderer?.setFps?.(alive ? 12 : 30);
    renderer?.setMediaCache?.(alive ? previewStill : mediaCache);
  }
}

/* ───────────────────────── 저장 상태 ───────────────────────── */
// store 가 status/onStatus 를 주면 그대로 쓰고, 없으면 직접 추적:
// store 가 300ms 뒤 PUT → 서버가 SSE state(from=우리 clientId)로 돌려주면 "저장됨"

const save = { external: false, pendingRev: -1, savedRev: -1, lastLocal: 0, connected: true, timer: 0, state: '' };

function setSave(s) {
  if (save.state === s) return;
  save.state = s;
  const el = $('saveStatus');
  el.dataset.state = s;
  setText(el.querySelector('span'), s === 'saved' ? '저장됨' : s === 'saving' ? '저장 중…' : '연결 끊김');
}
function markSaving(rev) {
  save.pendingRev = Math.max(save.pendingRev, Number(rev) || 0);
  save.lastLocal = performance.now();
  if (save.connected) setSave('saving');
  clearTimeout(save.timer);
  save.timer = setTimeout(verifySaved, 2500);
}
function markSaved() {
  save.savedRev = save.pendingRev;
  clearTimeout(save.timer);
  if (save.connected) setSave('saved');
}
// SSE 메아리를 놓쳤을 때 대비: 서버 상태의 rev 를 직접 확인
async function verifySaved() {
  if (save.state !== 'saving') return;
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    const s = await r.json();
    if (s && Number(s.rev) >= save.pendingRev) return markSaved();
  } catch { /* 연결 문제는 SSE 쪽에서 표시 */ }
  clearTimeout(save.timer);
  save.timer = setTimeout(verifySaved, 3000);
}
function watchSaveStatus() {
  if (typeof store.onStatus === 'function') {
    save.external = true;
    setSave(store.status || 'saved');
    store.onStatus((s) => setSave(s === 'saving' || s === 'offline' ? s : 'saved'));
    return;
  }
  const connect = () => {
    const es = new EventSource('/api/events');
    es.onopen = () => {
      save.connected = true;
      if (save.pendingRev > save.savedRev) { setSave('saving'); verifySaved(); } else setSave('saved');
    };
    es.onerror = () => {
      save.connected = false;
      setSave('offline');
      if (es.readyState === EventSource.CLOSED) setTimeout(connect, 3000);
    };
    es.addEventListener('state', (e) => {
      try {
        const { state, from } = JSON.parse(e.data);
        if (from !== store.clientId) return;
        if (Number(state?.rev) >= save.pendingRev || performance.now() - save.lastLocal > 400) markSaved();
      } catch { /* 무시 */ }
    });
  };
  connect();
}

/* ───────────────────────── 상단 바 ───────────────────────── */

function wireTopbar() {
  $('btnOutput').addEventListener('click', openOutput);
  $('btnEdit').addEventListener('click', () => toggleGlobal('edit'));
  $('btnEdit').title = '매핑 모드: 장면 대신 격자를 비추고, 출력 화면에서 면 꼭짓점을 끌어 맞춤 (E)';
  $('btnBlackout').addEventListener('click', () => toggleGlobal('blackout'));

  const sel = $('selTest');
  sel.replaceChildren(...TESTS.map(([v, l]) => h('option', { value: v }, l)));
  sel.addEventListener('change', () => commit((d) => { d.global.test = sel.value; }));

  const rng = $('rngBright');
  rng.addEventListener('input', () => {
    const v = +rng.value;
    paintRange(rng);
    setText($('valBright'), pct(v));
    commit((d) => { d.global.brightness = v; }, { transient: true });
  });
  rng.addEventListener('change', () => commit((d) => { d.global.brightness = +rng.value; }));

  $('btnUndo').addEventListener('click', undo);
  $('btnRedo').addEventListener('click', redo);
  $('btnUndo').title = `되돌리기 (${KEY_UNDO})`;
  $('btnRedo').title = `다시 실행 (${KEY_REDO})`;

  $('btnExport').addEventListener('click', exportJSON);
  $('btnImport').addEventListener('click', () => $('fileImport').click());
  $('fileImport').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) importJSON(f);
  });
}

function renderTop(st) {
  const g = st.global || {};
  $('btnEdit').setAttribute('aria-pressed', String(!!g.edit));
  $('btnBlackout').setAttribute('aria-pressed', String(!!g.blackout));
  setVal($('selTest'), g.test || 'off');
  const rng = $('rngBright');
  setVal(rng, g.brightness ?? 1);
  paintRange(rng);
  setText($('valBright'), pct(document.activeElement === rng ? rng.value : g.brightness ?? 1));
  $('btnUndo').disabled = !hist.undo.length;
  $('btnRedo').disabled = !hist.redo.length;

  // 미리보기 위 상태 표시
  const [w, hh] = outSize(st);
  setText($('stageSize'), `출력 ${w}×${hh}`);
  $('chipEdit').hidden = !g.edit;
  $('chipBlackout').hidden = !g.blackout;
  const test = TESTS.find(([v]) => v === g.test);
  $('chipTest').hidden = !test || test[0] === 'off';
  if (test) setText($('chipTest'), `테스트: ${test[1]}`);
}

const toggleGlobal = (key) => commit((d) => { d.global[key] = !d.global[key]; });
function cycleTest() {
  const i = TESTS.findIndex(([v]) => v === store.get().global?.test);
  const next = TESTS[(i + 1) % TESTS.length][0];
  commit((d) => { d.global.test = next; });
}

function openOutput() {
  if (ui.outWin && !ui.outWin.closed) { ui.outWin.focus(); return; }
  // 빈 주소로 열면 같은 이름의 창이 이미 있을 때 다시 불러오지 않고 그 창만 돌려준다
  // (조작 화면을 새로고침한 뒤 눌러도 프로젝터의 전체화면 출력이 풀리지 않게)
  const w = window.open('', 'mapping-output', 'popup');
  if (!w) { toast('팝업이 막혔어요 — 브라우저 주소창에서 이 사이트의 팝업을 허용해 주세요', 'warn'); return; }
  try {
    if (w.location.href === 'about:blank') {
      if (ui.outAlive) {
        // 출력 창이 이미 (주소를 직접 쳐서 연 다른 창으로) 떠 있음 → 두 번째 출력 창을 만들지 않음
        w.close();
        toast('출력 창이 이미 열려 있어요 — 새로 열려면 그 창을 닫고 다시 누르세요', 'warn');
        return;
      }
      w.location.replace('/output');
    }
  } catch { /* 다른 주소로 간 창 — 그대로 둠 */ }
  try { w.focus(); } catch { /* 무시 */ }
  ui.outWin = w;
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(store.get(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `매핑-${stamp()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('지금 설정을 JSON 파일로 내보냈어요');
}

// 불러오기: 파일에 들어 있는 것만 바꾼다 — 면 목록·장면 목록(+전환 시간) (모두 되돌리기 가능).
// 한쪽만 든 파일(예: 장면 목록만)이면 다른 쪽은 그대로. 재생 방식·출력 크기·공연 조작은 지금 그대로.
async function importJSON(file) {
  try {
    const raw = JSON.parse(await file.text());
    const src = raw && raw.state && !raw.surfaces && !raw.scenes ? raw.state : raw;
    const hasS = !!src && Array.isArray(src.surfaces), hasC = !!src && Array.isArray(src.scenes);
    if (!src || typeof src !== 'object' || (!hasS && !hasC)) throw new Error('형식');
    const ns = normalizeState(src);
    commit((d) => {
      if (hasS) { d.surfaces = ns.surfaces; d.layers = ns.layers; } // 면은 자기 레이어와 함께
      if (hasC) {
        d.scenes = ns.scenes;
        if (src.playback && typeof src.playback === 'object' && 'fade' in src.playback) d.playback.fade = ns.playback.fade;
        jumpTo(d, 0);
      }
    });
    if (hasS) selectSurface(null);
    if (hasC) ui.selScene = store.get().scenes[0]?.id ?? null;
    const parts = [hasS ? `면 ${ns.surfaces.length}개` : '', hasC ? `장면 ${ns.scenes.length}개` : ''].filter(Boolean).join(' · ');
    toast(`불러왔어요 — ${parts} (${KEY_UNDO} 로 되돌리기)`);
  } catch (err) {
    console.warn('[control] import', err);
    toast('불러오기 실패 — 매핑에서 내보낸 JSON 파일이 아니에요', 'error');
  }
}

/* ───────────────────────── 왼쪽 위: 레이어 ───────────────────────── */
// 목록은 위에 그려지는 레이어가 위 줄 (state.layers 는 아래→위 순서라 거꾸로 보여 줌)

let layerSig = '';
const layerRows = new Map();   // layerId → refs
let hiddenLayers = new Set();

const findL = (d, id) => (d.layers || []).find((l) => l.id === id);
function activeLayer(st) {
  const ls = st.layers || [];
  if (ls.some((l) => l.id === ui.layer)) return ui.layer;
  return ls.length ? ls[ls.length - 1].id : undefined;
}

function wireLayers() {
  $('btnAddLayer').addEventListener('click', addLayer);
}

function renderLayers(st) {
  const layers = st.layers || [];
  const sceneKey = st.scenes.map((c) => `${c.id}:${sceneName(c)}`).join('|');
  const sig = layers.map((l) => l.id).join(',') + '#' + sceneKey;
  const list = $('layerList');
  if (sig !== layerSig) {
    layerSig = sig;
    preserveFocus(list, () => {
      layerRows.clear();
      list.replaceChildren(...[...layers].reverse().map((l) => buildLayerRow(l, st)));
    });
  }
  const counts = new Map();
  for (const x of st.surfaces) counts.set(x.layer, (counts.get(x.layer) || 0) + 1);
  layers.forEach((l, i) => {
    const r = layerRows.get(l.id);
    if (!r) return;
    setVal(r.name, l.name);
    setVal(r.scene, l.scene || '');
    const vis = l.visible !== false;
    r.row.classList.toggle('hidden', !vis);
    if (r.eyeOn !== vis) {
      r.eyeOn = vis;
      r.eye.replaceChildren(icon(vis ? 'eye' : 'eyeOff'));
      r.eye.classList.toggle('is-off', !vis);
      r.eye.title = vis ? '레이어 숨기기 (출력에서 빠짐)' : '레이어 보이기';
    }
    r.up.disabled = i === layers.length - 1;
    r.down.disabled = i === 0;
    r.del.disabled = layers.length <= 1;
    r.row.title = `면 ${counts.get(l.id) || 0}개 · 위 레이어의 면이 아래 레이어를 가려요`;
  });
  setText($('layerCount'), layers.length > 1 ? `${layers.length}개` : '');
  $('btnAddLayer').disabled = layers.length >= MAX_LAYERS;
  patchLayerActive(st);
}

function buildLayerRow(l) {
  const id = l.id;
  const eye = h('button', {
    type: 'button', class: 'icon-btn leye', 'aria-label': '레이어 보이기/숨기기',
    onclick: () => commit((d) => { const x = findL(d, id); if (x) x.visible = x.visible === false; }),
  });
  const name = h('input', {
    class: 'inp lname', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': '레이어 이름', 'data-fk': `ln:${id}`,
    oninput: (e) => {
      const v = e.target.value;
      commit((d) => { const x = findL(d, id); if (x) x.name = v; }, { coalesce: `ln:${id}` });
    },
  });
  const st = store.get();
  const scene = h('select', {
    class: 'inp lscene', 'aria-label': '이 레이어에 나오는 장면', 'data-fk': `lc:${id}`,
    title: '재생 목록 따라감 = 가운데 재생을 그대로 · 장면을 고르면 이 레이어는 그 장면만 계속',
    onchange: (e) => setLayerScene(id, e.target.value),
  }, h('option', { value: '' }, '재생 목록 따라감'),
  st.scenes.map((c, i) => h('option', { value: c.id }, `고정 · ${i + 1}. ${sceneName(c)}`)));
  const up = iconBtn('up', '위로 (앞으로 — 다른 레이어를 가림)', () => moveLayer(id, 1));
  const down = iconBtn('down', '아래로 (뒤로)', () => moveLayer(id, -1));
  const del = iconBtn('trash', '레이어 삭제 (면은 바로 아래 레이어로 옮겨요)', () => deleteLayer(id), 'danger ldel');
  const row = h('div', { class: 'lrow', dataset: { id } }, eye, name, scene, up, down, del);
  row.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    ui.layer = id;
    patchLayerActive(store.get());
  });
  layerRows.set(id, { row, eye, name, scene, up, down, del, eyeOn: null });
  return row;
}

function patchLayerActive(st) {
  const act = activeLayer(st);
  for (const [id, r] of layerRows) r.row.classList.toggle('active', id === act && (st.layers || []).length > 1);
}

function addLayer() {
  const st = store.get();
  if ((st.layers || []).length >= MAX_LAYERS) return toast(`레이어는 ${MAX_LAYERS}개까지예요`);
  const names = new Set((st.layers || []).map((l) => l.name));
  let n = (st.layers || []).length + 1;
  while (names.has(`레이어 ${n}`)) n++;
  const layer = { id: uid('l'), name: `레이어 ${n}`, visible: true, scene: null, since: 0 };
  commit((d) => { d.layers.push(layer); });
  ui.layer = layer.id;
  // 고른 면이 있으면 이 레이어로 데려갈지 묻지 않고 그대로 둔다 — 새 면을 만들면 이 레이어로 들어감
  toast(`${layer.name} 추가 — 지금부터 만드는 면이 이 레이어로 들어가요 (맨 위에 그려짐)`);
}

function moveLayer(id, dir) {
  commit((d) => {
    const i = d.layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.layers.length) return;
    [d.layers[i], d.layers[j]] = [d.layers[j], d.layers[i]];
  });
}

function deleteLayer(id) {
  const st = store.get();
  const layers = st.layers || [];
  if (layers.length <= 1) return;
  const i = layers.findIndex((l) => l.id === id);
  if (i < 0) return;
  const to = layers[i > 0 ? i - 1 : 1];
  const n = st.surfaces.filter((x) => x.layer === id).length;
  commit((d) => {
    d.layers = d.layers.filter((l) => l.id !== id);
    for (const x of d.surfaces) if (x.layer === id) x.layer = to.id;
  });
  if (ui.layer === id) ui.layer = to.id;
  toast(`${layers[i].name} 삭제${n ? ` — 면 ${n}개는 ${to.name}(으)로` : ''} · ${KEY_UNDO} 로 되돌리기`);
}

function setLayerScene(id, sceneId) {
  commit((d) => {
    const x = findL(d, id);
    if (!x) return;
    x.scene = sceneId || null;
    x.since = sceneId ? Date.now() : 0; // 고정한 순간부터 그 장면이 처음부터
  });
}

/* 선택한 면 칸: 레이어 · 모양 */
function wireSelBox() {
  $('selLayer').addEventListener('change', (e) => {
    const id = ui.sel.surfaceId, to = e.target.value;
    if (!id || !to) return;
    commit((d) => { const x = findS(d, id); if (x) x.layer = to; });
    ui.layer = to;
  });
  $('ordBack').addEventListener('click', () => reorderSurface('back'));
  $('ordDown').addEventListener('click', () => reorderSurface(-1));
  $('ordUp').addEventListener('click', () => reorderSurface(1));
  $('ordFront').addEventListener('click', () => reorderSurface('front'));
  $('selShape').addEventListener('change', (e) => {
    const id = ui.sel.surfaceId, v = e.target.value;
    if (!id) return;
    commit((d) => {
      const x = findS(d, id);
      if (!x) return;
      if (v === 'ellipse' && x.corners.length === 4) x.shape = 'ellipse'; else delete x.shape;
    });
  });
}

// 같은 레이어 안에서 면의 앞뒤 순서 바꾸기 (목록에서 뒤에 있는 면이 앞에 그려짐).
// how: 1 = 한 칸 앞으로, -1 = 한 칸 뒤로, 'front' / 'back' = 맨 앞 / 맨 뒤
function reorderSurface(how) {
  const id = ui.sel.surfaceId;
  if (!id) return;
  commit((d) => {
    const i = d.surfaces.findIndex((x) => x.id === id);
    if (i < 0) return;
    const s = d.surfaces[i];
    const peers = d.surfaces.map((x, k) => (x.layer === s.layer ? k : -1)).filter((k) => k >= 0); // 같은 레이어 면들의 자리
    const at = peers.indexOf(i);
    const to = how === 'front' ? peers.length - 1 : how === 'back' ? 0 : at + how;
    if (to < 0 || to >= peers.length || to === at) return;
    // 같은 레이어 면들만 순서를 바꿔 원래 자리들에 다시 넣는다 (다른 레이어 면의 자리는 그대로)
    const order = peers.map((k) => d.surfaces[k]);
    order.splice(at, 1);
    order.splice(to, 0, s);
    peers.forEach((k, n) => { d.surfaces[k] = order[n]; });
  });
}

let selLayerSig = '';
function patchSelBox(st, s) {
  $('selBox').hidden = !s;
  if (!s) return;
  setText($('selName'), s.name || '');
  const layers = st.layers || [];
  const sig = layers.map((l) => `${l.id}:${l.name}`).join('|');
  const sel = $('selLayer');
  if (sig !== selLayerSig) {
    selLayerSig = sig;
    sel.replaceChildren(...[...layers].reverse().map((l) => h('option', { value: l.id }, l.name)));
  }
  setVal(sel, s.layer);
  const shape = $('selShape');
  setVal(shape, s.shape === 'ellipse' ? 'ellipse' : 'poly');
  shape.disabled = s.corners.length !== 4 && s.shape !== 'ellipse';
  // 겹침 순서: 같은 레이어 면들 가운데 몇 번째인지 (1 = 맨 뒤)
  const peers = st.surfaces.filter((x) => x.layer === s.layer);
  const at = peers.findIndex((x) => x.id === s.id);
  setText($('selOrder'), `${at + 1}/${peers.length}`);
  $('ordBack').disabled = $('ordDown').disabled = at <= 0;
  $('ordFront').disabled = $('ordUp').disabled = at >= peers.length - 1;
}

/* ───────────────────────── 왼쪽: 면 ───────────────────────── */

let surfSig = '';
const surfRows = new Map();   // surfaceId → refs
const boxHeads = new Map();   // box → refs

function wireSurfaces() {
  $('btnAddBox').addEventListener('click', addBox);
  $('btnAddFace').addEventListener('click', addFace);
  $('btnAddTri').addEventListener('click', () => addPolygon(3));
  $('btnAddPoly').addEventListener('click', () => addPolygon(6));
  $('btnAddCircle').addEventListener('click', addCircle);
  $('btnDup').addEventListener('click', duplicateSurface);
}

// 면 목록은 겹침 순서대로 보여 준다: 위쪽 줄일수록 앞 (레이어 목록과 같은 방향).
// 레이어(앞→뒤)마다, 그 안의 면을 앞→뒤로. 같은 박스 번호가 이어지면 한 묶음으로.
function groupByBox(st) {
  const layers = [...(st.layers || [])].reverse();
  const out = [];
  for (const layer of layers) {
    const items = st.surfaces.filter((s) => s.layer === layer.id).reverse();
    let run = null;
    for (const s of items) {
      if (!run || run.box !== s.box) { run = { box: s.box, layer, items: [], key: `${layer.id}/${s.id}` }; out.push(run); }
      run.items.push(s);
    }
  }
  return out;
}

// 끌어서 순서 바꾸기: 면 id 를 target 면의 바로 앞(위 줄)이나 바로 뒤(아래 줄)로. 다른 레이어의 면 위에 놓으면 그 레이어로 옮겨 간다.
let dragSurf = null;
function moveSurfaceNear(id, targetId, front) {
  if (!id || id === targetId) return;
  commit((d) => {
    const i = d.surfaces.findIndex((x) => x.id === id);
    const t = findS(d, targetId);
    if (i < 0 || !t) return;
    const [s] = d.surfaces.splice(i, 1);
    s.layer = t.layer;
    const ti = d.surfaces.indexOf(t);
    d.surfaces.splice(front ? ti + 1 : ti, 0, s);   // 목록에서 뒤에 있을수록 앞에 그려짐
  });
  selectSurface(id);
}
function clearDropMarks() {
  for (const r of surfRows.values()) r.row.classList.remove('drop-above', 'drop-below', 'dragging');
}

// 번호 = 상태 목록 순서 + 1 (출력 화면 "면 번호" 테스트 패턴과 같은 번호)
function surfaceNumbers(surfaces) {
  return new Map(surfaces.map((s, i) => [s.id, String(i + 1)]));
}

function renderSurfaces(st) {
  hiddenLayers = new Set((st.layers || []).filter((l) => l.visible === false).map((l) => l.id));
  const groups = groupByBox(st);
  const multi = (st.layers || []).length > 1;
  const sig = (multi ? 'L' : '') + groups.map((g) => `${g.layer.id}:${g.layer.name}:${g.box}:${g.items.map((s) => s.id).join(',')}`).join('|');
  const list = $('surfList');
  if (sig !== surfSig) {
    surfSig = sig;
    preserveFocus(list, () => {
      surfRows.clear();
      boxHeads.clear();
      if (!groups.length) {
        list.replaceChildren(h('div', { class: 'empty' }, '면이 없어요.', h('br'), '"박스 추가"로 상자 하나(3면)를 만들어 시작하세요.'));
        return;
      }
      const kids = [];
      let lastLayer = null;
      for (const g of groups) {
        if (multi && g.layer.id !== lastLayer) {
          lastLayer = g.layer.id;
          kids.push(h('div', { class: 'lhead' }, h('span', { class: 'ltag' }, '레이어'), g.layer.name));
        }
        kids.push(h('div', { class: 'bgroup' }, buildBoxHead(g.box, g.key), g.items.map(buildSurfRow)));
      }
      list.replaceChildren(...kids);
    });
  }

  const nums = surfaceNumbers(st.surfaces);
  for (const s of st.surfaces) {
    const r = surfRows.get(s.id);
    if (!r) continue;
    setText(r.num, nums.get(s.id));
    setVal(r.name, s.name);
    setVal(r.face, s.face);
    setVal(r.box, s.box);
    r.row.classList.toggle('off', !s.enabled);
    const hid = hiddenLayers.has(s.layer);
    r.row.classList.toggle('lhid', hid);
    r.row.title = hid ? '숨긴 레이어의 면 — 출력에 나오지 않아요' : '';
    if (r.eyeOn !== !!s.enabled) {
      r.eyeOn = !!s.enabled;
      r.eye.replaceChildren(icon(s.enabled ? 'eye' : 'eyeOff'));
      r.eye.classList.toggle('is-off', !s.enabled);
      r.eye.title = s.enabled ? '끄기 (출력에서 숨김)' : '켜기';
    }
  }
  for (const g of groups) {
    const b = boxHeads.get(g.key);
    if (!b) continue;
    const on = g.items.filter((s) => s.enabled).length;
    setText(b.count, on === g.items.length ? `${g.items.length}면` : `${on}/${g.items.length}면 켜짐`);
    const anyOn = on > 0;
    if (b.eyeOn !== anyOn) {
      b.eyeOn = anyOn;
      b.eye.replaceChildren(icon(anyOn ? 'eye' : 'eyeOff'));
      b.eye.classList.toggle('is-off', !anyOn);
    }
    b.head.classList.toggle('off', !anyOn);
  }
  setText($('surfCount'), st.surfaces.length ? `박스 ${new Set(st.surfaces.map((s) => s.box)).size} · 면 ${st.surfaces.length}` : '');
  patchSurfSelection(st);
}

function buildBoxHead(box, key = box) {
  const count = h('span', { class: 'bcount' });
  const eye = iconBtn('eye', '박스 전체 켜기/끄기', () => toggleBox(box));
  const head = h('div', { class: 'bhead', title: '눌러서 이 박스의 첫 면 선택' },
    icon('cube'), h('span', { class: 'bname' }, `박스 ${box}`), count, h('span', { class: 'grow' }),
    eye,
    iconBtn('copy', '박스 복제 (새 번호)', () => duplicateBox(box)),
    iconBtn('trash', '박스 삭제 (면 모두)', () => deleteBox(box), 'danger'));
  head.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const first = store.get().surfaces.find((s) => s.box === box);
    if (first) selectSurface(first.id);
  });
  boxHeads.set(key, { box, head, count, eye, eyeOn: null });
  return head;
}

function buildSurfRow(s) {
  const id = s.id;
  // 번호 칸 = 끄는 손잡이 (입력칸에서는 글자 고르기가 되어야 하므로 줄 전체를 끌게 하지 않는다)
  const num = h('span', { class: 'snum', draggable: 'true', title: '끌어서 순서 바꾸기 — 위쪽 줄일수록 앞에 그려져요' });
  num.addEventListener('dragstart', (e) => {
    dragSurf = id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    row.classList.add('dragging');
  });
  num.addEventListener('dragend', () => { dragSurf = null; clearDropMarks(); });
  const name = h('input', {
    class: 'inp sname', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': '면 이름', 'data-fk': `sn:${id}`,
    oninput: (e) => {
      const v = e.target.value;
      commit((d) => { const x = findS(d, id); if (x) x.name = v; }, { coalesce: `sn:${id}` });
    },
  });
  const face = h('select', { class: 'inp sface', 'aria-label': '면 종류', title: '면 종류 (윗면/왼쪽/오른쪽/정면/평면)', 'data-fk': `sf:${id}`, onchange: (e) => setFace(id, e.target.value) },
    FACES.map((f) => h('option', { value: f }, FACE_LABEL[f])));
  const box = h('input', {
    class: 'inp sbox', type: 'number', min: 1, step: 1, title: '박스 번호 (같은 상자의 면끼리 같은 번호)', 'aria-label': '박스 번호', 'data-fk': `sb:${id}`,
    onchange: (e) => setBox(id, e.target.value),
  });
  const eye = h('button', {
    type: 'button', class: 'icon-btn seye', 'aria-label': '켜기/끄기',
    onclick: () => commit((d) => { const x = findS(d, id); if (x) x.enabled = !x.enabled; }),
  });
  const del = iconBtn('trash', '면 삭제', () => deleteSurfaces([id]), 'danger sdel');
  const row = h('div', { class: 'srow', dataset: { id } }, num, name, face, box, eye, del);
  const upperHalf = (e) => { const r = row.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
  row.addEventListener('dragover', (e) => {
    if (!dragSurf || dragSurf === id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const up = upperHalf(e);
    row.classList.toggle('drop-above', up);
    row.classList.toggle('drop-below', !up);
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
  row.addEventListener('drop', (e) => {
    if (!dragSurf || dragSurf === id) return;
    e.preventDefault();
    const moved = dragSurf, front = upperHalf(e);
    dragSurf = null;
    clearDropMarks();
    moveSurfaceNear(moved, id, front);
  });
  // 줄의 어디를 눌러도(삭제 버튼 빼고) 편집기에서 그 면이 선택된다
  row.addEventListener('pointerdown', (e) => { if (!e.target.closest('.sdel')) selectSurface(id); });
  row.addEventListener('focusin', () => { if (ui.sel.surfaceId !== id) selectSurface(id); });
  surfRows.set(id, { row, num, name, face, box, eye, eyeOn: null });
  return row;
}

function selectSurface(id, corner = -1) {
  try { editor?.select(id, corner); } catch (err) { console.warn('[control] editor.select', err); }
  ui.sel = { surfaceId: id, corner: id ? corner : -1 };
  if (store) patchSurfSelection(store.get());
}

// 면을 고르면 그 면의 레이어가 "지금 레이어"가 된다 (다음에 만드는 면도 같은 레이어로)
// (선택이 바뀔 때만 — 레이어를 새로 고른 뒤 다시 그릴 때마다 예전 선택 쪽으로 되돌아가지 않게)
let followedSel = null;
function followLayer(st, s) {
  const id = s ? s.id : null;
  if (id === followedSel) return;
  followedSel = id;
  if (!s || s.layer === ui.layer) return;
  ui.layer = s.layer;
  patchLayerActive(st);
}

// 편집기(미리보기 클릭, 출력 창 선택 공유)에서 바뀐 선택을 목록에 반영
function pollSelection(st) {
  const s = editor?.selection || null;
  const id = s?.surfaceId ?? null;
  const corner = Number.isInteger(s?.corner) ? s.corner : -1;
  if (id === ui.sel.surfaceId && corner === ui.sel.corner) return;
  const changedFace = id !== ui.sel.surfaceId;
  ui.sel = { surfaceId: id, corner };
  patchSurfSelection(st, changedFace);
}

function patchSurfSelection(st, scroll = false) {
  const selId = ui.sel.surfaceId;
  for (const [id, r] of surfRows) r.row.classList.toggle('sel', id === selId);
  const s = selId ? st.surfaces.find((x) => x.id === selId) : null;
  for (const b of boxHeads.values()) b.head.classList.toggle('has-sel', !!s && s.box === b.box);
  followLayer(st, s);
  patchSelBox(st, s);
  $('btnDup').disabled = !s;
  const corner = ui.sel.corner >= 0 && ui.sel.corner < 4 ? ` · ${CORNER_LABEL[ui.sel.corner]} 모서리` : '';
  setText($('selInfo'), s ? `선택: ${s.name || '(이름 없음)'}${corner}` : '미리보기에서 면을 눌러 선택하세요');
  // 실제 크기 칸
  $('sizeBox').hidden = !s;
  if (s) {
    setText($('sizeName'), s.name || '');
    setVal($('sizeW'), s.size && s.size.w > 0 ? s.size.w : '');
    setVal($('sizeH'), s.size && s.size.h > 0 ? s.size.h : '');
  }
  $('selInfo').classList.toggle('on', !!s);
  if (scroll && s) surfRows.get(s.id)?.row.scrollIntoView({ block: 'nearest' });
}

// 실제 크기(cm): 가로·세로 둘 다 있어야 쓰인다(렌더러). 비우면 자동(프로젝터에 비친 크기로 짐작)
function setSize(key, value) {
  const id = ui.sel.surfaceId;
  if (!id) return;
  const v = Number(value);
  commit((d) => {
    const x = findS(d, id);
    if (!x) return;
    const size = { ...(x.size || {}) };
    if (Number.isFinite(v) && v > 0) size[key] = Math.round(v * 10) / 10; else delete size[key];
    if (size.w > 0 || size.h > 0) x.size = size; else delete x.size;
  });
}
function wireSizeBox() {
  $('sizeW').addEventListener('change', (e) => setSize('w', e.target.value));
  $('sizeH').addEventListener('change', (e) => setSize('h', e.target.value));
  $('sizeAuto').addEventListener('click', () => {
    const id = ui.sel.surfaceId;
    if (id) commit((d) => { const x = findS(d, id); if (x) delete x.size; });
    $('sizeW').value = ''; $('sizeH').value = '';
  });
}

function setFace(id, face) {
  if (!FACE_LABEL[face]) return;
  commit((d) => {
    const x = findS(d, id);
    if (!x) return;
    if (x.name === autoName(x.box, x.face)) x.name = autoName(x.box, face);   // 자동 이름이면 같이 바꿈
    x.face = face;
  });
}

function setBox(id, value) {
  const n = Math.floor(Number(value));
  if (!(n >= 1)) { ui.dirty = true; return; }   // 잘못된 값 → 원래 값으로 되돌려 그림
  commit((d) => {
    const x = findS(d, id);
    if (!x || x.box === n) return;
    if (x.name === autoName(x.box, x.face)) x.name = autoName(n, x.face);
    x.box = n;
  });
}

function toggleBox(box) {
  commit((d) => {
    const list = d.surfaces.filter((s) => s.box === box);
    const anyOn = list.some((s) => s.enabled);
    for (const s of list) s.enabled = !anyOn;
  });
}

function deleteBox(box) {
  deleteSurfaces(store.get().surfaces.filter((s) => s.box === box).map((s) => s.id), `박스 ${box}`);
}

function deleteSurfaces(ids, label = '') {
  if (!ids.length) return;
  const gone = new Set(ids);
  commit((d) => {
    d.surfaces = d.surfaces.filter((s) => !gone.has(s.id));
    for (const sc of d.scenes) {                 // 미디어 장면의 면별 지정도 정리
      for (const key of ['bySurface', 'chars']) {
        const m = sc.params?.[key];
        if (m && typeof m === 'object') for (const id of ids) delete m[id];
      }
    }
  });
  if (gone.has(ui.sel.surfaceId)) selectSurface(null);
  toast(`${label || (ids.length > 1 ? `면 ${ids.length}개` : '면')} 삭제 — ${KEY_UNDO} 로 되돌리기`);
}

/* 박스(아이소메트릭 큐브) 만들기
   중심 C 는 세 면이 만나는 앞 꼭짓점. 육각형 꼭짓점 U(위) R1 R2 D(아래) L2 L1.
   윗면 [U,R1,C,L1] · 왼쪽 [L1,C,D,L2] · 오른쪽 [C,R1,R2,D] — 각각 TL,TR,BR,BL (시계 방향).
   윗면의 아래변(L1→C)이 왼쪽 면의 윗변, 오른변(R1→C)이 오른쪽 면의 윗변과 겹친다. */
function isoFaces(P, s) {
  const a = s * Math.cos(Math.PI / 6), b = s / 2;
  const U = P(0, -s), R1 = P(a, -b), R2 = P(a, b), D = P(0, s), L1 = P(-a, -b), L2 = P(-a, b), C = P(0, 0);
  // 면마다 꼭짓점 배열을 따로 복사 (같은 배열을 공유하면 한 면을 끌 때 다른 면이 따라 움직일 수 있음)
  return [['top', [U, R1, C, L1]], ['left', [L1, C, D, L2]], ['right', [C, R1, R2, D]]]
    .map(([face, pts]) => [face, pts.map((p) => [p[0], p[1]])]);
}

// 겹침 검사용 표본점: 꼭짓점 + 변 가운데 + 중심
function probePts(q) {
  const out = [...q];
  let cx = 0, cy = 0;
  const n = q.length; // 삼각형·다각형 면도
  for (let i = 0; i < n; i++) {
    const a = q[i], b = q[(i + 1) % n];
    out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    cx += a[0] / n; cy += a[1] / n;
  }
  out.push([cx, cy]);
  return out;
}
// 새 사각형들(px)이 기존 사각형들과 겹치는지 — 서로의 표본점이 상대 안쪽에 들어가면 겹침
function quadsOverlap(newQuads, oldQuads) {
  for (const nq of newQuads) {
    const np = probePts(nq);
    for (const oq of oldQuads) {
      if (np.some((p) => pointInQuad(p, oq))) return true;
      if (probePts(oq).some((p) => pointInQuad(p, nq))) return true;
    }
  }
  return false;
}

// 새 도형을 놓을 빈자리(px): 가운데에서 황금각 나선으로 비켜 가며, 켜진 면과 겹치지 않는 첫 자리.
// build(x, y, k) → 그 자리에 놓았을 때의 사각형들(px), k = 여유를 두려고 조금 키운 배율.
function findSpot(st, build, [mx, my], step) {
  const [W, H] = outSize(st);
  const old = st.surfaces.filter((s) => s.enabled).map((s) => s.corners.map(([x, y]) => [x * W, y * H]));
  const cx = W / 2, cy = H / 2;
  for (let k = 0; k < 400; k++) {
    const r = step * Math.sqrt(k);
    const ang = k * 2.39996 + 0.6;
    const x = clamp(cx + r * Math.cos(ang), mx + 4, W - mx - 4);
    const y = clamp(cy + r * Math.sin(ang), my + 4, H - my - 4);
    if (!quadsOverlap(build(x, y, 1.12), old)) return [x, y];
  }
  // 빈자리가 없으면 지금 면들의 오른쪽 바깥 (화면 안으로 자름)
  let maxX = -Infinity;
  for (const q of old) for (const [x] of q) maxX = Math.max(maxX, x);
  return [clamp((Number.isFinite(maxX) ? maxX : cx) + mx + 0.03 * W, mx + 4, W - mx - 4), cy];
}

function addBox() {
  const st = store.get();
  const [W, H] = outSize(st);
  const box = nextBox(st.surfaces);
  const s = H * 0.11;                                   // 큐브 한 변 (출력 px)
  const cubePx = (x, y, k = 1) => isoFaces((dx, dy) => [x + dx, y + dy], s * k).map(([, c]) => c);
  const [ox, oy] = findSpot(st, cubePx, [s * Math.cos(Math.PI / 6), s], s * 0.5);
  const P = (dx, dy) => [round5((ox + dx) / W), round5((oy + dy) / H)];
  const layer = activeLayer(st);
  const made = isoFaces(P, s).map(([face, corners]) => ({
    id: uid('s'), name: autoName(box, face), box, face, corners, enabled: true, layer,
  }));
  commit((d) => { d.surfaces.push(...made); });
  selectSurface(made[0].id);
  toast(`박스 ${box} 추가 — 미리보기에서 꼭짓점을 끌어 실제 상자에 맞추세요`);
}

function addFace() {
  const st = store.get();
  const [W, H] = outSize(st);
  const box = nextBox(st.surfaces);
  const half = H * 0.1;
  const quadPx = (x, y, k = 1) => [[[x - half * k, y - half * k], [x + half * k, y - half * k], [x + half * k, y + half * k], [x - half * k, y + half * k]]];
  const [cx, cy] = findSpot(st, quadPx, [half, half], half * 0.5);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [round5((cx + sx * half) / W), round5((cy + sy * half) / H)]);
  const face = { id: uid('s'), name: autoName(box, 'flat'), box, face: 'flat', corners, enabled: true, layer: activeLayer(st) };
  commit((d) => { d.surfaces.push(face); });
  selectSurface(face.id);
}

// 원 면: 바깥 사각형(꼭짓점 4개) 안에 꽉 찬 원. 사각형 꼭짓점을 끌어 실제 물체(풍선·공)에 맞춘다.
function addCircle() {
  const st = store.get();
  const [W, H] = outSize(st);
  const box = nextBox(st.surfaces);
  const half = H * 0.08;
  const quadPx = (x, y, k = 1) => [[[x - half * k, y - half * k], [x + half * k, y - half * k], [x + half * k, y + half * k], [x - half * k, y + half * k]]];
  const [cx, cy] = findSpot(st, quadPx, [half, half], half * 0.5);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [round5((cx + sx * half) / W), round5((cy + sy * half) / H)]);
  const face = { id: uid('s'), name: `${box}번 원`, box, face: 'flat', shape: 'ellipse', corners, enabled: true, layer: activeLayer(st) };
  commit((d) => { d.surfaces.push(face); });
  selectSurface(face.id);
  toast('원 추가 — 바깥 사각형 꼭짓점 4개를 끌어 물체 테두리에 맞추세요');
}

// 삼각형·다각형 면: 빈자리에 정다각형으로 놓고, 꼭짓점을 끌어 실제 모양에 맞춘다
function addPolygon(n) {
  const st = store.get();
  const [W, H] = outSize(st);
  const box = nextBox(st.surfaces);
  const half = H * 0.1;
  const quadPx = (x, y, k = 1) => [[[x - half * k, y - half * k], [x + half * k, y - half * k], [x + half * k, y + half * k], [x - half * k, y + half * k]]];
  const [cx, cy] = findSpot(st, quadPx, [half, half], half * 0.5);
  const r = half * 1.1;
  // 맨 위 꼭짓점부터 화면 시계 방향
  const corners = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [round5((cx + Math.cos(a) * r) / W), round5((cy + Math.sin(a) * r) / H)];
  });
  const name = `${box}번 ${n === 3 ? '삼각형' : '다각형'}`;
  const face = { id: uid('s'), name, box, face: 'flat', corners, enabled: true, layer: activeLayer(st) };
  commit((d) => { d.surfaces.push(face); });
  selectSurface(face.id);
  toast(n === 3 ? '삼각형 추가 — 꼭짓점 3개를 끌어 맞추세요'
    : `다각형 추가 — 변을 더블클릭하거나 + 키로 꼭짓점 추가, Delete 로 삭제`);
}

function duplicateSurface() {
  const st = store.get();
  const src = st.surfaces.find((s) => s.id === ui.sel.surfaceId);
  if (!src) return toast('복제할 면을 먼저 고르세요');
  const [W, H] = outSize(st);
  const off = H * 0.03;
  const copy = {
    ...structuredClone(src), id: uid('s'), name: `${src.name} 사본`,
    corners: src.corners.map(([x, y]) => [round5(x + off / W), round5(y + off / H)]),
  };
  commit((d) => {
    const i = d.surfaces.findIndex((s) => s.id === src.id);
    d.surfaces.splice(i < 0 ? d.surfaces.length : i + 1, 0, copy);
  });
  selectSurface(copy.id);
}

function duplicateBox(box) {
  const st = store.get();
  const [W, H] = outSize(st);
  const nb = nextBox(st.surfaces);
  const off = H * 0.05;
  const prefix = `${box}번`;
  const faces = st.surfaces.filter((s) => s.box === box).map((s) => ({
    ...structuredClone(s), id: uid('s'), box: nb,
    name: s.name.startsWith(prefix) ? `${nb}번${s.name.slice(prefix.length)}` : `${s.name} 사본`,
    corners: s.corners.map(([x, y]) => [round5(x + off / W), round5(y + off / H)]),
  }));
  if (!faces.length) return;
  commit((d) => { d.surfaces.push(...faces); });
  selectSurface(faces[0].id);
  toast(`박스 ${box} → 박스 ${nb} 로 복제`);
}

/* ───────────────────────── 가운데: 미리보기 · 재생 ───────────────────────── */

const fit = { key: '' };
// 출력 비율을 지키며 남는 공간에 꽉 차게 (레터박스)
function fitStage() {
  if (!store) return;
  const wrap = $('stageWrap');
  const [ow, oh] = outSize(store.get());
  const ar = ow / oh;
  const pad = 14;
  const W = Math.max(0, wrap.clientWidth - pad * 2);
  const H = Math.max(0, wrap.clientHeight - pad * 2);
  let w = W, hh = W / ar;
  if (hh > H) { hh = H; w = H * ar; }
  const key = `${Math.floor(w)}x${Math.floor(hh)}`;
  if (key === fit.key) return;
  fit.key = key;
  const stage = $('stage');
  stage.style.width = `${Math.floor(w)}px`;
  stage.style.height = `${Math.floor(hh)}px`;
}

function wireTransport() {
  $('btnPrev').addEventListener('click', () => stepScene(-1));
  $('btnNext').addEventListener('click', () => stepScene(1));
  $('btnPlay').addEventListener('click', togglePlay);
  const fade = $('inpFade');
  fade.addEventListener('change', () => {
    const v = Math.round(clamp(Number(fade.value) || 0, 0, 10) * 10) / 10;
    fade.value = String(v);
    commit((d) => { d.playback.fade = v; });
  });
  // 진행 막대를 눌러 지금 장면 안에서 위치 옮기기
  $('tpBar').addEventListener('pointerdown', (e) => {
    const st = store.get();
    const cur = currentScene(st);
    if (!cur) return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = clamp((e.clientX - r.left) / r.width, 0, 0.995);
    const dur = Math.max(1, +cur.scene.duration || 1);
    commit((d) => { jumpTo(d, cur.index, Date.now() - frac * dur * 1000); });
  });
}

let playMode = '';
function renderTransportStatic(st) {
  const mode = st.playback?.mode === 'hold' ? 'hold' : 'loop';
  if (mode !== playMode) {
    playMode = mode;
    const b = $('btnPlay');
    b.replaceChildren(icon(mode === 'loop' ? 'pause' : 'play'), h('span', null, mode === 'loop' ? '고정' : '재생'));
    b.classList.toggle('is-hold', mode === 'hold');
    b.title = mode === 'loop' ? '이 장면에 머무르기 (Space)' : '다음 장면으로 자동 진행 (Space)';
    setText($('tpMode'), mode === 'loop' ? '자동 진행' : '고정');
    $('tpMode').dataset.mode = mode;
    $('tpFill').classList.toggle('hold', mode === 'hold');
  }
  setVal($('inpFade'), st.playback?.fade ?? 1.2);
  const none = !st.scenes.length;
  for (const id of ['btnPrev', 'btnPlay', 'btnNext']) $(id).disabled = none;
}

const tp = { key: '', time: '', p: -1 };
function updateTransport(st, cur) {
  if (!cur || !cur.scene) {
    if (tp.key !== '∅') {
      tp.key = '∅'; tp.time = ''; tp.p = 0;
      setText($('tpIndex'), '');
      setText($('tpName'), '장면 없음');
      setText($('tpEffect'), '');
      setText($('tpTime'), '');
      $('tpFill').style.transform = 'scaleX(0)';
    }
    return;
  }
  const sc = cur.scene;
  const key = `${cur.index}|${st.scenes.length}|${sc.name}|${sc.effect}`;
  if (key !== tp.key) {
    tp.key = key;
    setText($('tpIndex'), `${cur.index + 1} / ${st.scenes.length}`);
    setText($('tpName'), sceneName(sc));
    setText($('tpEffect'), EFFECT_MAP[sc.effect]?.name ?? sc.effect);
  }
  const dur = Math.max(1, +sc.duration || 1);
  const t = Math.max(0, cur.t || 0);
  // 고정(hold) 중에는 장면이 길이를 넘어 계속되므로: 막대는 장면 길이 단위로 되풀이, 시간은 "몇 초째"
  const hold = st.playback?.mode === 'hold';
  const time = hold ? `고정 · ${Math.floor(t)}초째` : `${t.toFixed(1)} / ${dur.toFixed(1)}초`;
  if (time !== tp.time) { tp.time = time; $('tpTime').textContent = time; }
  const p = clamp((hold ? t % dur : t) / dur, 0, 1);
  if (Math.abs(p - tp.p) > 0.0004) { tp.p = p; $('tpFill').style.transform = `scaleX(${p.toFixed(4)})`; }
}

function togglePlay() {
  const st = store.get();
  const cur = currentScene(st);
  if (!cur) return;
  const now = Date.now();
  commit((d) => {
    if (d.playback.mode !== 'hold') {
      // 자동 진행 → 고정: 지금 장면을 같은 시점에서 계속
      d.playback.mode = 'hold';
      jumpTo(d, cur.index, now - cur.t * 1000);
    } else {
      // 고정 → 자동 진행: 길이가 남았으면 이어서, 이미 지났으면 다음 장면으로
      d.playback.mode = 'loop';
      const dur = Math.max(1, +cur.scene.duration || 1);
      if (cur.t < dur - 0.3) jumpTo(d, cur.index, now - cur.t * 1000);
      else jumpTo(d, (cur.index + 1) % d.scenes.length, now);
    }
  });
}

function stepScene(dir) {
  const st = store.get();
  const n = st.scenes.length;
  if (!n) return;
  const cur = currentScene(st);
  jumpToIndex((((cur?.index ?? 0) + dir) % n + n) % n);
}

function jumpToIndex(i) {
  const st = store.get();
  if (!(i >= 0 && i < st.scenes.length)) return;
  ui.selScene = st.scenes[i].id;
  commit((d) => { jumpTo(d, i); });
}

const playScene = (id) => jumpToIndex(store.get().scenes.findIndex((s) => s.id === id));

/* ───────────────────────── 오른쪽: 장면 목록 ───────────────────────── */

let sceneSig = '';
const sceneRows = new Map();   // sceneId → refs
let liveId;                    // 지금 출력 중인 장면 id (rAF 가 갱신)

function wireScenes() {
  $('btnAddScene').addEventListener('click', openPicker);
}

function renderScenes(st) {
  const list = $('sceneList');
  const sig = st.scenes.map((s) => s.id).join(',');
  if (sig !== sceneSig) {
    sceneSig = sig;
    liveId = undefined;          // 다시 만든 줄에 재생 강조를 다시 붙이도록
    preserveFocus(list, () => {
      sceneRows.clear();
      list.replaceChildren(...(st.scenes.length
        ? st.scenes.map(buildSceneRow)
        : [h('div', { class: 'empty' }, '장면이 없어요. "장면 추가"를 누르세요.')]));
    });
  }
  let total = 0;
  st.scenes.forEach((sc, i) => {
    total += Math.max(1, +sc.duration || 0);
    const r = sceneRows.get(sc.id);
    if (!r) return;
    setText(r.num, i + 1);
    setText(r.name, sceneName(sc));
    setText(r.eff, EFFECT_MAP[sc.effect]?.name ?? `알 수 없는 효과 (${sc.effect})`);
    const pal = getPalette(sc.palette);
    const palKey = pal ? pal.id : '';
    if (r.palKey !== palKey) {
      r.palKey = palKey;
      const cols = pal?.colors?.length ? pal.colors : ['#fff'];
      r.pal.style.background = cols.length > 1 ? `linear-gradient(90deg, ${cols.join(', ')})` : cols[0];
      r.pal.title = pal?.name || '';
    }
    setVal(r.dur, sc.duration);
    r.row.classList.toggle('sel', sc.id === ui.selScene);
    r.up.disabled = i === 0;
    r.down.disabled = i === st.scenes.length - 1;
  });
  setText($('sceneCount'), st.scenes.length ? `${st.scenes.length}개 · ${fmtTotal(total)}` : '');
}

function buildSceneRow(sc) {
  const id = sc.id;
  const r = {
    prog: h('div', { class: 'cprog' }),
    num: h('span', { class: 'cnum' }),
    name: h('div', { class: 'cname' }),
    eff: h('span', { class: 'ceff-name' }),
    pal: h('i', { class: 'cpal' }),
    dur: h('input', {
      class: 'inp cdur', type: 'number', min: 1, step: 0.5, title: '길이(초)', 'aria-label': '길이(초)', 'data-fk': `cd:${id}`,
      onchange: (e) => setDuration(id, e.target.value),
    }),
    up: iconBtn('up', '위로', () => moveScene(id, -1)),
    down: iconBtn('down', '아래로', () => moveScene(id, 1)),
    palKey: null,
    p: -1,
  };
  r.row = h('div', { class: 'crow', dataset: { id }, tabindex: -1, title: '눌러서 지금 재생' },
    r.prog, r.num,
    h('div', { class: 'cmain' }, r.name, h('div', { class: 'ceff' }, r.pal, r.eff)),
    h('label', { class: 'cdurwrap' }, r.dur, h('span', { class: 'unit' }, '초')),
    h('div', { class: 'cord' }, r.up, r.down),
    iconBtn('trash', '장면 삭제', () => deleteScene(id), 'danger'));
  r.row.addEventListener('click', (e) => {
    if (e.target.closest('button, input, label, select')) return;
    playScene(id);
  });
  r.row.addEventListener('focusin', () => {
    if (ui.selScene !== id) { ui.selScene = id; ui.dirty = true; }
  });
  sceneRows.set(id, r);
  return r.row;
}

// rAF: 지금 장면 강조 + 줄 안의 진행 막대
function updateLive(st, cur) {
  const id = cur?.scene?.id ?? null;
  if (id !== liveId) {
    const prev = sceneRows.get(liveId);
    if (prev) { prev.row.classList.remove('live'); prev.prog.style.transform = 'scaleX(0)'; prev.p = -1; }
    liveId = id;
    sceneRows.get(id)?.row.classList.add('live');
    if (insp) insp.live.hidden = insp.id !== id;
  }
  const r = sceneRows.get(id);
  if (r && cur) {
    const dur = Math.max(1, +cur.scene.duration || 1);
    const t = cur.t || 0;
    const p = clamp((st.playback?.mode === 'hold' ? t % dur : t) / dur, 0, 1);
    if (Math.abs(p - r.p) > 0.001) { r.p = p; r.prog.style.transform = `scaleX(${p.toFixed(4)})`; }
  }
}

function setDuration(id, value) {
  const v = Math.round(clamp(Number(value) || 1, 1, 3600) * 10) / 10;
  commit((d) => {
    const cur = currentScene(d);
    const s = findScene(d, id);
    if (!s) return;
    s.duration = v;
    reanchor(d, cur);
  }, { coalesce: `cd:${id}` });
  ui.dirty = true;     // 잘못 입력한 값(0 등)을 고친 값으로 다시 보이게
}

function moveScene(id, dir) {
  commit((d) => {
    const cur = currentScene(d);
    const i = d.scenes.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.scenes.length) return;
    [d.scenes[i], d.scenes[j]] = [d.scenes[j], d.scenes[i]];
    reanchor(d, cur);
  });
}

function deleteScene(id) {
  const sc = store.get().scenes.find((s) => s.id === id);
  if (!sc) return;
  commit((d) => {
    const cur = currentScene(d);
    d.scenes = d.scenes.filter((s) => s.id !== id);
    reanchor(d, cur);
  });
  toast(`장면 "${sceneName(sc)}" 삭제 — ${KEY_UNDO} 로 되돌리기`);
}

function duplicateScene(id) {
  const src = store.get().scenes.find((s) => s.id === id);
  if (!src) return;
  const copy = { ...structuredClone(src), id: uid('c'), name: `${sceneName(src)} 사본` };
  commit((d) => {
    const cur = currentScene(d);
    const i = d.scenes.findIndex((s) => s.id === id);
    d.scenes.splice(i + 1, 0, copy);
    reanchor(d, cur);
  });
  ui.selScene = copy.id;
  ui.dirty = true;
}

function suggestPalette(effId) {
  const st = store.get();
  const has = (pid) => PALETTES.some((p) => p.id === pid);
  const same = st.scenes.find((s) => s.effect === effId)?.palette;
  if (same && has(same)) return same;
  if (PALETTE_HINT[effId] && has(PALETTE_HINT[effId])) return PALETTE_HINT[effId];
  return PALETTES[0]?.id || 'white';
}

// 새 장면: 선택한 장면 바로 다음에 넣기만 한다 — 공연 중 출력이 갑자기 바뀌지 않게
// (지금 나오는 장면은 같은 시점에서 계속). 첫 장면이면 바로 나온다.
function addScene(effId) {
  const eff = EFFECT_MAP[effId];
  if (!eff) return;
  const sc = { id: uid('c'), name: eff.name, effect: eff.id, duration: 10, palette: suggestPalette(eff.id), params: {} };
  const first = !store.get().scenes.length;
  commit((d) => {
    const cur = currentScene(d);
    const at = d.scenes.findIndex((s) => s.id === ui.selScene);
    const i = at >= 0 ? at + 1 : d.scenes.length;
    d.scenes.splice(i, 0, sc);
    if (first) jumpTo(d, 0); else reanchor(d, cur);
  });
  ui.selScene = sc.id;
  ui.dirty = true;
  if (!first) toast(`"${eff.name}" 추가 — 지금 내보내려면 설정의 ▶ 지금 재생`);
}

/* ───────────────────────── 오른쪽: 장면 설정 (inspector) ───────────────────────── */

let inspSig = '';
let insp = null;   // 지금 그려진 설정 패널의 칸들

function renderInspector(st) {
  const root = $('inspector');
  const sc = st.scenes.find((s) => s.id === ui.selScene);
  if (!sc) {
    if (inspSig !== '∅') {
      inspSig = '∅';
      insp = null;
      root.replaceChildren(h('div', { class: 'empty' }, '장면을 고르면 여기서 효과·색·속도를 바꿀 수 있어요.'));
    }
    return;
  }
  const eff = EFFECT_MAP[sc.effect] || null;
  const usesMedia = !!eff && (eff.id === 'media' || (eff.params || []).some((p) => p?.type === 'media'));
  const sig = [
    sc.id, sc.effect,
    usesMedia ? mediaItems().map((m) => m.name).join('\n') : '',
    eff?.id === 'media' ? st.surfaces.map((s) => s.id).join(',') : '',
    eff?.perSurface ? st.surfaces.map((s) => `${s.id}${s.shape || ''}`).join(',') : '',
  ].join('|');
  if (sig !== inspSig) {
    inspSig = sig;
    preserveFocus(root, () => buildInspector(root, st, sc, eff));
  }
  patchInspector(st, sc, eff);
}

function field(label, ctl, cls = '') {
  return h('div', { class: `field ${cls}`.trim() }, h('span', { class: 'f-label', title: label }, label), h('div', { class: 'f-ctl' }, ctl));
}

function effectOptions(current) {
  const groups = [['surface', '면마다'], ['global', '전체 화면']];
  const out = groups
    .map(([mode, label]) => [label, EFFECTS.filter((e) => (e.mode === 'global' ? 'global' : 'surface') === mode)])
    .filter(([, list]) => list.length)
    .map(([label, list]) => h('optgroup', { label }, list.map((e) => h('option', { value: e.id }, e.name))));
  if (current && !EFFECT_MAP[current]) out.unshift(h('option', { value: current }, `알 수 없는 효과 (${current})`));
  return out;
}

function buildInspector(root, st, sc, eff) {
  const id = sc.id;
  const refs = { id, params: [], media: new Map(), per: new Map(), swatches: new Map() };

  refs.num = h('span', { class: 'tag' });
  refs.live = h('span', { class: 'tag live', hidden: liveId !== id }, '재생 중');
  const head = h('div', { class: 'sec-head' },
    h('h3', null, '장면 설정'), refs.num, refs.live, h('span', { class: 'grow' }),
    h('button', { type: 'button', class: 'btn xs', title: '이 장면을 지금 출력', onclick: () => playScene(id) }, icon('play'), '지금 재생'),
    iconBtn('copy', '장면 복제', () => duplicateScene(id)),
    iconBtn('trash', '장면 삭제', () => deleteScene(id), 'danger'));

  refs.name = h('input', {
    class: 'inp', type: 'text', spellcheck: 'false', autocomplete: 'off', 'data-fk': 'i:name',
    oninput: (e) => {
      const v = e.target.value;
      commit((d) => { const s = findScene(d, id); if (s) s.name = v; }, { coalesce: `cn:${id}` });
    },
  });
  refs.effect = h('select', { class: 'inp', 'data-fk': 'i:eff', onchange: (e) => changeEffect(id, e.target.value) }, effectOptions(sc.effect));
  refs.desc = h('p', { class: 'desc' });
  refs.dur = h('input', { class: 'inp', type: 'number', min: 1, step: 0.5, 'data-fk': 'i:dur', onchange: (e) => setDuration(id, e.target.value) });

  const swatches = h('div', { class: 'swatches' }, PALETTES.map((p) => {
    const cols = (p.colors || []).slice(0, 6);
    const b = h('button', {
      type: 'button', class: 'swatch', title: p.name,
      onclick: () => commit((d) => { const s = findScene(d, id); if (s) s.palette = p.id; }),
    }, h('span', { class: 'chips' }, cols.map((c) => h('i', { style: `background:${c}` }))), h('span', { class: 'sw-name' }, p.name));
    refs.swatches.set(p.id, b);
    return b;
  }));

  const params = eff ? (eff.params || []).filter((p) => p && p.key) : [];
  const sub = h('div', { class: 'sub-head' }, h('h4', null, '효과 설정'), h('span', { class: 'grow' }),
    params.length ? h('button', { type: 'button', class: 'btn ghost xs', title: '이 장면의 효과 설정을 기본값으로', onclick: () => resetParams(id) }, '기본값으로') : null);
  const paramBox = h('div', { class: 'params' },
    !eff ? h('div', { class: 'muted' }, '효과를 다시 골라 주세요.')
      : params.length ? params.map((p) => buildParam(id, p, refs))
        : h('div', { class: 'muted' }, '따로 조절할 항목이 없어요.'));

  // 이미지·영상 효과: 면마다 다른 파일
  let table = null;
  if (eff?.id === 'media') {
    table = h('div', { class: 'mtable' },
      h('div', { class: 'sub-head' }, h('h4', null, '면별 미디어'), h('span', { class: 'grow' }), h('span', { class: 'muted' }, '비워 두면 위의 파일')),
      st.surfaces.length
        ? st.surfaces.map((s) => {
          const label = h('span', { class: 'mt-name' });
          const sel = mediaSelect('(전체 설정 따름)', (v) => setBySurface(id, s.id, v), `i:m:${s.id}`);
          const row = h('div', { class: 'mt-row' }, label, sel);
          refs.media.set(s.id, { label, sel, row });
          return row;
        })
        : h('div', { class: 'muted' }, '면이 없어요.'));
  }

  // 면마다 고르는 표를 가진 효과 (예: 풍선 쇼의 풍선별 캐릭터) — effect.perSurface
  let perTable = null;
  const per = eff?.perSurface;
  if (per && typeof per.key === 'string' && Array.isArray(per.options)) {
    const list = [...st.surfaces].reverse().filter((s) => (typeof per.filter === 'function' ? per.filter(s) : true)); // 앞에 있는 면부터
    perTable = h('div', { class: 'mtable' },
      h('div', { class: 'sub-head' }, h('h4', null, per.label || '면별 설정'), h('span', { class: 'grow' }), h('span', { class: 'muted' }, per.hint || '')),
      list.length
        ? list.map((s) => {
          const label = h('span', { class: 'mt-name' });
          const sel = h('select', { class: 'inp', 'data-fk': `i:p:${s.id}` },
            h('option', { value: '' }, '자동'),
            per.options.map((o) => h('option', { value: o.value }, o.label)));
          sel.addEventListener('change', () => setPerSurface(id, per.key, s.id, sel.value));
          const row = h('div', { class: 'mt-row' }, label, sel);
          refs.per.set(s.id, { label, sel, row });
          return row;
        })
        : h('div', { class: 'muted' }, per.empty || '면이 없어요.'));
  }

  root.replaceChildren(
    head,
    field('이름', refs.name),
    field('효과', refs.effect),
    refs.desc,
    field('길이', h('div', { class: 'with-unit' }, refs.dur, h('span', { class: 'unit' }, '초'))),
    field('팔레트', swatches, 'stack'),
    ...[sub, paramBox, table, perTable].filter(Boolean), // (미디어 표가 없을 때 null 이 "null" 글자로 들어가지 않게)
  );
  insp = refs;
}

function buildParam(sceneId, p, refs) {
  const key = p.key;
  const fk = `i:p:${key}`;
  const set = (v, transient = false) => commit((d) => {
    const s = findScene(d, sceneId);
    if (!s) return;
    if (!s.params || typeof s.params !== 'object') s.params = {};
    s.params[key] = v;
  }, { transient, coalesce: `p:${sceneId}:${key}` });

  const ref = { p, key, el: null, out: null, opts: null };
  let ctl;
  switch (p.type) {
    case 'range': {
      const el = h('input', { class: 'rng', type: 'range', min: p.min ?? 0, max: p.max ?? 1, step: p.step ?? 'any', 'data-fk': fk });
      const out = h('output', { class: 'rng-val' });
      // 끄는 동안은 transient(방송만), 놓을 때 한 번 저장
      el.addEventListener('input', () => { paintRange(el); out.textContent = fmtNum(el.value, p.step); set(+el.value, true); });
      el.addEventListener('change', () => set(+el.value));
      ctl = h('div', { class: 'rng-row' }, el, out);
      Object.assign(ref, { el, out });
      break;
    }
    case 'color': {
      const el = h('input', { class: 'clr', type: 'color', 'data-fk': fk });
      const out = h('span', { class: 'clr-val' });
      el.addEventListener('input', () => { out.textContent = el.value; set(el.value, true); });
      el.addEventListener('change', () => set(el.value));
      ctl = h('div', { class: 'clr-row' }, el, out);
      Object.assign(ref, { el, out });
      break;
    }
    case 'select': {
      const opts = Array.isArray(p.options) ? p.options : [];
      const el = h('select', { class: 'inp', 'data-fk': fk }, opts.map((o, i) => h('option', { value: String(i) }, o.label ?? String(o.value))));
      el.addEventListener('change', () => { const o = opts[+el.value]; if (o) set(o.value); });   // 옵션 값의 원래 타입 유지
      ctl = el;
      Object.assign(ref, { el, opts });
      break;
    }
    case 'checkbox': {
      const el = h('input', { type: 'checkbox', 'data-fk': fk });
      el.addEventListener('change', () => set(el.checked));
      ctl = h('label', { class: 'switch' }, el, h('span', { class: 'switch-ui' }));
      ref.el = el;
      break;
    }
    case 'media': {
      const el = mediaSelect('(없음)', (v) => set(v), fk);
      const up = iconBtn('upload', '파일 올려서 바로 쓰기', async () => {
        const names = await uploadFiles(await pickFiles(false));
        if (names[0]) set(names[0]);
      });
      ctl = h('div', { class: 'media-row' }, el, up);
      ref.el = el;
      break;
    }
    case 'number': {
      const el = h('input', { class: 'inp', type: 'number', min: p.min, max: p.max, step: p.step ?? 'any', 'data-fk': fk });
      el.addEventListener('change', () => { const n = Number(el.value); if (Number.isFinite(n)) set(n); });
      ctl = el;
      ref.el = el;
      break;
    }
    default: {
      const el = h('input', { class: 'inp', type: 'text', spellcheck: 'false', 'data-fk': fk });
      el.addEventListener('input', () => set(el.value));
      ctl = el;
      ref.el = el;
    }
  }
  refs.params.push(ref);
  return field(p.label || key, ctl);
}

function patchParam(ref, v) {
  const { p, el } = ref;
  if (!el || document.activeElement === el) return;
  switch (p.type) {
    case 'range': {
      const n = Number(v);
      if (Number.isFinite(n) && Number(el.value) !== n) el.value = String(n);
      paintRange(el);
      setText(ref.out, fmtNum(el.value, p.step));
      break;
    }
    case 'color': {
      const c = toHex6(v);
      if (el.value !== c) el.value = c;
      setText(ref.out, c);
      break;
    }
    case 'select': {
      const i = ref.opts.findIndex((o) => String(o.value) === String(v));
      setVal(el, String(Math.max(0, i)));
      break;
    }
    case 'checkbox':
      el.checked = !!v;
      break;
    case 'media':
      setMediaSelect(el, v);
      break;
    default:
      setVal(el, v ?? '');
  }
}

function patchInspector(st, sc, eff) {
  const r = insp;
  if (!r || r.id !== sc.id) return;
  setText(r.num, `${st.scenes.indexOf(sc) + 1}번`);
  setVal(r.name, sc.name);
  r.name.placeholder = EFFECT_MAP[sc.effect]?.name || '';   // 비워 두면 효과 이름으로 보임
  setVal(r.effect, sc.effect);
  setText(r.desc, eff ? (eff.desc || '') : '이 효과를 찾을 수 없어요. 다른 효과를 고르세요.');
  setVal(r.dur, sc.duration);
  const palId = getPalette(sc.palette)?.id ?? sc.palette;
  for (const [pid, b] of r.swatches) b.classList.toggle('on', pid === palId);
  if (eff) {
    let vals = {};
    try { vals = withDefaults(eff, sc.params || {}) || {}; } catch (err) { console.warn('[control] withDefaults', err); }
    for (const ref of r.params) patchParam(ref, vals[ref.key]);
  }
  if (r.media.size) {
    const map = sc.params?.bySurface && typeof sc.params.bySurface === 'object' ? sc.params.bySurface : {};
    for (const s of st.surfaces) {
      const m = r.media.get(s.id);
      if (!m) continue;
      setText(m.label, s.name || '(이름 없음)');
      m.label.title = `박스 ${s.box} · ${FACE_LABEL[s.face] || s.face}`;
      m.row.classList.toggle('off', !s.enabled);
      setMediaSelect(m.sel, map[s.id] || '');
    }
  }
  if (r.per && r.per.size && eff?.perSurface) {
    const key = eff.perSurface.key;
    const map = sc.params?.[key] && typeof sc.params[key] === 'object' ? sc.params[key] : {};
    for (const s of st.surfaces) {
      const m = r.per.get(s.id);
      if (!m) continue;
      setText(m.label, s.name || '(이름 없음)');
      m.row.classList.toggle('off', !s.enabled);
      const v = typeof map[s.id] === 'string' ? map[s.id] : '';
      if (document.activeElement !== m.sel && m.sel.value !== v) m.sel.value = v;
    }
  }
  if (r.live) r.live.hidden = liveId !== sc.id;
}
function setPerSurface(sceneId, key, surfaceId, value) {
  commit((d) => {
    const s = findScene(d, sceneId);
    if (!s) return;
    if (!s.params || typeof s.params !== 'object') s.params = {};
    const m = { ...(s.params[key] && typeof s.params[key] === 'object' ? s.params[key] : {}) };
    if (value) m[surfaceId] = value; else delete m[surfaceId];
    s.params[key] = m;
  });
}

function changeEffect(id, effId) {
  const eff = EFFECT_MAP[effId];
  if (!eff) return;
  commit((d) => {
    const s = findScene(d, id);
    if (!s || s.effect === effId) return;
    const old = EFFECT_MAP[s.effect];
    if (!s.name || (old && s.name === old.name)) s.name = eff.name;   // 자동 이름이면 같이 바꿈
    const keep = s.params?.bySurface;
    s.effect = effId;
    s.params = effId === 'media' && keep ? { bySurface: keep } : {};
  });
}

function resetParams(id) {
  commit((d) => {
    const s = findScene(d, id);
    if (!s) return;
    const keep = s.params?.bySurface;
    s.params = s.effect === 'media' && keep ? { bySurface: keep } : {};
  });
}

function setBySurface(sceneId, surfaceId, name) {
  commit((d) => {
    const s = findScene(d, sceneId);
    if (!s) return;
    if (!s.params || typeof s.params !== 'object') s.params = {};
    const m = { ...(s.params.bySurface && typeof s.params.bySurface === 'object' ? s.params.bySurface : {}) };
    if (name) m[surfaceId] = name; else delete m[surfaceId];
    s.params.bySurface = m;
  });
}

function mediaSelect(emptyLabel, onChange, fk) {
  const el = h('select', { class: 'inp', 'data-fk': fk },
    h('option', { value: '' }, emptyLabel),
    mediaItems().map((m) => h('option', { value: m.name }, m.name)));
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

function setMediaSelect(el, v) {
  if (!el || document.activeElement === el) return;
  v = typeof v === 'string' ? v : '';
  if (v && ![...el.options].some((o) => o.value === v)) el.append(h('option', { value: v, class: 'missing' }, `${v} (파일 없음)`));
  if (el.value !== v) el.value = v;
}

/* ───────────────────────── 오른쪽: 미디어 ───────────────────────── */

let mediaSig = '';

function wireMedia() {
  $('btnUpload').addEventListener('click', async () => uploadFiles(await pickFiles(true)));
}

// 장면들이 쓰고 있는 파일 이름
function usedMedia(st) {
  const used = new Set();
  for (const sc of st.scenes) {
    const params = sc.params || {};
    const eff = EFFECT_MAP[sc.effect];
    for (const p of eff?.params || []) if (p?.type === 'media' && typeof params[p.key] === 'string' && params[p.key]) used.add(params[p.key]);
    if (typeof params.file === 'string' && params.file) used.add(params.file);
    if (params.bySurface && typeof params.bySurface === 'object') for (const v of Object.values(params.bySurface)) if (v) used.add(v);
  }
  return used;
}

function renderMedia(st) {
  const list = mediaItems();
  const used = usedMedia(st);
  const sig = list.map((m) => `${m.name}:${m.size}:${used.has(m.name) ? 1 : 0}`).join('|');
  if (sig === mediaSig) return;
  mediaSig = sig;
  setText($('mediaCount'), list.length ? `${list.length}개` : '');
  const box = $('mediaList');
  if (!list.length) {
    box.replaceChildren(h('div', { class: 'empty small' }, '이미지·영상 파일을 창에 끌어 놓거나', h('br'), '"올리기"를 누르세요.'));
    return;
  }
  box.replaceChildren(...list.map((m) => {
    const isUsed = used.has(m.name);
    return h('div', { class: `mrow${isUsed ? ' used' : ''}`, title: m.name },
      thumb(m),
      h('div', { class: 'm-main' },
        h('div', { class: 'm-name' }, m.name),
        h('div', { class: 'm-meta' }, `${m.type === 'video' ? '영상' : '이미지'} · ${fmtSize(m.size)}`, isUsed ? h('span', { class: 'm-used' }, '사용 중') : null)),
      iconBtn('trash', '파일 삭제', () => deleteMedia(m.name), 'danger'));
  }));
}

function thumb(m) {
  const url = `/media/${encodeURIComponent(m.name)}`;
  const isVideo = m.type === 'video' || VIDEO_EXT.test(m.name);
  const media = isVideo
    ? h('video', { src: `${url}#t=0.5`, muted: true, preload: 'metadata', playsinline: true })
    : h('img', { src: url, loading: 'lazy', alt: '', decoding: 'async' });
  return h('div', { class: 'm-thumb' }, media, h('span', { class: 'm-kind' }, icon(isVideo ? 'video' : 'image')));
}

async function deleteMedia(name) {
  // 서버 파일 삭제는 되돌릴 수 없으므로 확인
  if (!confirm(`"${name}" 파일을 지울까요?\n되돌릴 수 없어요.`)) return;
  try {
    const r = await fetch(`/api/media/${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (!r.ok) throw new Error(r.status === 403 ? '이 컴퓨터(localhost)에서만 지울 수 있어요' : `HTTP ${r.status}`);
    toast(`"${name}" 삭제됨`);
  } catch (err) {
    toast(`삭제 실패 — ${err.message}`, 'error');
  }
}

function pickFiles(multiple = true) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: ACCEPT, multiple, hidden: true });
    const done = (files) => { resolve(files); inp.remove(); };
    inp.addEventListener('change', () => done([...(inp.files || [])]));
    inp.addEventListener('cancel', () => done([]));
    document.body.append(inp);
    inp.click();
  });
}

// XMLHttpRequest 로 올려야 upload.onprogress 로 진행률을 볼 수 있다
function xhrUpload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); } catch { resolve({ name: file.name }); }
      } else {
        let msg = `HTTP ${xhr.status}`;
        try { msg = JSON.parse(xhr.responseText).error || msg; } catch { /* 무시 */ }
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error('네트워크 오류'));
    xhr.onabort = () => reject(new Error('취소됨'));
    xhr.send(file);
  });
}

function queueRow(file) {
  const bar = h('i');
  const pctEl = h('span', { class: 'q-pct' }, '0%');
  const el = h('div', { class: 'qrow' },
    h('div', { class: 'q-top' }, h('span', { class: 'q-name', title: file.name }, file.name), h('span', { class: 'q-size' }, fmtSize(file.size)), pctEl),
    h('div', { class: 'q-bar' }, bar));
  $('uploadQueue').append(el);
  const progress = (p) => { bar.style.transform = `scaleX(${clamp(p, 0, 1)})`; pctEl.textContent = `${Math.round(p * 100)}%`; };
  return {
    progress,
    done() { progress(1); el.classList.add('ok'); pctEl.textContent = '완료'; setTimeout(() => el.remove(), 1600); },
    fail(msg) {
      el.classList.add('err');
      pctEl.textContent = '실패';
      el.title = msg;
      el.append(h('div', { class: 'q-err' }, msg));
      setTimeout(() => el.remove(), 9000);
    },
  };
}

// 여러 파일을 차례로 올린다. 올라간 파일 이름(서버가 정한 이름) 목록을 돌려준다.
async function uploadFiles(files) {
  const names = [];
  for (const f of files || []) {
    if (!MEDIA_EXT.test(f.name)) {
      toast(`${f.name} — 이미지(png·jpg·gif·webp·svg)나 영상(mp4·webm·mov·m4v)만 올릴 수 있어요`, 'warn');
      continue;
    }
    const row = queueRow(f);
    try {
      const res = await xhrUpload(f, row.progress);
      row.done();
      names.push(res?.name || f.name);
    } catch (err) {
      row.fail(err.message);
    }
  }
  if (names.length) toast(names.length === 1 ? `"${names[0]}" 올림` : `파일 ${names.length}개 올림`);
  return names;
}

// 창 어디에든 파일을 끌어 놓으면: .json 하나면 불러오기, 아니면 미디어 올리기
function wireDrop() {
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const end = () => { depth = 0; document.body.classList.remove('dropping'); };
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; depth++; document.body.classList.add('dropping'); });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) end(); });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    end();
    const files = [...e.dataTransfer.files];
    if (files.length === 1 && /\.json$/i.test(files[0].name)) importJSON(files[0]);
    else uploadFiles(files);
  });
}

/* ───────────────────────── 장면 추가: 효과 고르기 ───────────────────────── */
// 카드마다 작은 상자 두 개(아이소메트릭)에 실제 효과를 그려 보여 준다.
// 면 효과는 작은 캔버스에 그린 뒤 평행사변형(아핀 변환)으로 붙이고, 전체 효과는 면 합집합으로 잘라 그린다.

const PV = { built: false, cards: [], surfaces: [], layout: null, face: null, last: 0, t0: 0, dur: 10, W: 320, H: 180 };

function wirePicker() {
  $('picker').addEventListener('pointerdown', (e) => { if (e.target === $('picker')) closePicker(); });
  $('btnPickerClose').addEventListener('click', closePicker);
}

function openPicker() {
  if (!PV.built) buildPicker();
  for (const c of PV.cards) c.palette = suggestPalette(c.eff.id);
  $('picker').hidden = false;
  ui.pickerOpen = true;
  // 편집기는 window 캡처 단계에서 Esc·방향키·Tab 을 먼저 가져가므로, 창이 열린 동안은 꺼 둔다
  // (안 그러면 면이 선택된 상태에서 Esc 로 창이 안 닫히고 방향키가 꼭짓점을 움직임)
  editor?.setEnabled(false);
  PV.t0 = performance.now();
  PV.last = 0;
  PV.cards[0]?.btn.focus({ preventScroll: true });
}

function closePicker() {
  $('picker').hidden = true;
  ui.pickerOpen = false;
  editor?.setEnabled(true);
}

function buildPicker() {
  PV.built = true;
  PV.surfaces = previewSurfaces(PV.W, PV.H);
  // 렌더러와 같은 배치 계산(박스 순위·범위·uvToOut) → 효과에 넘기는 f 가 실제 출력과 같다
  PV.layout = computeLayout({ surfaces: PV.surfaces }, PV.W, PV.H);
  PV.face = document.createElement('canvas');
  PV.face.width = PV.face.height = 96;
  const grid = $('pickerCards');
  grid.replaceChildren();
  for (const eff of EFFECTS) {
    const cv = h('canvas', { width: PV.W, height: PV.H });
    const btn = h('button', {
      type: 'button', class: 'pcard',
      onclick: () => { closePicker(); addScene(eff.id); },
    },
    cv,
    h('div', { class: 'pc-body' },
      h('div', { class: 'pc-title' }, h('span', null, eff.name), eff.mode === 'global' ? h('span', { class: 'badge' }, '전체 화면') : null),
      h('div', { class: 'pc-desc' }, eff.desc || '')));
    grid.append(btn);
    let params = {};
    try { params = withDefaults(eff, {}) || {}; } catch { /* 기본값 없음 */ }
    PV.cards.push({ eff, btn, cv, ctx: cv.getContext('2d'), params, palette: 'white', rand: makeRand(PV.cards.length + 1), err: false });
  }
  if (!EFFECTS.length) grid.append(h('div', { class: 'empty' }, '효과를 불러오지 못했어요.'));
}

// 미리보기용 상자 두 개 (박스 1이 앞·아래 → boxIndex 0)
function previewSurfaces(W, H) {
  const cubes = [{ box: 1, cx: 0.63, cy: 0.6, s: 0.21 }, { box: 2, cx: 0.37, cy: 0.47, s: 0.27 }];
  const out = [];
  for (const c of cubes) {
    const ox = c.cx * W, oy = c.cy * H;
    const P = (dx, dy) => [(ox + dx) / W, (oy + dy) / H];
    for (const [face, corners] of isoFaces(P, c.s * H)) {
      out.push({ id: `pv_${c.box}_${face}`, name: autoName(c.box, face), box: c.box, face, corners, enabled: true });
    }
  }
  return out;
}

function makeRand(seed) {
  return (k = 0) => {
    let n = Number(k);
    if (!Number.isFinite(n)) {
      n = 0;
      const s = String(k);
      for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 100003;
    }
    const x = Math.sin(seed * 127.1 + n * 311.7 + 0.5) * 43758.5453123;
    return x - Math.floor(x);
  };
}

function safeDraw(card, f) {
  try { card.eff.draw(f); } catch (err) {
    if (!card.err) console.warn(`[control] 효과 미리보기 오류: ${card.eff.id}`, err);
    card.err = true;
  }
}

function drawPreviews(now) {
  const t = (now - PV.t0) / 1000;
  for (const c of PV.cards) drawCard(c, t);
}

function drawCard(c, t) {
  const { ctx, eff } = c;
  const W = c.cv.width, H = c.cv.height;
  const px = ([x, y]) => [x * W, y * H];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  // 렌더러의 describeScene 결과(d)와 같은 모양. rand 는 장면(카드)마다 하나 — 모든 면·프레임에서 같은 값
  const d = {
    t: t % PV.dur, dur: PV.dur, params: c.params,
    palette: getPalette(c.palette)?.colors || ['#ffffff'],
    rand: c.rand,
  };
  const noMedia = () => null;
  const L = PV.layout;
  if (!c.err) {
    if (eff.mode === 'global') {
      ctx.save();
      if (surfacesPath(ctx, W, H, L)) {
        ctx.clip();
        safeDraw(c, globalInfo(ctx, W, H, d, L, noMedia));
      }
      ctx.restore();
    } else {
      const fc = PV.face, fx = fc.getContext('2d'), FW = fc.width, FH = fc.height;
      for (const ls of L.list) {
        fx.setTransform(1, 0, 0, 1, 0, 0);
        fx.globalAlpha = 1;
        fx.globalCompositeOperation = 'source-over';
        fx.fillStyle = '#000';
        fx.fillRect(0, 0, FW, FH);
        const [TL, TR, , BL] = ls.corners;
        fx.save();
        safeDraw(c, surfaceInfo(fx, FW, FH, d, ls, L, noMedia));
        fx.restore();
        const [a0, a1] = px(TL), [b0, b1] = px(TR), [d0, d1] = px(BL);
        ctx.setTransform((b0 - a0) / FW, (b1 - a1) / FW, (d0 - a0) / FH, (d1 - a1) / FH, a0, a1);
        ctx.drawImage(fc, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
  }
  // 어두운 효과에서도 상자 모양이 보이게 옅은 윤곽
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  for (const s of PV.surfaces) {
    const q = s.corners.map(px);
    ctx.beginPath();
    ctx.moveTo(q[0][0], q[0][1]);
    for (let k = 1; k < 4; k++) ctx.lineTo(q[k][0], q[k][1]);
    ctx.closePath();
    ctx.stroke();
  }
  if (c.err) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '12px -apple-system, "Apple SD Gothic Neo", sans-serif';
    ctx.fillText('미리보기 없음', 10, H - 12);
  }
}

/* ───────────────────────── 단축키 ───────────────────────── */

function wireHotkeys() {
  window.addEventListener('keydown', onKey);
  // 마우스로 누른 버튼은 포커스를 놓아 Space 같은 단축키가 버튼을 다시 누르지 않게
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button');
    if (b && e.detail > 0 && !b.closest('.modal')) b.blur();
  });
  // 선택칸·슬라이더·체크·색은 값을 고른 뒤 포커스를 놓는다 (곧바로 단축키 사용 가능)
  document.addEventListener('change', (e) => {
    if (e.target.matches?.('select, input[type=range], input[type=checkbox], input[type=color]')) e.target.blur();
  });
  // 글자/숫자 칸: Enter = 확정, Esc = 빠져나오기
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.key === 'Enter' || e.key === 'Escape') && e.target.matches?.('input[type=text], input[type=number]')) e.target.blur();
  });
}

function onKey(e) {
  if (e.isComposing || e.keyCode === 229) return;          // 한글 조합 중
  const t = e.target;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    if (isTextField(t)) return;                              // 글자 칸에선 브라우저 기본 되돌리기
    e.preventDefault();
    if (e.code === 'KeyY' || e.shiftKey) redo(); else undo();
    return;
  }
  if (mod || e.altKey) return;
  if (ui.pickerOpen) {
    if (e.key === 'Escape') { e.preventDefault(); closePicker(); }
    return;
  }
  if (isField(t)) return;                                    // 입력 중엔 단축키 없음
  if (e.repeat && e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
  switch (e.code) {
    case 'Space':
      e.preventDefault();
      togglePlay();
      break;
    case 'ArrowLeft':
    case 'ArrowRight':
      // 미리보기를 누른 뒤 면이 선택돼 있으면 편집기가 먼저 가져간다(defaultPrevented). 그 밖엔 장면 이동.
      if (e.defaultPrevented) return;
      e.preventDefault();
      stepScene(e.code === 'ArrowLeft' ? -1 : 1);
      break;
    case 'Escape':
      setStageHot(false);
      break;
    case 'KeyB': toggleGlobal('blackout'); break;
    case 'KeyE': toggleGlobal('edit'); break;
    case 'KeyT': cycleTest(); break;
    default:
      if (/^Digit[1-9]$/.test(e.code) && !e.shiftKey) jumpToIndex(Number(e.code.slice(5)) - 1);
  }
}

/* ───────────────────────── 알림 ───────────────────────── */

function toast(msg, kind = '') {
  const el = h('div', { class: `toast ${kind}`.trim(), role: kind === 'error' ? 'alert' : 'status' }, msg);
  const box = $('toasts');
  box.append(el);
  while (box.children.length > 4) box.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, kind === 'error' ? 5000 : 2800);
}
