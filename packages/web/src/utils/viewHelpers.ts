import { CardDef } from '@maaars/cards';
import {
  buildDefaultPayment,
  checkRequirementSpec,
  GameState,
  getPaymentCapabilities,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';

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
