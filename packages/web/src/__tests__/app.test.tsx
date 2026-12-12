// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { createGame, PLAYER_COLORS, projectForPlayer } from '@maaars/engine';
import { App } from '../App';
import { CardLightbox } from '../components/CardLightbox';
import {
  buildWsrvCardUrl,
  CardView,
  getFullCardImageUrl,
  getSmallCardImageUrl,
} from '../components/CardView';
import { MarsBoardStage } from '../components/MarsBoardStage';
import { decomposeResourceCubes, PlayerBoardMat } from '../components/PlayerBoardMat';
import { PlayedCardsArea } from '../components/PlayedCardsArea';
import { collectActiveCardIds } from '../hooks/usePreloadActiveCardScans';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';

describe('@maaars/web tabletop UI', () => {
  beforeEach(() => {
    useTabletopUiStore.getState().resetUi();
    localStorage.clear();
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

    // Real unified inline-SVG player cube replaces visible "Used" text pill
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

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('launches full-width tabletop, slides smoothly between player mats, removes corner dots, and docks unblurred Hand at bottom', () => {
    render(<App />);

    expect(screen.getByText('MAAARS')).toBeTruthy();

    // Switch to Card & Trigger Explorer tab & verify no Scans/Schematic toggle button
    fireEvent.click(screen.getByText(/268-Card & Trigger Explorer/i));
    expect(screen.getByPlaceholderText(/Search 268 cards/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Scans|Schematic)$/i })).toBeNull();

    // Switch back to Local Tabletop and launch
    fireEvent.click(screen.getByText(/Local Tabletop/i));
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));

    expect(screen.getByText(/Corporation & Initial Research/i)).toBeTruthy();

    // Small setup cards render low-res thumbnails (no full 1000/1200px scans)
    const setupCards = document.querySelectorAll('[data-card-id]');
    expect(setupCards.length).toBeGreaterThanOrEqual(5);
    const setupCardImgs = Array.from(setupCards)
      .map((el) => el.querySelector('img'))
      .filter(Boolean) as HTMLImageElement[];
    expect(setupCardImgs.length).toBeGreaterThanOrEqual(5);
    expect(setupCardImgs.every((img) => !img.src.includes('&w=1000&') && !img.src.includes('&w=1200&'))).toBe(true);

    // Keep 5 initial project cards so the Wheel-of-Fortune carousel wraps across multiple cards
    for (let i = 1; i <= 5; i++) {
      fireEvent.click(setupCards[setupCards.length - i]);
    }
    fireEvent.click(screen.getByRole('button', { name: /Confirm Setup & Launch/i }));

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
    expect(screen.getByTestId('energy-to-heat-arrow')).toBeTruthy();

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
    expect(screen.getByTestId('conversion-confirm-modal')).toBeTruthy();
    expect(screen.getByText(/Are you sure you want to spend 8 Heat/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCommand).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mat-convert-heat'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_HEAT', playerId: 'p1' });

    fireEvent.click(screen.getByTestId('mat-convert-plants'));
    expect(screen.getByText(/Are you sure you want to spend 8 Plants/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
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

    // Tapping white Generation cube opens confirmation and dispatches PASS_GENERATION
    fireEvent.click(screen.getByRole('button', { name: 'Pass Generation' }));
    expect(screen.getByTestId('gen-pass-confirm-modal')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'PASS_GENERATION', playerId: 'p1' });

    // Pure transparent Standard Projects hitbox (no yellow outline or graying box)
    const powerPlantBtn = screen.getByRole('button', { name: 'Standard Project: Power Plant' });
    const spRect = powerPlantBtn.querySelector('rect');
    expect(spRect?.getAttribute('fill')).toBe('transparent');
    expect(spRect?.getAttribute('stroke')).toBe('transparent');

    fireEvent.click(powerPlantBtn);
    expect(onCommand).toHaveBeenCalledWith({
      type: 'STANDARD_PROJECT',
      playerId: 'p1',
      projectId: 'power_plant',
      payment: { megacredits: 11, steel: 0, titanium: 0, heat: 0, microbes: 0 },
    });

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
    expect(zoomedViewBox[2]).toBeLessThan(1773);
  });

  it('stacks Preludes above Corporation and Project cards vertically with low-res scans and unobstructed tags in PlayedCardsArea', () => {
    const state = createGame({
      seed: 'played-action-test',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'helion';
    state.players[0].tableau = [
      'allied_bank',
      'dome_farming',
      'birds',
      'ants',
      'colonizer_training_camp',
    ];
    state.globals.oxygen = 13;

    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    const { container } = render(
      <PlayedCardsArea
        view={view}
        inspectedPlayerId="p1"
        canAct
        onInspectCard={() => {}}
        onCommand={onCommand}
      />,
    );

    // Stacked cards render real low-res thumbnails (w=160 portrait / w=200 landscape), never full scans
    const imgs = Array.from(container.querySelectorAll('img')) as HTMLImageElement[];
    expect(imgs).toHaveLength(6);
    expect(
      imgs.every(
        (img) =>
          (img.src.includes('&w=160&') || img.src.includes('&w=200&')) &&
          !img.src.includes('&w=1000&') &&
          !img.src.includes('&w=1200&'),
      ),
    ).toBe(true);

    expect(screen.queryByText(/1\/Gen Actions/i)).toBeNull();
    expect(screen.queryByText(/Played \(/i)).toBeNull();
    expect(screen.queryByText(/Swipe up for Hand/i)).toBeNull();

    // Leftmost column stacks Preludes above Corporation at top: 0px, 19px, 38px
    const corpColumn = screen.getByTestId('played-corp-column');
    const corpStackCards = Array.from(
      corpColumn.querySelectorAll('[data-played-card-id]'),
    ) as HTMLElement[];
    expect(corpStackCards.map((el) => el.getAttribute('data-played-card-id'))).toEqual([
      'allied_bank',
      'dome_farming',
      'helion',
    ]);
    expect(corpStackCards.map((el) => el.style.top)).toEqual(['0px', '19px', '38px']);

    // Right columns stack projects vertically at top: 0px, 27px, ...
    const projectsCols = screen.getByTestId('played-projects-columns');
    const activeColCards = Array.from(
      projectsCols.firstElementChild!.querySelectorAll('[data-played-card-id]'),
    ) as HTMLElement[];
    expect(activeColCards.map((el) => el.getAttribute('data-played-card-id'))).toEqual([
      'birds',
      'ants',
    ]);
    expect(activeColCards.map((el) => el.style.top)).toEqual(['0px', '27px']);

    // 1/Gen Tap button stays unobstructed at left-[4px] top-[4px] and still triggers action
    const birdsBtn = screen.getByTestId('use-card-action-birds');
    expect(birdsBtn.className).toContain('left-[4px]');
    expect(birdsBtn.className).toContain('top-[4px]');
    fireEvent.click(birdsBtn);
    expect(onCommand).toHaveBeenCalledWith({
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'birds',
      payment: undefined,
    });
  });
});
