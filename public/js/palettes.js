// 팔레트 — 효과들이 쓰는 색 묶음 (흰 박스에 쏘았을 때 맑게 보이는 색 위주).
// 첫 번째 팔레트가 기본값. 효과는 colors 를 순서대로 돌려 쓴다(박스마다, 줄무늬마다 …).

export const PALETTES = [
  { id: 'white',   name: '흰빛',      colors: ['#ffffff'] },
  { id: 'lime',    name: '형광 연두', colors: ['#d8ff4a', '#b9f53a', '#efffb0'] },
  { id: 'violet',  name: '보라 터널', colors: ['#6b2cff', '#ff8ae0', '#ffe14d'] },
  { id: 'warm',    name: '노을',      colors: ['#ff5e3a', '#ffa23a', '#ffd57e', '#ff6f91'] },
  { id: 'ice',     name: '얼음',      colors: ['#e9f8ff', '#9fd9ff', '#4f9dff'] },
  { id: 'neon',    name: '네온',      colors: ['#ff2fb3', '#26e7ff', '#8f5bff'] },
  { id: 'ocean',   name: '깊은 바다', colors: ['#2f6bff', '#22c7d6', '#a8f0ff'] },
  { id: 'amber',   name: '호박빛',    colors: ['#ffb238', '#ffd89a', '#fff3dc'] },
  { id: 'blossom', name: '벚꽃',      colors: ['#ff9ec7', '#ffd6e7', '#ffffff'] },
  { id: 'silver',  name: '은빛',      colors: ['#ffffff', '#b9c0cc', '#7d8696'] },
];

export const PALETTE_MAP = Object.fromEntries(PALETTES.map((p) => [p.id, p]));

// 없는 id 면 첫 번째(흰빛)
export function getPalette(id) {
  return PALETTE_MAP[id] || PALETTES[0];
}
