import {
  CardDef,
  CardResource,
  getCardOrThrow,
  ModifierSpec,
  RequirementSpec,
  Resource,
  STANDARD_PROJECTS_BY_ID,
  Tag,
} from '@maaars/cards';
import { countAllCities, getValidSpaces } from './board';
import { GameState, PaymentSpec, PlayerState, zeroPayment } from './state';

export function getActiveModifiers(player: PlayerState): ModifierSpec[] {
  const mods: ModifierSpec[] = [];
  if (player.corporationId) {
    const corp = getCardOrThrow(player.corporationId);
    if (corp.modifiers) mods.push(...corp.modifiers);
  }
  for (const cardId of player.tableau) {
    const card = getCardOrThrow(cardId);
    if (card.modifiers) mods.push(...card.modifiers);
  }
  if (player.transientModifiers.length > 0) {
    mods.push(...player.transientModifiers);
  }
  return mods;
}

export function countCardTags(card: CardDef, tag: Tag): number {
  return card.tags.filter((t) => t === tag).length;
}

export function countPlayerTags(
  state: GameState,
  playerId: string,
  tag: Tag,
  options: { includeWild?: boolean } = {},
): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;

  // Played Events are flipped face-down: only Event tags themselves count via Media Archives;
  // non-event tags printed on Event cards never count once played.
  if (tag === 'event') return player.playedEvents.length;

  const includeWild = options.includeWild ?? true;
  let total = 0;

  const inspect = (cardId: string) => {
    const card = getCardOrThrow(cardId);
    for (const t of card.tags) {
      if (t === tag) total++;
      else if (includeWild && t === 'wild' && tag !== 'wild') total++;
    }
  };

  if (player.corporationId) inspect(player.corporationId);
  for (const id of player.tableau) inspect(id);
  return total;
}

export function countAllTagTypesInPlay(state: GameState, playerId: string): Record<Tag, number> {
  const tags: Tag[] = [
    'building',
    'space',
    'power',
    'science',
    'jovian',
    'earth',
    'plant',
    'microbe',
    'animal',
    'city',
    'wild',
    'event',
  ];
  const counts = {} as Record<Tag, number>;
  for (const t of tags) {
    counts[t] = countPlayerTags(state, playerId, t, { includeWild: false });
  }
  return counts;
}

export function getEffectiveCardCost(
  state: GameState,
  playerId: string,
  card: CardDef,
): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return card.cost ?? 0;

  const baseCost = card.cost ?? 0;
  let discount = 0;
  for (const mod of getActiveModifiers(player)) {
    if (mod.kind === 'cardDiscount') {
      if (!mod.tag || card.tags.includes(mod.tag)) {
        discount += mod.amount;
      }
    }
  }
  return Math.max(0, baseCost - discount);
}

export function getEffectiveStandardProjectCost(
  state: GameState,
  playerId: string,
  projectId: string,
): number {
  const sp = STANDARD_PROJECTS_BY_ID[projectId];
  if (!sp) throw new Error(`Unknown standard project: ${projectId}`);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return sp.cost;

  let discount = 0;
  for (const mod of getActiveModifiers(player)) {
    if (mod.kind === 'standardProjectDiscount') {
      if (!mod.project || mod.project === projectId) {
        discount += mod.amount;
      }
    }
  }
  return Math.max(0, sp.cost - discount);
}

export function getRequirementOffset(state: GameState, playerId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;
  let offset = 0;
  for (const mod of getActiveModifiers(player)) {
    if (mod.kind === 'globalRequirementOffset') {
      offset += mod.amount;
    }
  }
  return offset;
}

export function getGreeneryPlantCost(state: GameState, playerId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 8;
  let cost = 8;
  for (const mod of getActiveModifiers(player)) {
    if (mod.kind === 'greeneryPlantCost') {
      cost = Math.min(cost, mod.value);
    }
  }
  return cost;
}

