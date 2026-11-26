# Projection mapping tool — build contract

Browser-based projection mapping for white boxes stacked in a room corner, one projector,
one laptop (extended display). Operator uses the **control page** on the laptop screen; the
**output page** is dragged onto the projector screen and made fullscreen. Inspired by a reel
where ~6 white boxes are lit face-by-face with white grid "windows", sequential box lighting,
scrolling stripes, a purple concentric-square tunnel and character images on faces.

All UI text is **Korean**. No npm dependencies at runtime, no CDN, works fully offline.
Plain ES modules in the browser (`<script type="module">`), Node 24 CommonJS server.

## Layout (who owns what — agents only write their own files)

```
mapping/
  SPEC.md                    (this file — read only)
  server.js                  CORE
  data/state.json            runtime (server writes)
  data/media/*               runtime uploads
  public/
    output.html              CORE   projector page
    index.html               CONTROL operator page
    css/output.css           CORE
    css/control.css          CONTROL
    js/homography.js         CORE
    js/state.js              CORE   store + defaultState + normalizeState + uid
    js/playback.js           CORE   which scene is playing now
    js/renderer.js           CORE
    js/editor.js             CORE   corner-drag overlay used by BOTH pages
    js/media.js              CORE   media element cache
    js/output.js             CORE
    js/control.js            CONTROL
    js/palettes.js           EFFECTS
    js/effects/index.js      EFFECTS
    js/effects/<id>.js       EFFECTS one file per effect
  test/run.mjs               CORE writes; EFFECTS adds test/effects.mjs; `node mapping/test/run.mjs` runs all
```

## Server (`node mapping/server.js`, port `process.env.PORT || 8091`)

Pattern: same as `booth/server.js` (plain `http`, static from `public/`, atomic write via tmp+rename,
SSE broadcast). Endpoints:

- `GET /api/state` → current state JSON (or `null` if none saved yet → client uses `defaultState()`).
- `PUT /api/state` body `{ state, from }` (limit 4 MB) → saves, broadcasts SSE `event: state` with
  `data: {state, from}`, returns `{ok:true, rev}`.
- `GET /api/events` → SSE (`: ping` every 25 s).
- `GET /api/media` → `[{name, size, type:'image'|'video'}]` sorted by name.
- `POST /api/media` raw body, header `X-Filename: <encodeURIComponent(name)>`, limit 1 GB, streamed to
  disk. Sanitize name (basename, strip `/\\:*?"<>|` and leading dots, keep Korean); on collision append ` (2)`.
  Only image (png jpg jpeg gif webp svg) and video (mp4 webm mov m4v) extensions. Broadcasts SSE
  `event: media`. Returns `{name}`.
- `DELETE /api/media/<name>` (localhost only) → removes, broadcasts `event: media`.
- `GET /media/<name>` → serve from `data/media` with **HTTP Range support** (206) so video seeks/loops work.
- Static: `/` → `index.html`, `/output` → `output.html`. Path traversal guard. `Cache-Control: no-cache`.
- Log on start: `mapping: 조작 http://localhost:8091  ·  출력 http://localhost:8091/output`.

## State schema (`state.js`)

Coordinates of corners are **normalized 0..1 of the output viewport** (x right, y down).

