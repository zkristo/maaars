import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import { countCardTags } from './modifiers';
import { GameState } from './state';

export type ObservableDomainEvent =
  | { kind: 'cardPlayed'; actorId: string; card: CardDef }
  | { kind: 'tilePlaced'; actorId: string; tileKind: string; spaceType?: 'land' | 'ocean' | 'colony' }
  | { kind: 'placementBonusGained'; actorId: string; bonusResources: Resource[] }
  | { kind: 'standardProjectUsed'; actorId: string; projectId: string; baseCost: number };

function isNonNegativeVp(card: CardDef): boolean {
  if (card.vp === undefined) return false;
  if (typeof card.vp === 'number') return card.vp >= 0;
  // Dynamic VP cards (e.g. Search for Life, Birds, Jovian VP, etc.) are non-negative
  return true;
}

/**
 * Derives active observers dynamically from players' corporations and tableaus
 * (never stored as subscriptions) and enqueues matching reactions onto
 * `state.reactionQueue` in active-player-first clockwise turn order.
 */
export function emitGameEvent(state: GameState, event: ObservableDomainEvent): void {
  const n = state.players.length;
  for (let offset = 0; offset < n; offset++) {
    const player = state.players[(state.activePlayerIndex + offset) % n];
    const activeCardIds: string[] = [];
    if (player.corporationId) activeCardIds.push(player.corporationId);
    activeCardIds.push(...player.tableau);

    for (const sourceCardId of activeCardIds) {
      const sourceCard = getCardOrThrow(sourceCardId);
      if (!sourceCard.observers || sourceCard.observers.length === 0) continue;

      for (const obs of sourceCard.observers) {
        if (obs.actor === 'self' && player.id !== event.actorId) continue;

        if (event.kind === 'cardPlayed') {
          if (obs.on === 'cardPlayed') {
            if (obs.where?.cardType && event.card.type !== obs.where.cardType) continue;
            if (
              obs.where?.minBaseCost !== undefined &&
              (event.card.cost ?? 0) < obs.where.minBaseCost
            ) {
              continue;
            }
            if (obs.where?.hasNonNegativeVp && !isNonNegativeVp(event.card)) continue;

            if (obs.forEachMatchingTag && obs.forEachMatchingTag.length > 0) {
              let matches = 0;
              for (const t of obs.forEachMatchingTag) {
                matches += countCardTags(event.card, t);
              }
              for (let i = 0; i < matches; i++) {
                state.reactionQueue.push({
                  sourceCardId,
                  ownerId: player.id,
                  eventCardId: event.card.id,
                  effects: obs.effects,
                });
              }
            } else {
              state.reactionQueue.push({
                sourceCardId,
                ownerId: player.id,
                eventCardId: event.card.id,
                effects: obs.effects,
              });
            }
          } else if (obs.on === 'tagAdded') {
            if (!obs.forEachMatchingTag || obs.forEachMatchingTag.length === 0) continue;
            let matches = 0;
            for (const t of obs.forEachMatchingTag) {
              matches += countCardTags(event.card, t);
            }
            for (let i = 0; i < matches; i++) {
              state.reactionQueue.push({
                sourceCardId,
                ownerId: player.id,
                eventCardId: event.card.id,
                effects: obs.effects,
              });
            }
          }
        } else if (event.kind === 'tilePlaced' && obs.on === 'tilePlaced') {
          const normalizedTile = event.tileKind === 'capital' ? 'city' : event.tileKind;
          if (obs.where?.tile && normalizedTile !== obs.where.tile) continue;
          if (obs.where?.onMarsOnly && event.spaceType === 'colony') continue;
          state.reactionQueue.push({
            sourceCardId,
            ownerId: player.id,
            effects: obs.effects,
          });
        } else if (
          event.kind === 'placementBonusGained' &&
          obs.on === 'placementBonusGained'
        ) {
          const wanted = obs.where?.bonusResources ?? [];
          if (wanted.length === 0 || event.bonusResources.some((r) => wanted.includes(r))) {
            state.reactionQueue.push({
              sourceCardId,
              ownerId: player.id,
              effects: obs.effects,
            });
          }
        } else if (
          event.kind === 'standardProjectUsed' &&
          obs.on === 'standardProjectUsed'
        ) {
          if (obs.where?.excludeProject && event.projectId === obs.where.excludeProject) {
            continue;
          }
          if (
            obs.where?.minBaseCost !== undefined &&
            event.baseCost < obs.where.minBaseCost
          ) {
            continue;
          }
          state.reactionQueue.push({
            sourceCardId,
            ownerId: player.id,
            effects: obs.effects,
          });
        }
      }
    }
  }
}
