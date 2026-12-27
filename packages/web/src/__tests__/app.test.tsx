// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import {
  createGame,
  getNeighbors,
  PLAYER_COLORS,
  projectForPlayer,
} from '@maaars/engine';
import { App } from '../App';
import {
  CardSelectPromptOverlay,
  PlayedCardGridOverlay,
} from '../components/CardGridOverlay';
import { CardLightbox } from '../components/CardLightbox';
import {
  buildWsrvCardUrl,
  CardView,
  getFullCardImageUrl,
  getSmallCardImageUrl,
} from '../components/CardView';
import { getCqwTierSizes, ResourceCubeCluster } from '../components/BoardCubes';
import { MarsBoardStage } from '../components/MarsBoardStage';
import { SetupModal } from '../components/PhaseOverlays';
import { decomposeResourceCubes, PlayerBoardMat } from '../components/PlayerBoardMat';
import { PlayerMatPager } from '../components/PlayerMatPager';
import {
  PlayedActionsColumn,
  PlayedCardsArea,
  PlayedCorpPreludeStack,
} from '../components/PlayedCardsArea';
import {
  extractTabletopActivities,
  TabletopActivityLayer,
} from '../components/TabletopActivityLayer';
import { collectActiveCardIds } from '../hooks/usePreloadActiveCardScans';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { BOARD_W } from '../utils/boardGeometry';
import { CARD_EFFECT_AREA_END_PCT, getCardRedArrowPos } from '../utils/cardLayoutGeometry';
import { cardHasRepeatableAction } from '../utils/viewHelpers';
import {
  CARD_LANDSCAPE_CUBE_CQW,
  CARD_ON_MAT_CQW,
  CARD_PORTRAIT_CUBE_CQW,
  MAT_CUBE_CQW,
  MAT_PROD_CUBE_PX,
} from '../utils/physicalProportions';
import { appendThrownCubes, computeNextWellAllocation } from '../utils/paymentHelpers';
import {
  buildWsrvAssetUrl,
  buildWsrvCropUrl,
  CARD_CROPPED_TILE_SPECS,
  TABLETOP_ASSET_URLS,
} from '../utils/tabletopAssets';

