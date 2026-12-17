import { describe, expect, it } from 'vitest';
import {
  computeFinalScores,
  countAllCities,
  countMarsCities,
  countPlayerTags,
  createGame,
  getValidSpaces,
  step,
  zeroPayment,
  type GameState,
} from '../index';

function makeActionState(playerCount = 2): GameState {
  const names = Array.from({ length: playerCount }, (_, i) => ({
    name: `Player ${i + 1}`,
  }));
  const state = createGame({ seed: 'rules-fix-seed', players: names });
  state.phase = 'ACTION_PHASE';
  state.activePlayerIndex = 0;
  for (const p of state.players) {
    p.stock.megacredits = 100;
  }
  return state;
}

describe('board placement restrictions & capital rules', () => {
  it('enforces isolated placement away from cities, capitals, greeneries, oceans, and special tiles', () => {
    const state = makeActionState(2);
    // Space 16 is surrounded by 09/10/15/17/23/24; 32 is adjacent to 24/25/31/33/39/40; 49 is adjacent to 42/43/48/50/55/56
    const s16 = state.spaces.find((s) => s.id === '16')!;
    const s32 = state.spaces.find((s) => s.id === '32')!;
    const s49 = state.spaces.find((s) => s.id === '49')!;
    const s12 = state.spaces.find((s) => s.id === '12')!;

    s16.tile = { kind: 'greenery', ownerId: state.players[0].id };
    s32.tile = { kind: 'ocean', ownerId: 'neutral' };
    s49.tile = { kind: 'capital', ownerId: state.players[1].id };
    s12.tile = { kind: 'nuclear_zone', ownerId: state.players[0].id };

    const validCityIso = new Set(getValidSpaces(state, state.players[0].id, 'city', 'isolated').map((s) => s.id));
    // Adjacent to greenery 16 -> blocked
    expect(validCityIso.has('15')).toBe(false);
    expect(validCityIso.has('23')).toBe(false);
    // Adjacent to ocean 32 -> blocked
    expect(validCityIso.has('31')).toBe(false);
    expect(validCityIso.has('40')).toBe(false);
    // Adjacent to capital 49 -> blocked
    expect(validCityIso.has('42')).toBe(false);
    expect(validCityIso.has('50')).toBe(false);
    // Adjacent to special tile nuclear_zone 12 -> blocked
    expect(validCityIso.has('11')).toBe(false);
    expect(validCityIso.has('19')).toBe(false);
    // Far empty land (59) remains allowed
    expect(validCityIso.has('59')).toBe(true);

    const validPreserve = new Set(
      getValidSpaces(state, state.players[0].id, 'natural_preserve', 'isolated').map((s) => s.id),
    );
    expect(validPreserve.has('15')).toBe(false);
    expect(validPreserve.has('50')).toBe(false);
    expect(validPreserve.has('59')).toBe(true);
  });

  it('keeps Lava Tube Settlement strictly on volcanic spaces on Tharsis even when all 4 are occupied', () => {
    const state = makeActionState(2);
    // Put a city adjacent to volcanic 14 (space 15) — volcanic_or_any_city ignores city adjacency
    state.spaces.find((s) => s.id === '15')!.tile = { kind: 'city', ownerId: state.players[1].id };

    let valid = getValidSpaces(state, state.players[0].id, 'city', 'volcanic_or_any_city').map((s) => s.id);
    expect(valid.sort()).toEqual(['09', '14', '21', '29']);

    // Occupy all 4 volcanic spaces
    for (const id of ['09', '14', '21', '29']) {
      state.spaces.find((s) => s.id === id)!.tile = { kind: 'special', ownerId: state.players[1].id };
    }
    valid = getValidSpaces(state, state.players[0].id, 'city', 'volcanic_or_any_city').map((s) => s.id);
    expect(valid).toEqual([]);
  });

  it('allows playing Artificial Lake when all 9 oceans are already placed', () => {
    const state = makeActionState(2);
    state.globals.temperature = -6;
    state.globals.oceansPlaced = 9;
    // Mark 9 ocean spaces as filled
    let placed = 0;
    for (const sp of state.spaces) {
      if (sp.spaceType === 'ocean' && placed < 9) {
        sp.tile = { kind: 'ocean', ownerId: 'neutral' };
        placed++;
      }
    }

    const p0 = state.players[0];
    p0.hand = ['artificial_lake'];
    const { state: next } = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'artificial_lake',
      payment: zeroPayment(15),
    });

    expect(next.pendingPrompt).toBeNull();
    expect(next.players[0].tableau).toContain('artificial_lake');
    expect(next.globals.oceansPlaced).toBe(9);
  });

  it('treats Capital as a city for city triggers, counts, greenery VP, and adjacent ocean VP', () => {
    const state = makeActionState(2);
    let placed = 0;
    for (const sp of state.spaces) {
      if (sp.spaceType === 'ocean' && placed < 4) {
        sp.tile = { kind: 'ocean', ownerId: 'neutral' };
        placed++;
      }
    }
    state.globals.oceansPlaced = 4;

    const p0 = state.players[0];
    p0.corporationId = 'tharsis_republic';
    p0.production.energy = 2;
    p0.hand = ['capital'];

    // Space 12 (neighbors 05,06(ocean),11,13(ocean),19,20) - place oceans on 06 & 13 and greenery on 11!
    state.spaces.find((s) => s.id === '06')!.tile = { kind: 'ocean', ownerId: 'neutral' };
    state.spaces.find((s) => s.id === '13')!.tile = { kind: 'ocean', ownerId: 'neutral' };
    state.spaces.find((s) => s.id === '11')!.tile = {
      kind: 'greenery',
      ownerId: state.players[1].id,
    };

    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'capital',
      payment: zeroPayment(26),
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectSpace');

    res = step(res.state, {
      type: 'RESPOND_PROMPT',
      playerId: p0.id,
      promptId: res.state.pendingPrompt!.id,
      spaceId: '12',
    });

    const s2 = res.state;
    expect(s2.spaces.find((s) => s.id === '12')!.tile?.kind).toBe('capital');
    // Space 12 is adjacent to 3 placed oceans (06, 07, 13 -> +6 MC adjacency bonus) + Tharsis (+3 MC)
    expect(s2.players[0].production.megacredits).toBe(6); // 5 from Capital + 1 from Tharsis
    expect(s2.players[0].stock.megacredits).toBe(100 - 26 + 3 + 6);
    expect(countMarsCities(s2)).toBe(1);
    expect(countAllCities(s2)).toBe(1);

    expect(s2.players[0].tableau).toContain('capital');
    const scores = computeFinalScores(s2);
    const aliceScore = scores.find((x) => x.playerId === p0.id)!;
    const bobScore = scores.find((x) => x.playerId === state.players[1].id)!;
    // Capital scores 1 VP per adjacent ocean (3 adjacent oceans: 06, 07, 13)
    expect(aliceScore.cards).toBe(3);
    // Alice's Capital at 12 scores 1 city VP from Bob's greenery at 11
    expect(aliceScore.cities).toBe(1);
    // Bob's greenery at 11 scores 1 greenery VP
    expect(bobScore.greeneries).toBe(1);
  });
});

