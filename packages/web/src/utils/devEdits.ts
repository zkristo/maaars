import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import { computeFinalScores, GameState, PlayerState } from '@maaars/engine';

export const DEV_TILES = [
  { kind: 'greenery', label: 'Greenery' },
  { kind: 'city', label: 'City' },
  { kind: 'ocean', label: 'Ocean' },
  { kind: 'capital', label: 'Capital' },
  { kind: 'commercial_district', label: 'Commercial District' },
  { kind: 'ecological_zone', label: 'Ecological Zone' },
  { kind: 'industrial_center', label: 'Industrial Center' },
  { kind: 'lava_flows', label: 'Lava Flows' },
  { kind: 'mining_area', label: 'Mining Area' },
  { kind: 'mining_rights', label: 'Mining Rights' },
  { kind: 'mohole_area', label: 'Mohole Area' },
  { kind: 'natural_preserve', label: 'Natural Preserve' },
  { kind: 'nuclear_zone', label: 'Nuclear Zone' },
  { kind: 'restricted_area', label: 'Restricted Area' },
] as const;

/** `none` takes a tile off the board. */
export type DevTile = (typeof DEV_TILES)[number]['kind'] | 'none';

export type DevCardPlace = 'hand' | 'table';

/** The part of the table that dev mode is changing. */
export type DevPick =
  | { kind: 'home' }
  | { kind: 'testTables' }
  | { kind: 'mars' }
  | { kind: 'rating' }
  | { kind: 'resource'; resource: Resource }
  | { kind: 'milestone' | 'award'; id: string }
  /** Either a tile is in hand for the next spot tapped, or a tapped spot waits for its tile. */
  | { kind: 'tiles'; tile: DevTile | null; spaceId: string | null }
  | { kind: 'cards'; place: DevCardPlace; type: CardDef['type'] | null };

/** While dev mode is open, taps on the table change what they hit instead of playing the game. */
export interface DevSession {
  pick: DevPick;
  onTap: (pick: DevPick) => void;
}

/** Changes in a row with the same `mergeKey` are undone together. */
export type EditTable = (change: (draft: GameState) => void, mergeKey?: string) => void;

export function findPlayer(state: GameState, playerId: string): PlayerState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error(`Unknown player: ${playerId}`);
  return player;
}

/** A number on the table that goes up and down in steps. */
export interface DevDial {
  id: string;
  label: string;
  unit?: string;
  min: number;
  max?: number;
  step: number;
  read: (state: GameState) => number;
  write: (state: GameState, value: number) => void;
}

/** Turns a dial by `amount` and stops at its ends. */
export function turnDial(state: GameState, dial: DevDial, amount: number): void {
  const value = Math.max(dial.min, dial.read(state) + amount);
  dial.write(state, Math.min(dial.max ?? value, value));
}

const MARS_DIALS: DevDial[] = [
  {
    id: 'temperature',
    label: 'Temperature',
    unit: '°C',
    min: -30,
    max: 8,
    step: 2,
    read: (s) => s.globals.temperature,
    write: (s, value) => {
      s.globals.temperature = value;
    },
  },
  {
    id: 'oxygen',
    label: 'Oxygen',
    unit: '%',
    min: 0,
    max: 14,
    step: 1,
    read: (s) => s.globals.oxygen,
    write: (s, value) => {
      s.globals.oxygen = value;
    },
  },
  {
    id: 'oceans',
    label: 'Oceans',
    min: 0,
    max: 9,
    step: 1,
    read: (s) => s.globals.oceansPlaced,
    write: setOceans,
  },
];

function ratingDials(playerId: string): DevDial[] {
  return [
    {
      id: 'tr',
      label: 'Terraform rating',
      min: 1,
      step: 1,
      read: (s) => findPlayer(s, playerId).tr,
      write: (s, value) => {
        findPlayer(s, playerId).tr = value;
      },
    },
    {
      id: 'generation',
      label: 'Generation',
      min: 1,
      step: 1,
      read: (s) => s.generation,
      write: (s, value) => {
        s.generation = value;
      },
    },
  ];
}

function resourceDials(resource: Resource, playerId: string): DevDial[] {
  return [
    {
      id: `stock-${resource}`,
      label: 'On the mat',
      min: 0,
      step: 1,
      read: (s) => findPlayer(s, playerId).stock[resource],
      write: (s, value) => {
        findPlayer(s, playerId).stock[resource] = value;
      },
    },
    {
      id: `production-${resource}`,
      label: 'Production',
      min: resource === 'megacredits' ? -5 : 0,
      step: 1,
      read: (s) => findPlayer(s, playerId).production[resource],
      write: (s, value) => {
        findPlayer(s, playerId).production[resource] = value;
      },
    },
  ];
}

export function getDials(pick: DevPick, playerId: string): DevDial[] {
  if (pick.kind === 'mars') return MARS_DIALS;
  if (pick.kind === 'rating') return ratingDials(playerId);
  if (pick.kind === 'resource') return resourceDials(pick.resource, playerId);
  return [];
}

