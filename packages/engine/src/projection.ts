import {
  FinalScoreBreakdown,
  GameLogEntry,
  GameOptions,
  GamePhase,
  GameState,
  HexState,
  PendingPrompt,
  PlayerColor,
  ResourceBundle,
  SetupOffer,
} from './state';

export interface PublicPlayerSummary {
  id: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  tr: number;
  trRaisedThisGeneration: boolean;
  corporationId: string | null;
  pendingFirstAction: boolean;
  handCount: number;
  preludeCount: number;
  tableau: string[];
  playedEvents: string[];
  playedEventsCount: number;
  cardResources: Record<string, number>;
  stock: ResourceBundle;
  production: ResourceBundle;
  usedActionCardIds: string[];
  passedThisGen: boolean;
  setupSubmitted: boolean;
  draftPickedThisRound: boolean;
  researchSubmitted: boolean;
}

export interface PlayerView {
  id: string;
  seed: string;
  options: GameOptions;
  phase: GamePhase;
  generation: number;
  soloMaxGenerations: number;
  soloWon: boolean | null;
  firstPlayerIndex: number;
  activePlayerIndex: number;
  actionsTakenThisTurn: number;
  globals: {
    temperature: number;
    oxygen: number;
    oceansPlaced: number;
  };
  spaces: HexState[];
  milestones: Array<{ id: string; claimedBy: string | null }>;
  awards: Array<{ id: string; fundedBy: string | null }>;
  deckCount: number;
  discardCount: number;
  viewerId: string | null;
  viewerPrivate: {
    hand: string[];
    preludeHand: string[];
    playedEvents: string[];
    setupOffer: SetupOffer | null;
    draftHand: string[];
    researchOffer: string[];
    transientModifiers: GameState['players'][number]['transientModifiers'];
  } | null;
  players: PublicPlayerSummary[];
  pendingPrompt: PendingPrompt | null;
  draftRound: number;
  finalGreeneryPlayerIndex: number;
  log: GameLogEntry[];
  finalScores: FinalScoreBreakdown[] | null;
}

const PRIVATE_CARD_PROMPT_MODES = new Set([
  'lookAndKeep',
  'discardAndDraw',
  'discardForMc',
  'eccentricSponsor',
  'ecologyExperts',
  'playPrelude',
]);

function projectPendingPrompt(
  prompt: PendingPrompt | null,
  viewerPlayerId: string | null,
): PendingPrompt | null {
  if (!prompt) return null;
  const cloned = structuredClone(prompt);
  if (
    cloned.kind === 'selectCard' &&
    PRIVATE_CARD_PROMPT_MODES.has(cloned.mode) &&
    viewerPlayerId !== cloned.playerId
  ) {
    cloned.candidateCardIds = [];
  }
  return cloned;
}

export function projectForPlayer(
  state: GameState,
  viewerPlayerId: string | null,
): PlayerView {
  const viewer = viewerPlayerId
    ? state.players.find((p) => p.id === viewerPlayerId) ?? null
    : null;

  return {
    id: state.id,
    seed: state.seed,
    options: state.options,
    phase: state.phase,
    generation: state.generation,
    soloMaxGenerations: state.soloMaxGenerations,
    soloWon: state.soloWon,
    firstPlayerIndex: state.firstPlayerIndex,
    activePlayerIndex: state.activePlayerIndex,
    actionsTakenThisTurn: state.actionsTakenThisTurn,
    globals: { ...state.globals },
    spaces: state.spaces.map((s) => ({
      ...s,
      bonuses: [...s.bonuses],
      tile: s.tile ? { ...s.tile } : null,
    })),
    milestones: state.milestones.map((m) => ({ ...m })),
    awards: state.awards.map((a) => ({ ...a })),
    deckCount: state.deck.length,
    discardCount: state.discardPile.length,
    viewerId: viewer?.id ?? null,
    viewerPrivate: viewer
      ? {
          hand: [...viewer.hand],
          preludeHand: [...viewer.preludeHand],
          playedEvents: [...viewer.playedEvents],
          setupOffer: viewer.setupOffer
            ? {
                corporationIds: [...viewer.setupOffer.corporationIds],
                projectIds: [...viewer.setupOffer.projectIds],
                preludeIds: [...viewer.setupOffer.preludeIds],
              }
            : null,
          draftHand: [...viewer.draftHand],
          researchOffer: [...viewer.researchOffer],
          transientModifiers: [...viewer.transientModifiers],
        }
      : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      tr: p.tr,
      trRaisedThisGeneration: p.trRaisedThisGeneration,
      corporationId: p.corporationId,
      pendingFirstAction: p.pendingFirstAction,
      handCount: p.hand.length,
      preludeCount: p.preludeHand.length,
      tableau: [...p.tableau],
      playedEvents: [...p.playedEvents],
      playedEventsCount: p.playedEvents.length,
      cardResources: { ...p.cardResources },
      stock: { ...p.stock },
      production: { ...p.production },
      usedActionCardIds: [...p.usedActionCardIds],
      passedThisGen: p.passedThisGen,
      setupSubmitted: p.setupSubmitted !== null,
      draftPickedThisRound: p.draftPickedThisRound,
      researchSubmitted: p.researchSubmitted,
    })),
    pendingPrompt: projectPendingPrompt(state.pendingPrompt, viewer?.id ?? null),
    draftRound: state.draftRound,
    finalGreeneryPlayerIndex: state.finalGreeneryPlayerIndex,
    log: [...state.log],
    finalScores: state.finalScores ? [...state.finalScores] : null,
  };
}
