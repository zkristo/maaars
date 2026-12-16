import { CardDef, getCardOrThrow, STANDARD_PROJECTS_BY_ID, StandardProjectDef } from '@maaars/cards';
import {
  canPlayProjectCard,
  getEffectiveStandardProjectCost,
  getPaymentCapabilities,
  PaymentCapabilities,
  PaymentSpec,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import type { PaymentTarget } from '../store/useTabletopUiStore';
import { canActivateCardAction, getCardActionCostInfo, viewToQueryState } from './viewHelpers';

export type PaymentWellKey = 'megacredits' | 'steel' | 'titanium' | 'heat';

export const ZERO_PAYMENT: PaymentSpec = {
  megacredits: 0,
  steel: 0,
  titanium: 0,
  heat: 0,
  microbes: 0,
};

export interface ResolvedPaymentContext {
  target: PaymentTarget;
  title: string;
  subtitle: string;
  actionLabel: string;
  card: CardDef | null;
  standardProject: StandardProjectDef | null;
  cost: number;
  baseCost: number | null;
  caps: PaymentCapabilities;
  reserveHeat: number;
  isBespokeMc: boolean;
  unitValues: Record<PaymentWellKey, number>;
  maxAmounts: Record<PaymentWellKey, number>;
  buildCommand: (payment: PaymentSpec) => PlayerCommand;
}

/**
 * Compute total M€ value covered by the current payment cube allocation.
 */
export function computePaidTotal(
  payment: PaymentSpec,
  caps: PaymentCapabilities,
): number {
  return (
    payment.megacredits +
    payment.steel * caps.steelValue +
    payment.titanium * caps.titaniumValue +
    payment.heat +
    payment.microbes * caps.microbeValue
  );
}

/**
 * Compute the updated cube allocation for a resource well without wasting extra cubes.
 */
export function computeNextWellAllocation(
  current: number,
  maxStock: number,
  unitValue: number,
  remainingNeed: number,
  delta: 1 | 5 | 10 | 'all',
): number {
  const remainingStock = Math.max(0, maxStock - current);
  if (remainingStock <= 0 || remainingNeed <= 0) return current;
  const maxUseful = Math.ceil(remainingNeed / Math.max(1, unitValue));
  const add =
    delta === 'all'
      ? Math.min(remainingStock, maxUseful)
      : Math.min(delta, remainingStock, maxUseful);
  return current + add;
}

/**
 * Resolve capabilities, constraints, and command builder for a card, standard project, or tap action payment.
 */
export function resolvePaymentContext(
  view: PlayerView,
  target: PaymentTarget,
): ResolvedPaymentContext | null {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (!viewer) return null;

  const activePlayer = view.players[view.activePlayerIndex];
  const isViewerTurn = activePlayer?.id === viewer.id;
  if (!isViewerTurn || view.pendingPrompt || view.phase !== 'ACTION_PHASE') {
    return null;
  }

  const queryState = viewToQueryState(view);

  if (target.kind === 'projectCard') {
    if (!view.viewerPrivate?.hand.includes(target.cardId)) return null;
    const card = getCardOrThrow(target.cardId);
    const check = canPlayProjectCard(queryState, viewer.id, card);
    if (!check.ok) return null;

    const reserveHeat = card.id === 'local_heat_trapping' ? 5 : 0;
    const caps = getPaymentCapabilities(queryState, viewer.id, {
      cost: check.effectiveCost,
      tags: card.tags,
      reserveHeat,
    });

    return {
      target,
      title: card.name,
      subtitle: 'Play Project Card',
      actionLabel: 'Play Card',
      card,
      standardProject: null,
      cost: check.effectiveCost,
      baseCost: card.cost ?? null,
      caps,
      reserveHeat,
      isBespokeMc: false,
      unitValues: {
        megacredits: 1,
        steel: caps.steelValue,
        titanium: caps.titaniumValue,
        heat: 1,
      },
      maxAmounts: {
        megacredits: Math.max(0, viewer.stock.megacredits),
        steel: caps.canUseSteel ? Math.max(0, viewer.stock.steel) : 0,
        titanium: caps.canUseTitanium ? Math.max(0, viewer.stock.titanium) : 0,
        heat: caps.canUseHeat ? Math.max(0, viewer.stock.heat - reserveHeat) : 0,
      },
      buildCommand: (payment) => ({
        type: 'PLAY_CARD',
        playerId: viewer.id,
        cardId: card.id,
        payment,
      }),
    };
  }

  if (target.kind === 'standardProject') {
    const sp = STANDARD_PROJECTS_BY_ID[target.projectId];
    if (!sp || sp.id === 'sell_patents') return null;
    if (sp.id === 'aquifer' && view.globals.oceansPlaced >= 9) return null;
    if (sp.id === 'asteroid' && view.globals.temperature >= 8) return null;

    const effCost = getEffectiveStandardProjectCost(queryState, viewer.id, sp.id);
    const caps = getPaymentCapabilities(queryState, viewer.id, { cost: effCost });
    if (caps.maxSpendable < effCost) return null;

    return {
      target,
      title: sp.name,
      subtitle: 'Standard Project',
      actionLabel: 'Confirm',
      card: null,
      standardProject: sp,
      cost: effCost,
      baseCost: sp.cost,
      caps,
      reserveHeat: 0,
      isBespokeMc: false,
      unitValues: {
        megacredits: 1,
        steel: caps.steelValue,
        titanium: caps.titaniumValue,
        heat: 1,
      },
      maxAmounts: {
        megacredits: Math.max(0, viewer.stock.megacredits),
        steel: 0,
        titanium: 0,
        heat: caps.canUseHeat ? Math.max(0, viewer.stock.heat) : 0,
      },
      buildCommand: (payment) => ({
        type: 'STANDARD_PROJECT',
        playerId: viewer.id,
        projectId: sp.id,
        payment,
      }),
    };
  }

  const card = getCardOrThrow(target.cardId);
  if (!canActivateCardAction(view, card, true)) return null;
  const costInfo = getCardActionCostInfo(card);
  if (costInfo.mcCost <= 0) return null;

  const caps = getPaymentCapabilities(queryState, viewer.id, {
    cost: costInfo.mcCost,
    allowSteel: costInfo.allowSteel,
    allowTitanium: costInfo.allowTitanium,
    allowHeat: !costInfo.isBespokeMc,
  });

  if (caps.maxSpendable < costInfo.mcCost) return null;

  return {
    target,
    title: card.name,
    subtitle: 'Card Action (1/Gen)',
    actionLabel: 'Activate',
    card,
    standardProject: null,
    cost: costInfo.mcCost,
    baseCost: costInfo.mcCost,
    caps,
    reserveHeat: 0,
    isBespokeMc: costInfo.isBespokeMc,
    unitValues: {
      megacredits: 1,
      steel: caps.steelValue,
      titanium: caps.titaniumValue,
      heat: 1,
    },
    maxAmounts: {
      megacredits: Math.max(0, viewer.stock.megacredits),
      steel: caps.canUseSteel ? Math.max(0, viewer.stock.steel) : 0,
      titanium: caps.canUseTitanium ? Math.max(0, viewer.stock.titanium) : 0,
      heat: caps.canUseHeat ? Math.max(0, viewer.stock.heat) : 0,
    },
    buildCommand: (payment) => ({
      type: 'USE_CARD_ACTION',
      playerId: viewer.id,
      cardId: card.id,
      payment: costInfo.isBespokeMc ? undefined : payment,
    }),
  };
}
