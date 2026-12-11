// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CARDS_BY_ID } from '@maaars/cards';
import { createGame, PLAYER_COLORS, projectForPlayer } from '@maaars/engine';
import { App } from '../App';
import { CardView, buildWsrvCardUrl } from '../components/CardView';
import { decomposeResourceCubes, PlayerBoardMat } from '../components/PlayerBoardMat';
import { MarsBoardStage } from '../components/MarsBoardStage';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';

describe('@maaars/web tabletop UI', () => {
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

  it('launches local game from LauncherScreen, completes setup, and navigates mobile tabs', () => {
    localStorage.clear();
    render(<App />);

    expect(screen.getByText('MAAARS')).toBeTruthy();

    // Switch to Card & Trigger Explorer tab
    fireEvent.click(screen.getByText(/268-Card & Trigger Explorer/i));
    expect(screen.getByPlaceholderText(/Search 268 cards/i)).toBeTruthy();

    // Switch back to Local Tabletop and launch
    fireEvent.click(screen.getByText(/Local Tabletop/i));
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));

    expect(screen.getByText(/Corporation & Initial Research/i)).toBeTruthy();

    // Keep at least one initial project card if not Beginner Corp, then confirm setup
    const setupImgs = screen.getAllByRole('img');
    if (setupImgs.length > 0) {
      fireEvent.click(setupImgs[setupImgs.length - 1]);
    }
    fireEvent.click(screen.getByRole('button', { name: /Confirm Setup & Launch/i }));

    expect(screen.getByTestId('mobile-tab-board')).toBeTruthy();
    const handTab = screen.getByTestId('mobile-tab-hand');
    const tableauTab = screen.getByTestId('mobile-tab-tableau');
    const actionsTab = screen.getByTestId('mobile-tab-actions');
    expect(handTab).toBeTruthy();
    expect(tableauTab).toBeTruthy();
    expect(actionsTab).toBeTruthy();

    // Nothing above the map (<header> removed), and both Tharsis Board + Player Mat stay visible together
    expect(document.querySelector('header')).toBeNull();
    expect(screen.getByAltText('Original Tharsis Board')).toBeTruthy();
    expect(screen.getByTestId('player-board-mat')).toBeTruthy();
    expect(PLAYER_COLORS[0]).toBe('yellow');

    // Open Hand drawer and verify hand filter controls appear
    fireEvent.click(handTab);
    expect(screen.getByRole('button', { name: 'Playable' })).toBeTruthy();

    // Open Actions drawer and verify global controls / standard projects render
    fireEvent.click(actionsTab);
    expect(screen.getAllByText(/Standard Projects/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders physical dual-layer PlayerBoardMat with 10/5/1 cubes, tracks, and conversions', () => {
    expect(decomposeResourceCubes(26)).toEqual({ gold: 2, silver: 1, copper: 1 });
    expect(decomposeResourceCubes(0)).toEqual({ gold: 0, silver: 0, copper: 0 });

    const state = createGame({
      seed: 'mat-test',
      players: [{ id: 'p1', name: 'Alice', color: 'blue' }],
    });
    state.phase = 'ACTION_PHASE';
    state.players[0].corporationId = 'phobolog';
    state.players[0].stock = {
      megacredits: 26,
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
    expect(mcWell.querySelectorAll('[data-cube-tier="gold"]')).toHaveLength(2);
    expect(mcWell.querySelectorAll('[data-cube-tier="silver"]')).toHaveLength(1);
    expect(mcWell.querySelectorAll('[data-cube-tier="copper"]')).toHaveLength(1);

    expect(screen.getByTestId('cube-well-steel')).toBeTruthy();
    expect(screen.getByTestId('cube-well-titanium')).toBeTruthy();
    expect(screen.getByTestId('cube-well-plants')).toBeTruthy();
    expect(screen.getByTestId('cube-well-energy')).toBeTruthy();
    expect(screen.getByTestId('cube-well-heat')).toBeTruthy();
    expect(screen.getByTestId('energy-to-heat-arrow')).toBeTruthy();

    // PhoboLog raises titanium value to 4 M€
    expect(screen.getByText('1 = 4 M€')).toBeTruthy();

    // Production markers reflect negative M€ (-2) and overflow tier (+10 & 2 for 12 heat)
    expect(screen.getByTestId('prod-marker-megacredits').textContent).toBe('-2');
    expect(screen.getByTestId('prod-marker-heat').textContent).toBe('2');
    expect(screen.getByTestId('prod-track-heat').textContent).toContain('+10');

    // Interactive Heat & Plant conversions
    fireEvent.click(screen.getByRole('button', { name: /8 🔥 → \+2°C/i }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_HEAT', playerId: 'p1' });

    fireEvent.click(screen.getByRole('button', { name: /8 🌿 → 🌳/i }));
    expect(onCommand).toHaveBeenCalledWith({ type: 'CONVERT_PLANTS', playerId: 'p1' });
  });

  it('renders original Tharsis board, all 61 hexes, and interactive Standard Projects', () => {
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
    expect(o2Cube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.48)"]')).toBeTruthy();
    expect(tempCube.querySelector('rect[width="44"][fill="rgba(255, 255, 255, 0.48)"]')).toBeTruthy();
    expect(oceanCube.querySelector('rect[width="46"][fill="rgba(255, 255, 255, 0.48)"]')).toBeTruthy();
    expect(screen.getByTestId('board-gen-marker')).toBeTruthy();

    expect(screen.getByRole('button', { name: 'Milestone: Terraformer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Award: Landlord' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Standard Project: Power Plant' }));
    expect(onCommand).toHaveBeenCalledWith({
      type: 'STANDARD_PROJECT',
      playerId: 'p1',
      projectId: 'power_plant',
      payment: { megacredits: 11, steel: 0, titanium: 0, heat: 0, microbes: 0 },
    });
  });
});
