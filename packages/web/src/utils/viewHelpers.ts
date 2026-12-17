import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  buildDefaultPayment,
  checkRequirementSpec,
  GameState,
  getPaymentCapabilities,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import type { PlayedCardGroupId } from '../store/useTabletopUiStore';

export function viewToQueryState(view: PlayerView): GameState {
  return {
    id: view.id,
    seed: view.seed,
    rngState: 1,
    options: view.options,
    phase: view.phase,
    generation: view.generation,
    soloMaxGenerations: view.soloMaxGenerations,
    soloWon: view.soloWon,
    firstPlayerIndex: view.firstPlayerIndex,
    activePlayerIndex: view.activePlayerIndex,
    actionsTakenThisTurn: view.actionsTakenThisTurn,
    globals: view.globals,
    spaces: view.spaces,
    milestones: view.milestones,
    awards: view.awards,
    deck: [],
    discardPile: [],
    preludeDeck: [],
    players: view.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      tr: p.tr,
      trRaisedThisGeneration: p.trRaisedThisGeneration,
      corporationId: p.corporationId,
      pendingFirstAction: p.pendingFirstAction,
      hand: p.id === view.viewerId ? view.viewerPrivate?.hand ?? [] : [],
      preludeHand: p.id === view.viewerId ? view.viewerPrivate?.preludeHand ?? [] : [],
      tableau: p.tableau,
      playedEvents: p.id === view.viewerId ? view.viewerPrivate?.playedEvents ?? [] : [],
      cardResources: p.cardResources,
      stock: p.stock,
      production: p.production,
      usedActionCardIds: p.usedActionCardIds,
      passedThisGen: p.passedThisGen,
      transientModifiers:
        p.id === view.viewerId ? view.viewerPrivate?.transientModifiers ?? [] : [],
      setupOffer: null,
      setupSubmitted: null,
      draftHand: [],
      draftPickedThisRound: p.draftPickedThisRound,
      researchOffer: [],
      researchSubmitted: p.researchSubmitted,
    })),
    effectStack: [],
    reactionQueue: [],
    pendingPrompt: view.pendingPrompt,
    promptSeq: 1,
    draftRound: view.draftRound,
    draftBuffer: {},
    finalGreeneryPlayerIndex: view.finalGreeneryPlayerIndex,
    log: view.log,
    logSeq: view.log.length + 1,
    finalScores: view.finalScores,
  };
}

/**
 * Returns true if the card or corporation provides a repeatable 1/Generation action.
 */
export function cardHasRepeatableAction(card: CardDef): boolean {
  return Boolean(
    card.action ||
      card.bespoke === 'unmi' ||
      card.bespoke === 'robinson_industries' ||
      card.bespoke === 'search_for_life' ||
      card.bespoke === 'power_infrastructure',
  );
}

/**
 * Check whether the current viewer can legally activate a card's 1/Gen action right now.
 */
export function canActivateCardAction(
  view: PlayerView,
  card: CardDef,
  canAct: boolean,
): boolean {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (!viewer || !canAct || view.pendingPrompt || view.phase !== 'ACTION_PHASE') {
    return false;
  }
  if (!cardHasRepeatableAction(card) || viewer.usedActionCardIds.includes(card.id)) {
    return false;
  }
  const ownsCard =
    viewer.corporationId === card.id || viewer.tableau.includes(card.id);
  if (!ownsCard) return false;

  const queryState = viewToQueryState(view);

  if (card.bespoke === 'unmi') {
    return viewer.trRaisedThisGeneration && viewer.stock.megacredits >= 3;
  }
  if (card.bespoke === 'robinson_industries') {
    return viewer.stock.megacredits >= 4;
  }
  if (card.bespoke === 'power_infrastructure') {
    return viewer.stock.energy >= 1;
  }
  if (card.bespoke === 'search_for_life') {
    return (
      checkRequirementSpec(queryState, viewer.id, card.requirements, card.id).ok &&
      viewer.stock.megacredits >= 1
    );
  }
  if (!card.action) return false;

  const reqOk = checkRequirementSpec(
    queryState,
    viewer.id,
    card.action.requires,
    card.id,
  ).ok;
  const selfResOk =
    !card.action.cost?.removeResourceOnSelf ||
    (viewer.cardResources[card.id] ?? 0) >= card.action.cost.removeResourceOnSelf;
  const stockCost = card.action.cost?.stock ?? {};
  const mcNeed = stockCost.megacredits ?? 0;
  const otherResOk = Object.entries(stockCost).every(
    ([k, v]) =>
      k === 'megacredits' ||
      v === undefined ||
      viewer.stock[k as keyof typeof viewer.stock] >= v,
  );
  const mcOk =
    mcNeed === 0 ||
    getPaymentCapabilities(queryState, viewer.id, {
      cost: mcNeed,
      allowSteel: card.action.cost?.canUseSteel,
      allowTitanium: card.action.cost?.canUseTitanium,
    }).maxSpendable >= mcNeed;

  return reqOk && selfResOk && otherResOk && mcOk;
}

/**
 * Build the USE_CARD_ACTION PlayerCommand with default payment if needed.
 */
