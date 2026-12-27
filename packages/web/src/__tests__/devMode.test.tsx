// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createGame, GameState } from '@maaars/engine';
import { App } from '../App';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { findPlayer, putTile, setOceans, toggleCard } from '../utils/devEdits';
import {
  buildDevTable,
  DEV_MOMENTS,
  DEV_TEST_TABLES,
  parseDevParam,
} from '../utils/devTables';

const SAVE_KEY = 'maaars:local-save-v1';

const tap = (testId: string) => fireEvent.click(screen.getByTestId(testId));

const tapSpot = (spot: string) =>
  fireEvent.click(document.querySelector(`[data-dev-spot="${spot}"]`)!);

const pressBack = () =>
  act(() => {
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

const readDial = (label: string) => screen.getByLabelText(label).textContent;

const isTileAt = (kind: string, spaceId: string) =>
  document.querySelector(`[data-hex-id="${spaceId}"] [data-tile-visual="${kind}"]`) !== null;

const oceanCount = (state: GameState) =>
  state.spaces.filter((s) => s.tile?.kind === 'ocean').length;

/** Opens a dev table the way a link does, and dev mode on top of it. */
const openDevMode = (table: string) => {
  window.history.replaceState(null, '', `/?dev=${table}`);
  render(<App />);
  tap('dev-mode-btn');
};

describe('dev mode', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    useTabletopUiStore.getState().resetUi();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('is on the dev site and stays off the live site', () => {
    vi.stubEnv('DEV', false);

    window.history.replaceState(null, '', '/maaars/?dev=showcase');
    const live = render(<App />);
    expect(screen.queryByTestId('launch-dev-mode-btn')).toBeNull();
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));
    fireEvent.keyDown(window, { key: 'D', shiftKey: true });
    expect(screen.queryByTestId('dev-mode-btn')).toBeNull();
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    live.unmount();

    window.history.replaceState(null, '', '/maaars/dev/');
    const dev = render(<App />);
    expect(screen.getByTestId('launch-dev-mode-btn')).toBeTruthy();
    dev.unmount();

    window.history.replaceState(null, '', '/maaars/dev/?dev=showcase');
    render(<App />);
    expect(screen.getByTestId('tabletop-stage')).toBeTruthy();
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    fireEvent.keyDown(window, { key: 'D', shiftKey: true });
    expect(screen.getByTestId('dev-dock')).toBeTruthy();
  });

  it('opens from the start screen on a game in progress and never touches the saved game', () => {
    const save = JSON.stringify(
      createGame({ seed: 'my-own-game', players: [{ id: 'p1', name: 'Alice' }] }),
    );
    localStorage.setItem(SAVE_KEY, save);

    render(<App />);
    tap('launch-dev-mode-btn');
    expect(screen.getByTestId('dev-dock')).toBeTruthy();
    expect(screen.getByTestId('dev-mode-btn').textContent).toBe('Done');

    tapSpot('heat');
    tap('dev-fill-mat-btn');
    tap('dev-mode-btn');
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    expect(screen.getByTestId('turn-action-btn')).toBeTruthy();
    expect(localStorage.getItem(SAVE_KEY)).toBe(save);
  });

  it('leaves a real game saved as it was when it is opened from there to jump away', () => {
    render(<App />);
    fireEvent.click(screen.getByText(/Launch Terraforming Mission/i));
    const save = localStorage.getItem(SAVE_KEY);
    expect(save).toBeTruthy();

    fireEvent.keyDown(window, { key: 'D', shiftKey: true });
    tap('dev-open-final');
    expect(screen.getByTestId('final-totals')).toBeTruthy();
    expect(localStorage.getItem(SAVE_KEY)).toBe(save);
  });

  it('jumps between points of the game, puts offered cards away while open, and undoes a jump', () => {
    openDevMode('mid');

    tap('dev-open-draft');
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    expect(screen.getByTestId('offer-hide-btn')).toBeTruthy();

    // The offer makes way for the table and is back as soon as dev mode closes
    tap('dev-mode-btn');
    expect(screen.queryByTestId('offer-hide-btn')).toBeNull();
    tap('dev-mode-btn');
    expect(screen.getByTestId('offer-hide-btn')).toBeTruthy();

    tap('dev-mode-btn');
    tap('dev-open-final');
    expect(screen.getByTestId('final-totals')).toBeTruthy();
    tap('undo-action-btn');
    expect(screen.queryByTestId('final-totals')).toBeNull();
    expect(screen.getByTestId('offer-hide-btn')).toBeTruthy();
  });

  it('changes the cubes and tracks that are tapped, for the player whose mat is showing', () => {
    openDevMode('showcase');

    // Taps in a row on one button are a single step back
    tapSpot('heat');
    expect(readDial('On the mat')).toBe('10');
    for (let i = 0; i < 3; i++) tap('dev-stock-heat-more');
    tap('dev-stock-heat-jump');
    expect(readDial('On the mat')).toBe('23');
    tap('undo-action-btn');
    expect(readDial('On the mat')).toBe('10');

    tap('dev-player-p2');
    expect(readDial('On the mat')).toBe('0');
    expect((screen.getByTestId('dev-stock-heat-less') as HTMLButtonElement).disabled).toBe(true);
    tap('dev-fill-mat-btn');
    expect(readDial('On the mat')).toBe('20');

    tapSpot('mars');
    expect(readDial('Temperature')).toBe('-6°C');
    tap('dev-temperature-more');
    expect(readDial('Temperature')).toBe('-4°C');
    tap('dev-oxygen-jump');
    expect(readDial('Oxygen')).toBe('14%');

    tapSpot('rating');
    tap('dev-generation-more');
    expect(readDial('Generation')).toBe('6');

    tapSpot('milestone-gardener');
    tap('dev-holder-p2');
    expect(screen.getByTestId('dev-holder-p2').getAttribute('aria-pressed')).toBe('true');
    tap('dev-holder-nobody');
    expect(screen.getByTestId('dev-holder-p2').getAttribute('aria-pressed')).toBe('false');

    // Take over the seat whose mat is showing
    expect(screen.getByTestId('dev-play-as-btn').textContent).toBe('Play as Red');
    tap('dev-play-as-btn');
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    expect(screen.getByTestId('turn-action-btn')).toBeTruthy();
  });

  it('places tiles from either end: a space first or a tile first', () => {
    openDevMode('showcase');

    tapSpot('space-59');
    tap('dev-tile-lava_flows');
    expect(isTileAt('lava_flows', '59')).toBe(true);

    // The tile stays in hand for the next spaces, and a second tap takes it off again
    tapSpot('space-60');
    expect(isTileAt('lava_flows', '60')).toBe(true);
    tapSpot('space-60');
    expect(isTileAt('lava_flows', '60')).toBe(false);

    tap('dev-tile-none');
    tapSpot('space-59');
    expect(isTileAt('lava_flows', '59')).toBe(false);

    tap('dev-clear-board-btn');
    expect(document.querySelector('[data-hex-id] [data-tile-visual]')).toBeNull();
    tap('undo-action-btn');
    expect(document.querySelector('[data-hex-id] [data-tile-visual]')).toBeTruthy();
  });

  it('moves any card into a hand or onto the table, with cubes on it', () => {
    openDevMode('showcase');

    tap('dev-cards-btn');
    fireEvent.change(screen.getByTestId('dev-card-search'), { target: { value: 'noctis city' } });
    const picker = screen.getByTestId('dev-card-picker');
    expect(picker.querySelectorAll('[data-picker-card-id]')).toHaveLength(1);
    fireEvent.click(within(picker).getByAltText('Noctis City'));
    expect(
      picker.querySelector('[data-picker-card-id="noctis_city"]')!.getAttribute('data-picked'),
    ).toBe('true');

    pressBack();
    tapSpot('played-cards');
    expect(screen.getByLabelText('Take a cube off Birds').nextElementSibling!.textContent).toBe('1');
    fireEvent.click(screen.getByLabelText('Put a cube on Birds'));
    expect(screen.getByLabelText('Take a cube off Birds').nextElementSibling!.textContent).toBe('2');

    // The action cards lie apart from the other cards and lead to the blue ones
    pressBack();
    tapSpot('action-cards');
    expect(within(screen.getByTestId('dev-card-picker')).getByAltText('Birds')).toBeTruthy();
    expect(
      within(screen.getByTestId('dev-card-picker')).queryByAltText('Deep Well Heating'),
    ).toBeNull();

    tap('dev-mode-btn');
    fireEvent.keyDown(window, { key: 'h' });
    expect(
      within(screen.getByTestId('hand-carousel-overlay')).getByAltText('Noctis City'),
    ).toBeTruthy();
  });

  it('goes back one screen at a time and only then offers to leave', () => {
    openDevMode('showcase');
    tapSpot('corporation');
    expect(screen.getByTestId('dev-card-picker')).toBeTruthy();

    pressBack();
    expect(screen.queryByTestId('dev-card-picker')).toBeNull();
    expect(screen.getByTestId('dev-cards-btn')).toBeTruthy();

    pressBack();
    expect(screen.queryByTestId('dev-dock')).toBeNull();
    expect(screen.queryByTestId('leave-game-confirm-modal')).toBeNull();

    pressBack();
    expect(screen.getByTestId('leave-game-confirm-modal')).toBeTruthy();
  });
});

