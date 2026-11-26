// state.js — 매핑 상태: 기본값(데모), 정규화, 저장소(서버 저장 + 다른 창과 실시간 동기화).
// 좌표는 출력 화면 기준 0..1 정규화 (x 오른쪽, y 아래).

export const FACES = ['top', 'left', 'right', 'front', 'flat'];
export const FACE_LABELS = { top: '윗면', left: '왼쪽', right: '오른쪽', front: '정면', flat: '평면' };
export const TEST_MODES = ['off', 'faces', 'white', 'full', 'grid'];
// 면 모양: 꼭짓점 그대로(사각형·삼각형·다각형) 또는 원 — 원은 꼭짓점 4개(원근 사각형) 안에 꽉 차는 타원
export const SHAPES = ['poly', 'ellipse'];
// 레이어: 아래→위 순서. 위 레이어의 면이 아래 레이어를 가린다. 레이어마다 재생 목록을 따르거나 장면 하나를 고정.
export const BASE_LAYER = 'l_base';
export const MAX_LAYERS = 16;
export function baseLayer() {
  return { id: BASE_LAYER, name: '기본 레이어', visible: true, scene: null, since: 0 };
}

// uid('s') → 's_ab12cd'
export function uid(prefix = 'x', len = 6) {
  const p = String(prefix).endsWith('_') ? String(prefix) : prefix + '_';
  let s = '';
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const a = new Uint8Array(len);
    c.getRandomValues(a);
    for (const b of a) s += (b % 36).toString(36);
  } else {
    for (let i = 0; i < len; i++) s += Math.floor(Math.random() * 36).toString(36);
  }
  return p + s;
}

// ───────────────────────── 데모: 구석에 쌓인 상자 5개 (등각 투영) ─────────────────────────
// 월드 좌표: x = 오른쪽 벽을 따라 앞으로(화면 오른쪽 아래), z = 왼쪽 벽을 따라 앞으로(화면 왼쪽 아래), y = 위.
// 방 구석(두 벽이 만나는 곳)은 x=0, z=0. 보이는 면: 윗면(y=y1), 왼쪽 면(z=z1), 오른쪽 면(x=x1).
// 다른 상자에 가려지는 면은 "보이는 부분"만 사각형으로 잡아 면끼리 모서리를 정확히 공유한다.
// 내용 방향: 왼쪽/오른쪽 면은 위가 위. 윗면은 아래 변 = 왼쪽 면과 맞닿은 앞 모서리(왼쪽 면에서 위로 흐르면 윗면으로 이어짐).
const DEMO_BOXES = [
  // 방 구석에 쌓은 더미 (릴스 느낌). 보이는 면이 서로 가리지 않게 배치 → 모든 면이 깔끔한 사각형.
  // 1번 — 바닥의 큰 상자. 윗면 뒤쪽은 2번이 덮어서 앞쪽 띠만 보임
  { box: 1, x: [0, 2.2], y: [0, 1.6], z: [0, 2.2], top: { x: [0, 2.2], z: [1.2, 2.2] } },
  // 2번 — 1번 위, 뒤쪽 벽에 붙여 올린 상자. 윗면 왼쪽은 3번이 덮음
  { box: 2, x: [0, 2.2], y: [1.6, 2.8], z: [0, 1.2], top: { x: [1.2, 2.2], z: [0, 1.2] } },
  // 3번 — 맨 위 정육면체
  { box: 3, x: [0, 1.2], y: [2.8, 3.95], z: [0, 1.2] },
  // 4번 — 왼쪽 앞 바닥의 작은 상자
  { box: 4, x: [-1.3, -0.2], y: [0, 1.0], z: [2.2, 3.3] },
  // 5번 — 오른쪽에 조금 떨어져 선 기둥
  { box: 5, x: [3.3, 4.3], y: [0, 2.6], z: [0, 1.0] },
];