export function isProtectedFromAttack(
  state: GameState,
  targetPlayerId: string,
  resource: 'plants' | CardResource | 'alloys',
): boolean {
  if (resource === 'alloys') return false;
  const player = state.players.find((p) => p.id === targetPlayerId);
  if (!player) return false;
  for (const mod of getActiveModifiers(player)) {
    if (mod.kind === 'protectResources' && mod.resources.includes(resource)) {
      return true;
    }
  }
  return false;
}

export function checkRequirementSpec(
  state: GameState,
  playerId: string,
  req: RequirementSpec | undefined,
  sourceCardId?: string,
): { ok: boolean; reason?: string } {
  if (!req) return { ok: true };
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Player not found' };

  const offset = getRequirementOffset(state, playerId);

  if (req.tempMin !== undefined && state.globals.temperature < req.tempMin - offset * 2) {
    return { ok: false, reason: `Requires ${req.tempMin}°C or warmer` };
  }
  if (req.tempMax !== undefined && state.globals.temperature > req.tempMax + offset * 2) {
    return { ok: false, reason: `Requires ${req.tempMax}°C or colder` };
  }
  if (req.oxygenMin !== undefined && state.globals.oxygen < req.oxygenMin - offset) {
    return { ok: false, reason: `Requires ${req.oxygenMin}% O₂ or higher` };
  }
  if (req.oxygenMax !== undefined && state.globals.oxygen > req.oxygenMax + offset) {
    return { ok: false, reason: `Requires ${req.oxygenMax}% O₂ or lower` };
  }
  if (req.oceansMin !== undefined && state.globals.oceansPlaced < req.oceansMin - offset) {
    return { ok: false, reason: `Requires ${req.oceansMin} ocean(s)` };
  }
  if (req.oceansMax !== undefined && state.globals.oceansPlaced > req.oceansMax + offset) {
    return { ok: false, reason: `Requires max ${req.oceansMax} ocean(s)` };
  }
  if (req.citiesMin !== undefined && countAllCities(state) < req.citiesMin) {
    return { ok: false, reason: `Requires ${req.citiesMin} city tiles in play` };
  }
  if (req.greeneriesMin !== undefined) {
    const ownedGreeneries = state.spaces.filter(
      (s) => s.tile?.kind === 'greenery' && s.tile.ownerId === playerId,
    ).length;
    if (ownedGreeneries < req.greeneriesMin) {
      return { ok: false, reason: `Requires ${req.greeneriesMin} owned greenery tile(s)` };
    }
  }
  if (req.resourceOnSelfMin !== undefined && sourceCardId) {
    const held = player.cardResources[sourceCardId] ?? 0;
    if (held < req.resourceOnSelfMin) {
      return { ok: false, reason: `Requires ${req.resourceOnSelfMin} resource(s) on card` };
    }
  }
  if (req.tags) {
    // Handle cards requiring multiple tags using available wild tags safely
    const wildCount = countPlayerTags(state, playerId, 'wild', { includeWild: false });
    let wildNeeded = 0;
    for (const [k, minCount] of Object.entries(req.tags)) {
      if (!minCount) continue;
      const rawCount = countPlayerTags(state, playerId, k as Tag, { includeWild: false });
      if (rawCount < minCount) {
        wildNeeded += minCount - rawCount;
      }
    }
    if (wildNeeded > wildCount) {
      const desc = Object.entries(req.tags)
        .filter(([, v]) => Boolean(v))
        .map(([k, v]) => `${v} ${k}`)
        .join(', ');
      return { ok: false, reason: `Requires ${desc} tag(s)` };
    }
  }
  if (req.productionMin) {
    for (const [res, minProd] of Object.entries(req.productionMin)) {
      if (minProd !== undefined && player.production[res as Resource] < minProd) {
        return { ok: false, reason: `Requires ${minProd} ${res} production` };
      }
    }
  }
  if (req.minStock) {
    for (const [res, minAmt] of Object.entries(req.minStock)) {
      if (minAmt !== undefined && player.stock[res as Resource] < minAmt) {
        return { ok: false, reason: `Requires ${minAmt} ${res}` };
      }
    }
  }

  return { ok: true };
}