```js
{
  version: 1,
  rev: 0,                         // bumped by store.update
  output: { w: 1920, h: 1080 },   // projector pixel size, written by output page on resize (innerWidth*dpr, innerHeight*dpr)
  layers: [{                      // 아래→위 순서. 위 레이어의 면이 아래 레이어를 늘 가린다 (빈 배열이면 기본 레이어 하나)
    id: 'l_base', name: '기본 레이어',
    visible: true,                 // false = 출력·편집에서 숨김
    scene: null,                   // null = 재생 목록 따라감 | scene id = 이 장면만 계속 (없어진 id 는 null 로)
    since: 0                       // scene 을 고정한 때 (epoch ms) — 고정 장면의 t 기준
  }],
  surfaces: [{
    id: 's_ab12cd',
    name: '1번 윗면',
    box: 1,                        // integer group (a physical box). Faces of same box share it.
    face: 'top',                   // 'top' | 'left' | 'right' | 'front' | 'flat'
    corners: [[x,y],[x,y],[x,y],[x,y]],  // TL, TR, BR, BL in the CONTENT's orientation
    enabled: true,
    layer: 'l_base',               // 레이어 id (모르는 id → 첫 레이어)
    shape: 'ellipse'               // 선택. 꼭짓점 4개일 때만 — 원근 사각형에 내접하는 타원 (아니면 키 없음)
  }],
  scenes: [{
    id: 'c_ab12cd',
    name: '격자 창문',
    effect: 'grid',                // id from EFFECTS
    duration: 10,                  // seconds (min 1)
    palette: 'white',              // id from PALETTES
    params: { }                    // effect params; missing keys → effect defaults. Media effect also uses params.bySurface = {surfaceId: filename}
  }],
  playback: {
    mode: 'loop',                  // 'loop' = advance through scenes by duration, wrap; 'hold' = stay on index
    index: 0,                      // scene index playing at startedAt
    startedAt: 0,                  // epoch ms (Date.now()) when `index` started
    fade: 1.2                      // crossfade seconds between scenes
  },
  global: {
    edit: false,                   // show handles/outlines on the OUTPUT page
    test: 'off',                   // 'off' | 'faces' | 'white' | 'full' | 'grid'
    blackout: false,
    brightness: 1                  // 0..1
  }
}
```

`defaultState()` must ship a demo: **5 boxes** drawn as isometric cubes stacked in a corner-like pile
(2 on the floor, 1 on top of them, 1 tall-ish on the right, 1 small at the front), each with 3 faces
`top`, `left`, `right` (15 surfaces), roughly centered and filling ~60% of a 16:9 output, so the preview
looks like the reel even without a projector. Plus a default playlist using every effect once (except
`media`), durations 8–12 s, with tasteful palettes. `playback.startedAt = Date.now()`.

`normalizeState(s)` fills missing fields/defaults, drops corrupt surfaces, clamps numbers. Always call it on
anything loaded/received.

## Store API (`state.js`)

```js
export function uid(prefix)                 // 's_' + 6 base36 chars
export function defaultState()
export function normalizeState(s)
export async function createStore()         // loads /api/state (null → defaultState and PUT it)
store.get()                                 // current state object — callers must NOT mutate
store.subscribe(fn)                         // fn(state, meta) ; meta = {source:'local'|'channel'|'server', transient}
                                            // returns unsubscribe
store.update(mutator, { transient=false } = {})
   // mutator(draft) mutates a structuredClone; store bumps rev, notifies subscribers synchronously,
   // posts on BroadcastChannel('mapping') {type:'state', state, from: clientId, transient},
   // and unless transient, debounced (300 ms) PUT /api/state.
   // transient=true is for 60 fps corner dragging: broadcast only; the drag end calls update() once more non-transient.
store.clientId
```
Incoming (BroadcastChannel or SSE): ignore if `from === clientId`; accept if `state.rev >= local rev`
(SSE also arrives after our own PUT — ignore by `from`). On SSE reconnect re-GET state.
Media list: `store.media` array + `store.onMedia(fn)`; refreshed from `GET /api/media` at start and on SSE `media`.

## Playback (`playback.js`)

```js
export function currentScene(state, now = Date.now())
// → { index, scene, t /*seconds since this scene started*/, remaining /*s, Infinity in hold*/ } or null if no scenes.
// loop: start at playback.index at playback.startedAt, walk forward by durations, wrap modulo total.
// hold: index fixed, t = (now - startedAt)/1000.
export function jumpTo(draft, index, now = Date.now())   // sets index, startedAt (mutates a draft)
```

## Homography (`homography.js`)

