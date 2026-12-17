import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import { checkRequirementSpec, PlayerView } from '@maaars/engine';
import { viewToQueryState } from './viewHelpers';

export interface CardHotzoneRect {
  sourceOptionIndex: number;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/**
 * Calibrated percentage clickable hotzones for every card with visual `chooseOne` options,
 * keyed by `sourceOptionIndex` (matching the card's `chooseOne.options[i]` regardless of
 * whether any options were filtered out by legality checks).
 */
export const CARD_CHOICE_HOTZONES: Readonly<Record<string, CardHotzoneRect[]>> = {
  regolith_eaters: [
    { sourceOptionIndex: 0, leftPct: 8, topPct: 27, widthPct: 78, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 38, topPct: 14, widthPct: 42, heightPct: 13 },
  ],
  ghg_producing_bacteria: [
    { sourceOptionIndex: 0, leftPct: 8, topPct: 27, widthPct: 78, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 38, topPct: 14, widthPct: 42, heightPct: 13 },
  ],
  nitrite_reducing_bacteria: [
    { sourceOptionIndex: 0, leftPct: 8, topPct: 27, widthPct: 78, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 38, topPct: 14, widthPct: 42, heightPct: 13 },
  ],
  extreme_cold_fungus: [
    { sourceOptionIndex: 0, leftPct: 24, topPct: 14, widthPct: 52, heightPct: 12 },
    { sourceOptionIndex: 1, leftPct: 12, topPct: 26, widthPct: 74, heightPct: 12 },
  ],
  artificial_photosynthesis: [
    { sourceOptionIndex: 0, leftPct: 43, topPct: 60, widthPct: 43, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 14, topPct: 60, widthPct: 22, heightPct: 13 },
  ],
  olympus_conference: [
    { sourceOptionIndex: 0, leftPct: 45, topPct: 14, widthPct: 44, heightPct: 15 },
    { sourceOptionIndex: 1, leftPct: 26, topPct: 14, widthPct: 16, heightPct: 13 },
  ],
  viral_enhancers: [
    { sourceOptionIndex: 0, leftPct: 63, topPct: 14, widthPct: 32, heightPct: 14 },
    { sourceOptionIndex: 1, leftPct: 45, topPct: 14, widthPct: 17, heightPct: 13 },
  ],
  imported_hydrogen: [
    { sourceOptionIndex: 0, leftPct: 6, topPct: 56, widthPct: 24, heightPct: 14 },
    { sourceOptionIndex: 1, leftPct: 31, topPct: 56, widthPct: 33, heightPct: 14 },
    { sourceOptionIndex: 2, leftPct: 65, topPct: 56, widthPct: 30, heightPct: 14 },
  ],
  large_convoy: [
    { sourceOptionIndex: 0, leftPct: 52, topPct: 58, widthPct: 19, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 72, topPct: 58, widthPct: 22, heightPct: 13 },
  ],
  local_heat_trapping: [
    { sourceOptionIndex: 0, leftPct: 31, topPct: 63, widthPct: 27, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 60, topPct: 63, widthPct: 34, heightPct: 13 },
  ],
  virus: [
    { sourceOptionIndex: 0, leftPct: 13, topPct: 63, widthPct: 33, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 48, topPct: 63, widthPct: 38, heightPct: 13 },
  ],
  sabotage: [
    { sourceOptionIndex: 0, leftPct: 7, topPct: 61, widthPct: 25, heightPct: 13 },
    { sourceOptionIndex: 1, leftPct: 34, topPct: 61, widthPct: 30, heightPct: 13 },
    { sourceOptionIndex: 2, leftPct: 65, topPct: 61, widthPct: 28, heightPct: 13 },
  ],
  hired_raiders: [
    { sourceOptionIndex: 0, leftPct: 20, topPct: 58, widthPct: 62, heightPct: 10 },
    { sourceOptionIndex: 1, leftPct: 20, topPct: 69, widthPct: 62, heightPct: 11 },
  ],
};

export function getCardChoiceHotzones(cardId: string): CardHotzoneRect[] | null {
  return CARD_CHOICE_HOTZONES[cardId] ?? null;
}

const COSTED_ACTION_ARROW_POS_IDS = new Set([
  'aquifer_pumping',
  'water_import_from_europa',
  'space_mirrors',
  'underground_detonations',
  'industrial_center',
  'restricted_area',
  'martian_rails',
  'ironworks',
  'steelworks',
  'ore_processor',
  'water_splitting_plant',
  'space_elevator',
  'development_center',
  'security_fleet',
  'physics_complex',
  'caretaker_contract',
  'power_infrastructure',
  'search_for_life',
]);

/**
 * Calibrated center coordinates for the printed red action arrow on repeatable-action cards
 * so used PlayerCubes sit directly on the arrow as in tabletop Terraforming Mars.
 */
export function getCardRedArrowPos(card: CardDef): { leftPct: number; topPct: number } {
  if (card.id === 'united_nations_mars_initiative') return { leftPct: 65, topPct: 43.5 };
  if (card.id === 'robinson_industries') return { leftPct: 64, topPct: 55.5 };
  if (card.id === 'electro_catapult') return { leftPct: 58, topPct: 21.5 };
  if (card.id === 'extreme_cold_fungus') return { leftPct: 40, topPct: 21.5 };
  if (
    card.id === 'regolith_eaters' ||
    card.id === 'ghg_producing_bacteria' ||
    card.id === 'nitrite_reducing_bacteria'
  ) {
    return { leftPct: 55, topPct: 21.5 };
  }
  if (COSTED_ACTION_ARROW_POS_IDS.has(card.id) || Boolean(card.action?.cost)) {
    return { leftPct: 51, topPct: 22.5 };
  }
  return { leftPct: 42, topPct: 21.5 };
}

export function isCardMatChoiceAction(cardId: string): boolean {
  return cardId === 'electro_catapult';
}

export function cardActionHasCardChoice(card: CardDef): boolean {
  return Boolean(
    card.action?.effects.length === 1 &&
      card.action.effects[0]?.op === 'chooseOne' &&
      CARD_CHOICE_HOTZONES[card.id],
  );
}

export interface PreCommitActionOption {
  sourceOptionIndex: number;
  label: string;
  available: boolean;
  costResource?: Resource;
}

/**
 * Evaluate each printed `chooseOne` option on an active card before committing `USE_CARD_ACTION`,
 * preserving `sourceOptionIndex` and marking currently unpayable/unusable options unavailable.
 */
export function getPreCommitActionOptions(
  view: PlayerView,
  card: CardDef,
): PreCommitActionOption[] {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const firstEffect = card.action?.effects.length === 1 ? card.action.effects[0] : undefined;
  if (!viewer || !firstEffect || firstEffect.op !== 'chooseOne') return [];

  const queryState = viewToQueryState(view);

  return firstEffect.options.map((opt, sourceOptionIndex) => {
    let available = checkRequirementSpec(queryState, viewer.id, opt.requires, card.id).ok;

    if (available && opt.cost?.removeResourceOnSelf) {
      if ((viewer.cardResources[card.id] ?? 0) < opt.cost.removeResourceOnSelf) {
        available = false;
      }
    }

    let costResource: Resource | undefined;
    if (opt.cost?.stock) {
      for (const [res, amt] of Object.entries(opt.cost.stock)) {
        if (amt === undefined) continue;
        costResource = res as Resource;
        if (viewer.stock[res as Resource] < amt) {
          available = false;
        }
      }
    }

    if (
      available &&
      opt.effects.length === 1 &&
      opt.effects[0].op === 'addCardResource' &&
      opt.effects[0].target === 'chooseOwnCard'
    ) {
      const targetEff = opt.effects[0];
      const hasMatch = viewer.tableau.some(
        (id) => getCardOrThrow(id).resourceType === targetEff.resourceType,
      );
      if (!hasMatch) available = false;
    }

    return {
      sourceOptionIndex,
      label: opt.label,
      available,
      costResource,
    };
  });
}
