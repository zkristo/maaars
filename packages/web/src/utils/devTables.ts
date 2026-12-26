import {
  chooseBotCommand,
  createGame,
  CreateGameConfig,
  GameState,
  PlayerCommand,
  step,
} from '@maaars/engine';
import { setOceans } from './devEdits';

/** Six points in one and the same game, in the order they come up. */
export const DEV_MOMENTS = [
  { id: 'start', label: 'Start' },
  { id: 'draft', label: 'Draft' },
  { id: 'buy', label: 'Buy cards' },
  { id: 'mid', label: 'Mid game' },
  { id: 'last', label: 'Last round' },
  { id: 'final', label: 'Final score' },
] as const;

/** Hand-made tables that put rare situations within reach. */
export const DEV_TEST_TABLES = [
  { id: 'showcase', label: 'A bit of everything' },
  { id: 'tiles', label: 'Every tile' },
  { id: 'choices', label: 'Cards with choices' },
  { id: 'placement', label: 'Tricky placements' },
  { id: 'prompts', label: 'Only one choice' },
] as const;

type DevMomentId = (typeof DEV_MOMENTS)[number]['id'];
type DevTestTableId = (typeof DEV_TEST_TABLES)[number]['id'];
export type DevTableId = DevMomentId | DevTestTableId;

export const DEFAULT_DEV_TABLE: DevTableId = 'mid';

const SEATS: CreateGameConfig['players'] = [
  { id: 'p1', name: 'Yellow', color: 'yellow', isBot: false },
  { id: 'p2', name: 'Red', color: 'red', isBot: true },
];

/** Picked because this game has something of everything: tiles, milestones, awards, minus points. */
const MOMENTS_SEED = 'dev-table-39';
const MAX_MOMENT_STEPS = 2000;

const isYellowsTurn = (s: GameState) =>
  s.phase === 'ACTION_PHASE' &&
  !s.pendingPrompt &&
  s.activePlayerIndex === 0 &&
  s.actionsTakenThisTurn === 0;

const isMarsFinished = ({ globals }: GameState) =>
  globals.temperature >= 8 && globals.oxygen >= 14 && globals.oceansPlaced >= 9;

const MOMENT_REACHED: Record<DevMomentId, (s: GameState) => boolean> = {
  start: (s) => s.phase === 'SETUP_CHOICE',
  draft: (s) => s.phase === 'RESEARCH_PHASE' && s.players[0].draftHand.length === 4,
  buy: (s) =>
    s.phase === 'RESEARCH_PHASE' &&
    s.players[0].draftHand.length === 0 &&
    s.players[0].researchOffer.length === 4 &&
    !s.players[0].researchSubmitted,
  mid: (s) => s.generation >= 6 && isYellowsTurn(s),
  last: (s) => isMarsFinished(s) && isYellowsTurn(s),
  final: (s) => s.phase === 'GAME_OVER',
};

function nextBotCommand(state: GameState): PlayerCommand | null {
  for (const player of state.players) {
    const command = chooseBotCommand(state, player.id);
    if (command) return command;
  }
  return null;
}

/** Lets the bot logic play both seats from the setup until the moment comes up. */
function playToMoment(id: DevMomentId): GameState {
  let state = createGame({ id: `dev-${id}`, seed: MOMENTS_SEED, players: SEATS });
  for (let i = 0; i < MAX_MOMENT_STEPS && !MOMENT_REACHED[id](state); i++) {
    const command = nextBotCommand(state);
    if (!command) break;
    state = step(state, command).state;
  }
  if (id === 'last') {
    // Enough plants to place one more greenery after the last round
    state.players[0].stock.plants = Math.max(8, state.players[0].stock.plants);
  }
  return state;
}