```js
export function solveHomography(src4, dst4)     // 3x3 as array of 9 (row-major), maps src pts to dst pts
export function matrix3dFor(w, h, dst4px)        // CSS 'matrix3d(...)' mapping element box (0,0),(w,0),(w,h),(0,h) → dst4px; transform-origin 0 0
export function applyH(H, [x,y])
export function invertH(H)
export function pointInQuad([x,y], quad)
export function quadArea(quad)                  // signed
```
Unit-tested in `test/run.mjs` (round trip, matrix3d corners map exactly within 1e-6).

## Renderer (`renderer.js`)

```js
export class Renderer {
  constructor(container, store, { role })  // role 'output' | 'preview'
  start(); stop();
}
```
- Container defines the output space (its clientWidth/Height = full output). Renderer appends inside:
  a full-size `<canvas class="global">` and a `<div class="surfaces">` holding one `<canvas>` per enabled
  surface, absolutely positioned at 0,0, `transform-origin:0 0`, `transform: matrix3d(...)` from
  `matrix3dFor`. Background black. Use ResizeObserver + devicePixelRatio.
- Per-surface canvas resolution: width ≈ mean(top,bottom edge px), height ≈ mean(left,right edge px) in
  device px, scaled so max side ∈ [96, 1024] (preview role: cap 384). Recreate only when size changes > 8 %.
- Each frame: `cur = currentScene(state)`. If the scene id differs from the last frame's, start a crossfade
  of `playback.fade` s: keep drawing the old scene (its own t keeps running) underneath / with alpha.
  Draw via the effect contract below. Then apply overlays: test pattern (replaces scene), blackout
  (0.5 s fade to black), brightness (multiply).
- `mode:'surface'` effects: for each enabled surface clear to black, call `effect.draw(f)` with ctx of that
  surface canvas. `mode:'global'` effects: clear global canvas, `ctx.save()`, clip to the union of all
  enabled quads (px), `draw(f)`, `restore()`; surface canvases are cleared/hidden for that scene.
  During a crossfade between modes both layers show.
- Wrap every `draw` in try/catch; on error log once per effect and fill black — a broken effect must never
  stop the loop.
- Test patterns (`global.test`): `faces` = each surface: dark grid (8×8), white 2px border, big number
  (index+1), name and face label, arrow showing "up"; `white` = surfaces solid white; `full` = entire
  output white (to see projector bounds); `grid` = whole-output 10×10 px-space grid with center cross.
- Respect the media cache (`media.js`) for media effects.
- Preview role draws at 30 fps max and lower res; output role 60 fps.

### Effect draw info `f`
```js
{
  ctx, w, h,            // canvas 2D context and its pixel size
  t, dur,               // seconds since scene start, scene duration
  params,               // defaults merged with scene.params
  palette,              // array of CSS colors (getPalette(scene.palette).colors)
  rand(k),              // deterministic [0,1) from (seed, k) — stable across frames
  media(name),          // → drawable HTMLImageElement|HTMLVideoElement when ready, else null
  bounds,               // {minX,minY,maxX,maxY} normalized, of all enabled surfaces
  // surface mode only:
  surface, i, n,        // surface, its index among enabled surfaces, count
  box, boxIndex, boxCount,  // box number, rank of the box among distinct box numbers (sorted by
                        //   the box's lowest-on-screen centroid y DESC then x ASC, i.e. floor boxes first), count
  face,                 // 'top'|'left'|'right'|'front'|'flat'
  center,               // [x,y] normalized centroid of this surface in output space
  corners,              // normalized corners
  uvToOut(u,v),         // u,v in 0..1 of this canvas → normalized output point (bilinear-correct via homography)
  // global mode only:
  surfaces,             // enabled surfaces
  toPx([x,y]),          // normalized → canvas px
}
```

## Effects (`effects/index.js`, `palettes.js`)