describe('dev tables', () => {
  it('reads the ?dev= link', () => {
    expect(parseDevParam(null)).toBeNull();
    expect(parseDevParam('nonsense')).toBeNull();
    expect(parseDevParam('1')).toBe('mid');
    expect(parseDevParam(' Final ')).toBe('final');
    expect(parseDevParam('tiles')).toBe('tiles');
  });

  it('stops the same game at each point it can jump to', () => {
    const phases = Object.fromEntries(DEV_MOMENTS.map(({ id }) => [id, buildDevTable(id).phase]));
    expect(phases).toEqual({
      start: 'SETUP_CHOICE',
      draft: 'RESEARCH_PHASE',
      buy: 'RESEARCH_PHASE',
      mid: 'ACTION_PHASE',
      last: 'ACTION_PHASE',
      final: 'GAME_OVER',
    });
    expect(buildDevTable('draft').players[0].draftHand).toHaveLength(4);
    expect(buildDevTable('buy').players[0].researchOffer).toHaveLength(4);
    expect(buildDevTable('last').globals).toEqual({ temperature: 8, oxygen: 14, oceansPlaced: 9 });
  });

  it.each([...DEV_MOMENTS, ...DEV_TEST_TABLES])(
    'keeps one copy of every card and an honest ocean count on "$label"',
    ({ id }) => {
      const state = buildDevTable(id);
      const cardIds = [
        ...state.deck,
        ...state.players.flatMap((p) => [...p.hand, ...p.tableau, ...p.playedEvents]),
      ];
      expect(new Set(cardIds).size).toBe(cardIds.length);
      expect(oceanCount(state)).toBe(state.globals.oceansPlaced);
    },
  );
});