const SHOWCASE_TILES: ReadonlyArray<{ spaceId: string; kind: string; ownerId: string }> = [
  { spaceId: '04', kind: 'ocean', ownerId: 'neutral' },
  { spaceId: '06', kind: 'ocean', ownerId: 'neutral' },
  { spaceId: '07', kind: 'ocean', ownerId: 'neutral' },
  { spaceId: '13', kind: 'ocean', ownerId: 'neutral' },
  { spaceId: '12', kind: 'capital', ownerId: 'p1' },
  { spaceId: '16', kind: 'city', ownerId: 'p2' },
  { spaceId: '10', kind: 'greenery', ownerId: 'p1' },
  { spaceId: '15', kind: 'nuclear_zone', ownerId: 'p2' },
  { spaceId: '18', kind: 'natural_preserve', ownerId: 'p1' },
  { spaceId: '20', kind: 'mining_rights', ownerId: 'p2' },
  { spaceId: '22', kind: 'mining_area', ownerId: 'p1' },
  { spaceId: '24', kind: 'ecological_zone', ownerId: 'p2' },
  { spaceId: '26', kind: 'lava_flows', ownerId: 'p1' },
  { spaceId: '30', kind: 'mohole_area', ownerId: 'p2' },
  { spaceId: '35', kind: 'commercial_district', ownerId: 'p1' },
  { spaceId: '37', kind: 'industrial_center', ownerId: 'p2' },
  { spaceId: '39', kind: 'restricted_area', ownerId: 'p1' },
];

/**
 * Stamps Capital, regular City, Greenery, 4 Oceans, and all 10 special tiles
 * onto non-overlapping Tharsis hexes for visual inspection.
 */
function stampAllShowcaseTiles(state: GameState): void {
  for (const sp of state.spaces) {
    sp.tile = null;
  }
  for (const entry of SHOWCASE_TILES) {
    const sp = state.spaces.find((s) => s.id === entry.spaceId);
    if (sp) {
      sp.tile = { kind: entry.kind, ownerId: entry.ownerId };
    }
  }
  state.globals.oceansPlaced = Math.min(
    9,
    state.spaces.filter((s) => s.tile?.kind === 'ocean').length,
  );
}

/**
 * Reads the `?dev=...` URL parameter: the name of a table, or `1` for the default one.
 */
export function parseDevParam(value: string | null): DevTableId | null {
  const name = value?.trim().toLowerCase();
  if (!name) return null;
  if (name === '1' || name === 'true') return DEFAULT_DEV_TABLE;
  return [...DEV_MOMENTS, ...DEV_TEST_TABLES].find((t) => t.id === name)?.id ?? null;
}

export function buildDevTable(id: DevTableId): GameState {
  if (id in MOMENT_REACHED) return playToMoment(id as DevMomentId);

  const state = buildTestTable(id as DevTestTableId);
  // There is one copy of every card, so what the players hold can't be drawn again
  const held = state.players.flatMap((p) => [...p.hand, ...p.tableau, ...p.playedEvents]);
  state.deck = state.deck.filter((cardId) => !held.includes(cardId));
  return state;
}