export interface PaymentCapabilities {
  cost: number;
  steelValue: number;
  titaniumValue: number;
  canUseSteel: boolean;
  canUseTitanium: boolean;
  canUseHeat: boolean;
  microbeValue: number;
  availableMicrobes: number;
  microbeCardId: string | null;
  maxSpendable: number;
}

export function getPaymentCapabilities(
  state: GameState,
  playerId: string,
  options: {
    cost: number;
    tags?: Tag[];
    allowSteel?: boolean;
    allowTitanium?: boolean;
    allowHeat?: boolean;
    reserveHeat?: number;
  },
): PaymentCapabilities {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    return {
      cost: options.cost,
      steelValue: 2,
      titaniumValue: 3,
      canUseSteel: false,
      canUseTitanium: false,
      canUseHeat: false,
      microbeValue: 2,
      availableMicrobes: 0,
      microbeCardId: null,
      maxSpendable: 0,
    };
  }

  const mods = getActiveModifiers(player);
  let steelValue = 2;
  let titaniumValue = 3;
  let canUseHeat = false;
  let microbeValue = 0;
  let availableMicrobes = 0;
  let microbeCardId: string | null = null;

  for (const mod of mods) {
    if (mod.kind === 'resourceValue') {
      if (mod.resource === 'steel') steelValue += mod.bonus;
      if (mod.resource === 'titanium') titaniumValue += mod.bonus;
    } else if (mod.kind === 'payWithHeat') {
      canUseHeat = true;
    } else if (mod.kind === 'payWithCardResource') {
      if (options.tags?.includes(mod.cardTag)) {
        // Psychrophiles microbes can pay for plant cards
        if (player.tableau.includes('psychrophiles')) {
          microbeValue = mod.value;
          microbeCardId = 'psychrophiles';
          availableMicrobes = player.cardResources['psychrophiles'] ?? 0;
        }
      }
    }
  }

  const canUseSteel = Boolean(options.allowSteel || options.tags?.includes('building'));
  const canUseTitanium = Boolean(options.allowTitanium || options.tags?.includes('space'));
  const heatAllowed = canUseHeat && options.allowHeat !== false;
  const usableHeat = heatAllowed ? Math.max(0, player.stock.heat - (options.reserveHeat ?? 0)) : 0;

  const maxSpendable =
    player.stock.megacredits +
    (canUseSteel ? player.stock.steel * steelValue : 0) +
    (canUseTitanium ? player.stock.titanium * titaniumValue : 0) +
    usableHeat +
    availableMicrobes * microbeValue;

  return {
    cost: options.cost,
    steelValue,
    titaniumValue,
    canUseSteel,
    canUseTitanium,
    canUseHeat: heatAllowed,
    microbeValue,
    availableMicrobes,
    microbeCardId,
    maxSpendable,
  };
}