describe('dev edits', () => {
  it('moves the only copy of a card, and refills an offer that it came from', () => {
    const state = buildDevTable('draft');
    const [yellow, red] = state.players;
    const offered = red.draftHand[0];
    const next = state.deck[0];

    toggleCard(state, 'p1', offered, 'hand');
    expect(yellow.hand).toContain(offered);
    expect(red.draftHand).toHaveLength(4);
    expect(red.draftHand).toContain(next);
    expect(state.deck).not.toContain(next);

    toggleCard(state, 'p2', offered, 'hand');
    expect(yellow.hand).not.toContain(offered);
    expect(red.hand).toContain(offered);

    toggleCard(state, 'p2', offered, 'hand');
    expect(red.hand).not.toContain(offered);
    expect(state.discardPile).toContain(offered);
  });

  it('swaps corporations, so that nobody is left without one', () => {
    const state = buildDevTable('showcase');
    toggleCard(state, 'p1', 'tharsis_republic', 'table');
    expect(findPlayer(state, 'p1').corporationId).toBe('tharsis_republic');
    expect(findPlayer(state, 'p2').corporationId).toBe('robinson_industries');
  });

  it('keeps the ocean tiles and the ocean count together', () => {
    const state = buildDevTable('start');
    setOceans(state, 5);
    expect([oceanCount(state), state.globals.oceansPlaced]).toEqual([5, 5]);
    setOceans(state, 2);
    expect([oceanCount(state), state.globals.oceansPlaced]).toEqual([2, 2]);

    const ocean = state.spaces.find((s) => s.tile?.kind === 'ocean')!;
    putTile(state, ocean.id, 'greenery', 'p1');
    expect(ocean.tile).toEqual({ kind: 'greenery', ownerId: 'p1' });
    expect(state.globals.oceansPlaced).toBe(1);
  });
});
