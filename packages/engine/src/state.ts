import {
  ALL_CARDS,
  CardResource,
  CORPORATION_CARDS,
  Effect,
  ModifierSpec,
  PRELUDE_CARDS,
  PROJECT_CARDS,
  Resource,
  ResourceMap,
  THARSIS_BOARD,
} from '@maaars/cards';
import { hashSeed, shuffleWithRng } from './rng';

export type PlayerColor = 'blue' | 'red' | 'green' | 'yellow' | 'purple';

export const PLAYER_COLORS: readonly PlayerColor[] = [
  'yellow',
  'red',
  'blue',
  'green',
  'purple',
];

export interface ResourceBundle {
  megacredits: number;
  steel: number;
  titanium: number;
  plants: number;
  energy: number;
  heat: number;
}

export function emptyResourceBundle(): ResourceBundle {
  return {
    megacredits: 0,
    steel: 0,
    titanium: 0,
    plants: 0,
    energy: 0,
    heat: 0,
  };
}

export interface HexTileState {
  kind: string;
  ownerId: string;
}

export interface HexState {
  id: string;
  row: number;
  col: number;
  q: number;
  r: number;
  spaceType: 'land' | 'ocean' | 'colony';
  volcanic: boolean;
  noctis: boolean;
  bonuses: Array<'steel' | 'titanium' | 'plants' | 'draw'>;
  label?: string;
  tile: HexTileState | null;
  claimedBy: string | null;
}

export interface GameOptions {
  corporateEra: boolean;
  prelude: boolean;
  draftVariant: boolean;
  soloMode: boolean;
}

export interface SetupOffer {
  corporationIds: string[];
  projectIds: string[];
  preludeIds: string[];
}

export interface SetupSubmission {
  corporationId: string;
  preludeIds: string[];
  keepCardIds: string[];
}

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  tr: number;
  trRaisedThisGeneration: boolean;
  corporationId: string | null;
  pendingFirstAction: boolean;
  hand: string[];
  preludeHand: string[];
  tableau: string[];
  playedEvents: string[];
  cardResources: Record<string, number>;
  stock: ResourceBundle;
  production: ResourceBundle;
  usedActionCardIds: string[];
  passedThisGen: boolean;
  transientModifiers: ModifierSpec[];
  setupOffer: SetupOffer | null;
  setupSubmitted: SetupSubmission | null;
  draftHand: string[];
  draftPickedThisRound: boolean;
  researchOffer: string[];
  researchSubmitted: boolean;
}

export interface QueuedStep {
  playerId: string;
  sourceCardId?: string;
  eventCardId?: string;
  effect?: Effect;
  bespokeStep?:
    | 'robotic_workforce'
    | 'flooding_after_ocean'
    | 'land_claim'
    | 'insulation'
    | 'power_infrastructure'
    | 'robinson_industries'
    | 'eccentric_sponsor'
    | 'ecology_experts';
  placedSpaceId?: string;
}

export interface QueuedReaction {
  sourceCardId: string;
  ownerId: string;
  eventCardId?: string;
  effects: Effect[];
}