```js
// effects/index.js
export const EFFECTS        // array of effect modules, in menu order
export const EFFECT_MAP     // id → effect
export function withDefaults(effect, params)   // merge defaults
// each effects/<id>.js
export default {
  id: 'grid', name: '격자 창문', desc: '면을 칸으로 나눠 창문처럼 불이 켜졌다 꺼짐',
  mode: 'surface',          // or 'global'
  params: [
    { key:'cells', label:'칸 수', type:'range', min:2, max:16, step:1, default:6 },
    { key:'color', label:'색', type:'color', default:'#ffffff' },          // optional; most effects use palette
    { key:'dir',   label:'방향', type:'select', default:'up', options:[{value:'up',label:'위로'}] },
    { key:'soft',  label:'부드럽게', type:'checkbox', default:true },
    { key:'file',  label:'파일', type:'media', default:'' },
  ],
  draw(f) { ... }           // paints onto black; must be pure function of f (no state across frames
                            //   except caches keyed by surface id), deterministic, no Math.random()
}
// palettes.js
export const PALETTES = [{ id:'white', name:'흰빛', colors:['#ffffff'] }, ...]
export function getPalette(id)   // fallback to first
```
Required effects (ids fixed; names Korean):
1. `solid` 단색 — palette color per box, gentle breathing option.
2. `grid` 격자 창문 — face split into cells×cells with gaps; cells switch on/off in soft random waves (the reel's white grid look). Params: cells, gap, density, speed.
3. `sequence` 순차 점등 — boxes light one by one (boxIndex order or reverse/random), each face fades in then the next box; then all off; loops within duration. Top faces slightly brighter than sides for depth.
4. `outline` 테두리 빛 — glowing line runs around each face's perimeter (comet with tail), plus faint steady edge; faces of the same box sync.
5. `light` 움직이는 조명 — fake directional light orbiting; each face shaded by dot(faceNormal, light) (top=(0,-1,0)... pick sensible normals for top/left/right/front), so the blocks seem to change shape/depth. Subtle, cinematic.
6. `stripes` 흐르는 줄무늬 — bands scroll; on top faces scroll one way, side faces continue the motion so it reads as one flow over the box edge. Palette alternating colors.
7. `tunnel` 사각 터널 — concentric squares/rects shrinking toward face center, palette colors, like the reel's purple tunnel.
8. `sweep` 빛 훑기 (global) — a soft band of light sweeps across the whole output at an angle param; on boxes it reads as a real light beam passing.
9. `fill` 차오르기 (global) — light/liquid level rises from the bottom of `bounds` with a gentle wavy surface, then drains.
10. `wave` 물결 (global) — slow radial ripples from a point (param), palette gradient.
11. `media` 이미지·영상 — params.file for all surfaces, params.bySurface[surfaceId] override; fit select `cover`|`contain`|`stretch`; optional slow ken-burns. If nothing assigned/ready, draw nothing (black).

Added later (motion art, menu order before `media`):
12. `circuit` 회로 신호 — PCB traces (random walk per surface id, 45° chamfers) with light pulses running to pads.
13. `rain` 데이터 비 — falling columns of 0/1, hex or ARCHIVE letters, bright head.
14. `glitch` 글리치 — calm scanline fill; occasional bursts of shifted slices with RGB split and blocks.
15. `hollow` 속 빈 상자 착시 — face drawn as an opening into a deep box (perspective walls, swaying vanishing point, light rings, bouncing ball).
16. `lissajous` 리사주 곡선 — oscilloscope-style Lissajous figure slowly twisting, bright comet head.
17. `warp` 워프 별 (global) — hyperspace star streaks from a centre point across the whole stack.
18. `eq` 이퀄라이저 (global) — beat-driven spectrum bars with falling peaks across the stack.

Triangle / polygon faces: `surface.corners` may hold 3–16 points. 4 points = perspective quad (homography, must be convex).
Other counts: the renderer draws effects on the axis-aligned bounding box of the points (`surfaceFrame`) and clips the
surface canvas with CSS `clip-path: polygon(...)` (`ls.shape`, 0..1 in the frame). Surface effects receive `f.corners` = frame
and `f.shape` = polygon in canvas px (null for quads); global effects get the real polygon in `f.surfaces[i].corners`.
Editor: automatic magnet while dragging (hold Alt to disable), plus `S` (selected corner → nearest other corner);
edge double-click / `+` inserts a point, Delete removes one (min 3).

Circles: `surface.shape === 'ellipse'` (4 corners only). The renderer keeps the 4-corner frame and homography, clips the
surface canvas with CSS `clip-path: ellipse(50% 50% at 50% 50%)`, passes `f.shape` = 48-point circle in canvas px, and uses
the circle mapped through the homography (`ellipsePoints`) as `poly` for global clipping, bounds and editor hit-tests.

Layers: `computeLayout` sorts surfaces by (layer index, list index) and returns `layers: [{layer, list, n, surfaces, bounds,
boxCount}]` (bottom→top); `i` / `boxIndex` / `strip` are per layer. The renderer keeps one deck per layer
(`div.layer` with `isolation:isolate` → `canvas.global` + `div.surfaces`), each with its own current/fading scene stack.
A layer's global canvas is transparent outside the layer's surfaces and black inside, so upper layers always occlude lower ones.
Surface and global effects receive only their own layer's surfaces (`f.surfaces`, `f.n`, `f.bounds`).

Face-to-face interaction (global; helpers in `effects/_faces.js`: facesPx, polyPath, hopOrder = fixed 64-step cycle of who passes to whom, from face positions only):
19. `relay` 신호 주고받기 — sender charges up, a light comet flies to the receiver, receiver flashes, ring spreads to neighbours, afterglow.
20. `handoff` 빛 넘겨주기 — one light block wipes out of a face toward the next face and wipes into it from the facing side.
21. `eyes` 서로 바라보기 — an eye on each face (drawn in the face's own axes); everyone looks at the face that is "speaking", blinking.
22. `balloon` 풍선 쇼 (surface) — one timeline for a cluster of circle faces (balloons) in front of wall faces: balloons light up
    one by one (f.i order) as a spherical maze grid zooming in, wall faces fill with grid cells row by row from the bottom at `wallAt`,
    then from `swapAt` each balloon flashes and turns into a flat, saturated, hand-drawn-wobble character (slime, peeking face, rainbow rings,
    rising liquid, eyeball, ring on black, face — by f.i); 4 s later the wall grid cuts out and a lime slime stem drips down the wall seam.
    Uses its own fixed colours, not the palette. Per-balloon override: `params.chars[surfaceId]` = eye|face|peek|ring|swirl|liquid|slime|grid|off
    (the control page builds the table from the effect's `perSurface: {key, label, hint, empty, options, filter}`).
    Circle faces (`shape:'ellipse'`) = balloons, others = wall.

Visual direction: refined, light-based, smooth easing (no bounce, no glitch, no pop-in, no busy random
flicker). Think real projection-mapping shows: crisp white light on matte white boxes, soft falloff,
deliberate rhythm. 8–10 palettes incl. `white` 흰빛, `lime` 형광 연두 (#d8ff4a family like the reel),
`violet` 보라 터널 (#6b2cff/#ff8ae0/#ffe14d), `warm` 노을, `ice` 얼음, `neon` 네온.

`test/effects.mjs`: for every effect × several t × default params × face types, call draw with a recording
mock ctx (Proxy that accepts any method/prop, returns gradient/pattern stubs) and a fake surface — must not
throw; check `mode`, `params` shapes, ids unique, names Korean.

## Editor overlay (`editor.js`, used by output in edit mode and by control preview always)

```js
export class Editor {
  constructor(container, store, { role, onSelect })   // appends an absolutely positioned SVG over container
  setEnabled(bool)
  select(surfaceId, corner = -1)                       // corner -1 = whole face
  get selection()                                      // {surfaceId, corner}
}
```
- Draws each enabled surface outline (selected: accent color, others: 50 % white), label (`name`) at centroid,
  4 corner handles (circle r≈7 px, hit radius 14 px) on the selected surface; small handles on others.
- Drag a handle → move that corner. Drag inside a face (not on a handle) → move the whole face.
  Shift-drag a corner = fine (×0.25). Snap a dragged corner to another surface's corner within 8 px
  (so faces of one box share edges) — hold Alt to disable snapping.
- Updates via `store.update(..., {transient:true})` while dragging, a final non-transient update on pointerup.
- Keyboard (when enabled and focus not in an input): arrows nudge selected corner (or whole face if
  corner -1) by 1 output px (Shift ×10), Tab / Shift+Tab cycles corners, `[` `]` cycle surfaces, Esc deselect.
  1 output px = 1/state.output.w (x) or 1/state.output.h (y), regardless of preview zoom.
- Selection is shared across pages via BroadcastChannel('mapping-sel') so selecting in control highlights on the projector.

## Output page (`output.html`, `output.js`, `output.css`)

- Full-window black container, Renderer role 'output', Editor enabled iff `global.edit`.
- Reports `state.output = {w: round(innerWidth*dpr), h: round(innerHeight*dpr)}` (debounced, only when changed).
- `F` or double-click → toggle fullscreen. On load a small hint (Korean: "더블클릭 또는 F 키: 전체화면") that fades after 4 s.
- Cursor hidden after 2 s idle unless edit mode. Hotkeys: `E` edit toggle, `B` blackout, `T` cycle test pattern.
- Wake lock (`navigator.wakeLock.request('screen')`) when available; re-request on visibilitychange.

## Control page (`index.html`, `control.js`, `control.css`)

Dark, compact, professional operator UI (think MadMapper/Resolume but simple). Korean labels.
- Top bar: title "매핑", **출력 화면 열기** (window.open('/output','mapping-output','popup')) + hint
  "열린 창을 프로젝터 화면으로 옮긴 뒤 더블클릭", **편집 모드** toggle (global.edit), **테스트 패턴** select
  (끔/면 번호/흰색/전체 흰색/격자), **블랙아웃** toggle, **밝기** slider, save status (저장됨/저장 중…/연결 끊김),
  내보내기 (download JSON) / 불러오기 (file input → normalizeState → store.update).
- Left panel "면": list of surfaces grouped by box (box header: "박스 1" with eye toggle, delete box).
  Row: number, name (editable), face select (윗면/왼쪽/오른쪽/정면/평면), box number input, enabled toggle,
  delete. Buttons: **박스 추가** (adds 3 faces top/left/right as an isometric cube near center with a new box
  number, sharing edges), **면 추가** (single quad at center), 복제. Selecting a row selects in the editor.
- Center: stage with preview (aspect = state.output w/h, letterboxed, max size) — Renderer role 'preview' +
  Editor role 'preview'. Under it: transport — ◀ 이전, ▶/⏸ (loop ↔ hold), 다음 ▶, current scene name,
  progress bar (t/dur), fade seconds input.
- Right panel "장면": playlist rows (number, name, effect name, duration input, ▲▼ reorder, delete,
  click = jump & play now; current one highlighted with progress). **장면 추가** opens effect picker
  (cards with name+desc). Below: inspector for the selected scene — name, effect select, duration, palette
  (swatches), auto-generated controls from `effect.params` (range with value, color, select, checkbox,
  media = dropdown of store.media + upload button). For `media` effect: per-surface table
  (surface name → dropdown, "(전체 설정 따름)" default) writing params.bySurface.
  Media library section: upload (multiple, progress), list with delete.
- Hotkeys (not in inputs): Space play/hold, ←/→ prev/next scene, 1–9 jump, B blackout, E edit mode,
  T cycle test pattern, Cmd/Ctrl+Z undo last 50 state changes (local history of non-transient updates), Cmd/Ctrl+Shift+Z redo.
- Responsive down to 1280×720 laptop. No external fonts (system font stack incl. Apple SD Gothic Neo).