export function buildDefaultPayment(
  state: GameState,
  playerId: string,
  options: {
    cost: number;
    tags?: Tag[];
    allowSteel?: boolean;
    allowTitanium?: boolean;
    allowHeat?: boolean;
    reserveHeat?: number;
  },
): PaymentSpec {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return zeroPayment();
  const caps = getPaymentCapabilities(state, playerId, options);
  let remaining = options.cost;

  const pay: PaymentSpec = zeroPayment();

  if (caps.availableMicrobes > 0 && caps.microbeValue > 0 && remaining > 0) {
    const use = Math.min(caps.availableMicrobes, Math.floor(remaining / caps.microbeValue));
    pay.microbes = use;
    remaining -= use * caps.microbeValue;
  }

  if (caps.canUseTitanium && player.stock.titanium > 0 && remaining > 0) {
    const use = Math.min(player.stock.titanium, Math.floor(remaining / caps.titaniumValue));
    pay.titanium = use;
    remaining -= use * caps.titaniumValue;
  }

  if (caps.canUseSteel && player.stock.steel > 0 && remaining > 0) {
    const use = Math.min(player.stock.steel, Math.floor(remaining / caps.steelValue));
    pay.steel = use;
    remaining -= use * caps.steelValue;
  }

  if (remaining > 0 && player.stock.megacredits > 0) {
    const useMc = Math.min(player.stock.megacredits, remaining);
    pay.megacredits = useMc;
    remaining -= useMc;
  }

  if (remaining > 0 && caps.canUseHeat) {
    const availHeat = Math.max(0, player.stock.heat - (options.reserveHeat ?? 0));
    const useHeat = Math.min(availHeat, remaining);
    pay.heat = useHeat;
    remaining -= useHeat;
  }

  // If still short on exact change, allow spending 1 extra steel/titanium/microbe
  if (remaining > 0 && caps.canUseSteel && pay.steel < player.stock.steel) {
    pay.steel++;
    remaining -= caps.steelValue;
  }
  if (remaining > 0 && caps.canUseTitanium && pay.titanium < player.stock.titanium) {
    pay.titanium++;
    remaining -= caps.titaniumValue;
  }
  if (remaining > 0 && caps.microbeValue > 0 && pay.microbes < caps.availableMicrobes) {
    pay.microbes++;
    remaining -= caps.microbeValue;
  }

  return pay;
}

export function validateAndDeductPayment(
  state: GameState,
  playerId: string,
  payment: PaymentSpec | undefined,
  options: {
    cost: number;
    tags?: Tag[];
    allowSteel?: boolean;
    allowTitanium?: boolean;
    allowHeat?: boolean;
    reserveHeat?: number;
  },
): { ok: boolean; reason?: string } {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Player not found' };

  const pay = payment ?? buildDefaultPayment(state, playerId, options);
  const caps = getPaymentCapabilities(state, playerId, options);

  if (
    pay.megacredits < 0 ||
    pay.steel < 0 ||
    pay.titanium < 0 ||
    pay.heat < 0 ||
    pay.microbes < 0
  ) {
    return { ok: false, reason: 'Payment amounts cannot be negative' };
  }
  if (pay.steel > 0 && !caps.canUseSteel) {
    return { ok: false, reason: 'Steel cannot be used for this payment' };
  }
  if (pay.titanium > 0 && !caps.canUseTitanium) {
    return { ok: false, reason: 'Titanium cannot be used for this payment' };
  }
  if (pay.heat > 0 && !caps.canUseHeat) {
    return { ok: false, reason: 'Heat cannot be used as M€ without Helion' };
  }
  if (pay.microbes > 0 && (!caps.microbeCardId || caps.microbeValue <= 0)) {
    return { ok: false, reason: 'Microbes cannot be used for this card' };
  }

  if (pay.megacredits > player.stock.megacredits) return { ok: false, reason: 'Not enough M€' };
  if (pay.steel > player.stock.steel) return { ok: false, reason: 'Not enough steel' };
  if (pay.titanium > player.stock.titanium) return { ok: false, reason: 'Not enough titanium' };
  if (pay.heat > Math.max(0, player.stock.heat - (options.reserveHeat ?? 0))) {
    return { ok: false, reason: 'Not enough heat' };
  }
  if (pay.microbes > caps.availableMicrobes) {
    return { ok: false, reason: 'Not enough microbes on Psychrophiles' };
  }

  const totalPaid =
    pay.megacredits +
    pay.steel * caps.steelValue +
    pay.titanium * caps.titaniumValue +
    pay.heat +
    pay.microbes * caps.microbeValue;

  if (totalPaid < options.cost) {
    return { ok: false, reason: `Insufficient payment (${totalPaid} < ${options.cost} M€)` };
  }

  player.stock.megacredits -= pay.megacredits;
  player.stock.steel -= pay.steel;
  player.stock.titanium -= pay.titanium;
  player.stock.heat -= pay.heat;
  if (pay.microbes > 0 && caps.microbeCardId) {
    player.cardResources[caps.microbeCardId] =
      (player.cardResources[caps.microbeCardId] ?? 0) - pay.microbes;
  }

  return { ok: true };
}