export type PendingPrompt =
  | {
      kind: 'selectSpace';
      id: string;
      playerId: string;
      title: string;
      sourceCardId?: string;
      tileKind: string;
      validSpaceIds: string[];
      raiseOxygenIfGreenery?: boolean;
      grantHexBonusProduction?: boolean;
      afterPlacedBespoke?: 'flooding_after_ocean' | 'land_claim';
    }
  | {
      kind: 'chooseOption';
      id: string;
      playerId: string;
      title: string;
      sourceCardId?: string;
      eventCardId?: string;
      options: Array<{
        label: string;
        effects: Effect[];
        cost?: {
          stock?: ResourceMap;
          removeResourceOnSelf?: number;
          canUseSteel?: boolean;
          canUseTitanium?: boolean;
        };
        robinsonResource?: Resource;
        sourceOptionIndex?: number;
      }>;
    }
  | {
      kind: 'selectOpponent';
      id: string;
      playerId: string;
      title: string;
      sourceCardId?: string;
      resource: Resource;
      maxAmount: number;
      mode: 'stock' | 'production';
      steal?: boolean;
      optional: boolean;
      candidates: Array<{ playerId: string; name: string; currentAmount: number }>;
    }
  | {
      kind: 'selectCard';
      id: string;
      playerId: string;
      title: string;
      sourceCardId?: string;
      mode:
        | 'addResource'
        | 'removeAnyCardResource'
        | 'lookAndKeep'
        | 'discardAndDraw'
        | 'discardForMc'
        | 'roboticWorkforce'
        | 'eccentricSponsor'
        | 'ecologyExperts'
        | 'playPrelude';
      candidateCardIds: string[];
      minSelect: number;
      maxSelect: number;
      buyCost?: number;
      resourceType?: CardResource;
      amount?: number;
    }
  | {
      kind: 'selectAmount';
      id: string;
      playerId: string;
      title: string;
      sourceCardId?: string;
      mode: 'insulation' | 'power_infrastructure';
      min: number;
      max: number;
    }
  | {
      kind: 'fundFreeAward';
      id: string;
      playerId: string;
      title: string;
      availableAwardIds: string[];
    };

export type GamePhase =
  | 'SETUP_CHOICE'
  | 'PRELUDE_PHASE'
  | 'ACTION_PHASE'
  | 'RESEARCH_PHASE'
  | 'FINAL_GREENERY_PHASE'
  | 'GAME_OVER';

export interface GameLogEntry {
  id: number;
  generation: number;
  playerId?: string;
  message: string;
}

export interface FinalScoreBreakdown {
  playerId: string;
  name: string;
  color: PlayerColor;
  tr: number;
  milestones: number;
  awards: number;
  greeneries: number;
  cities: number;
  cards: number;
  total: number;
  megacredits: number;
  rank: number;
}

export interface GameState {
  id: string;
  seed: string;
  rngState: number;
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
  deck: string[];
  discardPile: string[];
  preludeDeck: string[];
  players: PlayerState[];
  effectStack: QueuedStep[];
  reactionQueue: QueuedReaction[];
  pendingPrompt: PendingPrompt | null;
  promptSeq: number;
  draftRound: number;
  draftBuffer: Record<string, string[]>;
  finalGreeneryPlayerIndex: number;
  log: GameLogEntry[];
  logSeq: number;
  finalScores: FinalScoreBreakdown[] | null;
}

export interface PaymentSpec {
  megacredits: number;
  steel: number;
  titanium: number;
  heat: number;
  microbes: number;
}

export function zeroPayment(mc = 0): PaymentSpec {
  return { megacredits: mc, steel: 0, titanium: 0, heat: 0, microbes: 0 };
}

export type PlayerCommand =
  | {
      type: 'SUBMIT_SETUP';
      playerId: string;
      corporationId: string;
      preludeIds: string[];
      keepCardIds: string[];
    }
  | { type: 'PLAY_PRELUDE'; playerId: string; cardId: string }
  | { type: 'PLAY_CARD'; playerId: string; cardId: string; payment?: PaymentSpec }
  | {
      type: 'USE_CARD_ACTION';
      playerId: string;
      cardId: string;
      payment?: PaymentSpec;
      optionIndex?: number;
    }
  | { type: 'STANDARD_PROJECT'; playerId: string; projectId: string; payment?: PaymentSpec }
  | { type: 'CONVERT_PLANTS'; playerId: string }
  | { type: 'CONVERT_HEAT'; playerId: string }
  | { type: 'CLAIM_MILESTONE'; playerId: string; milestoneId: string; payment?: PaymentSpec }
  | { type: 'FUND_AWARD'; playerId: string; awardId: string; payment?: PaymentSpec }
  | {
      type: 'RESPOND_PROMPT';
      playerId: string;
      promptId: string;
      spaceId?: string;
      optionIndex?: number;
      targetPlayerId?: string;
      cardIds?: string[];
      amount?: number;
      awardId?: string;
    }
  | { type: 'SUBMIT_DRAFT'; playerId: string; cardId: string }
  | { type: 'SUBMIT_RESEARCH_BUY'; playerId: string; cardIds: string[] }
  | { type: 'END_TURN'; playerId: string }
  | { type: 'PASS_GENERATION'; playerId: string }
  | { type: 'FINAL_GREENERY_ACTION'; playerId: string; convert: boolean };

