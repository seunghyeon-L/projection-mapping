// playback.js — 지금 어떤 장면이 재생 중인지 계산 (상태만 보고 결정 → 모든 창이 같은 장면을 보여줌).

// 장면 길이(초). 최소 1초, 잘못된 값이면 10초.
export function sceneDuration(scene) {
  const d = Number(scene && scene.duration);
  return Number.isFinite(d) ? Math.max(1, d) : 10;
}

// → { index, scene, t, remaining, start } 또는 장면이 없으면 null.
//   t: 이 장면이 시작된 뒤 지난 초, remaining: 남은 초(hold 에서는 Infinity),
//   start: 이 장면 회차가 시작된 시각(epoch ms) — 같은 장면이 다시 돌아와도 회차마다 달라짐.
export function currentScene(state, now = Date.now()) {
  const scenes = state && state.scenes;
  if (!Array.isArray(scenes) || scenes.length === 0) return null;
  const n = scenes.length;
  const pb = (state && state.playback) || {};
  const idx = Math.min(n - 1, Math.max(0, Math.floor(Number(pb.index) || 0)));
  const startedAt = Number.isFinite(Number(pb.startedAt)) ? Number(pb.startedAt) : now;
  const elapsed = Math.max(0, (now - startedAt) / 1000);

  if (pb.mode === 'hold') {
    return { index: idx, scene: scenes[idx], t: elapsed, remaining: Infinity, start: startedAt };
  }

  // loop: playback.index 에서 시작해 길이만큼 앞으로 걷고, 전체 길이로 감싼다.
  let total = 0;
  for (const s of scenes) total += sceneDuration(s);
  const cycles = Math.floor(elapsed / total);
  let e = elapsed - cycles * total;
  let offset = cycles * total;
  let i = idx;
  for (let k = 0; k < n; k++) {
    const d = sceneDuration(scenes[i]);
    if (e < d) break;
    e -= d;
    offset += d;
    i = (i + 1) % n;
  }
  const d = sceneDuration(scenes[i]);
  e = Math.min(Math.max(0, e), d);
  return { index: i, scene: scenes[i], t: e, remaining: Math.max(0, d - e), start: startedAt + offset * 1000 };
}

// draft 를 바꿔 index 장면을 지금부터 재생. 범위를 넘으면 감싼다(이전/다음 버튼용).
export function jumpTo(draft, index, now = Date.now()) {
  const n = (draft.scenes && draft.scenes.length) || 0;
  const i = Math.floor(Number(index) || 0);
  draft.playback.index = n ? ((i % n) + n) % n : 0;
  draft.playback.startedAt = now;
}

// 현재 장면에서 delta 만큼 이동 (+1 다음, -1 이전).
export function step(draft, delta, now = Date.now()) {
  const cur = currentScene(draft, now);
  jumpTo(draft, (cur ? cur.index : 0) + delta, now);
}

// loop ↔ hold 전환 — 지금 보이는 장면과 진행 위치를 그대로 유지.
export function setMode(draft, mode, now = Date.now()) {
  const m = mode === 'hold' ? 'hold' : 'loop';
  const cur = currentScene(draft, now);
  draft.playback.mode = m;
  if (!cur) return;
  draft.playback.index = cur.index;
  const t = m === 'loop' ? Math.min(cur.t, sceneDuration(cur.scene) - 0.05) : cur.t;
  draft.playback.startedAt = now - Math.max(0, t) * 1000;
}
