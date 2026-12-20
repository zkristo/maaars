import { useEffect } from 'react';
import { CARDS_BY_ID } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { getFullCardImageUrl } from '../components/CardView';

const preloadedUrls = new Set<string>();

/**
 * Collect unique IDs for cards currently active in play, hands, events, or offers.
 */
export function collectActiveCardIds(view: PlayerView | null): string[] {
  if (!view) return [];
  const ids = new Set<string>();

  for (const player of view.players) {
    if (player.corporationId) ids.add(player.corporationId);
    for (const id of player.tableau) ids.add(id);
    for (const id of player.playedEvents) ids.add(id);
  }

  const priv = view.viewerPrivate;
  if (priv) {
    for (const id of priv.hand) ids.add(id);
    for (const id of priv.preludeHand) ids.add(id);
    for (const id of priv.playedEvents) ids.add(id);
    for (const id of priv.draftHand) ids.add(id);
    for (const id of priv.researchOffer) ids.add(id);
    if (priv.setupOffer) {
      for (const id of priv.setupOffer.corporationIds) ids.add(id);
      for (const id of priv.setupOffer.preludeIds) ids.add(id);
      for (const id of priv.setupOffer.projectIds) ids.add(id);
    }
  }

  return Array.from(ids);
}

/**
 * Gently preload full-resolution card scans in the background strictly for cards active in the current game.
 */
export function usePreloadActiveCardScans(view: PlayerView | null): void {
  const activeIds = collectActiveCardIds(view);
  const activeKey = activeIds.join(',');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof Image === 'undefined' || !activeKey) return;

    const pendingUrls: string[] = [];
    for (const id of activeKey.split(',')) {
      const card = CARDS_BY_ID[id];
      if (!card) continue;
      const url = getFullCardImageUrl(card);
      if (!preloadedUrls.has(url)) {
        pendingUrls.push(url);
      }
    }

    if (pendingUrls.length === 0) return;

    let cancelled = false;
    let index = 0;
    let timerId: number | null = null;
    const BATCH_SIZE = 4;

    const pumpNextBatch = () => {
      if (cancelled || index >= pendingUrls.length) return;
      const end = Math.min(pendingUrls.length, index + BATCH_SIZE);
      for (; index < end; index++) {
        const url = pendingUrls[index];
        if (!preloadedUrls.has(url)) {
          preloadedUrls.add(url);
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
        }
      }
      if (index < pendingUrls.length) {
        timerId = window.setTimeout(pumpNextBatch, 140);
      }
    };

    timerId = window.setTimeout(pumpNextBatch, 250);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [activeKey]);
}
