// output.js — 프로젝터 출력 페이지: 렌더러 + (매핑 모드일 때) 격자와 모서리 편집기.
import { createStore, TEST_MODES } from './state.js';
import { Renderer } from './renderer.js';
import { Editor } from './editor.js';

const stage = document.getElementById('stage');
const hint = document.getElementById('hint');
const editbar = document.getElementById('editbar');
const netstat = document.getElementById('netstat');

const HINT_TEXT = hint.textContent;
// 조작 화면의 "출력 화면 열기"가 이 창을 이름으로 다시 찾을 수 있게 (새로 불러오지 않고 앞으로만 가져옴)
try { if (!window.name) window.name = 'mapping-output'; } catch { /* 무시 */ }
let idleTimer = 0; // 커서 숨김 타이머 (syncEdit 이 처음부터 쓰므로 맨 위에)

// 처음 상태는 서버에서만 받는다. 서버가 아직 안 떠 있으면 검은 화면으로 2초마다 다시 시도
// (기본 데모로 시작해 서버의 진짜 매핑을 덮어쓰지 않도록).
async function connectStore() {
  for (let i = 0; ; i++) {
    try {
      return await createStore();
    } catch (err) {
      if (i === 0) console.warn('[mapping] 서버에 연결할 수 없어 2초마다 다시 시도합니다', err);
      hint.textContent = '서버에 연결하는 중… (node mapping/server.js 가 켜져 있는지 확인)';
      hint.hidden = false;
      hint.classList.remove('gone');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
const store = await connectStore();
// 매핑 모드에서는 더블클릭이 꺼져 있으므로 F 키만 안내
hint.textContent = store.get().global.edit ? 'F 키: 전체화면' : HINT_TEXT;
const renderer = new Renderer(stage, store, { role: 'output' });
renderer.start();
const editor = new Editor(stage, store, { role: 'output', onSelect: () => syncBar() });

// ── 편집 모드 표시 ──
let editOn = null;
function syncEdit() {
  const st = store.get();
  const on = !!st.global.edit;
  if (on === editOn) return;
  editOn = on;
  editor.setEnabled(on);
  editbar.hidden = !on;
  document.body.classList.toggle('editing', on);
  showCursor(); // 켤 때는 커서 보이기, 끌 때는 2초 숨김 타이머 다시 시작
}
store.subscribe(syncEdit);
syncEdit();

// 편집 안내 막대: 지금 고른 면·모서리와 테스트 패턴을 프로젝터 화면에서 바로 보이게 (노트북을 안 봐도 되도록)
const TEST_LABEL = { off: '매핑 격자', faces: '면 번호', white: '흰색', full: '전체 흰색', grid: '격자' };
const FACE_LABEL = { top: '윗면', left: '왼쪽', right: '오른쪽', front: '정면', flat: '평면' };
const CORNER_LABEL = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];
const selEl = document.getElementById('ebsel');
const testEl = document.getElementById('ebtest');
let barKey = '';
function syncBar() {
  const st = store.get();
  const { surfaceId, corner } = editor.selection;
  const s = surfaceId && st.surfaces.find((x) => x.id === surfaceId);
  const sel = s
    ? `${s.name || FACE_LABEL[s.face] || '면'}${corner >= 0 ? (s.corners.length === 4 ? ` · ${CORNER_LABEL[corner]} 모서리` : ` · ${corner + 1}번 꼭짓점 (${s.corners.length}개 중)`) : ' · 면 전체'}`
    : '선택 없음 — 꼭짓점이나 면을 클릭';
  const test = TEST_LABEL[st.global.test] || st.global.test;
  const key = sel + '|' + test;
  if (key === barKey) return;
  barKey = key;
  selEl.textContent = sel;
  selEl.classList.toggle('none', !s);
  testEl.textContent = test;
}
store.subscribe(syncBar);
syncBar();

function syncNet() { netstat.hidden = store.status !== 'offline'; }
if (store.onStatus) store.onStatus(syncNet);
syncNet();

// ── 출력 해상도 보고 + 화면 맞추기 ──
// 창 크기가 아니라 "이 창이 놓인 모니터(=프로젝터)"의 해상도를 기준으로 삼는다.
// 그래야 작은 팝업 창으로 떠 있을 때도 조작 화면 미리보기 비율이 프로젝터와 같고,
// 창 안에는 프로젝터 화면 전체를 축소한 모습이 그대로 보인다(전체화면으로 바꾸면 그대로 커짐).
const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function screenSize() {
  const dpr = window.devicePixelRatio || 1;
  // 전체화면이면 창 = 화면. 아니면 모니터 크기 (screen.width/height 는 창이 옮겨 간 모니터 기준)
  const fs = isFs() || (Math.abs(innerWidth - screen.width) < 2 && Math.abs(innerHeight - screen.height) < 2);
  const w = fs ? innerWidth : screen.width, h = fs ? innerHeight : screen.height;
  return { w: Math.round(w * dpr), h: Math.round(h * dpr), fs };
}
let fitKey = '';
function fitStage() {
  const { w, h, fs } = screenSize();
  if (w < 16 || h < 16) return;
  const key = [w, h, fs, innerWidth, innerHeight].join(',');
  if (key === fitKey) return;
  fitKey = key;
  document.body.classList.toggle('windowed', !fs);
  if (fs) {
    stage.style.left = stage.style.top = '0px';
    stage.style.width = stage.style.height = '100%';
  } else {
    // 창 안에 프로젝터 비율 그대로 레터박스
    const k = Math.min(innerWidth / w, innerHeight / h);
    const sw = Math.floor(w * k), sh = Math.floor(h * k);
    stage.style.width = sw + 'px';
    stage.style.height = sh + 'px';
    stage.style.left = Math.floor((innerWidth - sw) / 2) + 'px';
    stage.style.top = Math.floor((innerHeight - sh) / 2) + 'px';
  }
}
let reportTimer = 0;
function reportSize() {
  const { w, h } = screenSize();
  if (w < 16 || h < 16) return;
  const o = store.get().output;
  if (o.w !== w || o.h !== h) store.update((d) => { d.output = { w, h }; });
}
function onLayout() {
  fitStage();
  clearTimeout(reportTimer);
  reportTimer = setTimeout(reportSize, 400);
}
addEventListener('resize', onLayout);
document.addEventListener('fullscreenchange', onLayout);
document.addEventListener('webkitfullscreenchange', onLayout);
// 창을 다른 모니터로 끌어 옮기면 resize 가 안 올 수 있어서 1초마다 모니터 크기를 확인
setInterval(onLayout, 1000);
fitStage();
setTimeout(reportSize, 600);

// ── 전체화면 ──
function toggleFullscreen() {
  const de = document.documentElement;
  const on = document.fullscreenElement || document.webkitFullscreenElement;
  const fn = on ? (document.exitFullscreen || document.webkitExitFullscreen) : (de.requestFullscreen || de.webkitRequestFullscreen);
  if (!fn) return;
  try {
    const p = on ? fn.call(document) : fn.call(de, { navigationUI: 'hide' });
    if (p && p.catch) p.catch(() => {});
  } catch { /* 무시 */ }
}
// 편집 중에는 더블클릭이 모서리 잡기와 겹치므로 전체화면 전환은 F 키로만 (실수로 전체화면이 풀리면 매핑이 어긋남)
addEventListener('dblclick', (e) => {
  if (store.get().global.edit) return;
  e.preventDefault();
  toggleFullscreen();
});
// 전체화면에서는 Esc 를 잠가(Chrome: 길게 누르면 나감) 짧은 Esc 가 편집기 "선택 해제"로 쓰이게
document.addEventListener('fullscreenchange', () => {
  const kb = navigator.keyboard;
  if (!kb) return;
  try {
    if (document.fullscreenElement) {
      const p = kb.lock && kb.lock(['Escape']);
      if (p && p.catch) p.catch(() => {});
    } else if (kb.unlock) kb.unlock();
  } catch { /* 지원 안 함 */ }
});

// ── 안내 문구: 4초 뒤 사라짐 ──
setTimeout(() => hint.classList.add('gone'), 4000);
hint.addEventListener('transitionend', () => { if (hint.classList.contains('gone')) hint.hidden = true; });

// ── 커서: 2초 가만히 있으면 숨김 (편집 모드 제외) ──
function showCursor() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!store.get().global.edit) document.body.classList.add('idle');
  }, 2000);
}
addEventListener('pointermove', showCursor, { passive: true });
addEventListener('pointerdown', showCursor, { passive: true });
showCursor();