describe('face-down played events & Media Archives', () => {
  it('ignores non-event tags on face-down events while Media Archives counts all played events', () => {
    const state = makeActionState(2);
    const [p0, p1] = state.players;
    p0.playedEvents = ['imported_hydrogen', 'bribed_committee']; // earth+space, earth
    p1.playedEvents = ['asteroid']; // space

    expect(countPlayerTags(state, p0.id, 'earth')).toBe(0);
    expect(countPlayerTags(state, p0.id, 'space')).toBe(0);
    expect(countPlayerTags(state, p0.id, 'event')).toBe(2);
    expect(countPlayerTags(state, p1.id, 'event')).toBe(1);

    // Playing Cartel (1 MC prod per Earth tag) gains only 1 MC prod for Cartel's own Earth tag
    p0.hand = ['cartel'];
    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'cartel',
      payment: zeroPayment(8),
    });
    expect(res.state.players[0].production.megacredits).toBe(1);

    // Playing Media Archives gives 1 MC per played event across all players (3)
    res.state.players[0].hand = ['media_archives'];
    res = step(res.state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'media_archives',
      payment: zeroPayment(8),
    });
    expect(res.state.players[0].stock.megacredits).toBe(100 - 8 - 8 + 3);
  });
});

describe('single-option prompts never silently auto-resolve', () => {
  it('always prompts for chooseOne, single chooseOwnCard target, single opponent stock removal, and pre-chosen action options', () => {
    const state = makeActionState(2);
    const [p0, p1] = state.players;

    // 1. chooseOne with only 1 legal option (Extreme-Cold Fungus with no microbe target)
    p0.tableau.push('extreme_cold_fungus');
    let res = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'extreme_cold_fungus',
    });
    expect(res.state.pendingPrompt?.kind).toBe('chooseOption');
    if (res.state.pendingPrompt?.kind === 'chooseOption') {
      expect(res.state.pendingPrompt.options).toHaveLength(1);
      expect(res.state.pendingPrompt.options[0].sourceOptionIndex).toBe(0);
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        optionIndex: 0,
      });
    }
    expect(res.state.players[0].stock.plants).toBe(1);

    // 2. addCardResource chooseOwnCard with 1 matching tableau card still prompts
    res.state.players[0].tableau.push('ants');
    res.state.players[0].usedActionCardIds = [];
    res = step(res.state, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'extreme_cold_fungus',
      optionIndex: 1,
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectCard');
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      expect(res.state.pendingPrompt.candidateCardIds).toEqual(['ants']);
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: ['ants'],
      });
    }
    expect(res.state.players[0].cardResources.ants).toBe(2);

    // 3. targetOpponentStock with 1 opponent still prompts selectOpponent (optional)
    res.state.activePlayerIndex = 0;
    res.state.actionsTakenThisTurn = 0;
    res.state.players[1].stock.plants = 3;
    res.state.players[0].hand = ['asteroid'];
    res = step(res.state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'asteroid',
      payment: zeroPayment(14),
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectOpponent');
    if (res.state.pendingPrompt?.kind === 'selectOpponent') {
      expect(res.state.pendingPrompt.candidates).toHaveLength(1);
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        targetPlayerId: p1.id,
      });
    }
    expect(res.state.players[1].stock.plants).toBe(0);

    // 4. Electro Catapult pre-chosen optionIndex executes directly without an intermediate chooseOption prompt
    res.state.players[0].tableau.push('electro_catapult');
    res.state.players[0].stock.steel = 1;
    res = step(res.state, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'electro_catapult',
      optionIndex: 1,
    });
    expect(res.state.pendingPrompt).toBeNull();
    expect(res.state.players[0].stock.steel).toBe(0);
    expect(res.state.players[0].stock.megacredits).toBe(100 - 14 + 7);
  });
});