/** The score is worked out once, when the game ends, so later edits have to redo it. */
export function refreshFinalScores(state: GameState): void {
  if (state.phase === 'GAME_OVER') state.finalScores = computeFinalScores(state);
}

function countOceans(state: GameState): void {
  state.globals.oceansPlaced = Math.min(
    9,
    state.spaces.filter((s) => s.tile?.kind === 'ocean').length,
  );
}

export function setOceans(state: GameState, count: number): void {
  const oceans = state.spaces.filter((s) => s.tile?.kind === 'ocean');
  for (const space of oceans.slice(count)) space.tile = null;
  const free = state.spaces.filter((s) => s.spaceType === 'ocean' && !s.tile);
  for (const space of free.slice(0, Math.max(0, count - oceans.length))) {
    space.tile = { kind: 'ocean', ownerId: 'neutral' };
  }
  countOceans(state);
}

/** Puts a tile down, or takes it back off when that very tile is already there. */
export function putTile(
  state: GameState,
  spaceId: string,
  tile: DevTile,
  playerId: string,
): void {
  const space = state.spaces.find((s) => s.id === spaceId);
  if (!space) return;
  const ownerId = tile === 'ocean' ? 'neutral' : playerId;
  const isThere = space.tile?.kind === tile && space.tile.ownerId === ownerId;
  space.tile = tile === 'none' || isThere ? null : { kind: tile, ownerId };
  countOceans(state);
}

export function clearBoard(state: GameState): void {
  for (const space of state.spaces) space.tile = null;
  countOceans(state);
}

export function getCardIdsAt(player: PlayerState, place: DevCardPlace): string[] {
  if (place === 'hand') return player.hand;
  return [
    ...(player.corporationId ? [player.corporationId] : []),
    ...player.tableau,
    ...player.playedEvents,
  ];
}

/** There is one copy of every card, so it leaves wherever it is before it goes elsewhere. */
function pickUpCard(state: GameState, cardId: string): void {
  const without = (ids: string[]) => ids.filter((id) => id !== cardId);
  state.deck = without(state.deck);
  state.discardPile = without(state.discardPile);
  state.preludeDeck = without(state.preludeDeck);
  for (const player of state.players) {
    player.hand = without(player.hand);
    player.preludeHand = without(player.preludeHand);
    player.tableau = without(player.tableau);
    player.playedEvents = without(player.playedEvents);
    player.usedActionCardIds = without(player.usedActionCardIds);
    delete player.cardResources[cardId];
  }

  // On offer, the next card from the deck takes its place, so that everyone has as many to pick from
  const deck = getCardOrThrow(cardId).type === 'prelude' ? state.preludeDeck : state.deck;
  const swapped = (ids: string[]) =>
    ids.flatMap((id) => (id === cardId ? deck.splice(0, 1) : [id]));
  for (const player of state.players) {
    player.draftHand = swapped(player.draftHand);
    player.researchOffer = swapped(player.researchOffer);
    if (state.draftBuffer[player.id]) {
      state.draftBuffer[player.id] = swapped(state.draftBuffer[player.id]);
    }
    if (player.setupOffer) {
      player.setupOffer.projectIds = swapped(player.setupOffer.projectIds);
      player.setupOffer.preludeIds = swapped(player.setupOffer.preludeIds);
    }
  }
}

/** Lays a card in a player's hand or on their table without playing it, or puts it away again. */
export function toggleCard(
  state: GameState,
  playerId: string,
  cardId: string,
  place: DevCardPlace,
): void {
  const player = findPlayer(state, playerId);
  const card = getCardOrThrow(cardId);

  if (card.type === 'corporation') {
    // Everyone keeps a corporation, so taking someone else's swaps the two
    const holder = state.players.find((p) => p.corporationId === cardId);
    if (holder) holder.corporationId = player.corporationId;
    player.corporationId = cardId;
    return;
  }

  const wasThere = getCardIdsAt(player, place).includes(cardId);
  pickUpCard(state, cardId);
  if (wasThere) {
    (card.type === 'prelude' ? state.preludeDeck : state.discardPile).push(cardId);
  } else if (place === 'hand') {
    player.hand.push(cardId);
  } else if (card.type === 'event') {
    player.playedEvents.push(cardId);
  } else {
    player.tableau.push(cardId);
  }
}

/** Tops the mat up so that there is enough of everything to play almost any card. */
export function fillMat(player: PlayerState): void {
  const { stock } = player;
  stock.megacredits = Math.max(100, stock.megacredits);
  for (const resource of ['steel', 'titanium', 'plants', 'energy', 'heat'] as const) {
    stock[resource] = Math.max(20, stock[resource]);
  }
}

/** Gives a seat to whoever holds the phone and makes it that seat's turn. */
export function playAs(state: GameState, playerId: string): void {
  const player = findPlayer(state, playerId);
  player.isBot = false;
  player.passedThisGen = false;
  state.activePlayerIndex = state.players.indexOf(player);
  state.actionsTakenThisTurn = 0;
  state.pendingPrompt = null;
  state.effectStack = [];
  state.reactionQueue = [];
}
