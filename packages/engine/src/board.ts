import { PlacementRule } from '@maaars/cards';
import { GameState, HexState } from './state';

const AXIAL_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

export function isCityTileKind(kind: string): boolean {
  return kind === 'city' || kind === 'capital';
}

export function getSpaceById(state: GameState, spaceId: string): HexState {
  const space = state.spaces.find((s) => s.id === spaceId);
  if (!space) {
    throw new Error(`Unknown space id: ${spaceId}`);
  }
  return space;
}

export function getNeighbors(state: GameState, space: HexState): HexState[] {
  if (space.spaceType === 'colony') return [];
  const results: HexState[] = [];
  for (const [dq, dr] of AXIAL_DIRECTIONS) {
    const found = state.spaces.find(
      (s) => s.spaceType !== 'colony' && s.q === space.q + dq && s.r === space.r + dr,
    );
    if (found) results.push(found);
  }
  return results;
}

export function countMarsCities(state: GameState): number {
  return state.spaces.filter(
    (s) => s.spaceType !== 'colony' && s.tile && isCityTileKind(s.tile.kind),
  ).length;
}

export function countAllCities(state: GameState): number {
  return state.spaces.filter((s) => s.tile && isCityTileKind(s.tile.kind)).length;
}

export function canAccessSpace(space: HexState, playerId: string): boolean {
  return !space.tile && (!space.claimedBy || space.claimedBy === playerId);
}

export function getValidSpaces(
  state: GameState,
  playerId: string,
  tileKind: string,
  rule: PlacementRule,
): HexState[] {
  if (tileKind === 'ocean' && state.globals.oceansPlaced >= 9) {
    return [];
  }
  if (rule === 'phobos') {
    const phobos = getSpaceById(state, 'c02');
    return phobos.tile ? [] : [phobos];
  }
  if (rule === 'ganymede') {
    const ganymede = getSpaceById(state, 'c01');
    return ganymede.tile ? [] : [ganymede];
  }
  if (rule === 'noctis') {
    const noctis = state.spaces.find((s) => s.noctis);
    return noctis && canAccessSpace(noctis, playerId) ? [noctis] : [];
  }
  if (rule === 'ocean') {
    if (state.globals.oceansPlaced >= 9) return [];
    return state.spaces.filter(
      (s) => s.spaceType === 'ocean' && canAccessSpace(s, playerId),
    );
  }

  const openLand = state.spaces.filter(
    (s) => s.spaceType === 'land' && !s.noctis && canAccessSpace(s, playerId),
  );

  if (rule === 'land_on_ocean') {
    return state.spaces.filter((s) => s.spaceType === 'ocean' && canAccessSpace(s, playerId));
  }

  if (rule === 'land_any' || rule === 'special_land') {
    return openLand;
  }

  if (rule === 'standard_city') {
    return openLand.filter(
      (s) => !getNeighbors(state, s).some((n) => n.tile && isCityTileKind(n.tile.kind)),
    );
  }

  if (rule === 'between_two_cities') {
    return openLand.filter(
      (s) =>
        getNeighbors(state, s).filter((n) => n.tile && isCityTileKind(n.tile.kind)).length >= 2,
    );
  }

  if (rule === 'volcanic') {
    return openLand.filter((s) => s.volcanic);
  }

  if (rule === 'volcanic_or_any_city') {
    // Lava Tube Settlement: on maps with volcanic spaces (Tharsis), must use one of the volcanic spaces;
    // fallback to standard city placement only on maps that have no volcanic spaces.
    if (state.spaces.some((s) => s.volcanic)) {
      return openLand.filter((s) => s.volcanic);
    }
    return openLand.filter(
      (s) => !getNeighbors(state, s).some((n) => n.tile && isCityTileKind(n.tile.kind)),
    );
  }

  if (rule === 'isolated') {
    return openLand.filter((s) => getNeighbors(state, s).every((n) => !n.tile));
  }

  if (rule === 'adjacent_to_city') {
    return openLand.filter((s) =>
      getNeighbors(state, s).some((n) => n.tile && isCityTileKind(n.tile.kind)),
    );
  }

  if (rule === 'adjacent_to_greenery') {
    return openLand.filter((s) =>
      getNeighbors(state, s).some((n) => n.tile?.kind === 'greenery'),
    );
  }

  if (rule === 'adjacent_to_own_tile') {
    return openLand.filter((s) =>
      getNeighbors(state, s).some(
        (n) => n.tile && n.tile.ownerId === playerId && n.tile.kind !== 'ocean',
      ),
    );
  }

  if (rule === 'mining_rights') {
    return openLand.filter(
      (s) => s.bonuses.includes('steel') || s.bonuses.includes('titanium'),
    );
  }

  if (rule === 'mining_area') {
    return openLand.filter(
      (s) =>
        (s.bonuses.includes('steel') || s.bonuses.includes('titanium')) &&
        getNeighbors(state, s).some(
          (n) => n.tile && n.tile.ownerId === playerId && n.tile.kind !== 'ocean',
        ),
    );
  }

  if (rule === 'greenery') {
    const adjacentToOwn = openLand.filter((s) =>
      getNeighbors(state, s).some(
        (n) => n.tile && n.tile.ownerId === playerId && n.tile.kind !== 'ocean',
      ),
    );
    return adjacentToOwn.length > 0 ? adjacentToOwn : openLand;
  }

  return openLand;
}