function demoFaces(b) {
  const [x0, x1] = b.x, [y0, y1] = b.y, [, z1] = b.z;
  const t = b.top || { x: b.x, z: b.z };
  const lx = (b.left && b.left.x) || b.x;
  const rz = (b.right && b.right.z) || b.z;
  return [
    // TL, TR, BR, BL (내용 기준)
    ['top', [[t.x[0], y1, t.z[0]], [t.x[1], y1, t.z[0]], [t.x[1], y1, t.z[1]], [t.x[0], y1, t.z[1]]]],
    ['left', [[lx[0], y1, z1], [lx[1], y1, z1], [lx[1], y0, z1], [lx[0], y0, z1]]],
    ['right', [[x1, y1, rz[1]], [x1, y1, rz[0]], [x1, y0, rz[0]], [x1, y0, rz[1]]]],
  ].map(([face, pts]) => ({ face, pts, x0 }));
}

const ISO_C = Math.cos(Math.PI / 6);
const iso = ([x, y, z]) => [(x - z) * ISO_C, (x + z) * 0.5 - y];

function demoSurfaces(W, H) {
  const faces = [];
  for (const b of DEMO_BOXES) for (const f of demoFaces(b)) faces.push({ box: b.box, face: f.face, pts: f.pts.map(iso) });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of faces) for (const [x, y] of f.pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  // 출력 높이의 ~66% 를 채우도록 균일 배율(px) → 등각 각도 유지, 가운데 정렬
  const k = Math.min((0.66 * H) / (maxY - minY), (0.8 * W) / (maxX - minX));
  const ox = W / 2 - ((minX + maxX) / 2) * k;
  const oy = H / 2 - ((minY + maxY) / 2) * k;
  const r = (v) => Math.round(v * 1e5) / 1e5;
  return faces.map((f) => ({
    id: uid('s'),
    name: `${f.box}번 ${FACE_LABELS[f.face]}`,
    box: f.box,
    face: f.face,
    corners: f.pts.map(([x, y]) => [r((ox + x * k) / W), r((oy + y * k) / H)]),
    enabled: true,
    layer: BASE_LAYER,
  }));
}

// 기본 재생 목록 — media 를 뺀 모든 효과를 한 번씩. params 는 비워서 효과 기본값을 쓴다.
const DEMO_PLAYLIST = [
  ['sequence', '순차 점등', 10, 'white'],
  ['grid', '격자 창문', 12, 'white'],
  ['outline', '테두리 빛', 10, 'ice'],
  ['light', '움직이는 조명', 12, 'warm'],
  ['stripes', '흐르는 줄무늬', 10, 'lime'],
  ['tunnel', '사각 터널', 10, 'violet'],
  ['sweep', '빛 훑기', 8, 'white'],
  ['fill', '차오르기', 10, 'ice'],
  ['wave', '물결', 10, 'neon'],
  ['solid', '단색', 8, 'warm'],
];

export function defaultState() {
  const output = { w: 1920, h: 1080 };
  return {
    version: 1,
    rev: 0,
    output,
    layers: [baseLayer()],
    surfaces: demoSurfaces(output.w, output.h),
    scenes: DEMO_PLAYLIST.map(([effect, name, duration, palette]) => ({
      id: uid('c'), name, effect, duration, palette, params: {},
    })),
    playback: { mode: 'loop', index: 0, startedAt: Date.now(), fade: 1.2 },
    global: { edit: false, test: 'off', blackout: false, brightness: 1 },
  };
}

