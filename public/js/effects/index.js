// 효과 목록 (메뉴 순서). 각 효과의 계약은 SPEC.md "Effects" 절 참고.
import solid from './solid.js';
import grid from './grid.js';
import sequence from './sequence.js';
import outline from './outline.js';
import light from './light.js';
import stripes from './stripes.js';
import tunnel from './tunnel.js';
import sweep from './sweep.js';
import fill from './fill.js';
import wave from './wave.js';
import circuit from './circuit.js';
import rain from './rain.js';
import glitch from './glitch.js';
import hollow from './hollow.js';
import lissajous from './lissajous.js';
import warp from './warp.js';
import eq from './eq.js';
import relay from './relay.js';
import handoff from './handoff.js';
import eyes from './eyes.js';
import balloon from './balloon.js';
import deepsea from './deepsea.js';
import catwitch from './catwitch.js';
import media from './media.js';
import { readParams } from './_shared.js';

export const EFFECTS = [solid, grid, sequence, outline, light, stripes, tunnel, sweep, fill, wave,
  circuit, rain, glitch, hollow, lissajous, warp, eq,
  relay, handoff, eyes, balloon, deepsea, catwitch, media];

export const EFFECT_MAP = Object.fromEntries(EFFECTS.map((e) => [e.id, e]));

// 기본값 + 장면 값. 범위 밖 숫자는 자르고, 모르는 선택지·깨진 값은 기본값으로.
// 선언되지 않은 키(예: media 의 bySurface)는 그대로 둔다.
export function withDefaults(effect, params) {
  if (!effect || !Array.isArray(effect.params)) return { ...(params && typeof params === 'object' ? params : {}) };
  return readParams(effect.params, params);
}

// 없는 id 면 null (호출 쪽에서 검정 처리)
export function getEffect(id) {
  return EFFECT_MAP[id] || null;
}
