// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { createGame, PLAYER_COLORS, projectForPlayer } from '@maaars/engine';
import { App } from '../App';
import { CardLightbox } from '../components/CardLightbox';
import { CardView, buildWsrvCardUrl } from '../components/CardView';
import { MarsBoardStage } from '../components/MarsBoardStage';
import { decomposeResourceCubes, PlayerBoardMat } from '../components/PlayerBoardMat';
import { PlayedCardsArea } from '../components/PlayedCardsArea';
import { TabletopCornerMenu } from '../components/TabletopCornerMenu';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';

describe('@maaars/web tabletop UI', () => {
  beforeEach(() => {
    useTabletopUiStore.getState().resetUi();
    localStorage.clear();
  });

  it('renders small cards schematically with real cubes and zero dimming', () => {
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
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('Physics Complex')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();

    // Real crystal player cube replaces visible "Used" text pill
    const usedCube = screen.getByTestId('card-used-cube');
    expect(usedCube.textContent).toBe('Used');

    // Real opaque 10/5/1 cubes (16 = 1 gold, 1 silver, 1 copper)
    const resourceCubes = screen.getByTestId('card-resource-cubes');
    expect(resourceCubes.querySelectorAll('[data-cube-tier="gold"]')).toHaveLength(1);
    expect(resourceCubes.querySelectorAll('[data-cube-tier="silver"]')).toHaveLength(1);
    expect(resourceCubes.querySelectorAll('[data-cube-tier="copper"]')).toHaveLength(1);
  });

  it('loads full card images when inspecting (lg / showFullImage) and falls back cleanly', () => {
    const prelude = CARDS_BY_ID.allied_bank;
    const { container } = render(<CardView card={prelude} size="lg" />);

    const cardWrapper = container.firstElementChild as HTMLElement;
    expect(cardWrapper.className).toContain('w-[308px]');

    const img = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(buildWsrvCardUrl(prelude.image.fullUrl, 1400));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 960));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 1400));

    // Stage 1 failure -> Stage 2 direct Hadronikle fullUrl
    fireEvent.error(img);
    const directImg = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(directImg.getAttribute('src')).toBe(prelude.image.fullUrl);
    expect(directImg.getAttribute('srcset')).toBeNull();

    // Stage 2 failure -> Stage 3 schematic fallback
    fireEvent.error(directImg);
    expect(screen.getByText('Allied Bank')).toBeTruthy();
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
    expect(screen.getByAltText('Birds')).toBeTruthy();
    expect(screen.getByTestId('card-used-cube')).toBeTruthy();
    expect(screen.getByTestId('card-resource-cubes')).toBeTruthy();
    expect(screen.queryByText(/Data-Driven Card & Trigger Definition/i)).toBeNull();
    expect(screen.queryByText(/Bucket/i)).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('launches full-width tabletop, uses corner menu, and docks unblurred Wheel-of-Fortune Hand at bottom', () => {
    render(<App />);

    expect(screen.getByText('MAAARS')).toBeTruthy();

    // Switch to Card & Trigger Explorer tab & verify schematic cards have zero Scans button or imgs
    fireEvent.click(screen.getByText(/268-Card & Trigger Explorer/i));
    expect(screen.getByPlaceholderText(/Search 268 cards/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Scans|Schematic)$/i })).toBeNull();

    // Switch back to Local Tabletop and launch
    fireEvent.click(screen.getByText(/Local Tabletop/i));
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));

    expect(screen.getByText(/Corporation & Initial Research/i)).toBeTruthy();

    // Small setup cards render schematically without full card images
    const setupCards = document.querySelectorAll('[data-card-id]');
    expect(setupCards.length).toBeGreaterThanOrEqual(5);
    expect(Array.from(setupCards).every((cardEl) => cardEl.querySelector('img') === null)).toBe(true);

    // Keep 5 initial project cards so the Wheel-of-Fortune carousel wraps across multiple cards
    for (let i = 1; i <= 5; i++) {
      fireEvent.click(setupCards[setupCards.length - i]);
    }
    fireEvent.click(screen.getByRole('button', { name: /Confirm Setup & Launch/i }));

    // Old bottom bar & peeking strips are gone; full-width stage is active
    expect(screen.queryByTestId('tabletop-bottom-bar')).toBeNull();
    expect(screen.queryByTestId('mobile-tab-hand')).toBeNull();
    expect(screen.queryByTestId('mobile-tab-tableau')).toBeNull();
    expect(screen.queryByTestId('mobile-tab-actions')).toBeNull();
    expect(screen.queryByText(/Global Actions & Card Abilities/i)).toBeNull();
    expect(screen.queryByTestId('peeking-hand-strip')).toBeNull();
    expect(screen.queryByRole('button', { name: /Zoom in/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Zoom out/i })).toBeNull();
    expect(document.querySelector('.tabletop-column-fit')).toBeNull();

    expect(document.querySelector('header')).toBeNull();
    expect(screen.getByTestId('tabletop-stage')).toBeTruthy();
    expect(screen.getByAltText('Original Tharsis Board')).toBeTruthy();
    const playerMat = screen.getByTestId('player-board-mat');
    expect(playerMat).toBeTruthy();
    expect(PLAYER_COLORS[0]).toBe('yellow');

    // PlayedCardsArea has no "Played" header or "Swipe up for Hand" text
    const playedArea = screen.getByTestId('played-cards-area');
    expect(playedArea).toBeTruthy();
    expect(screen.queryByText(/Played \(/i)).toBeNull();
    expect(screen.queryByText(/Swipe up for Hand/i)).toBeNull();

    // Discreet corner menu opens popover with player pills, Mission Log, and Home
    const cornerBtn = screen.getByTestId('tabletop-corner-menu-btn');
    fireEvent.click(cornerBtn);
    const cornerMenu = screen.getByTestId('tabletop-corner-menu');
    expect(cornerMenu).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mission Log/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Home/i })).toBeTruthy();
    expect(cornerMenu.textContent).toContain('MarsBot 1');
    fireEvent.click(cornerBtn);
    expect(screen.queryByTestId('tabletop-corner-menu')).toBeNull();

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

    // Pure bottom wheel carousel: no filter pills, close button, card counter, imgs, or footer chrome
    const inCarousel = within(carouselOverlay);
    expect(inCarousel.queryByRole('button', { name: /^All \(/i })).toBeNull();
    expect(inCarousel.queryByRole('button', { name: 'Playable' })).toBeNull();
    expect(inCarousel.queryByRole('button', { name: 'Blue' })).toBeNull();
    expect(inCarousel.queryByTestId('hand-carousel-close')).toBeNull();
    expect(inCarousel.queryByText(/Swipe left\/right/i)).toBeNull();
    expect(inCarousel.queryByText(/Wait turn/i)).toBeNull();
    expect(inCarousel.queryByText(/Swipe down/i)).toBeNull();
    expect(carouselOverlay.querySelectorAll('img')).toHaveLength(0);

    const carouselStage = screen.getByTestId('hand-carousel-stage');
    const handCards = carouselStage.querySelectorAll('[data-carousel-card-id]');
    expect(handCards.length).toBeGreaterThanOrEqual(5);
    handCards.forEach((wrapper) => {
      const inner = wrapper.firstElementChild as HTMLElement;
      expect(inner.className).not.toContain('opacity-65');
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

  it('renders clean PlayerBoardMat with opaque resource cubes, silver-sized production cubes, and conversion modals', () => {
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
    expect(mcWell.textContent).toBe('');

    expect(screen.getByTestId('cube-well-steel')).toBeTruthy();
    expect(screen.getByTestId('cube-well-titanium')).toBeTruthy();
    expect(screen.getByTestId('cube-well-plants')).toBeTruthy();
    expect(screen.getByTestId('cube-well-energy')).toBeTruthy();
    expect(screen.getByTestId('cube-well-heat')).toBeTruthy();
    expect(screen.getByTestId('energy-to-heat-arrow')).toBeTruthy();

    expect(screen.queryByText('1 = 4 M€')).toBeNull();
    expect(screen.queryByText('1 = 2 M€')).toBeNull();

    const heatProdMarker = screen.getByTestId('prod-marker-heat');
    expect(screen.getByTestId('prod-marker-megacredits').textContent).toBe('-2');
    expect(heatProdMarker.textContent).toBe('2');
    expect(heatProdMarker.className).not.toContain('border-2');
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

  it('renders MarsBoardStage with unified 38px player cubes on tiles, TR, milestones (icon+price), awards (icon+price)', () => {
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
    const trP1Rect = screen.getByTestId('tr-cube-p1').querySelector('rect[fill^="url(#player-cube-grad"]');
    expect(trP1Rect?.getAttribute('width')).toBe('38');

    const msIconRect = screen.getByTestId('ms-icon-mayor').querySelector('rect[fill^="url(#player-cube-grad"]');
    const msPriceRect = screen.getByTestId('ms-price-mayor').querySelector('rect[fill^="url(#player-cube-grad"]');
    expect(msIconRect?.getAttribute('width')).toBe('38');
    expect(msIconRect?.getAttribute('x')).toBe(String(258 + 71.5 - 19));
    expect(msIconRect?.getAttribute('y')).toBe(String(1368 - 19));
    expect(msPriceRect?.getAttribute('width')).toBe('38');
    expect(msPriceRect?.getAttribute('x')).toBe(String(247 - 19));
    expect(msPriceRect?.getAttribute('y')).toBe(String(1308 - 19));

    const awIconRect = screen.getByTestId('aw-icon-scientist').querySelector('rect[fill^="url(#player-cube-grad"]');
    const awPriceRect = screen.getByTestId('aw-price-scientist').querySelector('rect[fill^="url(#player-cube-grad"]');
    expect(awIconRect?.getAttribute('width')).toBe('38');
    expect(awIconRect?.getAttribute('x')).toBe(String(1218 + 73 - 19));
    expect(awIconRect?.getAttribute('y')).toBe(String(1362 - 19));
    expect(awPriceRect?.getAttribute('width')).toBe('38');
    expect(awPriceRect?.getAttribute('x')).toBe(String(1086 - 19));
    expect(awPriceRect?.getAttribute('y')).toBe(String(1299 - 19));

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
    const svg = container.querySelector('svg')!;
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

  it('exposes Pass Generation, Mission Log, Home, and player switchers in TabletopCornerMenu', () => {
    const state = createGame({
      seed: 'corner-menu-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'yellow' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    render(
      <TabletopCornerMenu
        view={view}
        canAct
        localTransport={null}
        onCommand={onCommand}
        onLeaveToMenu={() => {}}
      />,
    );

    fireEvent.click(screen.getByTestId('tabletop-corner-menu-btn'));
    const menu = screen.getByTestId('tabletop-corner-menu');
    expect(menu.textContent).toContain('Alice');
    expect(menu.textContent).toContain('Bob');
    expect(screen.getByRole('button', { name: /Mission Log/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Home/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Pass Generation/i }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'PASS_GENERATION', playerId: 'p1' });
  });

  it('stacks Preludes above Corporation and Project cards vertically with unobstructed tags and no imgs in PlayedCardsArea', () => {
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

    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(screen.queryByText(/1\/Gen Actions/i)).toBeNull();
    expect(screen.queryByText(/Played \(/i)).toBeNull();
    expect(screen.queryByText(/Swipe up for Hand/i)).toBeNull();

    // Leftmost column stacks Preludes above Corporation at top: 0px, 24px, 48px
    const corpColumn = screen.getByTestId('played-corp-column');
    const corpStackCards = Array.from(
      corpColumn.querySelectorAll('[data-played-card-id]'),
    ) as HTMLElement[];
    expect(corpStackCards.map((el) => el.getAttribute('data-played-card-id'))).toEqual([
      'allied_bank',
      'dome_farming',
      'helion',
    ]);
    expect(corpStackCards.map((el) => el.style.top)).toEqual(['0px', '24px', '48px']);

    // Right columns stack projects vertically at top: 0px, 40px, ...
    const projectsCols = screen.getByTestId('played-projects-columns');
    const activeColCards = Array.from(
      projectsCols.firstElementChild!.querySelectorAll('[data-played-card-id]'),
    ) as HTMLElement[];
    expect(activeColCards.map((el) => el.getAttribute('data-played-card-id'))).toEqual([
      'birds',
      'ants',
    ]);
    expect(activeColCards.map((el) => el.style.top)).toEqual(['0px', '40px']);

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
