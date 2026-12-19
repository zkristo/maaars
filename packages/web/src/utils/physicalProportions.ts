/**
 * Real-world Terraforming Mars tabletop millimeter dimensions used to keep cards,
 * the Player Mat, played card stacks, player ownership cubes, and 10/5/1 resource
 * cubes mutually proportional across every responsive viewport.
 */
export const PHYSICAL_MM = {
  tharsisBoardW: 395,
  playerMatW: 252,
  cardPortraitW: 63.5,
  cardLandscapeW: 88.9,
  playerCube: 8.0,
  resourceGold: 10.0,
  resourceSilver: 8.0,
  resourceCopper: 7.0,
} as const;

export const LANDSCAPE_TO_PORTRAIT_RATIO =
  PHYSICAL_MM.cardPortraitW / PHYSICAL_MM.cardLandscapeW;

/** Production cube size inside the 2062x1500 Player Board Mat pixel space (~8mm on 252mm). */
export const MAT_PROD_CUBE_PX = Math.round(
  (PHYSICAL_MM.playerCube / PHYSICAL_MM.playerMatW) * 2062,
); // 65

export interface PhysicalCubeCqwScale {
  player: number;
  gold: number;
  silver: number;
  copper: number;
  gap: number;
}

/** Cube sizes in `cqw` where `100cqw` equals the Player Mat width (252 mm). */
export const MAT_CUBE_CQW: PhysicalCubeCqwScale = {
  player: 3.17,
  gold: 3.97,
  silver: 3.17,
  copper: 2.78,
  gap: 0.62,
};

/** Played card stack sizes in `cqw` where `100cqw` equals the Player Mat width (252 mm). */
export const CARD_ON_MAT_CQW = {
  portraitW: 25.2,
  portraitH: 35.28,
  portraitPeek: 7.56,
  portraitEffectPeek: 14.8,
  landscapeW: 35.28,
  landscapeH: 25.2,
  landscapePeek: 5.5,
} as const;

/** Cube sizes in `cqw` where `100cqw` equals a portrait project card's width (63.5 mm). */
export const CARD_PORTRAIT_CUBE_CQW: PhysicalCubeCqwScale = {
  player: 12.6,
  gold: 15.75,
  silver: 12.6,
  copper: 11.02,
  gap: 2.2,
};

/** Cube sizes in `cqw` where `100cqw` equals a landscape card's width (88.9 mm). */
export const CARD_LANDSCAPE_CUBE_CQW: PhysicalCubeCqwScale = {
  player: 9.0,
  gold: 11.25,
  silver: 9.0,
  copper: 7.87,
  gap: 1.6,
};