describe('@maaars/web tabletop UI', () => {
  beforeEach(() => {
    useTabletopUiStore.getState().resetUi();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('renders small cards with low-res wsrv thumbnail, unified SVG player cube, opaque resource cubes, and zero dimming', () => {
    const card = CARDS_BY_ID.physics_complex;
    const { container } = render(
      <CardView
        card={card}
        size="sm"
        effectiveCost={10}
        resourceCount={16}
        actionUsed
        lockedReason="Need 20 M€"
        playerColor="blue"
      />,
    );

    const rootEl = container.firstElementChild as HTMLElement;
    expect(rootEl.className).not.toContain('opacity-65');

    // Small cards load low-resolution WebP thumbnails only (no 2x full-res srcset)
    const img = screen.getByAltText('Physics Complex') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(buildWsrvCardUrl(card.image.fullUrl, 220, 75));
    expect(img.getAttribute('srcset')).toBeNull();
    expect(getSmallCardImageUrl(card, 'stack')).toBe(buildWsrvCardUrl(card.image.fullUrl, 160, 72));

    // Real unified inline-SVG player cube replaces visible "Used" text pill, and zero Tap buttons render on card
    expect(screen.queryByTestId(/use-card-action/)).toBeNull();
    expect(screen.queryByText(/Tap ⚡/)).toBeNull();
    const usedCube = screen.getByTestId('card-used-cube');
    expect(usedCube.querySelector('svg[viewBox="0 0 40 40"]')).toBeTruthy();
    expect(usedCube.className).not.toContain('border');
    expect(usedCube.textContent).toBe('Used');

    // Real opaque 10/5/1 cubes with delicate hairline edge shadow (no thick border class)
    const resourceCubes = screen.getByTestId('card-resource-cubes');
    const goldCubes = resourceCubes.querySelectorAll('[data-cube-tier="gold"]');
    expect(goldCubes).toHaveLength(1);
    expect((goldCubes[0] as HTMLElement).style.background).toContain('0.98');
    expect((goldCubes[0] as HTMLElement).className).not.toContain('border');
    expect(resourceCubes.querySelectorAll('[data-cube-tier="silver"]')).toHaveLength(1);
    expect(resourceCubes.querySelectorAll('[data-cube-tier="copper"]')).toHaveLength(1);
  });

  it('loads full card images when inspecting (lg / showFullImage) and falls back cleanly', () => {
    const prelude = CARDS_BY_ID.allied_bank;
    const { container } = render(<CardView card={prelude} size="lg" />);

    const cardWrapper = container.firstElementChild as HTMLElement;
    expect(cardWrapper.className).toContain('w-[308px]');

    const img = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(getFullCardImageUrl(prelude));
    expect(getFullCardImageUrl(prelude)).toContain('&w=1200&');
    expect(getFullCardImageUrl(CARDS_BY_ID.birds)).toContain('&w=1000&');

    // Stage 1 failure -> Stage 2 direct Hadronikle fullUrl
    fireEvent.error(img);
    const directImg = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(directImg.getAttribute('src')).toBe(prelude.image.fullUrl);

    // Stage 2 failure -> Stage 3 schematic fallback
    fireEvent.error(directImg);
    expect(screen.getByText('Allied Bank')).toBeTruthy();
  });

  it('collects only cards active in play, hands, and offers in collectActiveCardIds', () => {
    const state = createGame({
      seed: 'preload-active-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.players[0].corporationId = 'helion';
    state.players[0].tableau = ['allied_bank', 'birds'];
    state.players[1].corporationId = 'thorgate';
    state.players[1].tableau = ['power_plant'];
    state.players[0].hand = ['ants', 'birds'];
    state.players[0].playedEvents = ['imported_hydrogen'];

    const view = projectForPlayer(state, 'p1');
    const activeIds = collectActiveCardIds(view);
    expect(activeIds).toEqual(
      expect.arrayContaining([
        'helion',
        'allied_bank',
        'birds',
        'thorgate',
        'power_plant',
        'ants',
        'imported_hydrogen',
      ]),
    );
    expect(activeIds.length).toBeLessThan(30);
    expect(collectActiveCardIds(null)).toEqual([]);
  });

  it('renders pure blurred full-card CardLightbox without JSON dump or bucket chrome', () => {
    const onClose = vi.fn();
    render(
      <CardLightbox
        card={CARDS_BY_ID.birds}
        resourceCount={2}
        actionUsed
        playerColor="yellow"
        onClose={onClose}
      />,
    );

    const dialog = screen.getByTestId('card-lightbox');
    expect(dialog.className).toContain('backdrop-blur-md');
    const img = screen.getByAltText('Birds') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(getFullCardImageUrl(CARDS_BY_ID.birds));
    expect(screen.getByTestId('card-used-cube')).toBeTruthy();
    expect(screen.getByTestId('card-resource-cubes')).toBeTruthy();
    expect(screen.queryByText(/Data-Driven Card & Trigger Definition/i)).toBeNull();
    expect(screen.queryByText(/Bucket/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Use Action/i })).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('launches full-width tabletop, slides smoothly between player mats, removes corner dots, and docks unblurred Hand at bottom', () => {
    render(<App />);

    expect(screen.getByText('MAAARS')).toBeTruthy();

    // Launcher offers no card explorer
    expect(screen.queryByText(/Explorer/i)).toBeNull();

    // Switch to Online and back to Local Tabletop, then launch
    fireEvent.click(screen.getByText(/Online Room/i));
    expect(screen.queryByText(/Launch Terraforming Mission/i)).toBeNull();
    fireEvent.click(screen.getByText(/Local Tabletop/i));
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));

    expect(screen.getByText(/Corporation & Initial Research/i)).toBeTruthy();

    // Small multi-column setup project cards render low-res thumbnails, while single-column Corps/Preludes render crisp 1200px scans
    const confirmSetupBtn = screen.getByRole('button', {
      name: /Confirm Setup & Launch/i,
    }) as HTMLButtonElement;
    expect(confirmSetupBtn.disabled).toBe(true);
    expect(document.querySelectorAll('[data-card-id].ring-amber-400')).toHaveLength(0);
    expect(screen.getByText('—')).toBeTruthy();

    const setupGrids = screen.getAllByTestId('card-grid');
    expect(setupGrids).toHaveLength(3);
    const setupCards = document.querySelectorAll('[data-card-id]');
    expect(setupCards.length).toBeGreaterThanOrEqual(5);
    const multiGridImgs = Array.from(
      document.querySelectorAll('[data-grid-columns="multi"] [data-card-id] img'),
    ) as HTMLImageElement[];
    expect(multiGridImgs.length).toBeGreaterThanOrEqual(5);
    expect(
      multiGridImgs.every(
        (img) => !img.src.includes('&w=1000&') && !img.src.includes('&w=1200&'),
      ),
    ).toBe(true);
    const singleGridImgs = Array.from(
      document.querySelectorAll('[data-grid-columns="single"] [data-card-id] img'),
    ) as HTMLImageElement[];
    expect(singleGridImgs.length).toBeGreaterThanOrEqual(2);
    expect(singleGridImgs.every((img) => img.src.includes('&w=1200&'))).toBe(true);

    // Select 1 Corporation, 2 Preludes, and 5 initial Project cards
    fireEvent.click(setupGrids[0].querySelectorAll('[data-card-id]')[0]);
    const preludeOfferCards = setupGrids[1].querySelectorAll('[data-card-id]');
    fireEvent.click(preludeOfferCards[0]);
    fireEvent.click(preludeOfferCards[1]);
    for (let i = 1; i <= 5; i++) {
      fireEvent.click(setupCards[setupCards.length - i]);
    }
    expect(confirmSetupBtn.disabled).toBe(false);
    fireEvent.click(confirmSetupBtn);

    // Fullscreen Prelude modal opens with single-column full-res landscape scans (no contextual bottom sheet)
    const preludeModal = screen.getByTestId('prelude-play-modal');
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();
    const preludeGrid = within(preludeModal).getByTestId('card-grid');
    expect(preludeGrid.getAttribute('data-grid-columns')).toBe('single');
    const preludeImgs = Array.from(preludeGrid.querySelectorAll('img')) as HTMLImageElement[];
    expect(preludeImgs).toHaveLength(2);
    expect(preludeImgs.every((img) => img.src.includes('&w=1200&'))).toBe(true);

    // Peek at the board to test tabletop gestures and reopen button
    fireEvent.click(screen.getByTestId('offer-hide-btn'));
    expect(screen.queryByTestId('prelude-play-modal')).toBeNull();
    expect(screen.getByTestId('offer-reopen-btn')).toBeTruthy();

    // Corner dots, bottom bar, peeking strip, and Mission Log are gone
    expect(screen.queryByTestId('tabletop-corner-menu-btn')).toBeNull();
    expect(screen.queryByTestId('tabletop-corner-menu')).toBeNull();
    expect(screen.queryByText(/Mission Log/i)).toBeNull();
    expect(screen.queryByTestId('tabletop-bottom-bar')).toBeNull();
    expect(screen.queryByTestId('mobile-tab-hand')).toBeNull();
    expect(screen.queryByRole('button', { name: /Zoom in/i })).toBeNull();
    expect(document.querySelector('.tabletop-column-fit')).toBeNull();

    expect(document.querySelector('header')).toBeNull();
    expect(screen.getByTestId('tabletop-stage')).toBeTruthy();
    expect(screen.getByAltText('Original Tharsis Board')).toBeTruthy();
    expect(PLAYER_COLORS[0]).toBe('yellow');

    // PlayerMatPager slides smoothly across player mats on left/right horizontal swipes
    const pager = screen.getByTestId('player-mat-pager');
    const pagerTrack = screen.getByTestId('player-mat-pager-track');
    expect(pagerTrack.style.transition).toContain('transform 320ms');
    expect(pager.getAttribute('data-active-player-index')).toBe('0');
    expect(pager.getAttribute('data-inspected-player-id')).toBe('p1');

    const playerMat = screen.getAllByTestId('player-board-mat')[0];
    fireEvent.touchStart(playerMat, {
      touches: [{ clientX: 280, clientY: 420 }],
    });
    const pagerLeftNotPrevented = fireEvent.touchMove(playerMat, {
      touches: [{ clientX: 130, clientY: 422 }],
    });
    expect(pagerLeftNotPrevented).toBe(false);
    fireEvent.touchEnd(playerMat, {
      changedTouches: [{ clientX: 130, clientY: 422 }],
    });
    expect(pager.getAttribute('data-active-player-index')).toBe('1');
    expect(pager.getAttribute('data-inspected-player-id')).toBe('p2');
    expect(pagerTrack.style.transform).toContain('-100%');

    // Swipe right slides back to player 0
    fireEvent.touchStart(playerMat, {
      touches: [{ clientX: 130, clientY: 420 }],
    });
    fireEvent.touchMove(playerMat, {
      touches: [{ clientX: 280, clientY: 422 }],
    });
    fireEvent.touchEnd(playerMat, {
      changedTouches: [{ clientX: 280, clientY: 422 }],
    });
    expect(pager.getAttribute('data-active-player-index')).toBe('0');
    expect(pagerTrack.style.transform).toContain('0%');

    const carouselOverlay = screen.getByTestId('hand-carousel-overlay');
    expect(carouselOverlay.getAttribute('data-hand-open')).toBe('false');
    expect(carouselOverlay.className).toContain('bottom-0');
    expect(carouselOverlay.className).not.toContain('inset-0');
    expect(document.querySelector('div.fixed.inset-0.backdrop-blur-sm')).toBeNull();

    // Swiping UP directly on the Player Mat opens the bottom-docked Hand strip smoothly
    fireEvent.touchStart(playerMat, {
      touches: [{ clientX: 180, clientY: 520 }],
    });
    const openSwipeNotPrevented = fireEvent.touchMove(playerMat, {
      touches: [{ clientX: 180, clientY: 420 }],
    });
    expect(openSwipeNotPrevented).toBe(false);
    fireEvent.touchEnd(playerMat, {
      changedTouches: [{ clientX: 180, clientY: 420 }],
    });

    expect(carouselOverlay.getAttribute('data-hand-open')).toBe('true');
    expect(document.querySelector('div.fixed.inset-0.backdrop-blur-sm')).toBeNull();

    // Pure bottom wheel carousel: low-res card images, no filter pills/close button/footer chrome
    const inCarousel = within(carouselOverlay);
    expect(inCarousel.queryByRole('button', { name: /^All \(/i })).toBeNull();
    expect(inCarousel.queryByRole('button', { name: 'Playable' })).toBeNull();
    expect(inCarousel.queryByRole('button', { name: 'Blue' })).toBeNull();
    expect(inCarousel.queryByTestId('hand-carousel-close')).toBeNull();
    expect(inCarousel.queryByText(/Swipe left\/right/i)).toBeNull();
    expect(inCarousel.queryByText(/Swipe down/i)).toBeNull();

    const carouselStage = screen.getByTestId('hand-carousel-stage');
    const handCards = carouselStage.querySelectorAll('[data-carousel-card-id]');
    expect(handCards.length).toBeGreaterThanOrEqual(5);
    handCards.forEach((wrapper) => {
      const inner = wrapper.firstElementChild as HTMLElement;
      expect(inner.className).not.toContain('opacity-65');
      const cardImg = inner.querySelector('img') as HTMLImageElement;
      expect(cardImg).toBeTruthy();
      expect(cardImg.src).not.toContain('&w=1000&');
      expect(cardImg.src).not.toContain('&w=1200&');
    });

    // Fast horizontal flick spins the Wheel-of-Fortune carousel across multiple cards via rAF
    let fakeNow = 1000;
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    const scheduled = new Map<number, FrameRequestCallback>();
    let nextRafId = 1;
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        scheduled.set(id, cb);
        return id;
      });
    const cancelSpy = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id: number) => {
        scheduled.delete(id);
      });

    try {
      expect(carouselStage.getAttribute('data-active-index')).toBe('0');
      fireEvent.touchStart(carouselStage, {
        touches: [{ clientX: 320, clientY: 360 }],
      });
      fakeNow += 12;
      fireEvent.touchMove(carouselStage, {
        touches: [{ clientX: 190, clientY: 361 }],
      });
      fakeNow += 12;
      fireEvent.touchEnd(carouselStage, {
        changedTouches: [{ clientX: 190, clientY: 361 }],
      });

      const scrollAtRelease = Number(carouselStage.getAttribute('data-scroll-pos'));
      expect(scrollAtRelease).toBeGreaterThan(1);
      const seenIndices = new Set<number>([
        Number(carouselStage.getAttribute('data-active-index')),
      ]);

      for (let f = 0; f < 4; f++) {
        fakeNow += 25;
        const cbs = Array.from(scheduled.values());
        scheduled.clear();
        act(() => {
          cbs.forEach((cb) => cb(fakeNow));
        });
        seenIndices.add(Number(carouselStage.getAttribute('data-active-index')));
      }

      const scrollAfterCoast = Number(carouselStage.getAttribute('data-scroll-pos'));
      expect(scrollAfterCoast).not.toBe(scrollAtRelease);
      expect(seenIndices.size).toBeGreaterThanOrEqual(3);
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
      nowSpy.mockRestore();
    }

    // Swiping DOWN anywhere on the Hand overlay prevents browser reload and minimizes Hand
    fireEvent.touchStart(carouselOverlay, {
      touches: [{ clientX: 180, clientY: 540 }],
    });
    const closeSwipeNotPrevented = fireEvent.touchMove(carouselOverlay, {
      touches: [{ clientX: 180, clientY: 650 }],
    });
    expect(closeSwipeNotPrevented).toBe(false);
    fireEvent.touchEnd(carouselOverlay, {
      changedTouches: [{ clientX: 180, clientY: 650 }],
    });

    expect(carouselOverlay.getAttribute('data-hand-open')).toBe('false');
  });

  it('renders only Next / Pass button cleanly in ACTION_PHASE without corner dots', () => {
    const state = createGame({
      seed: 'turn-btn-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.actionsTakenThisTurn = 0;
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    expect(screen.queryByTestId('tabletop-corner-menu-btn')).toBeNull();
    const turnBtn = screen.getByTestId('turn-action-btn');
    expect(turnBtn.textContent).toBe('Pass');
  });

  it('shows Next button when actionsTakenThisTurn >= 1 and advances turn on click', () => {
    const state = createGame({
      seed: 'next-btn-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.actionsTakenThisTurn = 1;
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    const nextBtn = screen.getByTestId('turn-action-btn');
    expect(nextBtn.textContent).toBe('Next');
    fireEvent.click(nextBtn);
    expect(screen.getByTestId('turn-action-btn').textContent).toBe('Pass');
  });

  it('renders clean PlayerBoardMat with opaque resource cubes, unified SVG production cubes, and conversion modals', () => {
    expect(decomposeResourceCubes(26)).toEqual({ gold: 2, silver: 1, copper: 1 });
    expect(decomposeResourceCubes(0)).toEqual({ gold: 0, silver: 0, copper: 0 });

    const state = createGame({
      seed: 'mat-test',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'phobolog';
    state.players[0].stock = {
      megacredits: 120,
      steel: 7,
      titanium: 3,
      plants: 8,
      energy: 2,
      heat: 9,
    };
    state.players[0].production = {
      megacredits: -2,
      steel: 1,
      titanium: 2,
      plants: 3,
      energy: 4,
      heat: 12,
    };

    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    render(
      <PlayerBoardMat
        view={view}
        inspectedPlayerId="p1"
        canAct
        onCommand={onCommand}
      />,
    );

    const mcWell = screen.getByTestId('cube-well-megacredits');
    const goldCubes = mcWell.querySelectorAll('[data-cube-tier="gold"]');
    expect(goldCubes).toHaveLength(12);
    expect((goldCubes[0] as HTMLElement).style.background).toContain('0.98');
    expect((goldCubes[0] as HTMLElement).className).not.toContain('border');
    expect(mcWell.textContent).toBe('');

    expect(screen.getByTestId('cube-well-steel')).toBeTruthy();
    expect(screen.getByTestId('cube-well-titanium')).toBeTruthy();
    expect(screen.getByTestId('cube-well-plants')).toBeTruthy();
    expect(screen.getByTestId('cube-well-energy')).toBeTruthy();
    expect(screen.getByTestId('cube-well-heat')).toBeTruthy();

    expect(screen.queryByText('1 = 4 M€')).toBeNull();
    expect(screen.queryByText('1 = 2 M€')).toBeNull();

    // Production cubes use the identical inline <svg viewBox="0 0 40 40"> geometry as board cubes
    const heatProdMarker = screen.getByTestId('prod-marker-heat');
    expect(screen.getByTestId('prod-marker-megacredits').textContent).toBe('-2');
    expect(heatProdMarker.textContent).toBe('2');
    expect(heatProdMarker.className).not.toContain('border');
    expect(heatProdMarker.querySelector('svg[viewBox="0 0 40 40"]')).toBeTruthy();
    expect(screen.getByTestId('prod-track-heat').textContent).toContain('+10');

    fireEvent.click(screen.getByTestId('mat-convert-heat'));
    expect(screen.queryByTestId('conversion-confirm-modal')).toBeNull();
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_HEAT', playerId: 'p1' });

    fireEvent.click(screen.getByTestId('mat-convert-plants'));
    expect(screen.queryByTestId('conversion-confirm-modal')).toBeNull();
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_PLANTS', playerId: 'p1' });
  });

  it('renders MarsBoardStage with clean special tiles, 0.5s hold loupe window, unified 38px cubes, and pinch-zoom', () => {
    const state = createGame({
      seed: 'board-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'blue' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].hand = ['birds'];
    state.players[0].stock.megacredits = 20;
    state.players[0].tr = 21;
    state.players[1].tr = 22;
    state.milestones.find((m) => m.id === 'mayor')!.claimedBy = 'p1';
    state.awards.find((a) => a.id === 'scientist')!.fundedBy = 'p2';

    const centerSpace = state.spaces.find((s) => s.row === 4 && s.col === 4)!;
    centerSpace.tile = { kind: 'nuclear_zone', ownerId: 'p1' };

    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    const { container } = render(
      <MarsBoardStage view={view} canAct onCommand={onCommand} />,
    );

    const img = screen.getByAltText('Original Tharsis Board') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(
      buildWsrvAssetUrl(TABLETOP_ASSET_URLS.tharsisBoard, 1773, 88),
    );
    expect(container.querySelectorAll('[data-hex-id]')).toHaveLength(61);

    // Special tiles have NO UI text badge and place the 38px ownership cube dead-center (cx, cy)
    expect(container.querySelectorAll('svg text')).toHaveLength(0);
    const specialGroup = container.querySelector(`[data-hex-id="${centerSpace.id}"]`)!;
    expect(specialGroup.querySelector('text')).toBeNull();
    const specialCube = specialGroup.querySelector('rect[fill^="url(#main-player-cube-grad"]')!;
    expect(specialCube.getAttribute('width')).toBe('38');
    expect(specialCube.getAttribute('x')).toBe(String(886.4 - 19));
    expect(specialCube.getAttribute('y')).toBe(String(746.34 - 19));

    const o2Cube = screen.getByTestId('board-oxygen-marker');
    const tempCube = screen.getByTestId('board-temp-marker');
    const genCube = screen.getByTestId('board-gen-marker');
    expect(screen.queryByTestId('board-ocean-marker')).toBeNull();
    expect(o2Cube.getAttribute('transform')).toContain('rotate(');
    expect(o2Cube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(tempCube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(genCube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(genCube.querySelector('text')).toBeNull();

    // Unified 38px player cubes on TR track, Milestone (icon + price), and Award (icon + price)
    const trP1Rect = screen.getByTestId('tr-cube-p1').querySelector('rect[fill^="url(#main-player-cube-grad"]');
    expect(trP1Rect?.getAttribute('width')).toBe('38');

    const msIconRect = screen.getByTestId('ms-icon-mayor').querySelector('rect[fill^="url(#main-player-cube-grad"]');
    const msPriceRect = screen.getByTestId('ms-price-mayor').querySelector('rect[fill^="url(#main-player-cube-grad"]');
    expect(msIconRect?.getAttribute('width')).toBe('38');
    expect(msIconRect?.getAttribute('x')).toBe(String(258 + 71.5 - 19));
    expect(msIconRect?.getAttribute('y')).toBe(String(1368 - 19));
    expect(msPriceRect?.getAttribute('width')).toBe('38');
    expect(msPriceRect?.getAttribute('x')).toBe(String(247 - 19));
    expect(msPriceRect?.getAttribute('y')).toBe(String(1308 - 19));

    const awIconRect = screen.getByTestId('aw-icon-scientist').querySelector('rect[fill^="url(#main-player-cube-grad"]');
    const awPriceRect = screen.getByTestId('aw-price-scientist').querySelector('rect[fill^="url(#main-player-cube-grad"]');
    expect(awIconRect?.getAttribute('width')).toBe('38');
    expect(awIconRect?.getAttribute('x')).toBe(String(1218 + 73 - 19));
    expect(awIconRect?.getAttribute('y')).toBe(String(1362 - 19));
    expect(awPriceRect?.getAttribute('width')).toBe('38');
    expect(awPriceRect?.getAttribute('x')).toBe(String(1086 - 19));
    expect(awPriceRect?.getAttribute('y')).toBe(String(1299 - 19));

    // Holding for 500ms opens bottom zoomed loupe window and tracks movement across the map
    const svg = container.querySelector('[data-board-svg="true"]') as SVGSVGElement;
    vi.useFakeTimers();
    try {
      fireEvent.touchStart(svg, {
        touches: [{ clientX: 300, clientY: 300 }],
      });
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.queryByTestId('board-loupe-window')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.getByTestId('board-loupe-window')).toBeTruthy();
      const loupeSvg = screen.getByTestId('board-loupe-svg');
      const initialLoupeBox = loupeSvg.getAttribute('viewBox');

      fireEvent.touchMove(svg, {
        touches: [{ clientX: 520, clientY: 430 }],
      });
      expect(screen.getByTestId('board-loupe-svg').getAttribute('viewBox')).not.toBe(
        initialLoupeBox,
      );

      fireEvent.touchEnd(svg, { touches: [] });
      expect(screen.queryByTestId('board-loupe-window')).toBeNull();

      // Advance past 80ms ignoreNextClickRef timeout cleanly
      act(() => {
        vi.advanceTimersByTime(100);
      });
    } finally {
      vi.useRealTimers();
    }

    // Tapping white Generation cube dispatches PASS_GENERATION immediately (no confirm dialog)
    fireEvent.click(screen.getByRole('button', { name: 'Pass Generation' }));
    expect(screen.queryByTestId('gen-pass-confirm-modal')).toBeNull();
    expect(onCommand).toHaveBeenCalledWith({ type: 'PASS_GENERATION', playerId: 'p1' });

    // Pure transparent Standard Projects hitbox zooms cleanly on 1st tap; 2nd tap instant-pays M€-only actions
    onCommand.mockClear();
    const spZoomBtn = screen.getByRole('button', { name: 'Zoom to Standard Projects' });
    const spHitRect = spZoomBtn.querySelector('rect');
    expect(spHitRect?.getAttribute('fill')).toBe('transparent');
    expect(spHitRect?.getAttribute('stroke')).toBe('transparent');

    vi.useFakeTimers();
    try {
      fireEvent.click(spZoomBtn);
      expect(onCommand).not.toHaveBeenCalled();
      expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

      const powerPlantBtn = screen.getByRole('button', { name: 'Standard Project: Power Plant' });
      fireEvent.click(powerPlantBtn);
      expect(onCommand).toHaveBeenCalledWith({
        type: 'STANDARD_PROJECT',
        playerId: 'p1',
        projectId: 'power_plant',
        payment: { megacredits: 11, steel: 0, titanium: 0, heat: 0, microbes: 0 },
      });
      expect(useTabletopUiStore.getState().paymentTarget).toBeNull();
      expect(useTabletopUiStore.getState().boardZoomed).toBe(false);

      // 2nd tap on Sell Patents dispatches immediately (no confirm dialog)
      fireEvent.click(screen.getByRole('button', { name: 'Zoom to Standard Projects' }));
      fireEvent.click(screen.getByRole('button', { name: 'Standard Project: Sell Patents' }));
      expect(screen.queryByTestId('sell-patents-confirm-modal')).toBeNull();
      expect(onCommand).toHaveBeenCalledWith({
        type: 'STANDARD_PROJECT',
        playerId: 'p1',
        projectId: 'sell_patents',
      });
      expect(useTabletopUiStore.getState().boardZoomed).toBe(false);

      act(() => {
        vi.advanceTimersByTime(300);
      });
    } finally {
      vi.useRealTimers();
    }

    // Single-finger downward drag on the unzoomed board cancels pull-to-refresh without changing viewBox
    expect(svg.style.touchAction).toBe('none');
    expect(svg.getAttribute('viewBox')).toBe('0 0 1773 1500');
    fireEvent.touchStart(svg, {
      touches: [{ clientX: 400, clientY: 200 }],
    });
    const downNotPrevented = fireEvent.touchMove(svg, {
      touches: [{ clientX: 400, clientY: 260 }],
    });
    expect(downNotPrevented).toBe(false);
    fireEvent.touchEnd(svg, { touches: [] });
    expect(svg.getAttribute('viewBox')).toBe('0 0 1773 1500');

    // Two-finger pinch-zoom scales the SVG viewBox width below 1773
    fireEvent.touchStart(svg, {
      touches: [
        { clientX: 300, clientY: 300 },
        { clientX: 400, clientY: 300 },
      ],
    });
    fireEvent.touchMove(svg, {
      touches: [
        { clientX: 250, clientY: 300 },
        { clientX: 450, clientY: 300 },
      ],
    });
    fireEvent.touchEnd(svg, { touches: [] });

    const zoomedViewBox = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(zoomedViewBox[2]).toBeLessThan(BOARD_W);
  });

  it('zooms into tapped hex + 6 neighbors on 1st tap during selectSpace and places on 2nd tap', () => {
    const state = createGame({
      seed: 'hex-zoom-test',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    const validHexIds = state.spaces
      .filter((s) => s.spaceType === 'land')
      .slice(0, 5)
      .map((s) => s.id);
    const targetHexId = validHexIds[0];

    state.pendingPrompt = {
      id: 'prompt-greenery-1',
      kind: 'selectSpace',
      playerId: 'p1',
      title: 'Select space for Greenery',
      tileKind: 'greenery',
      validSpaceIds: validHexIds,
    } as any;

    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    const { container } = render(
      <MarsBoardStage view={view} canAct onCommand={onCommand} />,
    );

    const targetHexEl = container.querySelector(`[data-hex-id="${targetHexId}"]`)!;
    expect(useTabletopUiStore.getState().boardZoomed).toBe(false);

    // Physical tile token preview renders with zero SVG text and no coordinate/bonus HUD
    expect(screen.getByTestId('select-space-tile-token')).toBeTruthy();
    expect(container.querySelectorAll('svg text')).toHaveLength(0);
    expect(screen.queryByText(/Select space for Greenery|Bonus:|adj\. ocean|Hex \(/i)).toBeNull();
    fireEvent.mouseEnter(targetHexEl);
    expect(screen.queryByText(/Bonus:|adj\. ocean|Hex \(/i)).toBeNull();

    // 1st tap: smoothly zooms into neighborhood instead of immediately placing
    fireEvent.click(targetHexEl);
    expect(onCommand).not.toHaveBeenCalled();
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

    // 2nd tap: places on highlighted hex and zooms back out
    fireEvent.click(targetHexEl);
    expect(onCommand).toHaveBeenCalledWith({
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: 'prompt-greenery-1',
      spaceId: targetHexId,
    });
    expect(useTabletopUiStore.getState().boardZoomed).toBe(false);
  });

  it('groups played cards cleanly, hides empty groups, opens 2-up scrollable grid, and supports tap-to-use vs hold-to-inspect', () => {
    const state = createGame({
      seed: 'played-grouped-test',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'helion';
    state.players[0].stock.megacredits = 20;
    state.players[0].stock.steel = 2;
    state.players[0].tableau = [
      'allied_bank',
      'birds',
      'aquifer_pumping',
      'pets',
      'earth_catapult',
      'colonizer_training_camp',
    ];
    state.players[0].playedEvents = ['imported_hydrogen'];
    state.players[0].cardResources.birds = 1;
    state.globals.oxygen = 13;

    const view = projectForPlayer(state, 'p1');
    const onInspectCard = vi.fn();
    const onCommand = vi.fn();

    const { container } = render(
      <>
        <PlayerMatPager
          view={view}
          inspectedPlayerId="p1"
          canAct
          handOpen={false}
          onChangeInspectedPlayerId={vi.fn()}
          onCommand={onCommand}
        />
        <PlayedCardGridOverlay
          view={view}
          canAct
          onInspectCard={onInspectCard}
          onCommand={onCommand}
        />
      </>,
    );

    // Zero Tap buttons anywhere
    expect(screen.queryByTestId(/use-card-action/)).toBeNull();
    expect(screen.queryByText(/Tap ⚡/)).toBeNull();

    // All 5 non-empty groups render cleanly
    expect(screen.getByTestId('played-group-corp')).toBeTruthy();
    expect(screen.getByTestId('played-group-tap')).toBeTruthy();
    expect(screen.getByTestId('played-group-effects')).toBeTruthy();
    expect(screen.getByTestId('played-group-automated')).toBeTruthy();
    expect(screen.getByTestId('played-group-events')).toBeTruthy();

    // Stacked cards keep low-res thumbnails (including real-life project card back for Events) and opaque stored resource cubes
    const imgs = Array.from(
      container.querySelectorAll<HTMLImageElement>('[data-testid^="played-group-"] img'),
    );
    expect(imgs).toHaveLength(8);
    expect(
      imgs.every(
        (img) =>
          (img.src.includes('&w=160&') || img.src.includes('&w=200&')) &&
          !img.src.includes('&w=1000&') &&
          !img.src.includes('&w=1200&'),
      ),
    ).toBe(true);
    expect(screen.getByTestId('card-resource-cubes')).toBeTruthy();
    const eventsBackPile = screen.getByTestId('played-events-back-pile');
    expect(
      within(eventsBackPile).getByAltText('Terraforming Mars project card back'),
    ).toBeTruthy();
    expect(eventsBackPile.textContent).not.toContain('Face Down');
    expect(eventsBackPile.textContent).not.toContain('EVENT');

    // Clicking own face-down Events pile opens 2-up grid showing own played events face-up
    fireEvent.click(screen.getByTestId('played-group-events'));
    const eventsOverlay = screen.getByTestId('played-card-grid-overlay');
    expect(within(eventsOverlay).getByAltText('Imported Hydrogen')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Clicking Tap group opens reusable 2-up scrollable CardGrid
    fireEvent.click(screen.getByTestId('played-group-tap'));
    const gridOverlay = screen.getByTestId('played-card-grid-overlay');
    const grid = within(gridOverlay).getByTestId('card-grid');
    expect(grid.className).toContain('grid-cols-2');
    expect(within(grid).getAllByAltText(/Birds|Aquifer Pumping/)).toHaveLength(2);

    // Long-press on usable Tap card inspects full card instead of activating
    vi.useFakeTimers();
    try {
      const birdsCell = gridOverlay.querySelector('[data-grid-card-id="birds"]')!;
      fireEvent.touchStart(birdsCell, {
        touches: [{ clientX: 120, clientY: 220 }],
      });
      act(() => {
        vi.advanceTimersByTime(460);
      });
      fireEvent.touchEnd(birdsCell, { changedTouches: [] });
      fireEvent.click(within(birdsCell as HTMLElement).getByAltText('Birds'));
      expect(onInspectCard).toHaveBeenCalledWith(CARDS_BY_ID.birds);
      expect(useTabletopUiStore.getState().confirmDialog).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    // Short tap on free usable card (Birds) executes immediately without confirm modal
    fireEvent.click(within(gridOverlay).getByAltText('Birds'));
    expect(useTabletopUiStore.getState().confirmDialog).toBeNull();
    expect(onCommand).toHaveBeenCalledWith({
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'birds',
    });

    // Reopen Tap group: short tap on Steel-payable Tap card (Aquifer Pumping) opens payment tray
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Aquifer Pumping'));
    expect(useTabletopUiStore.getState().paymentTarget).toEqual({
      kind: 'cardAction',
      cardId: 'aquifer_pumping',
    });
    expect(screen.queryByTestId('played-card-grid-overlay')).toBeNull();

    // One stack holds both kinds of ongoing effect; tapping a card in it inspects the full card
    fireEvent.click(screen.getByTestId('played-group-effects'));
    const effectsOverlay = screen.getByTestId('played-card-grid-overlay');
    expect(within(effectsOverlay).getByAltText('Pets')).toBeTruthy();
    fireEvent.click(within(effectsOverlay).getByAltText('Earth Catapult'));
    expect(onInspectCard).toHaveBeenCalledWith(CARDS_BY_ID.earth_catapult);
  });

  it('pays for hand cards interactively via Player Mat Gold/Silver/Copper cubes and supports Android Back LIFO stack', () => {
    expect(computeNextWellAllocation(0, 14, 1, 13, 10)).toBe(10);
    expect(computeNextWellAllocation(10, 14, 1, 3, 5)).toBe(13);
    expect(computeNextWellAllocation(0, 5, 2, 3, 'all')).toBe(2);

    const state = createGame({
      seed: 'payment-back-e2e',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.players[0].corporationId = 'tharsis_republic';
    state.players[0].stock = {
      megacredits: 15,
      steel: 3,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 4,
    };
    state.players[0].hand = ['deep_well_heating', 'terraforming_ganymede'];
    state.players[0].tableau = ['allied_bank', 'birds'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // Open Hand carousel via keyboard shortcut and verify Deep Well Heating (13 M€, building tag) is centered
    fireEvent.keyDown(window, { key: 'h' });
    const handOverlay = screen.getByTestId('hand-carousel-overlay');
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    // Tapping playable card keeps Hand open in-place, highlights card, darkens neighbors/map/non-payable wells, and hides payment menu chrome
    fireEvent.click(within(handOverlay).getByAltText('Deep Well Heating'));
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();

    const activeCarouselSlot = handOverlay.querySelector(
      '[data-carousel-card-id="deep_well_heating"]',
    ) as HTMLElement;
    const neighborCarouselSlot = handOverlay.querySelector(
      '[data-carousel-card-id="terraforming_ganymede"]',
    ) as HTMLElement;
    expect(activeCarouselSlot.style.opacity).toBe('0');
    expect(neighborCarouselSlot.style.filter).toBe('brightness(0.26)');

    const boardWrapper = screen.getByTestId('board-stage-wrapper');
    expect(within(boardWrapper).getByTestId('payment-map-dim-scrim')).toBeTruthy();
    expect(within(boardWrapper).queryByTestId('card-payment-overlay')).toBeNull();

    const payOverlay = screen.getByTestId('card-payment-overlay');
    expect(payOverlay).toBeTruthy();
    expect(screen.queryByTestId('payment-cube-picker')).toBeNull();
    expect(screen.queryByTestId('payment-progress')).toBeNull();
    expect(screen.queryByTestId('payment-confirm-btn')).toBeNull();
    expect(screen.queryByTestId('payment-cancel-btn')).toBeNull();
    expect(screen.queryByTestId('payment-allocated-summary')).toBeNull();
    expect(screen.getAllByTestId('played-cards-dim-scrim').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('payment-mat-prod-scrim')).toBeTruthy();

    // Ineligible wells (heat without Helion, plants, energy, titanium with 0 stock) are dimmed on Player Mat
    expect(screen.getByTestId('payment-well-dim-heat')).toBeTruthy();
    expect(screen.getByTestId('payment-well-megacredits')).toBeTruthy();
    expect(screen.getByTestId('payment-well-steel')).toBeTruthy();

    // Tapping M€ well moves 1 cube per tap onto the card without any -N well badge
    for (let i = 0; i < 7; i++) {
      fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    }
    expect(screen.queryByTestId('payment-well-used-megacredits')).toBeNull();
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(7);

    // Tapping Steel well adds 2 Steel (4 M€ -> 11/13); tapping card returns 1 Steel (9/13)
    fireEvent.click(screen.getByTestId('payment-well-steel'));
    fireEvent.click(screen.getByTestId('payment-well-steel'));
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(9);
    fireEvent.click(screen.getByTestId('payment-card-surface'));
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(8);

    // Reaching full 13 M€ auto-commits immediately without any confirm button
    fireEvent.click(screen.getByTestId('payment-well-steel'));
    fireEvent.click(screen.getByTestId('payment-well-steel'));
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('false');
    // Deep Well Heating moved into Automated group in PlayedCardsArea
    expect(
      within(screen.getByTestId('played-group-automated')).getByAltText('Deep Well Heating'),
    ).toBeTruthy();

    // Tapping unplayable Terraforming Ganymede (cost 33 M€ > remaining resources) opens CardLightbox
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(handOverlay).getByAltText('Terraforming Ganymede'));
    expect(screen.getByTestId('card-lightbox')).toBeTruthy();

    // Android Back stack unwinds cleanly: Lightbox -> Hand -> Board Zoom -> Leave Game Confirm -> Dismiss -> Leave
    fireEvent.click(screen.getByRole('button', { name: 'Zoom to Standard Projects' }));
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByTestId('card-lightbox')).toBeNull();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(handOverlay.getAttribute('data-hand-open')).toBe('false');
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useTabletopUiStore.getState().boardZoomed).toBe(false);

    // Next Back at bare tabletop opens "Leave Game?" confirm instead of exiting
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByTestId('leave-game-confirm-modal')).toBeTruthy();

    // Back again dismisses Leave confirm and stays in game
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByTestId('leave-game-confirm-modal')).toBeNull();
    expect(screen.getByTestId('tabletop-stage')).toBeTruthy();

    // Trigger Leave confirm and tap Leave -> returns to Launchpad
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(screen.getByText('MAAARS')).toBeTruthy();
  });

  it('renders opponent events inspectable with real-life card backs, white Capital tile, distinct special tiles, and red-arrow used cubes', () => {
    const state = createGame({
      seed: 'visual-tiles-events',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].playedEvents = ['imported_hydrogen', 'asteroid'];
    state.players[0].tableau = ['aquifer_pumping', 'birds'];
    state.players[0].usedActionCardIds = ['aquifer_pumping', 'birds'];

    // Opponent (p2) sees p1's events with real-life card backs and can tap to inspect face-up
    const oppView = projectForPlayer(state, 'p2');
    const { container: pileContainer } = render(
      <>
        <PlayedActionsColumn view={oppView} inspectedPlayerId="p1" />
        <PlayedCardsArea view={oppView} inspectedPlayerId="p1" />
        <PlayedCardGridOverlay view={oppView} canAct={false} onInspectCard={vi.fn()} />
      </>,
    );
    const oppEventsPile = within(pileContainer).getByTestId('played-group-events');
    expect(oppEventsPile.tagName).toBe('BUTTON');
    const backPile = within(oppEventsPile).getByTestId('played-events-back-pile');
    expect(
      within(backPile).getAllByAltText('Terraforming Mars project card back'),
    ).toHaveLength(2);
    expect(oppEventsPile.textContent).toBe('');

    fireEvent.click(oppEventsPile);
    const oppEventsOverlay = screen.getByTestId('played-card-grid-overlay');
    expect(within(oppEventsOverlay).getByAltText('Imported Hydrogen')).toBeTruthy();
    expect(within(oppEventsOverlay).getByAltText('Asteroid')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Both top and covered-below portrait cards in the Action pile place used cubes on the printed red arrow
    const tapStack = within(pileContainer).getByTestId('played-group-tap');
    expect(tapStack.querySelectorAll('[data-used-placement="top-peek"]')).toHaveLength(0);
    expect(tapStack.querySelectorAll('[data-used-placement="red-arrow"]')).toHaveLength(2);

    // Uncovered CardView positions cube directly on calibrated red arrow coordinates
    const unmi = CARDS_BY_ID.united_nations_mars_initiative;
    const unmiArrow = getCardRedArrowPos(unmi);
    const { container: cardContainer } = render(
      <CardView card={unmi} size="md" actionUsed playerColor="yellow" />,
    );
    const arrowWrapper = cardContainer.querySelector('[data-used-placement="red-arrow"]') as HTMLElement;
    expect(arrowWrapper).toBeTruthy();
    expect(arrowWrapper.style.left).toBe(`${unmiArrow.leftPct}%`);
    expect(arrowWrapper.style.top).toBe(`${unmiArrow.topPct}%`);

    // Board renders official card-cropped tile artwork for capital & all special tiles above vector fallbacks
    state.spaces.find((s) => s.id === '12')!.tile = { kind: 'capital', ownerId: 'p1' };
    state.spaces.find((s) => s.id === '15')!.tile = { kind: 'mining_area', ownerId: 'p1' };
    state.spaces.find((s) => s.id === '22')!.tile = { kind: 'lava_flows', ownerId: 'p2' };
    state.spaces.find((s) => s.id === '31')!.tile = { kind: 'natural_preserve', ownerId: 'p1' };
    state.spaces.find((s) => s.id === '40')!.tile = { kind: 'nuclear_zone', ownerId: 'p2' };

    const cropEntries = Object.entries(CARD_CROPPED_TILE_SPECS);
    expect(cropEntries).toHaveLength(11);
    for (const [, spec] of cropEntries) {
      const card = CARDS_BY_ID[spec.cardId];
      expect(card).toBeTruthy();
      expect(card.image.fullUrl).toContain('cards.hadronikle.com');
    }

    const selfView = projectForPlayer(state, 'p1');
    const { container: boardContainer } = render(
      <MarsBoardStage view={selfView} canAct onCommand={vi.fn()} />,
    );
    expect(boardContainer.querySelectorAll('svg text')).toHaveLength(0);
    expect(boardContainer.querySelector('[data-tile-visual="capital"]')).toBeTruthy();
    expect(boardContainer.querySelector('[data-tile-visual="mining_area"]')).toBeTruthy();
    expect(boardContainer.querySelector('[data-tile-visual="lava_flows"]')).toBeTruthy();
    expect(boardContainer.querySelector('[data-tile-visual="natural_preserve"]')).toBeTruthy();
    expect(boardContainer.querySelector('[data-tile-visual="nuclear_zone"]')).toBeTruthy();

    const expectedHexTiles: Array<[string, string]> = [
      ['12', 'capital'],
      ['15', 'mining_area'],
      ['22', 'lava_flows'],
      ['31', 'natural_preserve'],
      ['40', 'nuclear_zone'],
    ];
    const seenHrefs = new Set<string>();
    const dizedSpecialWsrv = buildWsrvAssetUrl(TABLETOP_ASSET_URLS.specialTile, 180, 88);
    for (const [hexId, kind] of expectedHexTiles) {
      const spec = CARD_CROPPED_TILE_SPECS[kind];
      const expectedHref = buildWsrvCropUrl(
        CARDS_BY_ID[spec.cardId].image.fullUrl,
        spec.cx,
        spec.cy,
        spec.cw,
        spec.ch,
        90,
      );
      const artImg = boardContainer.querySelector(
        `[data-hex-id="${hexId}"] image[data-tile-art="${kind}"]`,
      );
      expect(artImg).toBeTruthy();
      const href = artImg!.getAttribute('href') ?? '';
      expect(href).toBe(expectedHref);
      expect(href).toContain(`&cx=${spec.cx}&cy=${spec.cy}&cw=${spec.cw}&ch=${spec.ch}`);
      expect(href).not.toContain('&w=');
      expect(href).not.toContain('&h=');
      expect(href).not.toBe(dizedSpecialWsrv);
      expect(seenHrefs.has(href)).toBe(false);
      seenHrefs.add(href);

      const edgeGroup = boardContainer.querySelector(
        `[data-hex-id="${hexId}"] [data-tile-edge="${kind}"]`,
      );
      expect(edgeGroup).toBeTruthy();
      expect(edgeGroup!.querySelector('polygon[stroke="#1e0d04"]')).toBeTruthy();
    }
  });

  it('tosses non-overlapping Gold/Silver/Copper cubes onto the card and returns tapped cubes to wells', () => {
    const cubes = appendThrownCubes([], 'megacredits', 18);
    expect(cubes.filter((c) => c.tier === 'gold')).toHaveLength(1);
    expect(cubes.filter((c) => c.tier === 'silver')).toHaveLength(1);
    expect(cubes.filter((c) => c.tier === 'copper')).toHaveLength(3);
    for (let i = 0; i < cubes.length; i++) {
      expect(cubes[i].rotationDeg).toBeGreaterThanOrEqual(-28);
      expect(cubes[i].rotationDeg).toBeLessThanOrEqual(28);
      for (let j = i + 1; j < cubes.length; j++) {
        const dist = Math.hypot(cubes[i].xPct - cubes[j].xPct, cubes[i].yPct - cubes[j].yPct);
        expect(dist).toBeGreaterThanOrEqual((cubes[i].radiusPct + cubes[j].radiusPct) * 1.32 + 2.4);
      }
    }

    const state = createGame({
      seed: 'thrown-cubes-ui',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].stock = {
      megacredits: 14,
      steel: 4,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 0,
    };
    state.players[0].hand = ['deep_well_heating'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Deep Well Heating'));

    const landingZone = screen.getByTestId('payment-card-landing-zone');
    for (let i = 0; i < 6; i++) {
      fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    }
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(6);

    const landedCube = landingZone.querySelector(
      '[data-testid="thrown-payment-cube"][data-cube-well="megacredits"]',
    )!;
    expect(landedCube).toBeTruthy();

    // Tapping a landed cube or card surface returns cubes 1 by 1 to the M€ well
    fireEvent.click(landedCube);
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(5);

    fireEvent.click(screen.getByTestId('payment-card-surface'));
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(4);

    // Returning remaining cubes empties the card; tapping the empty card cancels payment cleanly
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByTestId('payment-card-surface'));
    }
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(0);
    expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();
    fireEvent.click(screen.getByTestId('payment-card-surface'));
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(screen.getByTestId('hand-carousel-overlay').getAttribute('data-hand-open')).toBe(
      'true',
    );
  });

  it('supports diegetic fullscreen card choices, Player-Mat well/production choices with confirm, and 2-up selectCard grids', () => {
    const state = createGame({
      seed: 'diegetic-choices-ui',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.players[0].corporationId = 'robinson_industries';
    state.players[0].stock = {
      megacredits: 20,
      steel: 1,
      titanium: 0,
      plants: 1,
      energy: 0,
      heat: 0,
    };
    state.players[0].production = {
      megacredits: 2,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 1,
      heat: 1,
    };
    state.players[0].tableau = ['extreme_cold_fungus', 'electro_catapult'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // 1. Extreme-Cold Fungus with NO microbe card opens fullscreen card-choice-overlay with zone 1 disabled & zone 0 glowing
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Extreme-Cold Fungus'),
    );
    const cardChoiceOverlay = screen.getByTestId('card-choice-overlay');
    expect(screen.queryByTestId('card-choice-cancel-btn')).toBeNull();
    const zone0 = within(cardChoiceOverlay).getByTestId('card-choice-zone-0') as HTMLButtonElement;
    const zone1 = within(cardChoiceOverlay).getByTestId('card-choice-zone-1') as HTMLButtonElement;
    expect(zone0.getAttribute('data-zone-available')).toBe('true');
    expect(zone1.getAttribute('data-zone-available')).toBe('false');
    expect(zone1.disabled).toBe(true);

    // Selecting Gain 1 Plant executes immediately (no text button list)
    fireEvent.click(zone0);
    expect(screen.queryByTestId('card-choice-overlay')).toBeNull();
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();

    // 2. Electro Catapult highlights card over darkened map, dims prod tracks, and leaves Steel & Plants wells un-darkened (no Cancel menu box)
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Electro Catapult'),
    );
    expect(screen.getByTestId('card-mat-choice-overlay')).toBeTruthy();
    expect(screen.queryByTestId('mat-choice-cancel-btn')).toBeNull();
    expect(screen.getByTestId('payment-mat-prod-scrim')).toBeTruthy();
    expect(screen.getByTestId('mat-choice-well-steel')).toBeTruthy();
    expect(screen.getByTestId('mat-choice-well-plants')).toBeTruthy();
    expect(screen.queryByTestId('mat-choice-well-titanium')).toBeNull();

    // Tapping Steel well immediately runs USE_CARD_ACTION (no confirm modal)
    fireEvent.click(screen.getByTestId('mat-choice-well-steel'));
    expect(screen.queryByTestId('mat-choice-confirm-modal')).toBeNull();
    expect(screen.queryByTestId('card-mat-choice-overlay')).toBeNull();
    unmount();

    // 3. Test Robinson Industries lowest production track choice -> instant 4 M€ pay -> mat-choice-prod-steel executes immediately
    state.actionsTakenThisTurn = 0;
    state.players[0].production = {
      megacredits: 2,
      steel: 0,
      titanium: 0,
      plants: 2,
      energy: 1,
      heat: 1,
    };
    state.players[0].tableau = ['ants', 'extreme_cold_fungus'];
    state.players[0].usedActionCardIds = [];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // Trigger Robinson Industries via Corp group -> instant-pays 4 M€ -> CardMatChoiceMapOverlay + glowing production tracks
    fireEvent.click(screen.getByTestId('played-group-corp'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Robinson Industries'),
    );

    expect(screen.getByTestId('card-mat-choice-overlay')).toBeTruthy();
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();
    fireEvent.click(screen.getByTestId('mat-choice-prod-steel'));
    expect(screen.queryByTestId('mat-choice-confirm-modal')).toBeNull();
    expect(screen.queryByTestId('card-mat-choice-overlay')).toBeNull();

    // 4. Test 2-up CardSelectPromptOverlay with single candidate (Extreme-Cold Fungus -> Add 2 microbes to Ants)
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Extreme-Cold Fungus'),
    );
    fireEvent.click(screen.getByTestId('card-choice-zone-1'));

    const selectOverlay = screen.getByTestId('card-select-prompt-overlay');
    expect(selectOverlay).toBeTruthy();
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();
    const confirmSelectBtn = within(selectOverlay).getByTestId('card-select-confirm-btn') as HTMLButtonElement;
    expect(confirmSelectBtn.disabled).toBe(true);

    fireEvent.click(within(selectOverlay).getByAltText('Ants'));
    expect(confirmSelectBtn.disabled).toBe(false);
    fireEvent.click(confirmSelectBtn);
    expect(screen.queryByTestId('card-select-prompt-overlay')).toBeNull();
  });

  it('always unwinds browser Back to the exact previous screen without jumping out to New Game', () => {
    const fireBack = () => {
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
    };

    window.history.replaceState({}, '', '/');
    // 1. Launcher -> Online -> Back (returns to Local Tabletop)
    localStorage.clear();
    const launcher = render(<App />);
    fireEvent.click(screen.getByText(/Online Room/i));
    expect(screen.queryByText(/Launch Terraforming Mission/i)).toBeNull();

    fireBack();
    expect(screen.getByText(/Launch Terraforming Mission/i)).toBeTruthy();
    launcher.unmount();

    // Open the showcase dev table from the URL
    window.history.replaceState({}, '', '/?dev=showcase');
    const { unmount } = render(<App />);
    expect(screen.getByTestId('tabletop-stage')).toBeTruthy();

    // 2. Hand -> Card Payment -> Back (closes payment & restores Hand) -> Back (closes Hand)
    fireEvent.keyDown(window, { key: 'h' });
    const handOverlay = screen.getByTestId('hand-carousel-overlay');
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    fireEvent.click(within(handOverlay).getByAltText('Deep Well Heating'));
    expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    expect(screen.queryByTestId('payment-cube-picker')).toBeNull();
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(1);

    fireBack();
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    fireBack();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('false');

    // 3. Played Grid (Tap) -> Extreme-Cold Fungus (CardChoiceOverlay) -> Back (restores Played Grid) -> Back (closes Played Grid)
    fireEvent.click(screen.getByTestId('played-group-tap'));
    expect(screen.getByTestId('played-card-grid-overlay')).toBeTruthy();
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Extreme-Cold Fungus'),
    );
    expect(screen.getByTestId('card-choice-overlay')).toBeTruthy();
    expect(screen.queryByTestId('played-card-grid-overlay')).toBeNull();

    fireBack();
    expect(screen.queryByTestId('card-choice-overlay')).toBeNull();
    expect(screen.getByTestId('played-card-grid-overlay')).toBeTruthy();

    fireBack();
    expect(screen.queryByTestId('played-card-grid-overlay')).toBeNull();

    // 4. Played Grid (Tap) -> Electro Catapult (MatChoice) -> Back (restores Played Grid) -> Back (closes Played Grid)
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Electro Catapult'),
    );
    expect(screen.getByTestId('card-mat-choice-overlay')).toBeTruthy();

    fireBack();
    expect(screen.queryByTestId('card-mat-choice-overlay')).toBeNull();
    expect(screen.getByTestId('played-card-grid-overlay')).toBeTruthy();

    fireBack();
    expect(screen.queryByTestId('played-card-grid-overlay')).toBeNull();

    // 5. Zoomed Standard Projects -> Back unzooms board
    fireEvent.click(screen.getByTestId('standard-projects-zoom-hitbox'));
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);
    fireBack();
    expect(useTabletopUiStore.getState().boardZoomed).toBe(false);

    // 6. Dev mode -> Tiles -> Back (all of dev mode) -> Back (closes dev mode)
    fireEvent.click(screen.getByTestId('dev-mode-btn'));
    fireEvent.click(screen.getByTestId('dev-tiles-btn'));
    expect(screen.getByTestId('dev-tile-lava_flows')).toBeTruthy();

    fireBack();
    expect(screen.queryByTestId('dev-tile-lava_flows')).toBeNull();
    expect(screen.getByTestId('dev-dock')).toBeTruthy();

    fireBack();
    expect(screen.queryByTestId('dev-dock')).toBeNull();

    // 7. Inspecting Bob's Player Mat -> Back returns to Alice's Player Mat before offering Leave Game
    act(() => {
      useTabletopUiStore.getState().setInspectedPlayerId('p2');
    });
    fireBack();
    expect(useTabletopUiStore.getState().inspectedPlayerId).toBe('p1');
    expect(screen.queryByTestId('leave-game-confirm-modal')).toBeNull();

    // 8. Mandatory engine prompt -> Back stays safely on the prompt (never Leave Game / Launchpad)
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Extreme-Cold Fungus'),
    );
    fireEvent.click(screen.getByTestId('card-choice-zone-1'));
    expect(screen.getByTestId('card-select-prompt-overlay')).toBeTruthy();

    fireBack();
    expect(screen.getByTestId('card-select-prompt-overlay')).toBeTruthy();
    expect(screen.queryByTestId('leave-game-confirm-modal')).toBeNull();

    // Resolve mandatory prompt, then verify leaving the dev table strips ?dev= from URL
    fireEvent.click(within(screen.getByTestId('card-select-prompt-overlay')).getByAltText('Ants'));
    fireEvent.click(screen.getByTestId('card-select-confirm-btn'));
    expect(screen.queryByTestId('card-select-prompt-overlay')).toBeNull();

    const origSearch = window.location.search || '/';
    window.history.replaceState(window.history.state, '', '/?dev=showcase');
    try {
      fireBack();
      expect(screen.getByTestId('leave-game-confirm-modal')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
      expect(screen.getByText('MAAARS')).toBeTruthy();
      expect(window.location.search).toBe('');
    } finally {
      window.history.replaceState(null, '', origSearch);
    }

    unmount();
  });

  it('scales Player Mat cubes, CardView cubes, and PlayedCardsArea stacks proportionally via cqw', () => {
    const state = createGame({
      seed: 'proportional-cubes-ui',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'united_nations_mars_initiative';
    state.players[0].usedActionCardIds = ['united_nations_mars_initiative', 'physics_complex'];
    state.players[0].tableau = ['physics_complex'];
    state.players[0].stock = {
      megacredits: 16,
      steel: 0,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 0,
    };
    state.players[0].cardResources = { physics_complex: 16 };

    const view = projectForPlayer(state, 'p1');
    const { container } = render(
      <div>
        <PlayerBoardMat view={view} inspectedPlayerId="p1" canAct onCommand={vi.fn()} />
        <PlayedCorpPreludeStack view={view} inspectedPlayerId="p1" />
        <PlayedActionsColumn view={view} inspectedPlayerId="p1" />
        <PlayedCardsArea view={view} inspectedPlayerId="p1" />
      </div>,
    );

    // 1. PlayerBoardMat production marker uses MAT_PROD_CUBE_PX (65 / 2062) and cqw wells
    const mcProdMarker = screen.getByTestId('prod-marker-megacredits');
    expect(mcProdMarker.style.width).toBe(`${(MAT_PROD_CUBE_PX / 2062) * 100}%`);

    const mcWell = screen.getByTestId('cube-well-megacredits');
    expect(mcWell.querySelector('[data-cube-scale="mat"]')).toBeTruthy();
    expect(getCqwTierSizes('mat', false, 2)).toEqual({
      gold: `${MAT_CUBE_CQW.gold}cqw`,
      silver: `${MAT_CUBE_CQW.silver}cqw`,
      copper: `${MAT_CUBE_CQW.copper}cqw`,
      gap: `${MAT_CUBE_CQW.gap}cqw`,
    });
    expect(getCqwTierSizes('mat', false, 25).gold).toBe('3.1cqw');

    // Verify mat cube and played-card cube share the exact same physical 8mm/252mm world scale
    expect(
      (CARD_ON_MAT_CQW.portraitW * CARD_PORTRAIT_CUBE_CQW.player) / 100,
    ).toBeCloseTo(MAT_CUBE_CQW.player, 1);
    expect(
      (CARD_ON_MAT_CQW.landscapeW * CARD_LANDSCAPE_CUBE_CQW.player) / 100,
    ).toBeCloseTo(MAT_CUBE_CQW.player, 1);

    // 2. Stacks are sized by the space they lie in & keep size="stack" thumbnails
    expect(screen.getByTestId('played-cards-area').style.containerType).toBe('inline-size');
    expect(screen.getByTestId('played-actions-column').style.containerType).toBe('inline-size');
    const imgs = Array.from(
      container.querySelectorAll<HTMLImageElement>('[data-played-card-id] img'),
    );
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(
      imgs.every((img) => img.src.includes('&w=160&') || img.src.includes('&w=200&')),
    ).toBe(true);

    // 3. Portrait and landscape CardView cube layers scale cleanly in card-relative cqw
    const portraitCard = CARDS_BY_ID.physics_complex;
    const landscapeCorp = CARDS_BY_ID.united_nations_mars_initiative;
    const { container: cardSuite } = render(
      <>
        <CardView
          card={portraitCard}
          size="md"
          resourceCount={16}
          actionUsed
          playerColor="yellow"
        />
        <CardView card={landscapeCorp} size="md" actionUsed playerColor="blue" />
        <div data-testid="landscape-cluster">
          <ResourceCubeCluster amount={16} sizeScale="cardLandscape" />
        </div>
      </>,
    );

    const portraitEl = cardSuite.querySelector('[data-card-id="physics_complex"]')!;
    const portraitLayer = portraitEl.querySelector('[data-testid="card-cube-layer"]') as HTMLElement;
    expect(portraitLayer.style.containerType).toBe('inline-size');
    expect(portraitLayer.getAttribute('data-player-cube-cqw')).toBe(
      String(CARD_PORTRAIT_CUBE_CQW.player),
    );
    expect(portraitEl.querySelector('[data-cube-scale="cardPortrait"]')).toBeTruthy();
    expect(getCqwTierSizes('cardPortrait', false, 3)).toEqual({
      gold: `${CARD_PORTRAIT_CUBE_CQW.gold}cqw`,
      silver: `${CARD_PORTRAIT_CUBE_CQW.silver}cqw`,
      copper: `${CARD_PORTRAIT_CUBE_CQW.copper}cqw`,
      gap: `${CARD_PORTRAIT_CUBE_CQW.gap}cqw`,
    });

    const landscapeEl = cardSuite.querySelector(
      '[data-card-id="united_nations_mars_initiative"]',
    )!;
    const landscapeLayer = landscapeEl.querySelector(
      '[data-testid="card-cube-layer"]',
    ) as HTMLElement;
    expect(landscapeLayer.style.containerType).toBe('inline-size');
    expect(landscapeLayer.getAttribute('data-player-cube-cqw')).toBe(
      String(CARD_LANDSCAPE_CUBE_CQW.player),
    );

    const lc = within(container.ownerDocument.body).getByTestId('landscape-cluster');
    expect(lc.querySelector('[data-cube-scale="cardLandscape"]')).toBeTruthy();
    expect(getCqwTierSizes('cardLandscape', false, 3)).toEqual({
      gold: `${CARD_LANDSCAPE_CUBE_CQW.gold}cqw`,
      silver: `${CARD_LANDSCAPE_CUBE_CQW.silver}cqw`,
      copper: `${CARD_LANDSCAPE_CUBE_CQW.copper}cqw`,
      gap: `${CARD_LANDSCAPE_CUBE_CQW.gap}cqw`,
    });
  });

  it('supports Helion Heat research buys, auto-trimmed multi-M€ overpay, and discarding unplayable Preludes in Web UI', () => {
    // 1. Unplayable Prelude in PRELUDE_PHASE renders Discard (+15 M€) button and resolves +15 M€
    const preludeState = createGame({
      seed: 'ui-prelude-discard',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { prelude: true },
    });
    preludeState.phase = 'PRELUDE_PHASE';
    preludeState.activePlayerIndex = 0;
    preludeState.players[0].corporationId = 'credicor';
    preludeState.players[0].stock.megacredits = 2;
    preludeState.players[0].preludeHand = ['galilean_mining'];
    preludeState.players[1].preludeHand = ['donation'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(preludeState));

    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    const preludeModal = screen.getByTestId('prelude-play-modal');
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();
    expect(
      within(preludeModal).getByTestId('card-grid').getAttribute('data-grid-columns'),
    ).toBe('single');
    expect((within(preludeModal).getByAltText('Galilean Mining') as HTMLImageElement).src).toContain(
      '&w=1200&',
    );
    const discardBtn = within(preludeModal).getByRole('button', {
      name: /Discard \(\+15 M€\)/i,
    });
    expect((discardBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(discardBtn);
    const savedAfterDiscard = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(savedAfterDiscard.players[0].stock.megacredits).toBe(17);
    unmount();

    // 2. Helion Research Buy at 0 M€ using Heat
    const researchState = createGame({
      seed: 'ui-helion-research',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { draftVariant: false },
    });
    researchState.phase = 'RESEARCH_PHASE';
    researchState.players[0].corporationId = 'helion';
    researchState.players[0].stock.megacredits = 0;
    researchState.players[0].stock.heat = 6;
    researchState.players[0].researchOffer = ['trees', 'lichen'];
    researchState.players[0].researchSubmitted = false;
    researchState.players[1].researchSubmitted = true;
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(researchState));

    const view2 = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.click(screen.getByAltText('Trees'));
    const buyBtn = screen.getByRole('button', { name: /Buy 1 Card\(s\) \(3 M€\)/i });
    expect((buyBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(buyBtn);
    const savedAfterResearch = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(savedAfterResearch.players[0].hand).toContain('trees');
    expect(savedAfterResearch.players[0].stock.heat).toBe(3);
    view2.unmount();

    // 3. Auto-trim excess M€ when adding a Steel cube overshoots card cost
    const payState = createGame({
      seed: 'ui-autotrim',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    payState.phase = 'ACTION_PHASE';
    payState.activePlayerIndex = 0;
    payState.players[0].corporationId = 'credicor';
    payState.players[0].hand = ['solar_power']; // cost 11 M€, power+building -> accepts steel
    payState.players[0].stock.megacredits = 10;
    payState.players[0].stock.steel = 2;
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(payState));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    const handOverlay = screen.getByTestId('hand-carousel-overlay');
    fireEvent.click(within(handOverlay).getByAltText('Solar Power'));
    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    }
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(10);
    fireEvent.click(screen.getByTestId('payment-well-steel')); // +2 Steel -> auto-trims 1 M€ so total = 9 M€ + 1 Steel = 11 M€ exact -> auto-commits!
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    const savedAfterTrim = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(savedAfterTrim.players[0].tableau).toContain('solar_power');
    expect(savedAfterTrim.players[0].stock.megacredits).toBe(1);
    expect(savedAfterTrim.players[0].stock.steel).toBe(1);
  });

  it('lets Helion adjust Heat vs M€ with a stepper on M€-costing Preludes', () => {
    const state = createGame({
      seed: 'ui-helion-prelude-stepper',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { prelude: true },
    });
    state.phase = 'PRELUDE_PHASE';
    state.activePlayerIndex = 0;
    state.players[0].corporationId = 'helion';
    state.players[0].stock.megacredits = 6;
    state.players[0].stock.heat = 5;
    state.players[0].preludeHand = ['business_empire'];
    state.players[1].preludeHand = ['donation'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    const preludeModal = screen.getByTestId('prelude-play-modal');
    expect(screen.queryByTestId('contextual-sheet')).toBeNull();
    expect(
      within(preludeModal).getByTestId('card-grid').getAttribute('data-grid-columns'),
    ).toBe('single');
    expect((within(preludeModal).getByAltText('Business Empire') as HTMLImageElement).src).toContain(
      '&w=1200&',
    );

    // Stepper defaults to 0 Heat + 6 M€; clicking '+' twice selects 2 Heat + 4 M€
    const incBtn = within(preludeModal).getByRole('button', {
      name: 'Increase heat for Business Empire',
    });
    fireEvent.click(incBtn);
    fireEvent.click(incBtn);
    expect(within(preludeModal).getByText('Pay: 4 M€ + 2 Heat')).toBeTruthy();

    fireEvent.click(
      within(preludeModal).getByRole('button', { name: /Play Business Empire/i }),
    );
    const saved = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(saved.players[0].stock.megacredits).toBe(2);
    expect(saved.players[0].stock.heat).toBe(3);
    expect(saved.players[0].production.megacredits).toBe(6);
  });

  it('renders Corporation and Prelude selection/viewing in single-column CardGrids and excludes Beginner Corp', () => {
    const state = createGame({
      seed: 'ui-single-col-setup',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { prelude: true },
    });
    const setupView = projectForPlayer(state, 'p1');
    expect(setupView.viewerPrivate?.setupOffer?.corporationIds).toHaveLength(2);
    expect(setupView.viewerPrivate?.setupOffer?.corporationIds).not.toContain(
      'beginner_corporation',
    );

    const { unmount } = render(
      <SetupModal
        view={setupView}
        hidden={false}
        onHide={vi.fn()}
        onInspectCard={vi.fn()}
        onCommand={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Beginner Corp/i)).toBeNull();
    expect(
      (screen.getByRole('button', { name: /Confirm Setup & Launch/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(document.querySelectorAll('[data-card-id].ring-amber-400')).toHaveLength(0);
    const grids = screen.getAllByTestId('card-grid');
    expect(grids).toHaveLength(3);

    // Corporations & Preludes are single-column with full landscape scans; Project cards stay multi-column
    for (const grid of [grids[0], grids[1]]) {
      expect(grid.getAttribute('data-grid-columns')).toBe('single');
      expect(grid.className).toContain('grid-cols-1');
      expect(grid.className).not.toContain('grid-cols-2');
      const imgs = Array.from(grid.querySelectorAll('img')) as HTMLImageElement[];
      expect(imgs.length).toBeGreaterThan(0);
      expect(imgs.every((img) => img.src.includes('&w=1200&'))).toBe(true);
    }
    expect(grids[2].getAttribute('data-grid-columns')).toBe('multi');
    expect(grids[2].className).toContain('grid-cols-2');
    unmount();

    // Viewing played Corp & Preludes and playing a Prelude prompt also render single-column
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'valley_trust';
    state.players[0].tableau = ['allied_bank', 'birds'];
    const actionView = projectForPlayer(state, 'p1');
    act(() => {
      useTabletopUiStore
        .getState()
        .setExpandedPlayedGroup({ playerId: 'p1', groupId: 'corp' });
    });

    const { unmount: unmountPlayed } = render(
      <PlayedCardGridOverlay view={actionView} canAct onInspectCard={vi.fn()} />,
    );
    const corpGrid = within(screen.getByTestId('played-card-grid-overlay')).getByTestId(
      'card-grid',
    );
    expect(corpGrid.getAttribute('data-grid-columns')).toBe('single');
    expect(corpGrid.className).toContain('grid-cols-1');
    expect(corpGrid.className).not.toContain('grid-cols-2');
    const corpImgs = Array.from(corpGrid.querySelectorAll('img')) as HTMLImageElement[];
    expect(corpImgs).toHaveLength(2);
    expect(corpImgs.every((img) => img.src.includes('&w=1200&'))).toBe(true);
    unmountPlayed();

    const preludePromptView: ReturnType<typeof projectForPlayer> = {
      ...actionView,
      pendingPrompt: {
        id: 'prompt-prelude-1',
        kind: 'selectCard',
        playerId: 'p1',
        title: 'Valley Trust: Play 1 of 3 Preludes',
        candidateCardIds: ['donation', 'loan', 'business_empire'],
        minSelect: 1,
        maxSelect: 1,
        mode: 'playPrelude',
      },
    };
    render(
      <CardSelectPromptOverlay
        view={preludePromptView}
        prompt={
          preludePromptView.pendingPrompt as Extract<
            NonNullable<typeof preludePromptView.pendingPrompt>,
            { kind: 'selectCard' }
          >
        }
        onInspectCard={vi.fn()}
        onCommand={vi.fn()}
      />,
    );
    const preludePromptGrid = within(
      screen.getByTestId('card-select-prompt-overlay'),
    ).getByTestId('card-grid');
    expect(preludePromptGrid.getAttribute('data-grid-columns')).toBe('single');
    expect(preludePromptGrid.className).toContain('grid-cols-1');
    expect(preludePromptGrid.className).not.toContain('grid-cols-2');
  });

  it('places Corp & Preludes and the action cards to the left of the Player Mat, and the rest under it', () => {
    const state = createGame({
      seed: 'ui-mat-row-layout',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
      options: { prelude: true },
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'credicor';
    state.players[0].tableau = ['donation', 'birds', 'pets', 'deep_well_heating'];

    const view = projectForPlayer(state, 'p1');
    render(
      <PlayerMatPager
        view={view}
        inspectedPlayerId="p1"
        canAct
        handOpen={false}
        onChangeInspectedPlayerId={vi.fn()}
        onCommand={vi.fn()}
      />,
    );

    const row = screen.getByTestId('player-mat-row');
    const dock = within(row).getByTestId('player-corp-prelude-dock');
    const matSlot = within(row).getByTestId('player-mat-right-slot');
    expect(
      dock.compareDocumentPosition(matSlot) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(within(dock).getByTestId('played-group-corp')).toBeTruthy();
    expect(within(dock).getByAltText('CrediCor')).toBeTruthy();
    expect(within(dock).getByAltText('Donation')).toBeTruthy();

    const actions = within(row).getByTestId('played-actions-column');
    expect(within(actions).getByAltText('Birds')).toBeTruthy();
    expect(
      dock.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const playedArea = screen.getByTestId('played-cards-area');
    const groupIds = Array.from(playedArea.querySelectorAll('button'), (el) =>
      el.getAttribute('data-testid'),
    );
    expect(groupIds).toEqual(['played-group-effects', 'played-group-automated']);
  });

  it('covers each action or effect card right below its own effect area', () => {
    const blueCards = Object.values(CARDS_BY_ID).filter((c) => c.type === 'active');
    expect(blueCards.filter((c) => !CARD_EFFECT_AREA_END_PCT[c.id]).map((c) => c.id)).toEqual([]);

    const state = createGame({
      seed: 'ui-effect-peek',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].tableau = ['business_network', 'psychrophiles', 'birds'];
    const { container } = render(
      <PlayedActionsColumn view={projectForPlayer(state, 'p1')} inspectedPlayerId="p1" />,
    );
    const top = (id: string) =>
      parseFloat(
        container
          .querySelector<HTMLElement>(`[data-played-card-id="${id}"]`)!
          .style.top.replace('calc(', ''),
      );
    // Tops are in percent of the card's width, and a card is 1.4 times as high as it is wide
    expect(top('psychrophiles')).toBeCloseTo(CARD_EFFECT_AREA_END_PCT.business_network * 1.4, 1);
    expect(top('birds') - top('psychrophiles')).toBeCloseTo(
      CARD_EFFECT_AREA_END_PCT.psychrophiles * 1.4,
      1,
    );
  });

  it('leaves only the tags of a covered prelude, and the effect of a corporation under action cards', () => {
    const withLastingRules = Object.values(CARDS_BY_ID).filter(
      (c) =>
        c.type === 'corporation' &&
        (cardHasRepeatableAction(c) || c.observers?.length || c.modifiers?.length),
    );
    expect(
      withLastingRules.filter((c) => !CARD_EFFECT_AREA_END_PCT[c.id]).map((c) => c.id),
    ).toEqual([]);

    const state = createGame({
      seed: 'ui-corp-cover',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
      options: { prelude: true },
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'saturn_systems';
    const renderTable = (tableau: string[]) => {
      state.players[0].tableau = tableau;
      const { container, unmount } = render(
        <PlayerMatPager
          view={projectForPlayer(state, 'p1')}
          inspectedPlayerId="p1"
          canAct
          handOpen={false}
          onChangeInspectedPlayerId={vi.fn()}
          onCommand={vi.fn()}
        />,
      );
      const slots = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-testid="played-group-corp"] [data-played-card-id]',
        ),
      );
      const result = {
        ids: slots.map((el) => el.dataset.playedCardId),
        corpTop: parseFloat(slots.at(-1)!.style.top.replace('calc(', '')),
        stackHeight: parseFloat(
          slots[0].parentElement!.style.height.replace('calc(', ''),
        ),
      };
      unmount();
      return result;
    };

    const alone = renderTable(['donation', 'loan']);
    expect(alone.ids).toEqual(['donation', 'loan', 'saturn_systems']);
    expect(alone.corpTop).toBeLessThan(26);
    expect(alone.stackHeight - alone.corpTop).toBeCloseTo(100 / 1.4, 1);

    const covered = renderTable(['donation', 'loan', 'birds']);
    expect(covered.stackHeight - covered.corpTop).toBeCloseTo(
      CARD_EFFECT_AREA_END_PCT.saturn_systems / 1.4,
      1,
    );
  });

  it('shows as many cards of a stack as there is room for', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    let room = 0;
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    const height = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(() => room);
    try {
      const state = createGame({
        seed: 'ui-stack-room',
        players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
      });
      state.phase = 'ACTION_PHASE';
      state.players[0].tableau = [
        'birds',
        'aquifer_pumping',
        'search_for_life',
        'development_center',
        'ants',
      ];
      const view = projectForPlayer(state, 'p1');
      const shownIn = (px: number) => {
        room = px;
        const { container, unmount } = render(
          <PlayedActionsColumn view={view} inspectedPlayerId="p1" />,
        );
        const ids = Array.from(container.querySelectorAll('[data-played-card-id]'), (el) =>
          el.getAttribute('data-played-card-id'),
        );
        const hidden = screen.queryByTestId('played-group-overflow-tap')?.textContent ?? '';
        unmount();
        return { ids, hidden };
      };

      expect(shownIn(20)).toEqual({ ids: ['ants'], hidden: '+4' });
      expect(shownIn(130)).toEqual({ ids: ['development_center', 'ants'], hidden: '+3' });
      expect(shownIn(400).ids).toHaveLength(5);
      expect(shownIn(400).hidden).toBe('');
    } finally {
      width.mockRestore();
      height.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('supports hold-to-stream cubes onto/off the bottom-docked payment card and swipe-down to cancel', () => {
    const state = createGame({
      seed: 'ui-hold-payment-swipe-cancel',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].stock = {
      megacredits: 15,
      steel: 2,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 0,
    };
    state.players[0].hand = ['deep_well_heating']; // cost 13 M€
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    const handOverlay = screen.getByTestId('hand-carousel-overlay');
    fireEvent.click(within(handOverlay).getByAltText('Deep Well Heating'));

    const boardWrapper = screen.getByTestId('board-stage-wrapper');
    expect(within(boardWrapper).getByTestId('payment-map-dim-scrim')).toBeTruthy();
    expect(within(boardWrapper).queryByTestId('card-payment-overlay')).toBeNull();
    expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();

    vi.useFakeTimers();
    try {
      // Tap 6 M€ cubes, then hold the card surface to return cubes 1-by-1 down to 0 without canceling
      for (let i = 0; i < 6; i++) {
        fireEvent.click(screen.getByTestId('payment-well-megacredits'));
      }
      expect(
        screen
          .getByTestId('payment-card-landing-zone')
          .querySelectorAll('[data-testid="thrown-payment-cube"]'),
      ).toHaveLength(6);

      const cardSurface = screen.getByTestId('payment-card-surface');
      fireEvent.mouseDown(cardSurface, { button: 0, clientX: 100, clientY: 400 });
      act(() => {
        vi.advanceTimersByTime(1600);
      });
      fireEvent.mouseUp(cardSurface, { button: 0, clientX: 100, clientY: 400 });

      expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();
      expect(
        screen
          .getByTestId('payment-card-landing-zone')
          .querySelectorAll('[data-testid="thrown-payment-cube"]'),
      ).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }

    // Swiping down from a payable well cancels payment without adding a cube and restores Hand
    const mcWellAfterHold = screen.getByTestId('payment-well-megacredits');
    fireEvent.touchStart(mcWellAfterHold, { touches: [{ clientX: 80, clientY: 200 }] });
    fireEvent.touchMove(mcWellAfterHold, { touches: [{ clientX: 82, clientY: 270 }] });
    fireEvent.touchEnd(mcWellAfterHold, { changedTouches: [{ clientX: 82, clientY: 275 }] });
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    // Re-open payment, add 2 M€ cubes, and swipe down on the card to cancel & restore Hand
    fireEvent.click(within(handOverlay).getByAltText('Deep Well Heating'));
    fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    expect(
      screen
        .getByTestId('payment-card-landing-zone')
        .querySelectorAll('[data-testid="thrown-payment-cube"]'),
    ).toHaveLength(2);

    const cardSurfaceForSwipe = screen.getByTestId('payment-card-surface');
    fireEvent.touchStart(cardSurfaceForSwipe, { touches: [{ clientX: 120, clientY: 420 }] });
    fireEvent.touchMove(cardSurfaceForSwipe, { touches: [{ clientX: 122, clientY: 495 }] });
    fireEvent.touchEnd(cardSurfaceForSwipe, { changedTouches: [{ clientX: 122, clientY: 500 }] });
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');

    // Re-open payment and hold M€ well: streams cubes until 13 M€ exact and auto-commits!
    vi.useFakeTimers();
    try {
      fireEvent.click(within(handOverlay).getByAltText('Deep Well Heating'));
      const mcWell = screen.getByTestId('payment-well-megacredits');
      fireEvent.touchStart(mcWell, { touches: [{ clientX: 50, clientY: 50 }] });
      act(() => {
        vi.advanceTimersByTime(1600);
      });
      fireEvent.touchEnd(mcWell, { changedTouches: [{ clientX: 50, clientY: 50 }] });
      expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
      expect(handOverlay.getAttribute('data-hand-open')).toBe('false');
      const savedAfterHold = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
      expect(savedAfterHold.players[0].stock.megacredits).toBe(2);
      expect(savedAfterHold.players[0].tableau).toContain('deep_well_heating');
    } finally {
      vi.useRealTimers();
    }
  });

  it('zooms into Milestones and Awards on first tap and opens Player Mat payment on second tap', () => {
    const state = createGame({
      seed: 'ui-ms-aw-zoom',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.players[0].tr = 35; // eligible for Terraformer
    state.players[0].stock.megacredits = 20;
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // 1. Milestones: 1st tap zooms in, 2nd tap instant-pays 8 M€ and claims Terraformer
    expect(screen.queryByRole('button', { name: 'Milestone: Terraformer' })).toBeNull();
    fireEvent.click(screen.getByTestId('milestones-zoom-hitbox'));
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Milestone: Terraformer' }));
    expect(useTabletopUiStore.getState().boardZoomed).toBe(false);
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(screen.getByTestId('ms-icon-terraformer')).toBeTruthy();

    // 2. Awards: 1st tap zooms in, 2nd tap instant-pays 8 M€ and funds Landlord
    expect(screen.queryByRole('button', { name: 'Award: Landlord' })).toBeNull();

    fireEvent.click(screen.getByTestId('awards-zoom-hitbox'));
    expect(useTabletopUiStore.getState().boardZoomed).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Award: Landlord' }));
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(screen.getByTestId('aw-icon-landlord')).toBeTruthy();
  });

  it('prevents vertical card scrolling, caps stacks at 3 cards with +N overflow, keeps effect-visible peek, and opens Hand on swipe-up from cards', () => {
    const state = createGame({
      seed: 'ui-no-scroll-effect-peek',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'credicor';
    state.players[0].tableau = [
      'birds',
      'aquifer_pumping',
      'search_for_life',
      'development_center',
      'olympus_conference',
      'viral_enhancers',
      'deep_well_heating',
      'noctis_city',
    ];
    state.players[0].hand = ['solar_power'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // Outer tabletop stage and played cards tray do not scroll vertically
    const stage = screen.getByTestId('tabletop-stage');
    expect(stage.className).toContain('overflow-hidden');
    expect(stage.className).not.toContain('overflow-y-auto');
    expect(stage.className).toContain('overscroll-none');

    const pager = screen.getByTestId('player-mat-pager');
    expect(pager.className).toContain('overflow-hidden');
    expect(pager.className).not.toContain('[flex:1_0_auto]');

    const playedRow = screen.getByTestId('played-cards-row');
    expect(playedRow.className).toContain('overflow-hidden');
    expect(playedRow.className).not.toContain('overflow-x-auto');

    // Where the room can't be measured, a stack shows at most 3 cards with the rest counted
    const tapGroup = screen.getByTestId('played-group-tap');
    expect(tapGroup.querySelectorAll('[data-played-card-id]')).toHaveLength(3);
    expect(screen.getByTestId('played-group-overflow-tap').textContent).toBe('+1');
    expect(tapGroup.getAttribute('aria-label')).toBe('Open Tap Actions (4)');

    // Stacks with effects and actions leave the effect readable; the green stack leaves only the tags
    const secondCardTop = (groupId: string) => {
      const slots = screen
        .getByTestId(`played-group-${groupId}`)
        .querySelectorAll<HTMLElement>('[data-played-card-id]');
      return parseFloat(slots[1].style.top.replace('calc(', ''));
    };
    expect(secondCardTop('effects')).toBeGreaterThan(secondCardTop('automated') * 2);

    // Swiping up directly on played cards always opens the Hand carousel
    const handOverlay = screen.getByTestId('hand-carousel-overlay');
    expect(handOverlay.getAttribute('data-hand-open')).toBe('false');
    fireEvent.touchStart(tapGroup, { touches: [{ clientX: 80, clientY: 650 }] });
    fireEvent.touchMove(tapGroup, { touches: [{ clientX: 82, clientY: 570 }] });
    fireEvent.touchEnd(tapGroup, { changedTouches: [{ clientX: 82, clientY: 565 }] });
    expect(handOverlay.getAttribute('data-hand-open')).toBe('true');
  });

  it('supports dedicated Undo button, mandatory prompt Undo, and Ctrl+Z shortcut without changing Back navigation', () => {
    const state = createGame({
      seed: 'ui-undo-flow',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    state.players[0].corporationId = 'credicor';
    state.players[0].stock = {
      megacredits: 25,
      steel: 0,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 8,
    };
    state.players[0].hand = ['deep_well_heating'];
    state.players[0].tableau = ['extreme_cold_fungus', 'ants'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    // Undo always has its place on the rail, inactive until there is something to undo
    expect((screen.getByTestId('undo-action-btn') as HTMLButtonElement).disabled).toBe(true);

    // 1. Play Deep Well Heating (0 Steel, M€ covers cost -> instant pay!), then revert via Undo
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Deep Well Heating'));
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(screen.getByTestId('played-group-automated')).toBeTruthy();

    const undoBtn = screen.getByTestId('undo-action-btn');
    expect(undoBtn.getAttribute('aria-label')).toBe('Undo Play Deep Well Heating');
    fireEvent.click(undoBtn);
    expect(screen.queryByTestId('played-group-automated')).toBeNull();
    expect((screen.getByTestId('undo-action-btn') as HTMLButtonElement).disabled).toBe(true);
    const afterPlayUndo = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(afterPlayUndo.players[0].stock.megacredits).toBe(25);
    expect(afterPlayUndo.players[0].hand).toContain('deep_well_heating');

    // 2. Mandatory selectCard prompt exposes modal Undo button to cancel back cleanly
    fireEvent.click(screen.getByTestId('played-group-tap'));
    fireEvent.click(
      within(screen.getByTestId('played-card-grid-overlay')).getByAltText('Extreme-Cold Fungus'),
    );
    fireEvent.click(screen.getByTestId('card-choice-zone-1'));
    expect(screen.getByTestId('card-select-prompt-overlay')).toBeTruthy();

    fireEvent.click(screen.getByTestId('undo-action-btn'));
    expect(screen.queryByTestId('card-select-prompt-overlay')).toBeNull();
    expect((screen.getByTestId('undo-action-btn') as HTMLButtonElement).disabled).toBe(true);
    const afterPromptUndo = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(afterPromptUndo.players[0].usedActionCardIds).not.toContain('extreme_cold_fungus');

    // 3. Ctrl+Z triggers Undo cleanly on desktop
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Deep Well Heating'));
    expect((screen.getByTestId('undo-action-btn') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(screen.queryByTestId('played-group-automated')).toBeNull();
    expect((screen.getByTestId('undo-action-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('takes back an unfinished payment with Undo before touching the last move', () => {
    const state = createGame({
      seed: 'ui-undo-payment',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
      options: { prelude: false, corporateEra: true },
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'credicor';
    state.players[0].stock.megacredits = 25;
    state.players[0].stock.steel = 2;
    state.players[0].hand = ['deep_well_heating'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    const undo = () => screen.getByTestId('undo-action-btn') as HTMLButtonElement;
    expect(undo().disabled).toBe(true);

    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(
      within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Deep Well Heating'),
    );
    fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();
    expect(undo().disabled).toBe(false);

    fireEvent.click(undo());
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    expect(undo().disabled).toBe(true);
  });

  it('renders final scoring on the board with only the cards that change points below the mat', () => {
    const state = createGame({
      seed: 'ui-final-scoring',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { prelude: false, corporateEra: true },
    });
    state.phase = 'FINAL_GREENERY_PHASE';
    state.finalGreeneryPlayerIndex = 0;
    state.activePlayerIndex = 0;
    state.generation = 10;
    state.globals = { temperature: 8, oxygen: 14, oceansPlaced: 9 };
    state.players[0].corporationId = 'credicor';
    state.players[0].tr = 36;
    state.players[0].stock.megacredits = 15;
    state.players[0].stock.plants = 8;
    state.players[0].passedThisGen = false;
    state.players[0].tableau = ['birds', 'colonizer_training_camp'];
    state.players[0].cardResources = { birds: 2 };
    state.players[0].playedEvents = ['bribed_committee'];

    state.players[1].corporationId = 'helion';
    state.players[1].tr = 25;
    state.players[1].stock.megacredits = 4;
    state.players[1].stock.plants = 0;
    state.players[1].passedThisGen = true;
    state.players[1].tableau = ['deep_well_heating'];
    state.players[1].playedEvents = [];

    const cityHex = state.spaces.find(
      (s) => s.spaceType === 'land' && getNeighbors(state, s).some((n) => n.spaceType === 'land'),
    )!;
    const adjGreenery = getNeighbors(state, cityHex).find((n) => n.spaceType === 'land')!;
    const bobHex = state.spaces.find(
      (s) => s.spaceType === 'land' && s.id !== cityHex.id && s.id !== adjGreenery.id,
    )!;
    cityHex.tile = { kind: 'city', ownerId: 'p1' };
    adjGreenery.tile = { kind: 'greenery', ownerId: 'p1' };
    bobHex.tile = { kind: 'greenery', ownerId: 'p2' };

    state.milestones.find((m) => m.id === 'mayor')!.claimedBy = 'p1';
    state.awards.find((a) => a.id === 'landlord')!.fundedBy = 'p1';
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Skip$/i }));

    // Zero HTML table!
    expect(document.querySelector('table')).toBeNull();

    // Totals sit on the table rail, so nothing is between the board and the mat
    const stage = screen.getByTestId('tabletop-stage');
    expect(stage.contains(screen.getByTestId('final-totals'))).toBe(false);
    expect(stage.children).toHaveLength(2);

    // Board highlights winning tiles, city-greenery links, milestones, awards, and TR
    const layer = screen.getByTestId('board-final-scoring-layer');
    expect(within(layer).getByTestId(`score-hex-vp-${adjGreenery.id}`).textContent).toBe('+1');
    expect(within(layer).getByTestId(`score-hex-vp-${cityHex.id}`).textContent).toBe('+1');
    expect(within(layer).getAllByTestId('score-city-greenery-link')).toHaveLength(1);
    expect(within(layer).getByTestId('score-highlight-milestone-mayor')).toBeTruthy();
    expect(within(layer).getByTestId('score-highlight-award-landlord')).toBeTruthy();
    expect(within(layer).getByTestId('score-highlight-tr').textContent).toBe('TR +36');

    // One row with only the cards that add or take away points, events included
    const [aliceRow, bobRow] = screen.getAllByTestId('scoring-cards-row');
    const rowIds = (row: HTMLElement) =>
      Array.from(row.querySelectorAll('[data-scoring-card-id]'), (el) =>
        el.getAttribute('data-scoring-card-id'),
      );
    expect(rowIds(aliceRow)).toEqual(['birds', 'colonizer_training_camp', 'bribed_committee']);
    expect(within(aliceRow).getAllByTestId('card-scored-vp').map((el) => el.textContent)).toEqual([
      '+2 VP',
      '+2 VP',
      '-2 VP',
    ]);
    expect(rowIds(bobRow)).not.toContain('helion');
    expect(screen.queryByTestId('played-cards-area')).toBeNull();
    expect(screen.queryByTestId('played-group-corp')).toBeNull();

    // Switching to Bob highlights his pieces instead
    fireEvent.click(screen.getByTestId('score-player-tab-p2'));
    expect(within(layer).getByTestId('score-highlight-tr').textContent).toBe('TR +25');
    expect(within(layer).getByTestId(`score-hex-vp-${bobHex.id}`).textContent).toBe('+1');
    expect(within(layer).queryByTestId('score-highlight-milestone-mayor')).toBeNull();
  });

  it('lets the player put down the cards on offer, look around, and pick them up with the selection kept', () => {
    const state = createGame({
      seed: 'ui-hide-offer',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
      options: { prelude: false, corporateEra: true, draftVariant: false },
    });
    state.phase = 'RESEARCH_PHASE';
    state.generation = 2;
    for (const p of state.players) {
      p.corporationId = 'credicor';
      p.stock.megacredits = 30;
    }
    state.players[0].hand = ['deep_well_heating'];
    state.players[0].researchOffer = ['birds', 'research', 'asteroid', 'comet'];
    state.players[1].researchOffer = ['trees', 'grass', 'farming', 'insects'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));

    fireEvent.click(screen.getByAltText('Birds'));
    const selected = () => document.querySelectorAll('[role="dialog"] .ring-amber-400').length;
    const selectedBefore = selected();
    expect(selectedBefore).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('offer-hide-btn'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // The hand and the other player's mat are reachable while the offer is down
    fireEvent.keyDown(window, { key: 'h' });
    expect(
      within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Deep Well Heating'),
    ).toBeTruthy();
    fireEvent.keyDown(window, { key: 'h' });

    fireEvent.click(screen.getByTestId('offer-reopen-btn'));
    expect(selected()).toBe(selectedBefore);
    expect(screen.queryByTestId('offer-reopen-btn')).toBeNull();
  });

  it('extracts and plays non-blocking card draw and opponent play animations', () => {
    // 1. Unit tests for extractTabletopActivities
    const baseState = createGame({
      seed: 'activity-extract-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'MarsBot', color: 'red', isBot: true },
      ],
      options: { prelude: false, corporateEra: true },
    });
    baseState.phase = 'ACTION_PHASE';
    baseState.players[0].hand = ['research'];
    baseState.players[1].hand = ['deep_well_heating'];
    baseState.log = [{ id: 1, generation: 1, message: 'Start' }];
    baseState.logSeq = 2;
    const prevView = projectForPlayer(baseState, 'p1');

    // Undo / non-advancing log -> []
    expect(extractTabletopActivities(prevView, prevView)).toEqual([]);
    const undoView = projectForPlayer(
      { ...baseState, log: [{ id: 0, generation: 1, message: 'Earlier' }] },
      'p1',
    );
    expect(extractTabletopActivities(prevView, undoView)).toEqual([]);

    // Forward progress: viewer draws 2 cards, opponent plays project + event + action + milestone
    const nextState = structuredClone(baseState);
    nextState.players[0].hand = ['research', 'birds', 'ants'];
    nextState.log.push(
      {
        id: 2,
        generation: 1,
        playerId: 'p2',
        actionKind: 'playCard',
        cardId: 'deep_well_heating',
        message: 'MarsBot played Deep Well Heating.',
      },
      {
        id: 3,
        generation: 1,
        playerId: 'p2',
        actionKind: 'playCard',
        cardId: 'asteroid',
        message: 'MarsBot played Asteroid.',
      },
      {
        id: 4,
        generation: 1,
        playerId: 'p2',
        actionKind: 'cardAction',
        cardId: 'birds',
        message: 'MarsBot activated Birds.',
      },
      {
        id: 5,
        generation: 1,
        playerId: 'p2',
        actionKind: 'milestone',
        targetId: 'mayor',
        message: 'MarsBot claimed milestone mayor!',
      },
    );
    const nextView = projectForPlayer(nextState, 'p1');
    const items = extractTabletopActivities(prevView, nextView);
    expect(items[0]).toMatchObject({ kind: 'viewerDraw', cardIds: ['birds', 'ants'] });
    expect(items[1]).toMatchObject({
      kind: 'cardShowcase',
      cardId: 'deep_well_heating',
      verb: 'played',
      isEvent: false,
    });
    expect(items[2]).toMatchObject({
      kind: 'cardShowcase',
      cardId: 'asteroid',
      verb: 'played',
      isEvent: true,
    });
    expect(items[3]).toMatchObject({
      kind: 'cardShowcase',
      cardId: 'birds',
      verb: 'activated',
    });
    expect(items).toHaveLength(4);

    // Setup / Research phase suppresses viewerDraw animation
    const setupPrev = projectForPlayer({ ...baseState, phase: 'RESEARCH_PHASE' }, 'p1');
    const setupNext = projectForPlayer(
      {
        ...nextState,
        phase: 'ACTION_PHASE',
      },
      'p1',
    );
    expect(extractTabletopActivities(setupPrev, setupNext).some((i) => i.kind === 'viewerDraw')).toBe(
      false,
    );

    // 2. Integration test inside <App /> with fake timers: Research card draw + bot play
    vi.useFakeTimers();
    try {
      const appState = createGame({
        seed: 'activity-ui-app',
        players: [
          { id: 'p1', name: 'Alice', color: 'yellow' },
          { id: 'p2', name: 'MarsBot', color: 'red', isBot: true },
        ],
        options: { prelude: false, corporateEra: true },
      });
      appState.phase = 'ACTION_PHASE';
      appState.activePlayerIndex = 0;
      appState.players[0].corporationId = 'credicor';
      appState.players[0].stock.megacredits = 20;
      appState.players[0].hand = ['research'];
      appState.players[1].corporationId = 'helion';
      appState.players[1].stock.megacredits = 25;
      appState.players[1].stock.heat = 8;
      appState.players[1].hand = ['power_plant'];
      appState.deck = ['birds', 'ants', 'power_plant', 'solar_power'];
      localStorage.setItem('maaars:local-save-v1', JSON.stringify(appState));

      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
      expect(screen.queryByTestId('tabletop-activity-layer')).toBeNull();

      // Play Research (instant-pays 11 M€) -> triggers 2-card non-blocking draw showcase
      fireEvent.keyDown(window, { key: 'h' });
      fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Research'));
      expect(screen.queryByTestId('card-payment-overlay')).toBeNull();

      const layer = screen.getByTestId('tabletop-activity-layer');
      expect(layer.className).toContain('pointer-events-none');
      expect(layer.className).not.toContain('inset-0');
      expect(layer.className).not.toContain('backdrop-blur-sm');
      expect(within(layer).getByTestId('activity-draw-showcase')).toBeTruthy();
      expect(within(layer).getAllByTestId('activity-draw-card')).toHaveLength(2);

      act(() => {
        vi.advanceTimersByTime(1400);
      });
      expect(screen.queryByTestId('tabletop-activity-layer')).toBeNull();

      // End turn -> MarsBot acts automatically and animates showcase/banner, then clears
      fireEvent.click(screen.getByTestId('turn-action-btn'));
      expect(screen.getByTestId('tabletop-activity-layer')).toBeTruthy();
      const hasBotAnimation =
        Boolean(screen.queryByTestId('activity-card-showcase')) ||
        Boolean(screen.queryByTestId('activity-opponent-draw'));
      expect(hasBotAnimation).toBe(true);

      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(screen.queryByTestId('tabletop-activity-layer')).toBeNull();

      // Cards still waiting to be shown are dropped once the final scoring starts
      const { rerender } = render(<TabletopActivityLayer view={prevView} />);
      rerender(<TabletopActivityLayer view={nextView} />);
      expect(screen.getByTestId('tabletop-activity-layer')).toBeTruthy();
      rerender(<TabletopActivityLayer view={{ ...nextView, phase: 'GAME_OVER' }} />);
      expect(screen.queryByTestId('tabletop-activity-layer')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(screen.queryByTestId('tabletop-activity-layer')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('instant-pays M€-only costs for Helion when M€ covers cost, and opens payment tray when Helion needs Heat', () => {
    // 1. Helion with 15 M€ + 8 Heat playing Power Plant (11 M€): pays 11 M€ instantly, keeps all 8 Heat
    const richState = createGame({
      seed: 'helion-instant-mc',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
      options: { prelude: false, corporateEra: true },
    });
    richState.phase = 'ACTION_PHASE';
    richState.players[0].corporationId = 'helion';
    richState.players[0].stock.megacredits = 15;
    richState.players[0].stock.heat = 8;
    richState.players[0].hand = ['research']; // cost 11 M€, no steel/ti
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(richState));

    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Research'));
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    const afterRich = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(afterRich.players[0].stock.megacredits).toBe(4);
    expect(afterRich.players[0].stock.heat).toBe(8);
    expect(afterRich.players[0].tableau).toContain('research');
    unmount();

    // 2. Helion with 6 M€ + 8 Heat playing Research (11 M€): needs Heat -> opens payment tray
    const poorState = createGame({
      seed: 'helion-needs-heat',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
      options: { prelude: false, corporateEra: true },
    });
    poorState.phase = 'ACTION_PHASE';
    poorState.players[0].corporationId = 'helion';
    poorState.players[0].stock.megacredits = 6;
    poorState.players[0].stock.heat = 8;
    poorState.players[0].hand = ['research'];
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(poorState));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Research'));
    expect(screen.getByTestId('card-payment-overlay')).toBeTruthy();
  });

  it('highlights Psychrophiles card during microbe payment, tosses/returns microbe cubes, and auto-plays on exact payment', () => {
    const state = createGame({
      seed: 'psychrophiles-cube-pay',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
      options: { prelude: false, corporateEra: true },
    });
    state.phase = 'ACTION_PHASE';
    state.globals.temperature = -24; // Lichen requires -24°C or warmer
    state.players[0].corporationId = 'credicor';
    state.players[0].tableau = ['psychrophiles'];
    state.players[0].cardResources = { psychrophiles: 2 };
    state.players[0].stock = {
      megacredits: 5,
      steel: 0,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 0,
    };
    state.players[0].hand = ['lichen']; // plant tag, cost 7 M€
    localStorage.setItem('maaars:local-save-v1', JSON.stringify(state));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.click(within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Lichen'));

    const microbeBtn = screen.getByTestId('payment-well-microbes');
    expect(within(microbeBtn).getByAltText('Psychrophiles')).toBeTruthy();
    expect(within(microbeBtn).getByTestId('card-resource-cubes').textContent).toBe('×2');

    // Tap Psychrophiles -> tosses 1 microbe cube onto Lichen and reduces card cubes to ×1
    fireEvent.click(microbeBtn);
    const landingZone = screen.getByTestId('payment-card-landing-zone');
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"][data-cube-well="microbes"]'),
    ).toHaveLength(1);
    expect(within(microbeBtn).getByTestId('card-resource-cubes').textContent).toBe('×1');

    // Tap Lichen card surface -> returns the microbe cube back to Psychrophiles (×2)
    fireEvent.click(screen.getByTestId('payment-card-surface'));
    expect(
      landingZone.querySelectorAll('[data-testid="thrown-payment-cube"][data-cube-well="microbes"]'),
    ).toHaveLength(0);
    expect(within(microbeBtn).getByTestId('card-resource-cubes').textContent).toBe('×2');

    // Pay 5 M€ + 1 Microbe (7 M€) -> auto-commits immediately
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByTestId('payment-well-megacredits'));
    }
    fireEvent.click(microbeBtn);
    expect(screen.queryByTestId('card-payment-overlay')).toBeNull();
    const saved = JSON.parse(localStorage.getItem('maaars:local-save-v1')!);
    expect(saved.players[0].tableau).toContain('lichen');
    expect(saved.players[0].stock.megacredits).toBe(0);
    expect(saved.players[0].cardResources.psychrophiles).toBe(1);
  });
});