function buildTestTable(id: DevTestTableId): GameState {
  const state = createGame({ id: `dev-${id}`, seed: `dev-${id}`, players: SEATS });

  state.phase = 'ACTION_PHASE';
  state.generation = 5;
  state.activePlayerIndex = 0;
  state.firstPlayerIndex = 0;
  state.actionsTakenThisTurn = 0;
  state.pendingPrompt = null;

  const [yellow, red] = state.players;
  yellow.tr = 25;
  red.tr = 24;

  if (id === 'showcase') {
    stampAllShowcaseTiles(state);
    state.globals = { temperature: -6, oxygen: 4, oceansPlaced: 4 };
    yellow.corporationId = 'robinson_industries';
    yellow.stock = {
      megacredits: 45,
      steel: 6,
      titanium: 4,
      plants: 10,
      energy: 4,
      heat: 10,
    };
    yellow.production = {
      megacredits: 4,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 3,
      heat: 2,
    };
    yellow.hand = [
      'deep_well_heating',
      'capital',
      'lava_tube_settlement',
      'research_outpost',
      'artificial_lake',
      'imported_hydrogen',
      'large_convoy',
      'artificial_photosynthesis',
      'media_archives',
      'asteroid',
    ];
    yellow.tableau = [
      'extreme_cold_fungus',
      'electro_catapult',
      'regolith_eaters',
      'aquifer_pumping',
      'birds',
      'ants',
      'olympus_conference',
      'viral_enhancers',
      'media_group',
    ];
    yellow.cardResources = { regolith_eaters: 2, birds: 1 };
    yellow.usedActionCardIds = ['birds'];
    yellow.playedEvents = ['big_asteroid', 'bribed_committee'];

    red.corporationId = 'tharsis_republic';
    red.stock = {
      megacredits: 15,
      steel: 2,
      titanium: 2,
      plants: 4,
      energy: 0,
      heat: 0,
    };
    red.playedEvents = ['comet', 'sabotage'];
    return state;
  }

  if (id === 'tiles') {
    stampAllShowcaseTiles(state);
    const extraOceans = ['28', '32', '33'];
    for (const sid of extraOceans) {
      const sp = state.spaces.find((s) => s.id === sid);
      if (sp) sp.tile = { kind: 'ocean', ownerId: 'neutral' };
    }
    const s40 = state.spaces.find((s) => s.id === '40');
    if (s40) s40.tile = { kind: 'city', ownerId: 'p1' };
    const s41 = state.spaces.find((s) => s.id === '41');
    if (s41) s41.tile = { kind: 'greenery', ownerId: 'p2' };
    state.globals = { temperature: 0, oxygen: 6, oceansPlaced: 7 };
    yellow.corporationId = 'tharsis_republic';
    yellow.stock.megacredits = 50;
    yellow.hand = ['capital', 'lava_flows', 'natural_preserve', 'ecological_zone'];
    return state;
  }

  if (id === 'choices') {
    state.globals = { temperature: 0, oxygen: 5, oceansPlaced: 0 };
    setOceans(state, 5);
    yellow.corporationId = 'robinson_industries';
    yellow.stock = {
      megacredits: 60,
      steel: 6,
      titanium: 6,
      plants: 10,
      energy: 4,
      heat: 10,
    };
    yellow.production = {
      megacredits: 4,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 2,
      heat: 2,
    };
    yellow.hand = [
      'imported_hydrogen',
      'large_convoy',
      'artificial_photosynthesis',
      'local_heat_trapping',
      'virus',
      'sabotage',
      'hired_raiders',
    ];
    yellow.tableau = [
      'extreme_cold_fungus',
      'regolith_eaters',
      'ghg_producing_bacteria',
      'nitrite_reducing_bacteria',
      'electro_catapult',
      'olympus_conference',
      'viral_enhancers',
      'ants',
    ];
    yellow.cardResources = {
      regolith_eaters: 3,
      ghg_producing_bacteria: 3,
      nitrite_reducing_bacteria: 3,
      olympus_conference: 1,
    };

    red.corporationId = 'helion';
    red.tableau = ['birds'];
    red.cardResources = { birds: 2 };
    red.stock = {
      megacredits: 20,
      steel: 4,
      titanium: 4,
      plants: 6,
      energy: 0,
      heat: 0,
    };
    return state;
  }

  if (id === 'placement') {
    state.globals = { temperature: -6, oxygen: 4, oceansPlaced: 9 };
    for (const sid of ['04', '06', '07', '13', '28', '32', '33', '34', '43']) {
      const sp = state.spaces.find((s) => s.id === sid);
      if (sp) sp.tile = { kind: 'ocean', ownerId: 'neutral' };
    }
    for (const sid of ['09', '14', '21']) {
      const sp = state.spaces.find((s) => s.id === sid);
      if (sp) sp.tile = { kind: 'special', ownerId: 'p2' };
    }
    const s30 = state.spaces.find((s) => s.id === '30');
    if (s30) s30.tile = { kind: 'city', ownerId: 'p2' };
    const s16 = state.spaces.find((s) => s.id === '16');
    if (s16) s16.tile = { kind: 'capital', ownerId: 'p1' };
    const s49 = state.spaces.find((s) => s.id === '49');
    if (s49) s49.tile = { kind: 'greenery', ownerId: 'p1' };

    yellow.corporationId = 'tharsis_republic';
    yellow.production.energy = 3;
    yellow.stock.megacredits = 60;
    yellow.hand = [
      'lava_tube_settlement',
      'artificial_lake',
      'research_outpost',
      'natural_preserve',
      'capital',
    ];
    return state;
  }

  // id === 'prompts'
  state.globals = { temperature: -8, oxygen: 3, oceansPlaced: 0 };
  setOceans(state, 3);
  yellow.corporationId = 'beginner_corporation';
  yellow.stock.megacredits = 40;
  yellow.tableau = ['extreme_cold_fungus'];
  yellow.hand = ['ants', 'asteroid', 'media_archives'];
  yellow.playedEvents = ['bribed_committee'];
  red.playedEvents = ['sabotage'];
  red.stock.plants = 4;
  return state;
}
