import {
  ALL_CARDS,
  CardResource,
  CORPORATION_CARDS,
  Effect,
  getCardOrThrow,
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
  miningResource?: 'steel' | 'titanium';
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

export type GameLogActionKind =
  | 'playCard'
  | 'playPrelude'
  | 'cardAction'
  | 'standardProject'
  | 'milestone'
  | 'award'
  | 'convertPlants'
  | 'convertHeat';

export interface GameLogMeta {
  actionKind?: GameLogActionKind;
  cardId?: string;
  targetId?: string;
}

export interface GameLogEntry {
  id: number;
  generation: number;
  playerId?: string;
  message: string;
  actionKind?: GameLogActionKind;
  cardId?: string;
  targetId?: string;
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
  | { type: 'PLAY_PRELUDE'; playerId: string; cardId: string; payment?: PaymentSpec }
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
      payment?: PaymentSpec;
    }
  | { type: 'SUBMIT_DRAFT'; playerId: string; cardId: string }
  | { type: 'SUBMIT_RESEARCH_BUY'; playerId: string; cardIds: string[]; payment?: PaymentSpec }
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

  // In Solo mode, reveal 4 project cards before dealing initial hands and place 2 neutral cities
  // + 2 adjacent neutral greeneries by card cost (from top-left & bottom-right) per official Solo setup.
  const soloDiscardPile: string[] = [];
  const soloSetupLogs: GameLogEntry[] = [];
  if (soloMode) {
    const hexDist = (a: { q: number; r: number }, b: { q: number; r: number }) =>
      Math.max(
        Math.abs(a.q - b.q),
        Math.abs(a.r - b.r),
        Math.abs(-a.q - a.r - (-b.q - b.r)),
      );
    const pickByCost = <T,>(items: T[], cost: number): T =>
      items[cost <= 0 ? 0 : (cost - 1) % items.length];

    const marsSpaces = spaces.filter((s) => s.spaceType !== 'colony');
    const [c1, c2, c3, c4] = deck.splice(0, 4);
    const revealed = [c1, c2, c3, c4].filter((id): id is string => Boolean(id));
    soloDiscardPile.push(...revealed);

    if (c1 && c2) {
      const validCity1 = marsSpaces.filter(
        (s) => s.spaceType === 'land' && !s.noctis && !s.tile,
      );
      const city1 = pickByCost(validCity1, getCardOrThrow(c1).cost ?? 0);
      city1.tile = { kind: 'city', ownerId: 'neutral' };

      const validCity2 = [...marsSpaces]
        .reverse()
        .filter(
          (s) =>
            s.spaceType === 'land' &&
            !s.noctis &&
            !s.tile &&
            hexDist(s, city1) > 1,
        );
      const city2 = pickByCost(validCity2, getCardOrThrow(c2).cost ?? 0);
      city2.tile = { kind: 'city', ownerId: 'neutral' };

      if (c3) {
        const adj1 = marsSpaces.filter(
          (s) =>
            s.spaceType === 'land' &&
            !s.noctis &&
            !s.tile &&
            hexDist(s, city1) === 1,
        );
        if (adj1.length > 0) {
          const g1 = pickByCost(adj1, getCardOrThrow(c3).cost ?? 0);
          g1.tile = { kind: 'greenery', ownerId: 'neutral' };
        }
      }
      if (c4) {
        const adj2 = marsSpaces.filter(
          (s) =>
            s.spaceType === 'land' &&
            !s.noctis &&
            !s.tile &&
            hexDist(s, city2) === 1,
        );
        if (adj2.length > 0) {
          const g2 = pickByCost(adj2, getCardOrThrow(c4).cost ?? 0);
          g2.tile = { kind: 'greenery', ownerId: 'neutral' };
        }
      }

      const revealedNames = revealed.map((id) => getCardOrThrow(id).name).join(', ');
      soloSetupLogs.push({
        id: 2,
        generation: 1,
        message: `Solo setup discarded ${revealedNames} to place 2 neutral cities and 2 neutral greeneries.`,
      });
    }
  }

  const players: PlayerState[] = config.players.map((p, idx) => {
    const offerCorps = corpPool.splice(0, 2);
    const projectIds = deck.splice(0, 10);
    const preludeIds = options.prelude ? preludeDeck.splice(0, 4) : [];
    const initialProd = soloMode || options.corporateEra ? 0 : 1;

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
    discardPile: soloDiscardPile,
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
      ...soloSetupLogs,
    ],
    logSeq: 2 + soloSetupLogs.length,
    finalScores: null,
  };
}

export function appendLog(
  state: GameState,
  message: string,
  playerId?: string,
  meta?: GameLogMeta,
): void {
  state.log.push({
    id: state.logSeq++,
    generation: state.generation,
    ...(playerId ? { playerId } : {}),
    ...(meta?.actionKind ? { actionKind: meta.actionKind } : {}),
    ...(meta?.cardId ? { cardId: meta.cardId } : {}),
    ...(meta?.targetId ? { targetId: meta.targetId } : {}),
    message,
  });
  if (state.log.length > 250) {
    state.log.splice(0, state.log.length - 250);
  }
}

export function findCardMeta(cardId: string) {
  return ALL_CARDS.find((c) => c.id === cardId);
}