export function canPlayProjectCard(
  state: GameState,
  playerId: string,
  card: CardDef,
): { ok: boolean; reason?: string; effectiveCost: number } {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Player not found', effectiveCost: card.cost ?? 0 };

  const effectiveCost = getEffectiveCardCost(state, playerId, card);

  // Special check for Local Heat Trapping (reserve 5 heat when paying card cost)
  const reserveHeat = card.id === 'local_heat_trapping' ? 5 : 0;
  const caps = getPaymentCapabilities(state, playerId, {
    cost: effectiveCost,
    tags: card.tags,
    reserveHeat,
  });

  if (caps.maxSpendable < effectiveCost) {
    return {
      ok: false,
      reason: `Need ${effectiveCost} M€ (have ${caps.maxSpendable})`,
      effectiveCost,
    };
  }

  const reqCheck = checkRequirementSpec(state, playerId, card.requirements, card.id);
  if (!reqCheck.ok) {
    return { ok: false, reason: reqCheck.reason, effectiveCost };
  }

  // Check self-production reductions & mandatory tile placements
  for (const eff of card.onPlay ?? []) {
    if (eff.op === 'production') {
      for (const [res, delta] of Object.entries(eff.delta)) {
        if (delta === undefined || delta >= 0) continue;
        const r = res as Resource;
        const minAllowed = r === 'megacredits' ? -5 : 0;
        // Immigrant City places a city and triggers +1 M€ prod, so -4 M€ prod (or -5 with Tharsis Republic) is legal
        const immigrantCityOffset =
          card.id === 'immigrant_city' && r === 'megacredits'
            ? player.corporationId === 'tharsis_republic'
              ? 2
              : 1
            : 0;
        if (player.production[r] + delta + immigrantCityOffset < minAllowed) {
          return {
            ok: false,
            reason: `Requires ${Math.abs(delta)} ${r} production`,
            effectiveCost,
          };
        }
      }
    } else if (eff.op === 'placeTile') {
      if (eff.tile !== 'ocean') {
        const valid = getValidSpaces(state, playerId, eff.tile, eff.rule);
        if (valid.length === 0) {
          return {
            ok: false,
            reason: `No valid board space for ${eff.tile}`,
            effectiveCost,
          };
        }
      } else if (card.id === 'artificial_lake') {
        if (
          state.globals.oceansPlaced < 9 &&
          getValidSpaces(state, playerId, 'ocean', eff.rule).length === 0
        ) {
          return { ok: false, reason: 'No valid land space for Artificial Lake', effectiveCost };
        }
      }
    }
  }

  // Bespoke canPlay checks
  if (card.bespoke === 'insulation' && player.production.heat <= 0) {
    return { ok: false, reason: 'Requires at least 1 heat production', effectiveCost };
  }
  if (card.bespoke === 'land_claim') {
    const valid = state.spaces.filter(
      (s) => s.spaceType === 'land' && !s.noctis && !s.tile && !s.claimedBy,
    );
    if (valid.length === 0) {
      return { ok: false, reason: 'No unclaimed land spaces left', effectiveCost };
    }
  }
  if (card.bespoke === 'robotic_workforce') {
    const eligible = player.tableau.some((id) => {
      const c = getCardOrThrow(id);
      if (!c.tags.includes('building') && !c.tags.includes('wild')) return false;
      const prodOps = (c.onPlay ?? []).filter((e) => e.op === 'production');
      if (prodOps.length === 0) return false;
      return prodOps.every((op) => {
        if (op.op !== 'production') return true;
        return Object.entries(op.delta).every(([r, d]) => {
          if (!d || d >= 0) return true;
          const min = r === 'megacredits' ? -5 : 0;
          return player.production[r as Resource] + d >= min;
        });
      });
    });
    if (!eligible) {
      return { ok: false, reason: 'No eligible Building card production to copy', effectiveCost };
    }
  }

  return { ok: true, effectiveCost };
}
