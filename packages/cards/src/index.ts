import baseProjectsJson from '../data/base.projects.json';
import corperaProjectsJson from '../data/corpera.projects.json';
import preludeProjectsJson from '../data/prelude.projects.json';
import preludePreludesJson from '../data/prelude.preludes.json';
import corporationsJson from '../data/corporations.json';
import standardProjectsJson from '../data/standard-projects.json';
import boardsJson from '../data/boards.json';
import type { BoardDef, CardDef, StandardProjectDef } from './schema';

export * from './schema';

export const BASE_PROJECTS: readonly CardDef[] = baseProjectsJson as CardDef[];
export const CORPERA_PROJECTS: readonly CardDef[] = corperaProjectsJson as CardDef[];
export const PRELUDE_PROJECTS: readonly CardDef[] = preludeProjectsJson as CardDef[];
export const PRELUDE_CARDS: readonly CardDef[] = preludePreludesJson as CardDef[];
export const CORPORATION_CARDS: readonly CardDef[] = corporationsJson as CardDef[];

export const PROJECT_CARDS: readonly CardDef[] = [
  ...BASE_PROJECTS,
  ...CORPERA_PROJECTS,
  ...PRELUDE_PROJECTS,
];

export const ALL_CARDS: readonly CardDef[] = [
  ...PROJECT_CARDS,
  ...PRELUDE_CARDS,
  ...CORPORATION_CARDS,
];

export const CARDS_BY_ID: Readonly<Record<string, CardDef>> = Object.fromEntries(
  ALL_CARDS.map((card) => [card.id, card]),
);

export const STANDARD_PROJECTS: readonly StandardProjectDef[] =
  standardProjectsJson as StandardProjectDef[];

export const STANDARD_PROJECTS_BY_ID: Readonly<Record<string, StandardProjectDef>> =
  Object.fromEntries(STANDARD_PROJECTS.map((sp) => [sp.id, sp]));

export const THARSIS_BOARD: BoardDef = boardsJson as BoardDef;

export function getCardOrThrow(cardId: string): CardDef {
  const card = CARDS_BY_ID[cardId];
  if (!card) {
    throw new Error(`Unknown card id: ${cardId}`);
  }
  return card;
}