// ── 단축키 (한글 입력 상태에서도 동작하도록 e.code 사용) ──
addEventListener('keydown', (e) => {
  // 되돌리기 / 다시 실행: 기록은 조작 화면에 있으므로 조작 화면에 부탁한다 (같은 브라우저)
  if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    if (outChan) try { outChan.postMessage({ type: e.code === 'KeyY' || e.shiftKey ? 'redo' : 'undo', id: outId }); } catch { /* 무시 */ }
    return;
  }
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  switch (e.code) {
    case 'KeyF':
      toggleFullscreen();
      break;
    case 'KeyE':
      store.update((d) => { d.global.edit = !d.global.edit; });
      break;
    case 'KeyB':
      store.update((d) => { d.global.blackout = !d.global.blackout; });
      break;
    case 'KeyT':
      store.update((d) => {
        const i = TEST_MODES.indexOf(d.global.test);
        d.global.test = TEST_MODES[(i + 1) % TEST_MODES.length];
      });
      break;
    case 'KeyH':
      // 편집 안내 막대가 박스 면을 가리면 잠깐 숨김
      if (!store.get().global.edit) return;
      document.body.classList.toggle('barhidden');
      break;
    default:
      return;
  }
  e.preventDefault();
});

// ── 화면 꺼짐 방지 ──
let wakeLock = null;
async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  if (wakeLock && !wakeLock.released) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* 지원 안 함/거부 — 무시 */ }
}
document.addEventListener('visibilitychange', requestWakeLock);
document.addEventListener('fullscreenchange', requestWakeLock);
requestWakeLock();

// ── 조작 화면에 "출력 창 살아 있음" 알리기 (전체화면 여부·크기) ──
// 조작 화면은 이걸로 출력 상태 표시를 하고, 출력이 열려 있는 동안 미리보기를 가볍게 돌린다.
const outChan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mapping-out') : null;
const outId = Math.random().toString(36).slice(2);
function hello() {
  if (!outChan) return;
  const dpr = window.devicePixelRatio || 1;
  try {
    outChan.postMessage({
      type: 'hello', id: outId,
      fs: !!(document.fullscreenElement || document.webkitFullscreenElement),
      w: Math.round(innerWidth * dpr), h: Math.round(innerHeight * dpr),
    });
  } catch { /* 무시 */ }
}
if (outChan) {
  outChan.onmessage = (e) => { if (e.data && e.data.type === 'ping') hello(); };
  setInterval(hello, 1000);
  document.addEventListener('fullscreenchange', hello);
  addEventListener('resize', hello);
  addEventListener('pagehide', () => { try { outChan.postMessage({ type: 'bye', id: outId }); } catch { /* 무시 */ } });
  hello();
}
