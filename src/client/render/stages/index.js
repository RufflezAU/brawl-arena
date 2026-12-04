// Stage factory: buildStage(stageData, ctx) -> { group, update(dt, time), dispose() }.
// Walkable meshes are generated from stageData.platforms in every arena, so visible lips and
// collision edges are the same numbers.

import { buildPlains } from './arenas/plains.js';
import { buildTowers } from './arenas/towers.js';
import { buildIsles } from './arenas/isles.js';
import { buildCitadel } from './arenas/citadel.js';
import { buildNeon } from './arenas/neon.js';
import { buildCrystal } from './arenas/crystal.js';
import { buildForge } from './arenas/forge.js';

const BUILDERS = {
  plains: buildPlains,
  towers: buildTowers,
  isles: buildIsles,
  citadel: buildCitadel,
  neon: buildNeon,
  crystal: buildCrystal,
  forge: buildForge,
};

export function buildStage(stageData, ctx) {
  const build = BUILDERS[stageData && stageData.id];
  if (!build) throw new Error('no stage builder for id: ' + (stageData && stageData.id));
  return build(stageData, ctx);
}

export const STAGE_BUILDER_IDS = Object.keys(BUILDERS);
