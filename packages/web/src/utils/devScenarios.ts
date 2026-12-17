import { createGame, GameState } from '@maaars/engine';

export type DevScenarioId = 'showcase' | 'tiles' | 'choices' | 'placement' | 'prompts';

export type DevTileBrushKind =
  | 'erase'
  | 'capital'
  | 'city'
  | 'greenery'
  | 'ocean'
  | 'nuclear_zone'
  | 'natural_preserve'
  | 'mining_rights'
  | 'mining_area'
  | 'ecological_zone'
  | 'lava_flows'
  | 'mohole_area'
  | 'commercial_district'
  | 'industrial_center'
  | 'restricted_area';

export interface DevTileBrush {
  kind: DevTileBrushKind;
  ownerId: string;
}

export const DEV_TILE_BRUSHES: ReadonlyArray<{ kind: DevTileBrushKind; label: string }> = [
  { kind: 'capital', label: 'Capital (White)' },
  { kind: 'city', label: 'City' },
  { kind: 'greenery', label: 'Greenery' },
  { kind: 'ocean', label: 'Ocean' },
  { kind: 'nuclear_zone', label: 'Nuclear Zone' },
  { kind: 'natural_preserve', label: 'Natural Preserve' },
  { kind: 'mining_rights', label: 'Mining Rights' },
  { kind: 'mining_area', label: 'Mining Area' },
  { kind: 'ecological_zone', label: 'Ecological Zone' },
  { kind: 'lava_flows', label: 'Lava Flows' },
  { kind: 'mohole_area', label: 'Mohole Area' },
  { kind: 'commercial_district', label: 'Commercial District' },
  { kind: 'industrial_center', label: 'Industrial Center' },
  { kind: 'restricted_area', label: 'Restricted Area' },
  { kind: 'erase', label: 'Erase Tile' },
];

export const DEV_SCENARIOS: ReadonlyArray<{
  id: DevScenarioId;
  label: string;
  summary: string;
}> = [
  {
    id: 'showcase',
    label: 'Showcase All Features',
    summary:
      'All custom tiles + white Capital, thrown cubes hand cards, face-down events, red-arrow cubes, card & Player Mat choices.',
  },
  {
    id: 'tiles',
    label: 'Board Tile Gallery',
    summary:
      'Every tile type stamped side by side across Tharsis so you can inspect all artwork and ownership cubes at once.',
  },
  {
    id: 'choices',
    label: 'Card & Mat Choices',
    summary:
      'All card-hotzone choices, Electro Catapult well choice, Robinson Industries production choice, plus opponent/self resources.',
  },
  {
    id: 'placement',
    label: 'Placement Rules',
    summary:
      '9/9 oceans (Artificial Lake), 3/4 volcanoes occupied + adjacent city (Lava Tube Settlement), Isolated hex blocking.',
  },
  {
    id: 'prompts',
    label: 'Single-Option Prompts',
    summary:
      'Tests no silent auto-resolve on Extreme-Cold Fungus (1 legal option), Ants (1 target), Asteroid (1 opponent), Media Archives.',
  },
];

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
export function stampAllShowcaseTiles(state: GameState): void {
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
 * Parse a `?dev=...` URL query parameter into a valid `DevScenarioId`.
 */
export function parseDevScenarioParam(value: string | null): DevScenarioId | null {
  if (!value) return null;
  const clean = value.trim().toLowerCase();
  if (clean === '1' || clean === 'true') return 'showcase';
  if (
    clean === 'showcase' ||
    clean === 'tiles' ||
    clean === 'choices' ||
    clean === 'placement' ||
    clean === 'prompts'
  ) {
    return clean;
  }
  return null;
}

/**
 * Build a ready-to-play 2-human-seat `ACTION_PHASE` GameState tailored for interactive
 * testing of Maaars cards, tiles, prompts, and UI flows.
 */
export function buildDevScenarioState(id: DevScenarioId): GameState {
  const state = createGame({
    seed: `dev-${id}`,
    players: [
      { id: 'p1', name: 'Alice', color: 'yellow', isBot: false },
      { id: 'p2', name: 'Bob', color: 'red', isBot: false },
    ],
  });

  state.phase = 'ACTION_PHASE';
  state.generation = 5;
  state.activePlayerIndex = 0;
  state.firstPlayerIndex = 0;
  state.actionsTakenThisTurn = 0;
  state.pendingPrompt = null;

  const [alice, bob] = state.players;
  alice.tr = 25;
  bob.tr = 24;

  if (id === 'showcase') {
    stampAllShowcaseTiles(state);
    state.globals = { temperature: -6, oxygen: 4, oceansPlaced: 4 };
    alice.corporationId = 'robinson_industries';
    alice.stock = {
      megacredits: 45,
      steel: 6,
      titanium: 4,
      plants: 10,
      energy: 4,
      heat: 10,
    };
    alice.production = {
      megacredits: 4,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 3,
      heat: 2,
    };
    alice.hand = [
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
    alice.tableau = [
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
    alice.cardResources = { regolith_eaters: 2, birds: 1 };
    alice.usedActionCardIds = ['birds'];
    alice.playedEvents = ['imported_hydrogen', 'bribed_committee'];

    bob.corporationId = 'tharsis_republic';
    bob.stock = {
      megacredits: 15,
      steel: 2,
      titanium: 2,
      plants: 4,
      energy: 0,
      heat: 0,
    };
    bob.playedEvents = ['asteroid', 'sabotage'];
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
    alice.corporationId = 'tharsis_republic';
    alice.stock.megacredits = 50;
    alice.hand = ['capital', 'lava_flows', 'natural_preserve', 'ecological_zone'];
    return state;
  }

  if (id === 'choices') {
    state.globals = { temperature: 0, oxygen: 5, oceansPlaced: 5 };
    alice.corporationId = 'robinson_industries';
    alice.stock = {
      megacredits: 60,
      steel: 6,
      titanium: 6,
      plants: 10,
      energy: 4,
      heat: 10,
    };
    alice.production = {
      megacredits: 4,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 2,
      heat: 2,
    };
    alice.hand = [
      'imported_hydrogen',
      'large_convoy',
      'artificial_photosynthesis',
      'local_heat_trapping',
      'virus',
      'sabotage',
      'hired_raiders',
    ];
    alice.tableau = [
      'extreme_cold_fungus',
      'regolith_eaters',
      'ghg_producing_bacteria',
      'nitrite_reducing_bacteria',
      'electro_catapult',
      'olympus_conference',
      'viral_enhancers',
      'ants',
    ];
    alice.cardResources = {
      regolith_eaters: 3,
      ghg_producing_bacteria: 3,
      nitrite_reducing_bacteria: 3,
      olympus_conference: 1,
    };

    bob.corporationId = 'helion';
    bob.tableau = ['birds'];
    bob.cardResources = { birds: 2 };
    bob.stock = {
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

    alice.corporationId = 'tharsis_republic';
    alice.production.energy = 3;
    alice.stock.megacredits = 60;
    alice.hand = [
      'lava_tube_settlement',
      'artificial_lake',
      'research_outpost',
      'natural_preserve',
      'capital',
    ];
    return state;
  }

  // id === 'prompts'
  state.globals = { temperature: -8, oxygen: 3, oceansPlaced: 3 };
  alice.corporationId = 'beginner_corporation';
  alice.stock.megacredits = 40;
  alice.tableau = ['extreme_cold_fungus'];
  alice.hand = ['ants', 'asteroid', 'media_archives'];
  alice.playedEvents = ['bribed_committee'];
  bob.playedEvents = ['sabotage'];
  bob.stock.plants = 4;
  return state;
}