// ───────────────────────── 정규화 ─────────────────────────
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toNum = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const num = (v, d, lo, hi) => {
  const n = toNum(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function normSurface(raw, ids) {
  // 꼭짓점 3~16개 (사각형 = 원근 면, 삼각형·다각형 = 모양대로 잘라 낸 면)
  if (!isObj(raw) || !Array.isArray(raw.corners) || raw.corners.length < 3 || raw.corners.length > 16) return null;
  const corners = [];
  for (const p of raw.corners) {
    if (!Array.isArray(p) || p.length < 2) return null;
    const x = toNum(p[0]), y = toNum(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    corners.push([Math.min(2, Math.max(-1, x)), Math.min(2, Math.max(-1, y))]);
  }
  let id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : uid('s');
  while (ids.has(id)) id = uid('s');
  ids.add(id);
  const box = Math.round(num(raw.box, 1, 1, 999));
  const face = FACES.includes(raw.face) ? raw.face : 'flat';
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : `${box}번 ${FACE_LABELS[face]}`;
  const out = { ...raw, id, name, box, face, corners, enabled: raw.enabled !== false };
  // 원은 꼭짓점 4개일 때만 (원근 사각형에 내접하는 타원)
  if (raw.shape === 'ellipse' && corners.length === 4) out.shape = 'ellipse'; else delete out.shape;
  out.layer = typeof raw.layer === 'string' ? raw.layer : BASE_LAYER; // 없는 레이어는 normalizeState 가 첫 레이어로
  // 실제 크기(cm, 선택): 양수만 남김
  delete out.size;
  if (isObj(raw.size)) {
    const size = {};
    for (const k of ['w', 'h']) { const v = toNum(raw.size[k]); if (Number.isFinite(v) && v > 0 && v < 100000) size[k] = v; }
    if (size.w || size.h) out.size = size;
  }
  return out;
}

function normScene(raw, ids) {
  if (!isObj(raw)) return null;
  let id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : uid('c');
  while (ids.has(id)) id = uid('c');
  ids.add(id);
  const effect = typeof raw.effect === 'string' && raw.effect ? raw.effect : 'solid';
  // 빈 이름은 그대로 둔다 — 조작 화면이 효과의 한글 이름을 대신 보여 준다 (효과 id 로 채우지 않음)
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : '';
  const palette = typeof raw.palette === 'string' && raw.palette ? raw.palette : 'white';
  let params = isObj(raw.params) ? raw.params : {};
  if ('bySurface' in params && !isObj(params.bySurface)) {
    params = { ...params };
    delete params.bySurface;
  }
  return { ...raw, id, name, effect, duration: num(raw.duration, 10, 1, 3600), palette, params };
}

// 레이어 목록 (아래→위). 비었으면 기본 레이어 하나. 고정 장면이 없어진 장면이면 재생 목록 따름(null).
function normLayers(raw, scenes) {
  const ids = new Set();
  const sceneIds = new Set(scenes.map((c) => c.id));
  const out = [];
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!isObj(l) || out.length >= MAX_LAYERS) continue;
    let id = typeof l.id === 'string' && ID_RE.test(l.id) ? l.id : uid('l');
    while (ids.has(id)) id = uid('l');
    ids.add(id);
    const name = typeof l.name === 'string' && l.name.trim() ? l.name.slice(0, 80) : `레이어 ${out.length + 1}`;
    const scene = typeof l.scene === 'string' && sceneIds.has(l.scene) ? l.scene : null;
    out.push({ ...l, id, name, visible: l.visible !== false, scene, since: num(l.since, 0, 0, 8.64e15) });
  }
  return out.length ? out : [baseLayer()];
}

// 불러오거나 받은 상태는 항상 이걸 거친다: 빠진 값 채우기, 깨진 면 버리기, 숫자 범위 맞추기.
// 모르는 키는 그대로 둔다(앞으로의 확장 대비).
export function normalizeState(s) {
  if (!isObj(s)) return defaultState();
  const sIds = new Set(), cIds = new Set();
  const surfaces = (Array.isArray(s.surfaces) ? s.surfaces : []).map((x) => normSurface(x, sIds)).filter(Boolean);
  const scenes = (Array.isArray(s.scenes) ? s.scenes : []).map((x) => normScene(x, cIds)).filter(Boolean);
  const layers = normLayers(s.layers, scenes);
  const lIds = new Set(layers.map((l) => l.id));
  for (const x of surfaces) if (!lIds.has(x.layer)) x.layer = layers[0].id;
  const o = isObj(s.output) ? s.output : {};
  const pb = isObj(s.playback) ? s.playback : {};
  const g = isObj(s.global) ? s.global : {};
  const n = scenes.length;
  return {
    ...s,
    version: 1,
    rev: Math.floor(num(s.rev, 0, 0, Number.MAX_SAFE_INTEGER)),
    output: { ...o, w: Math.round(num(o.w, 1920, 16, 32768)), h: Math.round(num(o.h, 1080, 16, 32768)) },
    layers,
    surfaces,
    scenes,
    playback: {
      ...pb,
      mode: pb.mode === 'hold' ? 'hold' : 'loop',
      index: n ? Math.floor(num(pb.index, 0, 0, n - 1)) : 0,
      startedAt: num(pb.startedAt, Date.now(), 0, 8.64e15),
      fade: num(pb.fade, 1.2, 0, 10),
    },
    global: {
      ...g,
      edit: g.edit === true,
      test: TEST_MODES.includes(g.test) ? g.test : 'off',
      blackout: g.blackout === true,
      brightness: num(g.brightness, 1, 0, 1),
    },
  };
}

// ───────────────────────── 저장소 ─────────────────────────
// 같은 브라우저의 다른 창: BroadcastChannel('mapping') (즉시, 드래그 중 60fps 포함)
// 서버/다른 기기: PUT /api/state (300ms 디바운스) + SSE /api/events
// 처음 상태는 반드시 서버에서 받는다. 받지 못하면 던진다(code 'OFFLINE') — 기본 데모로 시작했다가
// 서버가 돌아왔을 때 진짜 매핑을 데모로 덮어쓰는 사고를 막기 위해. 호출하는 쪽이 다시 시도한다.
export async function createStore({ base = '' } = {}) {
  const fetchState = async () => {
    const r = await fetch(base + '/api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error('GET /api/state ' + r.status);
    return r.json();
  };

  let loaded = null;
  try {
    loaded = await fetchState();
  } catch (err) {
    throw Object.assign(new Error('서버에 연결할 수 없습니다'), { code: 'OFFLINE', cause: err });
  }
  if (!isObj(loaded)) loaded = null;

  const clientId = uid('k', 10);
  const subs = new Set();
  const mediaSubs = new Set();
  const statusSubs = new Set();
  let state = loaded ? normalizeState(loaded) : defaultState();
  // 현재 상태를 만든 쪽 (rev 동점 판정용). 서버에 아직 아무것도 없어서 만든 데모는 내 것.
  let lastFrom = loaded ? '' : clientId;
  // 마지막 로컬 변경 — 다른 창/기기와 같은 rev 로 동시에 고쳐서 내 것이 밀리면 받은 상태 위에 다시 적용한다
  let lastLocal = null;
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mapping') : null;

  const store = {
    clientId,
    media: [],
    status: 'saved', // 'saved' | 'saving' | 'offline'
    get: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    update,
    onMedia(fn) {
      mediaSubs.add(fn);
      return () => mediaSubs.delete(fn);
    },
    onStatus(fn) {
      statusSubs.add(fn);
      return () => statusSubs.delete(fn);
    },
    refreshMedia,
    flush: () => flushNow(),
  };

  // meta.key: 같은 키의 연속 변경을 되돌리기 한 단계로 묶을 때 쓰는 표시 (조작 화면 기록용)
  function emit(source, transient, key) {
    const meta = { source, transient: !!transient, key: typeof key === 'string' && key ? key : null };
    for (const fn of [...subs]) {
      try { fn(state, meta); } catch (err) { console.error('[mapping] subscriber error', err); }
    }
  }
  function setStatus(s) {
    if (store.status === s) return;
    store.status = s;
    for (const fn of [...statusSubs]) {
      try { fn(s); } catch (err) { console.error(err); }
    }
  }
  function setMedia(list) {
    store.media = Array.isArray(list) ? list : [];
    for (const fn of [...mediaSubs]) {
      try { fn(store.media); } catch (err) { console.error(err); }
    }
  }
  const revOf = (s) => Math.floor(toNum(s && s.rev)) || 0;

  // 지금 상태가 내 마지막 로컬 변경이면 그 기록 (다시 적용할 후보).
  // unsavedOnly: 서버에 이미 저장된 변경은 빼기 (서버의 더 새 상태가 그걸 이미 담고 있으므로)
  const myLatest = (unsavedOnly) => (lastFrom === clientId && lastLocal && lastLocal.rev === state.rev
    && !lastLocal.redone && !(unsavedOnly && lastLocal.saved) ? lastLocal : null);

  // 밀린 로컬 변경을 지금 상태 위에 한 번만 다시 적용
  function redo(entry) {
    if (!entry || entry.redone) return;
    entry.redone = true;
    try {
      update(entry.mutator, { transient: entry.transient, key: entry.key });
    } catch (err) {
      console.warn('[mapping] 동시 수정 다시 적용 실패', err);
    }
  }

  // 다른 창/서버에서 온 상태 받기
  function receive(incoming, from, source, transient, key) {
    if (!isObj(incoming)) return;
    from = typeof from === 'string' ? from : '';
    if (from === clientId) return; // 내가 보낸 것
    const r = revOf(incoming);
    if (r < state.rev) return;
    // rev 동점: 이미 적용한 같은 변경이면 무시, 동시 수정이면 from 이 큰 쪽으로 모두 수렴
    if (r === state.rev && !(from > lastFrom)) return;
    // 같은 rev 에서 진 내 변경 — 상대는 같은 바탕에서 만들었으니 내 변경이 빠져 있다 (저장 여부와 무관)
    const lost = r === state.rev ? myLatest(false) : null;
    state = normalizeState(incoming);
    lastFrom = from;
    emit(source, transient, key);
    if (lost) redo(lost);
  }

  // 서버가 더 새 상태를 가지고 있다(409, 재연결): 서버 것을 받고, 밀린 내 마지막 변경은 그 위에 다시 적용
  function adoptServer(srv, from) {
    if (!isObj(srv)) return false;
    const mine = myLatest(true);
    state = normalizeState(srv);
    lastFrom = typeof from === 'string' ? from : '';
    emit('server', false, null);
    if (mine) redo(mine);
    return true;
  }

  // ── 저장 (디바운스 PUT) ──
  let dirty = false, inflight = false, again = false, saveTimer = 0;
  function schedulePut(delay = 300) {
    dirty = true;
    if (store.status !== 'offline') setStatus('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushNow, delay);
  }
  async function flushNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!dirty) return;
    if (inflight) { again = true; return; }
    inflight = true;
    dirty = false;
    const sentRev = state.rev;
    try {
      // from = 이 상태를 만든 쪽 (다른 창에서 받은 상태를 대신 올릴 때도 원래 작성자로 → 같은 상태끼리 충돌하지 않음)
      const r = await fetch(base + '/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, from: lastFrom || clientId }),
      });
      if (r.status === 409) {
        // 서버에 더 새 상태가 있음 (다른 창·기기, 오래된 탭) → 덮어쓰지 않고 서버 것을 받는다
        let body = null;
        try { body = await r.json(); } catch { /* 무시 */ }
        if (!adoptServer(body && body.state, body && body.from)) throw new Error('PUT /api/state 409');
      } else if (!r.ok) {
        throw new Error('PUT /api/state ' + r.status);
      } else if (lastLocal && lastLocal.rev <= sentRev) {
        lastLocal.saved = true;
      }
      setStatus(dirty ? 'saving' : 'saved');
    } catch (err) {
      dirty = true;
      setStatus('offline');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flushNow, 3000); // 다시 시도
    } finally {
      inflight = false;
      if (again) {
        again = false;
        if (dirty && !saveTimer) saveTimer = setTimeout(flushNow, 0);
      }
    }
  }

  // ── 상태 바꾸기 ──
  // mutator(draft) 가 복사본을 고친다. (surfaces·scenes 를 가진 완전한 상태 객체를 return 하면 통째로 교체 — 불러오기용)
  // key: 되돌리기 묶음 표시 (구독자에게 meta.key 로 전달, 다른 창에도 함께 보냄)
  function update(mutator, { transient = false, key = null } = {}) {
    const draft = structuredClone(state);
    const ret = mutator(draft);
    const whole = isObj(ret) && ret !== draft && Array.isArray(ret.surfaces) && Array.isArray(ret.scenes);
    let next = whole ? structuredClone(ret) : draft;
    next = normalizeState(next);
    next.rev = state.rev + 1;
    state = next;
    lastFrom = clientId;
    lastLocal = { rev: state.rev, mutator, transient: !!transient, key, redone: false, saved: false };
    emit('local', transient, key);
    if (bc) {
      try { bc.postMessage({ type: 'state', state, from: clientId, transient: !!transient, key }); } catch (err) { console.error(err); }
    }
    if (!transient) schedulePut(300);
    return state;
  }

  // ── 다른 창 (같은 브라우저) ──
  if (bc) {
    bc.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === 'state') receive(m.state, m.from, 'channel', m.transient, m.key);
    };
  }

  // ── 미디어 목록 ──
  async function refreshMedia() {
    try {
      const r = await fetch(base + '/api/media', { cache: 'no-store' });
      if (r.ok) setMedia(await r.json());
    } catch { /* 오프라인 */ }
    return store.media;
  }

  // 재연결 시 서버 상태 다시 받기: 서버가 더 새것이면 받고, 내가 더 새것(오프라인 중 수정)이면 올린다.
  // rev 가 같은데 내용이 다르면 올려서 서버가 정하게 한다 (지면 409 → 서버 것을 받음).
  async function resync() {
    try {
      const s = await fetchState();
      if (!isObj(s)) { dirty = true; flushNow(); }
      else {
        const r = revOf(s);
        if (r > state.rev) adoptServer(s, '');
        else if (r < state.rev) { dirty = true; flushNow(); }
        else if (JSON.stringify(normalizeState(s)) !== JSON.stringify(state)) { dirty = true; flushNow(); }
      }
      if (!dirty && !inflight) setStatus('saved');
    } catch { setStatus('offline'); }
    refreshMedia();
  }

  // ── 서버 이벤트 (SSE) ──
  let hadError = false;
  function connect() {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(base + '/api/events');
    es.addEventListener('state', (e) => {
      try {
        const m = JSON.parse(e.data);
        receive(m && m.state, m && m.from, 'server', false, null);
      } catch (err) { console.error(err); }
    });
    es.addEventListener('media', (e) => {
      let d = null;
      try { d = JSON.parse(e.data); } catch { /* 무시 */ }
      if (Array.isArray(d)) setMedia(d);
      else refreshMedia();
    });
    es.onopen = () => {
      if (hadError) { hadError = false; resync(); }
    };
    es.onerror = () => {
      hadError = true;
      setStatus('offline');
      if (es.readyState === 2) { // CLOSED: 브라우저가 포기함 → 직접 다시 연결
        es.close();
        setTimeout(connect, 3000);
      }
    };
  }
  connect();

  // 서버에 아직 저장된 상태가 없으면 지금 상태(기본 데모)를 올린다
  if (!loaded) { dirty = true; flushNow(); }
  refreshMedia();

  // 창을 닫을 때 못 보낸 변경이 있으면 마지막으로 보낸다
  if (typeof addEventListener === 'function') {
    addEventListener('pagehide', () => {
      if (!dirty) return;
      try {
        fetch(base + '/api/state', {
          method: 'PUT',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, from: lastFrom || clientId }),
        }).catch(() => {});
      } catch { /* 무시 */ }
    });
  }

  return store;
}
