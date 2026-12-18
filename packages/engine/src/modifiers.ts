import {
  CardDef,
  CardResource,
  Effect,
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
      if (!mod.tag) {
        discount += mod.amount;
      } else if (mod.perTag) {
        discount += mod.amount * countCardTags(card, mod.tag);
      } else if (card.tags.includes(mod.tag)) {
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

  const trimExcessBasicCurrency = () => {
    if (remaining < 0) {
      const refundHeat = Math.min(pay.heat, -remaining);
      pay.heat -= refundHeat;
      remaining += refundHeat;
      if (remaining < 0) {
        const refundMc = Math.min(pay.megacredits, -remaining);
        pay.megacredits -= refundMc;
        remaining += refundMc;
      }
    }
  };

  // If still short on exact change, allow spending 1 extra steel/titanium/microbe
  if (remaining > 0 && caps.canUseSteel && pay.steel < player.stock.steel) {
    pay.steel++;
    remaining -= caps.steelValue;
    trimExcessBasicCurrency();
  }
  if (remaining > 0 && caps.canUseTitanium && pay.titanium < player.stock.titanium) {
    pay.titanium++;
    remaining -= caps.titaniumValue;
    trimExcessBasicCurrency();
  }
  if (remaining > 0 && caps.microbeValue > 0 && pay.microbes < caps.availableMicrobes) {
    pay.microbes++;
    remaining -= caps.microbeValue;
    trimExcessBasicCurrency();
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

  const overpay = totalPaid - options.cost;
  if (overpay > 0) {
    if (pay.megacredits > 0 || pay.heat > 0) {
      return { ok: false, reason: 'Cannot overpay with M€ or Heat' };
    }
    if (
      (pay.steel > 0 && overpay >= caps.steelValue) ||
      (pay.titanium > 0 && overpay >= caps.titaniumValue) ||
      (pay.microbes > 0 && caps.microbeValue > 0 && overpay >= caps.microbeValue)
    ) {
      return { ok: false, reason: 'Payment includes unnecessary excess resources' };
    }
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

/**
 * Return the production-box effects copied by Robotic Workforce for a given card in play,
 * or null if the card is ineligible or its negative production delta cannot be satisfied.
 */
export function getRoboticWorkforceProductionEffects(
  state: GameState,
  playerId: string,
  targetCardId: string,
): Effect[] | null {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;
  if (targetCardId !== player.corporationId && !player.tableau.includes(targetCardId)) {
    return null;
  }

  const c = getCardOrThrow(targetCardId);
  if (!c.tags.includes('building') && !c.tags.includes('wild')) return null;

  let prodOps: Effect[];
  if (targetCardId === 'mining_area' || targetCardId === 'mining_rights') {
    const sp = state.spaces.find(
      (s) => s.tile?.kind === targetCardId && s.tile.ownerId === playerId,
    );
    const res =
      sp?.tile?.miningResource ??
      (sp?.bonuses.includes('titanium')
        ? 'titanium'
        : sp?.bonuses.includes('steel')
          ? 'steel'
          : null);
    if (!res) return null;
    prodOps = [{ op: 'production', delta: { [res]: 1 } }];
  } else {
    prodOps = (c.onPlay ?? []).filter(
      (e) => e.op === 'production' || e.op === 'scaledProduction',
    );
    if (prodOps.length === 0) return null;
  }

  const validNegatives = prodOps.every((op) => {
    if (op.op !== 'production') return true;
    return Object.entries(op.delta).every(([r, d]) => {
      if (!d || d >= 0) return true;
      const min = r === 'megacredits' ? -5 : 0;
      return player.production[r as Resource] + d >= min;
    });
  });

  return validNegatives ? prodOps : null;
}

/**
 * Return `<ownerPlayerId>::<cardId>` keys for all cards from which `actorPlayerId`
 * may remove a `resourceType` token (including self-owned cards other than `sourceCardId`
 * and Pets, while respecting Protected Habitats for opponents only).
 */
export function getRemovableCardResourceTargets(
  state: GameState,
  actorPlayerId: string,
  resourceType: CardResource,
  sourceCardId?: string,
): string[] {
  if (state.options.soloMode) return [];
  const candidateCardIds: string[] = [];
  for (const p of state.players) {
    if (p.id !== actorPlayerId && isProtectedFromAttack(state, p.id, resourceType)) {
      continue;
    }
    for (const cid of p.tableau) {
      if (p.id === actorPlayerId && cid === sourceCardId) continue;
      if (cid === 'pets' && resourceType === 'animal') continue;
      const c = getCardOrThrow(cid);
      if (c.resourceType !== resourceType) continue;
      if ((p.cardResources[cid] ?? 0) > 0) {
        candidateCardIds.push(`${p.id}::${cid}`);
      }
    }
  }
  return candidateCardIds;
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

  // Viral Enhancers grants +1 plant before onPlay plant loss on non-resource plant cards (e.g. Moss / Nitrophilic Moss)
  const viralPlantBonus =
    player.tableau.includes('viral_enhancers') && !card.resourceType
      ? countCardTags(card, 'plant') +
        countCardTags(card, 'microbe') +
        countCardTags(card, 'animal')
      : 0;

  // Same-card production gains can raise self-production before targetOpponentProduction (e.g. Energy Tapping)
  const selfProdGain: Partial<Record<Resource, number>> = {};
  for (const eff of card.onPlay ?? []) {
    if (eff.op === 'production') {
      for (const [res, delta] of Object.entries(eff.delta)) {
        if (delta !== undefined && delta > 0) {
          const r = res as Resource;
          selfProdGain[r] = (selfProdGain[r] ?? 0) + delta;
        }
      }
    }
  }

  // Check self-stock costs, self-production reductions, mandatory attacks & tile placements
  for (const eff of card.onPlay ?? []) {
    if (eff.op === 'stock') {
      for (const [res, delta] of Object.entries(eff.delta)) {
        if (delta === undefined || delta >= 0) continue;
        const r = res as Resource;
        const bonus = r === 'plants' ? viralPlantBonus : 0;
        if (player.stock[r] + bonus + delta < 0) {
          return {
            ok: false,
            reason: `Requires ${Math.abs(delta)} ${r}`,
            effectiveCost,
          };
        }
      }
    } else if (eff.op === 'production') {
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
    } else if (eff.op === 'targetOpponentProduction') {
      if (!state.options.soloMode && eff.mandatory !== false) {
        const minAllowed = eff.resource === 'megacredits' ? -5 : 0;
        const selfGain = selfProdGain[eff.resource] ?? 0;
        const hasEligibleTarget = state.players.some((p) => {
          const baseProd =
            p.id === playerId
              ? p.production[eff.resource] + selfGain
              : p.production[eff.resource];
          return baseProd - eff.amount >= minAllowed;
        });
        if (!hasEligibleTarget) {
          return {
            ok: false,
            reason: `Requires any player to have ${eff.amount} ${eff.resource} production`,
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
    const pool = [...(player.corporationId ? [player.corporationId] : []), ...player.tableau];
    const eligible = pool.some(
      (id) => getRoboticWorkforceProductionEffects(state, playerId, id) !== null,
    );
    if (!eligible) {
      return { ok: false, reason: 'No eligible Building card production to copy', effectiveCost };
    }
  }

  return { ok: true, effectiveCost };
}

/**
 * Return the M€ cost printed on a Prelude card (0 if free).
 */
export function getPreludeMcCost(card: CardDef): number {
  if (card.type !== 'prelude' || !card.onPlay) return 0;
  let cost = 0;
  for (const eff of card.onPlay) {
    if (eff.op === 'stock' && eff.delta.megacredits && eff.delta.megacredits < 0) {
      cost += Math.abs(eff.delta.megacredits);
    }
  }
  return cost;
}

/**
 * Check whether a Prelude card can be legally played right now (accounting for Helion Heat
 * payment on M€-costing Preludes and Eccentric Sponsor having a playable card in hand).
 */
export function canPlayPreludeCard(
  state: GameState,
  playerId: string,
  card: CardDef,
): { ok: boolean; reason?: string; mcCost: number } {
  const player = state.players.find((p) => p.id === playerId);
  const mcCost = getPreludeMcCost(card);
  if (!player) return { ok: false, reason: 'Player not found', mcCost };

  if (mcCost > 0) {
    const caps = getPaymentCapabilities(state, playerId, { cost: mcCost });
    if (caps.maxSpendable < mcCost) {
      return { ok: false, reason: `Requires ${mcCost} M€`, mcCost };
    }
  }

  if (card.requirements) {
    const reqWithoutMc: RequirementSpec = { ...card.requirements };
    if (reqWithoutMc.minStock && mcCost > 0) {
      const { megacredits: _ignoredMc, ...otherStock } = reqWithoutMc.minStock;
      reqWithoutMc.minStock = Object.keys(otherStock).length > 0 ? otherStock : undefined;
    }
    const reqCheck = checkRequirementSpec(state, playerId, reqWithoutMc, card.id);
    if (!reqCheck.ok) {
      return { ok: false, reason: reqCheck.reason, mcCost };
    }
  }

  for (const eff of card.onPlay ?? []) {
    if (eff.op === 'production') {
      for (const [res, delta] of Object.entries(eff.delta)) {
        if (delta === undefined || delta >= 0) continue;
        const r = res as Resource;
        const minAllowed = r === 'megacredits' ? -5 : 0;
        if (player.production[r] + delta < minAllowed) {
          return { ok: false, reason: `Requires ${Math.abs(delta)} ${r} production`, mcCost };
        }
      }
    }
  }

  if (card.bespoke === 'eccentric_sponsor') {
    const tempState: GameState = {
      ...state,
      players: state.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              transientModifiers: [
                ...p.transientModifiers,
                { kind: 'cardDiscount', amount: 25 },
              ],
            }
          : p,
      ),
    };
    const hasPlayable = player.hand.some((id) =>
      canPlayProjectCard(tempState, playerId, getCardOrThrow(id)).ok,
    );
    if (!hasPlayable) {
      return { ok: false, reason: 'No playable card in hand for Eccentric Sponsor', mcCost };
    }
  }

  return { ok: true, mcCost };
}

/**
 * Single source of truth determining whether a player can activate a repeatable 1/Gen action.
 */
export function canUseCardAction(
  state: GameState,
  playerId: string,
  cardId: string,
): { ok: boolean; reason?: string } {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Player not found' };
  const isCorp = player.corporationId === cardId;
  if (!isCorp && !player.tableau.includes(cardId)) {
    return { ok: false, reason: 'Card is not in play.' };
  }
  if (player.usedActionCardIds.includes(cardId)) {
    return { ok: false, reason: 'Action already used this generation.' };
  }

  const card = getCardOrThrow(cardId);
  if (card.bespoke === 'unmi') {
    if (!player.trRaisedThisGeneration) {
      return { ok: false, reason: 'TR was not raised this generation' };
    }
    if (getPaymentCapabilities(state, playerId, { cost: 3 }).maxSpendable < 3) {
      return { ok: false, reason: 'Requires 3 M€' };
    }
    return { ok: true };
  }
  if (card.bespoke === 'robinson_industries') {
    if (getPaymentCapabilities(state, playerId, { cost: 4 }).maxSpendable < 4) {
      return { ok: false, reason: 'Requires 4 M€' };
    }
    return { ok: true };
  }
  if (card.bespoke === 'power_infrastructure') {
    if (player.stock.energy < 1) {
      return { ok: false, reason: 'Requires at least 1 Energy' };
    }
    return { ok: true };
  }
  if (card.bespoke === 'search_for_life') {
    if (getPaymentCapabilities(state, playerId, { cost: 1 }).maxSpendable < 1) {
      return { ok: false, reason: 'Requires 1 M€' };
    }
    return { ok: true };
  }

  if (!card.action) return { ok: false, reason: 'Card has no repeatable action.' };

  const reqCheck = checkRequirementSpec(state, playerId, card.action.requires, card.id);
  if (!reqCheck.ok) return { ok: false, reason: reqCheck.reason };

  const cost = card.action.cost;
  if (cost?.removeResourceOnSelf && (player.cardResources[card.id] ?? 0) < cost.removeResourceOnSelf) {
    return { ok: false, reason: 'Not enough resources on card.' };
  }

  const stockCost = cost?.stock ?? {};
  const mcCost = stockCost.megacredits ?? 0;
  for (const [k, v] of Object.entries(stockCost)) {
    if (k === 'megacredits' || v === undefined) continue;
    if (player.stock[k as keyof PlayerState['stock']] < v) {
      return { ok: false, reason: `Requires ${v} ${k}.` };
    }
  }
  if (
    mcCost > 0 &&
    getPaymentCapabilities(state, playerId, {
      cost: mcCost,
      allowSteel: cost?.canUseSteel,
      allowTitanium: cost?.canUseTitanium,
    }).maxSpendable < mcCost
  ) {
    return { ok: false, reason: `Requires ${mcCost} M€.` };
  }

  const firstEff = card.action.effects[0];
  if (
    !state.options.soloMode &&
    firstEff?.op === 'removeCardResource' &&
    firstEff.target === 'anyCard' &&
    firstEff.resourceType
  ) {
    if (getRemovableCardResourceTargets(state, playerId, firstEff.resourceType, card.id).length === 0) {
      return { ok: false, reason: `No valid ${firstEff.resourceType} resource target in play.` };
    }
  }

  if (
    card.action.effects.length === 1 &&
    firstEff?.op === 'addCardResource' &&
    firstEff.target === 'chooseOwnCard'
  ) {
    const hasMatch = player.tableau.some((id) => {
      const c = getCardOrThrow(id);
      if (!c.resourceType) return false;
      if (firstEff.resourceType && c.resourceType !== firstEff.resourceType) return false;
      if (firstEff.tagFilter && !c.tags.includes(firstEff.tagFilter)) return false;
      if (firstEff.minExisting !== undefined && (player.cardResources[id] ?? 0) < firstEff.minExisting) {
        return false;
      }
      return true;
    });
    if (!hasMatch) {
      return {
        ok: false,
        reason: `No eligible ${firstEff.resourceType ?? 'resource'} card in play.`,
      };
    }
  }

  if (
    card.action.effects.length === 1 &&
    firstEff?.op === 'placeTile' &&
    firstEff.tile === 'ocean' &&
    state.globals.oceansPlaced >= 9
  ) {
    return { ok: false, reason: 'All 9 oceans have already been placed.' };
  }

  if (card.action.effects.length === 1 && firstEff?.op === 'chooseOne') {
    const hasLegalOption = firstEff.options.some((opt) => {
      if (!checkRequirementSpec(state, playerId, opt.requires, card.id).ok) return false;
      if (opt.cost?.removeResourceOnSelf && (player.cardResources[card.id] ?? 0) < opt.cost.removeResourceOnSelf) {
        return false;
      }
      if (opt.cost?.stock) {
        for (const [res, amt] of Object.entries(opt.cost.stock)) {
          if (amt !== undefined && player.stock[res as Resource] < amt) return false;
        }
      }
      if (
        opt.effects.length === 1 &&
        opt.effects[0].op === 'addCardResource' &&
        opt.effects[0].target === 'chooseOwnCard'
      ) {
        const addEff = opt.effects[0];
        const hasMatch = player.tableau.some((id) => getCardOrThrow(id).resourceType === addEff.resourceType);
        if (!hasMatch) return false;
      }
      return true;
    });
    if (!hasLegalOption) {
      return { ok: false, reason: 'No legal option available for this card action.' };
    }
  }

  return { ok: true };
}