export type GameEvent =
  | { type: 'log'; message: string }
  | { type: 'cardPlayed'; playerId: string; cardId: string }
  | { type: 'tilePlaced'; playerId: string; spaceId: string; tileKind: string }
  | { type: 'globalChanged'; param: 'temperature' | 'oxygen' | 'oceans'; value: number }
  | { type: 'phaseChanged'; phase: GamePhase; generation: number };

export interface CreateGamePlayerConfig {
  id?: string;
  name: string;
  color?: PlayerColor;
  isBot?: boolean;
}

export interface CreateGameConfig {
  id?: string;
  seed?: string;
  players: CreateGamePlayerConfig[];
  options?: Partial<GameOptions>;
}

export function createGame(config: CreateGameConfig): GameState {
  if (config.players.length < 1 || config.players.length > 5) {
    throw new Error('Terraforming Mars supports 1 to 5 players.');
  }

  const seed = config.seed ?? `mars-${Date.now()}`;
  const rngHost = { rngState: hashSeed(seed) };
  const soloMode = config.players.length === 1;
  const options: GameOptions = {
    corporateEra: config.options?.corporateEra ?? true,
    prelude: config.options?.prelude ?? true,
    draftVariant: soloMode ? false : (config.options?.draftVariant ?? true),
    soloMode,
  };

  const allowedSets = new Set<string>(['base']);
  if (options.corporateEra) allowedSets.add('corpera');
  if (options.prelude) allowedSets.add('prelude');

  const rawDeckIds = PROJECT_CARDS.filter((c) => allowedSets.has(c.set)).map((c) => c.id);
  const deck = shuffleWithRng(rawDeckIds, rngHost);

  const rawCorpIds = CORPORATION_CARDS.filter(
    (c) => c.id !== 'beginner_corporation' && allowedSets.has(c.set),
  ).map((c) => c.id);
  const corpPool = shuffleWithRng(rawCorpIds, rngHost);

  const preludeDeck = options.prelude
    ? shuffleWithRng(
        PRELUDE_CARDS.filter((c) => allowedSets.has(c.set)).map((c) => c.id),
        rngHost,
      )
    : [];

  const spaces: HexState[] = THARSIS_BOARD.hexes.map((h) => ({
    id: h.id,
    row: h.row,
    col: h.col,
    q: h.q,
    r: h.r,
    spaceType: h.spaceType,
    volcanic: Boolean(h.volcanic),
    noctis: Boolean(h.noctis),
    bonuses: [...h.bonuses],
    ...(h.label ? { label: h.label } : {}),
    tile: null,
    claimedBy: null,
  }));

  const players: PlayerState[] = config.players.map((p, idx) => {
    const corps = corpPool.splice(0, 2);
    if (!soloMode) {
      corps.push('beginner_corporation');
    } else {
      corps.push('beginner_corporation');
    }
    // Keep standard 2 corps + Beginner Corp optional for 2-5p, 2 corps for solo
    const offerCorps = soloMode ? corps.slice(0, 2) : corps;
    const projectIds = deck.splice(0, 10);
    const preludeIds = options.prelude ? preludeDeck.splice(0, 4) : [];
    const initialProd = options.corporateEra ? 0 : 1;

    return {
      id: p.id ?? `p${idx + 1}`,
      name: p.name.trim() || `Player ${idx + 1}`,
      color: p.color ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
      isBot: Boolean(p.isBot),
      tr: soloMode ? 14 : 20,
      trRaisedThisGeneration: false,
      corporationId: null,
      pendingFirstAction: false,
      hand: [],
      preludeHand: [],
      tableau: [],
      playedEvents: [],
      cardResources: {},
      stock: emptyResourceBundle(),
      production: {
        megacredits: initialProd,
        steel: initialProd,
        titanium: initialProd,
        plants: initialProd,
        energy: initialProd,
        heat: initialProd,
      },
      usedActionCardIds: [],
      passedThisGen: false,
      transientModifiers: [],
      setupOffer: {
        corporationIds: offerCorps,
        projectIds,
        preludeIds,
      },
      setupSubmitted: null,
      draftHand: [],
      draftPickedThisRound: false,
      researchOffer: [],
      researchSubmitted: false,
    };
  });

  // In Solo mode, place 2 neutral cities + 2 adjacent neutral greeneries (per official solo setup)
  if (soloMode) {
    const landHexes = shuffleWithRng(
      spaces.filter((s) => s.spaceType === 'land' && !s.noctis),
      rngHost,
    );
    const placedCityCoords: Array<{ q: number; r: number }> = [];
    for (const candidate of landHexes) {
      if (placedCityCoords.length >= 2) break;
      const touchesCity = placedCityCoords.some(
        (c) =>
          Math.max(
            Math.abs(c.q - candidate.q),
            Math.abs(c.r - candidate.r),
            Math.abs(-c.q - c.r - (-candidate.q - candidate.r)),
          ) <= 1,
      );
      if (touchesCity) continue;
      candidate.tile = { kind: 'city', ownerId: 'neutral' };
      placedCityCoords.push({ q: candidate.q, r: candidate.r });

      const adj = spaces.find(
        (s) =>
          s.spaceType === 'land' &&
          !s.noctis &&
          !s.tile &&
          Math.max(
            Math.abs(s.q - candidate.q),
            Math.abs(s.r - candidate.r),
            Math.abs(-s.q - s.r - (-candidate.q - candidate.r)),
          ) === 1,
      );
      if (adj) {
        adj.tile = { kind: 'greenery', ownerId: 'neutral' };
      }
    }
  }

  return {
    id: config.id ?? `game-${hashSeed(seed).toString(36)}`,
    seed,
    rngState: rngHost.rngState,
    options,
    phase: 'SETUP_CHOICE',
    generation: 1,
    soloMaxGenerations: options.prelude ? 12 : 14,
    soloWon: null,
    firstPlayerIndex: 0,
    activePlayerIndex: 0,
    actionsTakenThisTurn: 0,
    globals: {
      temperature: -30,
      oxygen: 0,
      oceansPlaced: 0,
    },
    spaces,
    milestones: THARSIS_BOARD.milestones.map((m) => ({ id: m.id, claimedBy: null })),
    awards: THARSIS_BOARD.awards.map((a) => ({ id: a.id, fundedBy: null })),
    deck,
    discardPile: [],
    preludeDeck,
    players,
    effectStack: [],
    reactionQueue: [],
    pendingPrompt: null,
    promptSeq: 1,
    draftRound: 0,
    draftBuffer: {},
    finalGreeneryPlayerIndex: 0,
    log: [
      {
        id: 1,
        generation: 1,
        message: `Game initialized (${soloMode ? 'Solo' : `${players.length} Players`}${options.corporateEra ? ' · Corporate Era' : ''}${options.prelude ? ' · Prelude' : ''}).`,
      },
    ],
    logSeq: 2,
    finalScores: null,
  };
}

export function appendLog(state: GameState, message: string, playerId?: string): void {
  state.log.push({
    id: state.logSeq++,
    generation: state.generation,
    ...(playerId ? { playerId } : {}),
    message,
  });
  if (state.log.length > 250) {
    state.log.splice(0, state.log.length - 250);
  }
}

export function findCardMeta(cardId: string) {
  return ALL_CARDS.find((c) => c.id === cardId);
}
