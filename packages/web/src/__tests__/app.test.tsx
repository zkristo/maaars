// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { createGame, PLAYER_COLORS, projectForPlayer } from '@maaars/engine';
import { App } from '../App';
import { CardView, buildWsrvCardUrl } from '../components/CardView';
import { decomposeResourceCubes, PlayerBoardMat } from '../components/PlayerBoardMat';
import { MarsBoardStage } from '../components/MarsBoardStage';
import { MobileCardPane } from '../components/MobileCardPane';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';

describe('@maaars/web tabletop UI', () => {
  beforeEach(() => {
    useTabletopUiStore.getState().resetUi();
    localStorage.clear();
  });
  it('renders CardView schematic frame with live discount, token, and action cube overlays', () => {
    const card = CARDS_BY_ID.physics_complex;
    render(
      <CardView
        card={card}
        preferSchematic
        effectiveCost={10}
        resourceCount={3}
        actionUsed
        playerColor="blue"
      />,
    );

    expect(screen.getByText('Physics Complex')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('×3')).toBeTruthy();
    expect(screen.getByText('Used')).toBeTruthy();
  });

  it('renders Prelude cards in landscape with WebP wsrv srcSet and falls back cleanly', () => {
    const prelude = CARDS_BY_ID.allied_bank;
    const { container } = render(<CardView card={prelude} size="sm" />);

    const cardWrapper = container.firstElementChild as HTMLElement;
    expect(cardWrapper.className).toContain('w-[182px]');
    expect(cardWrapper.className).toContain('h-[130px]');

    const img = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(buildWsrvCardUrl(prelude.image.fullUrl, 600));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 380));
    expect(img.getAttribute('srcset')).toContain(buildWsrvCardUrl(prelude.image.fullUrl, 600));

    // Stage 1 failure -> Stage 2 direct Hadronikle fullUrl
    fireEvent.error(img);
    const directImg = screen.getByAltText('Allied Bank') as HTMLImageElement;
    expect(directImg.getAttribute('src')).toBe(prelude.image.fullUrl);
    expect(directImg.getAttribute('srcset')).toBeNull();

    // Stage 2 failure -> Stage 3 schematic fallback
    fireEvent.error(directImg);
    expect(screen.getByText('Allied Bank')).toBeTruthy();
  });

  it('launches local game, peeks hand below Player Mat, and supports swipe-up Hand sheet without Scans/Zoom/Global Actions buttons', () => {
    localStorage.clear();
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

    const setupImgs = screen.getAllByRole('img');
    if (setupImgs.length > 0) {
      fireEvent.click(setupImgs[setupImgs.length - 1]);
    }
    fireEvent.click(screen.getByRole('button', { name: /Confirm Setup & Launch/i }));

    const handTab = screen.getByTestId('mobile-tab-hand');
    const tableauTab = screen.getByTestId('mobile-tab-tableau');
    expect(handTab).toBeTruthy();
    expect(tableauTab).toBeTruthy();
    expect(screen.queryByTestId('mobile-tab-actions')).toBeNull();
    expect(screen.queryByText(/Global Actions & Card Abilities/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Zoom in/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Zoom out/i })).toBeNull();

    // Nothing above the map (<header> removed), and Tharsis Board + Player Mat + peeking hand dock stay visible
    expect(document.querySelector('header')).toBeNull();
    expect(screen.getByAltText('Original Tharsis Board')).toBeTruthy();
    expect(screen.getByTestId('player-board-mat')).toBeTruthy();
    const peekStrip = screen.getByTestId('peeking-hand-strip');
    expect(peekStrip).toBeTruthy();
    expect(PLAYER_COLORS[0]).toBe('yellow');

    // Downward pull on collapsed dock calls preventDefault() so mobile browser never reloads
    fireEvent.touchStart(peekStrip, {
      touches: [{ clientX: 180, clientY: 700 }],
    });
    const pullDownNotPrevented = fireEvent.touchMove(peekStrip, {
      touches: [{ clientX: 180, clientY: 740 }],
    });
    expect(pullDownNotPrevented).toBe(false);
    fireEvent.touchEnd(peekStrip, {
      changedTouches: [{ clientX: 180, clientY: 740 }],
    });

    // Swipe up on peeking dock opens Hand sheet
    fireEvent.touchStart(peekStrip, {
      touches: [{ clientX: 180, clientY: 700 }],
    });
    fireEvent.touchMove(peekStrip, {
      touches: [{ clientX: 180, clientY: 620 }],
    });
    fireEvent.touchEnd(peekStrip, {
      changedTouches: [{ clientX: 180, clientY: 620 }],
    });

    expect(screen.getByRole('button', { name: 'Playable' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Scans|Schematic)$/i })).toBeNull();

    // Swipe down on the expanded sheet handle calls preventDefault() and collapses back to peeking state
    const dock = screen.getByTestId('bottom-card-dock');
    const sheetHandle = dock.firstElementChild as HTMLElement;
    fireEvent.touchStart(sheetHandle, {
      touches: [{ clientX: 180, clientY: 220 }],
    });
    const sheetSwipeNotPrevented = fireEvent.touchMove(sheetHandle, {
      touches: [{ clientX: 180, clientY: 310 }],
    });
    expect(sheetSwipeNotPrevented).toBe(false);
    fireEvent.touchEnd(sheetHandle, {
      changedTouches: [{ clientX: 180, clientY: 310 }],
    });
    expect(screen.getByTestId('peeking-hand-strip')).toBeTruthy();
  });

  it('renders clean PlayerBoardMat with crystal cubes, no black stock badges, and "Are you sure?" conversion confirmations', () => {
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
    expect(mcWell.querySelectorAll('[data-cube-tier="gold"]')).toHaveLength(12);
    expect(mcWell.textContent).toBe('');

    expect(screen.getByTestId('cube-well-steel')).toBeTruthy();
    expect(screen.getByTestId('cube-well-titanium')).toBeTruthy();
    expect(screen.getByTestId('cube-well-plants')).toBeTruthy();
    expect(screen.getByTestId('cube-well-energy')).toBeTruthy();
    expect(screen.getByTestId('cube-well-heat')).toBeTruthy();
    expect(screen.getByTestId('energy-to-heat-arrow')).toBeTruthy();

    // No steel/titanium rate overlay badges
    expect(screen.queryByText('1 = 4 M€')).toBeNull();
    expect(screen.queryByText('1 = 2 M€')).toBeNull();

    // Production markers reflect negative M€ (-2) and overflow tier (+10 & 2 for 12 heat) via sr-only
    const heatProdMarker = screen.getByTestId('prod-marker-heat');
    expect(screen.getByTestId('prod-marker-megacredits').textContent).toBe('-2');
    expect(heatProdMarker.textContent).toBe('2');
    expect(heatProdMarker.className).not.toContain('border-2');
    expect(screen.getByTestId('prod-track-heat').textContent).toContain('+10');

    // Full-compartment tap on Heat well opens "Are you sure?" modal first
    fireEvent.click(screen.getByTestId('mat-convert-heat'));
    expect(screen.getByTestId('conversion-confirm-modal')).toBeTruthy();
    expect(screen.getByText(/Are you sure you want to spend 8 Heat/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCommand).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mat-convert-heat'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_HEAT', playerId: 'p1' });

    // Full-compartment tap on Plants well opens confirmation and dispatches CONVERT_PLANTS
    fireEvent.click(screen.getByTestId('mat-convert-plants'));
    expect(screen.getByText(/Are you sure you want to spend 8 Plants/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_PLANTS', playerId: 'p1' });
  });

  it('renders MarsBoardStage with curved O2 cube, transparent Standard Projects, and pinch-zoom', () => {
    const state = createGame({
      seed: 'board-test',
      players: [
        { id: 'p1', name: 'Alice', color: 'blue' },
        { id: 'p2', name: 'Bob', color: 'red' },
      ],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].stock.megacredits = 20;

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
    const oceanCube = screen.getByTestId('board-ocean-marker');
    expect(o2Cube.getAttribute('transform')).toContain('rotate(');
    expect(o2Cube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(tempCube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(oceanCube.querySelector('rect[width="46"][fill="rgba(255, 255, 255, 0.72)"]')).toBeTruthy();
    expect(screen.getByTestId('board-gen-marker')).toBeTruthy();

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

  it('activates 1/Gen Blue card actions directly from Played cards view', () => {
    const state = createGame({
      seed: 'played-action-test',
      players: [{ id: 'p1', name: 'Alice', color: 'yellow' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'helion';
    state.players[0].tableau = ['birds'];
    state.globals.oxygen = 13;

    const view = projectForPlayer(state, 'p1');
    const onCommand = vi.fn();

    render(
      <MobileCardPane
        mode="tableau"
        view={view}
        inspectedPlayerId="p1"
        selectedHandCardId={null}
        canAct
        hidePlayerBoard
        onSelectHandCard={() => {}}
        onInspectCard={() => {}}
        onCommand={onCommand}
      />,
    );

    expect(screen.queryByText(/1\/Gen Actions/i)).toBeNull();
    fireEvent.click(screen.getByTestId('use-card-action-birds'));
    expect(onCommand).toHaveBeenCalledWith({
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'birds',
      payment: undefined,
    });
  });
});
