import { decorParams, type DecorKind } from '@shared/decor';
import { bench } from './bench';
import { fence } from './fence';
import { flowerBed } from './flowerBed';
import { glade } from './glade';
import { grovePillar } from './grovePillar';
import { lantern } from './lantern';
import { steppingStone } from './steppingStone';
import { stoneRing } from './stoneRing';
import { tree } from './tree';
import { pathSegment } from './pathSegment';
import { cobbleCircle } from './cobbleCircle';
import { woodDeck } from './woodDeck';
import { awningCounter } from './awningCounter';
import { bistroTable } from './bistroTable';
import { tintRect } from './tintRect';
import { gardenBench } from './gardenBench';
import { petalCluster } from './petalCluster';
import { cedarPlanter } from './cedarPlanter';
import { campfire } from './campfire';
import { logSeat } from './logSeat';
import { arcadeCarpet } from './arcadeCarpet';
import { arcadeCabinet } from './arcadeCabinet';
import { fountain } from './fountain';
import { sakuraTree } from './sakuraTree';
import { reflectionPool } from './reflectionPool';
import { djConsole } from './djConsole';
import { skylineSofa } from './skylineSofa';
import { neonBar } from './neonBar';
import { telescope } from './telescope';
import { readingRug } from './readingRug';
import { fireplace } from './fireplace';
import { bookshelf } from './bookshelf';
import { studyDesk } from './studyDesk';
import { teaCounter } from './teaCounter';
import { museumCase } from './museumCase';
import { lighthouse } from './lighthouse';
import { crates } from './crates';
import { tideBell } from './tideBell';
import { mooring } from './mooring';
import { marketStall } from './marketStall';
import { vendMat } from './vendMat';
import { noticeBoard } from './noticeBoard';
import { lanternTree } from './lanternTree';
import { curvePath } from './curvePath';
import { wildflowerScatter } from './wildflowerScatter';
import { picnicBlanket } from './picnicBlanket';
import { pond } from './pond';
import { boulder } from './boulder';
import { wildflowerPatch } from './wildflowerPatch';
import { willow } from './willow';
import { cryptPillar } from './cryptPillar';
import { runeWell } from './runeWell';
import { rubbleBlock } from './rubbleBlock';
import { cryptRuinedWall } from './cryptRuinedWall';
import { cryptGatepostArch } from './cryptGatepostArch';
import { cryptOssuaryWall } from './cryptOssuaryWall';
import { cryptSunkenAltar } from './cryptSunkenAltar';
import { cryptWallSconce } from './cryptWallSconce';
import { cryptUrnCluster } from './cryptUrnCluster';
import { cryptWallPost } from './cryptWallPost';
import { cryptIronGrate } from './cryptIronGrate';
import { cryptSarcophagus } from './cryptSarcophagus';
import { cryptBrazier } from './cryptBrazier';
import { cryptRubblePile } from './cryptRubblePile';
import { wispCircle } from './wispCircle';
import { obelisk } from './obelisk';
import { obsidianSlab } from './obsidianSlab';
import { clubSideTable } from './clubSideTable';
import { armchair } from './armchair';
import { pouf } from './pouf';
import { clubJukebox } from './clubJukebox';
import type { DecorDraw } from './types';

/** Decor registry (#253): one line per kind. The data half (params, collider) is in shared/decor.ts. */
export const DECOR_DRAW: { [K in DecorKind]: DecorDraw<K> } = {
  lantern,
  tree,
  bench,
  'flower-bed': flowerBed,
  fence,
  glade,
  'stone-ring': stoneRing,
  'stepping-stone': steppingStone,
  'grove-pillar': grovePillar,
  'path-segment': pathSegment,
  'cobble-circle': cobbleCircle,
  'wood-deck': woodDeck,
  'awning-counter': awningCounter,
  'bistro-table': bistroTable,
  'tint-rect': tintRect,
  'garden-bench': gardenBench,
  'petal-cluster': petalCluster,
  'cedar-planter': cedarPlanter,
  campfire,
  'log-seat': logSeat,
  'arcade-carpet': arcadeCarpet,
  'arcade-cabinet': arcadeCabinet,
  fountain,
  'sakura-tree': sakuraTree,
  'reflection-pool': reflectionPool,
  'dj-console': djConsole,
  'skyline-sofa': skylineSofa,
  'neon-bar': neonBar,
  telescope,
  'reading-rug': readingRug,
  fireplace,
  bookshelf,
  'study-desk': studyDesk,
  'tea-counter': teaCounter,
  'museum-case': museumCase,  lighthouse,
  crates,
  'tide-bell': tideBell,
  mooring,
  'market-stall': marketStall,
  'vend-mat': vendMat,
  'notice-board': noticeBoard,
  'lantern-tree': lanternTree,
  'curve-path': curvePath,
  'picnic-blanket': picnicBlanket,
  pond,
  boulder,
  'wildflower-scatter': wildflowerScatter,
  'wildflower-patch': wildflowerPatch,
  willow,
  'crypt-pillar': cryptPillar,
  'rune-well': runeWell,
  'rubble-block': rubbleBlock,
  'crypt-ruined-wall': cryptRuinedWall,
  'crypt-gatepost-arch': cryptGatepostArch,
  'crypt-ossuary-wall': cryptOssuaryWall,
  'crypt-sunken-altar': cryptSunkenAltar,
  'crypt-wall-sconce': cryptWallSconce,
  'crypt-urn-cluster': cryptUrnCluster,
  'crypt-wall-post': cryptWallPost,
  'crypt-iron-grate': cryptIronGrate,
  'crypt-sarcophagus': cryptSarcophagus,
  'crypt-brazier': cryptBrazier,
  'crypt-rubble-pile': cryptRubblePile,
  'wisp-circle': wispCircle,
  obelisk,
  'obsidian-slab': obsidianSlab,
  'club-side-table': clubSideTable,
  armchair,
  pouf,
  'club-jukebox': clubJukebox,
};

const drawOf = (kind: DecorKind) => DECOR_DRAW[kind] as unknown as DecorDraw;

/** Static pass (cached layer) or the per-frame pass; no allocation. */
export function drawDecor(ctx: CanvasRenderingContext2D, decor: readonly { kind: DecorKind; x: number; y: number; params: unknown }[] | undefined, animated: boolean, time: number): void {
  if (!decor) return;
  for (let i = 0; i < decor.length; i++) {
    const d = decor[i]!;
    const k = drawOf(d.kind);
    if (!animated) k.draw(ctx, d.x, d.y, d.params as never);
    else k.animate?.(ctx, d.x, d.y, d.params as never, time);
  }
}

export function decorBounds(kind: DecorKind, params: unknown) {
  return drawOf(kind).bounds(decorParams(kind, params) as never);
}

export type { DecorBox, DecorDraw } from './types';