export function buildCardActionCommand(
  view: PlayerView,
  card: CardDef,
): PlayerCommand | null {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (!viewer) return null;
  const queryState = viewToQueryState(view);
  const mcNeed = card.action?.cost?.stock?.megacredits ?? 0;

  return {
    type: 'USE_CARD_ACTION',
    playerId: viewer.id,
    cardId: card.id,
    payment:
      mcNeed > 0
        ? buildDefaultPayment(queryState, viewer.id, {
            cost: mcNeed,
            allowSteel: card.action?.cost?.canUseSteel,
            allowTitanium: card.action?.cost?.canUseTitanium,
          })
        : undefined,
  };
}

export interface PlayedCardGroup {
  id: PlayedCardGroupId;
  label: string;
  landscape: boolean;
  cards: CardDef[];
  faceDownCount?: number;
}

/**
 * Group a player's played cards into cohesive tactile tabletop categories, omitting empty ones.
 */
export function getPlayedCardGroups(
  view: PlayerView,
  player: PlayerView['players'][number],
  isViewingSelf: boolean,
): PlayedCardGroup[] {
  const corpCard = player.corporationId ? getCardOrThrow(player.corporationId) : null;
  const tableauCards = player.tableau.map(getCardOrThrow);
  const preludeCards = tableauCards.filter((c) => c.type === 'prelude');
  const projectCards = tableauCards.filter((c) => c.type !== 'prelude');
  const eventIds = isViewingSelf ? view.viewerPrivate?.playedEvents ?? [] : [];
  const eventCards = eventIds.map(getCardOrThrow);
  const eventsCount = isViewingSelf ? eventCards.length : player.playedEventsCount;

  const corpAndPreludes: CardDef[] = [
    ...preludeCards,
    ...(corpCard ? [corpCard] : []),
  ];

  const tapCards: CardDef[] = [];
  const triggerCards: CardDef[] = [];
  const continuousCards: CardDef[] = [];
  const automatedCards: CardDef[] = [];

  for (const card of projectCards) {
    if (cardHasRepeatableAction(card)) {
      tapCards.push(card);
    } else if ((card.observers?.length ?? 0) > 0) {
      triggerCards.push(card);
    } else if ((card.modifiers?.length ?? 0) > 0 || card.type === 'active') {
      continuousCards.push(card);
    } else {
      automatedCards.push(card);
    }
  }

  const allGroups: PlayedCardGroup[] = [
    { id: 'corp', label: 'Corp & Preludes', landscape: true, cards: corpAndPreludes },
    { id: 'tap', label: 'Tap Actions', landscape: false, cards: tapCards },
    { id: 'trigger', label: 'Triggers', landscape: false, cards: triggerCards },
    { id: 'continuous', label: 'Continuous', landscape: false, cards: continuousCards },
    { id: 'automated', label: 'Automated', landscape: false, cards: automatedCards },
    {
      id: 'events',
      label: 'Events',
      landscape: false,
      cards: eventCards,
      faceDownCount: eventsCount,
    },
  ];

  return allGroups.filter((g) => g.cards.length > 0 || (g.faceDownCount ?? 0) > 0);
}

export interface CardActionCostInfo {
  mcCost: number;
  isBespokeMc: boolean;
  allowSteel: boolean;
  allowTitanium: boolean;
  nonMcCostSummary: string | null;
}

/**
 * Inspect repeatable 1/Generation action payment and resource costs for a card or corporation.
 */
export function getCardActionCostInfo(card: CardDef): CardActionCostInfo {
  if (card.bespoke === 'search_for_life') {
    return {
      mcCost: 1,
      isBespokeMc: true,
      allowSteel: false,
      allowTitanium: false,
      nonMcCostSummary: null,
    };
  }
  if (card.bespoke === 'unmi') {
    return {
      mcCost: 3,
      isBespokeMc: true,
      allowSteel: false,
      allowTitanium: false,
      nonMcCostSummary: null,
    };
  }
  if (card.bespoke === 'robinson_industries') {
    return {
      mcCost: 4,
      isBespokeMc: true,
      allowSteel: false,
      allowTitanium: false,
      nonMcCostSummary: null,
    };
  }
  if (card.bespoke === 'power_infrastructure') {
    return {
      mcCost: 0,
      isBespokeMc: false,
      allowSteel: false,
      allowTitanium: false,
      nonMcCostSummary: 'Convert Energy into M€',
    };
  }

  const cost = card.action?.cost;
  const stockCost = cost?.stock ?? {};
  const mcCost = stockCost.megacredits ?? 0;
  const parts: string[] = [];

  for (const [res, amt] of Object.entries(stockCost)) {
    if (res === 'megacredits' || !amt) continue;
    const label = res.charAt(0).toUpperCase() + res.slice(1);
    parts.push(`${amt} ${label}`);
  }
  if (cost?.removeResourceOnSelf) {
    const resLabel = card.resourceType ?? 'resource';
    parts.push(
      `remove ${cost.removeResourceOnSelf} ${resLabel}${cost.removeResourceOnSelf > 1 ? 's' : ''}`,
    );
  }

  return {
    mcCost,
    isBespokeMc: false,
    allowSteel: Boolean(cost?.canUseSteel),
    allowTitanium: Boolean(cost?.canUseTitanium),
    nonMcCostSummary: parts.length > 0 ? parts.join(' + ') : null,
  };
}
