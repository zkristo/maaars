import { describe, expect, it } from 'vitest';
import { getCardOrThrow } from '@maaars/cards';
import {
  canPlayPreludeCard,
  canPlayProjectCard,
  canUseCardAction,
  chooseBotCommand,
  computeFinalScores,
  countAllCities,
  countMarsCities,
  countPlayerTags,
  createGame,
  drawCards,
  getEffectiveCardCost,
  getRemovableCardResourceTargets,
  getValidSpaces,
  projectForPlayer,
  step,
  validateAndDeductPayment,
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

describe('official Terraforming Mars rules discrepancies (17 fixes)', () => {
  it('1. enforces mandatory production-attack playability, self-targeting, and Energy Tapping at 0 energy prod', () => {
    const state = makeActionState(2);
    const [p0, p1] = state.players;
    state.globals.oxygen = 13;

    // Birds cannot be played when no player has >= 2 plant production
    expect(canPlayProjectCard(state, p0.id, getCardOrThrow('birds')).ok).toBe(false);

    // Hackers / Heat Trappers / Asteroid Mining Consortium / Great Escarpment Consortium / Power Supply Consortium are mandatory
    expect(canPlayProjectCard(state, p0.id, getCardOrThrow('heat_trappers')).ok).toBe(false);
    expect(canPlayProjectCard(state, p0.id, getCardOrThrow('hackers')).ok).toBe(false); // energy prod 0

    // Energy Tapping IS playable even when both players have 0 energy production (self +1 then self -1 -> 0)
    p0.hand = ['energy_tapping'];
    expect(canPlayProjectCard(state, p0.id, getCardOrThrow('energy_tapping')).ok).toBe(true);
    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'energy_tapping',
      payment: zeroPayment(3),
    });
    expect(res.state.pendingPrompt).toBeNull();
    expect(res.state.players[0].production.energy).toBe(0);
    expect(res.state.players[1].production.energy).toBe(0);

    // When both actor and opponent have >= 2 plant production, Birds prompts non-optional selectOpponent including BOTH players
    p0.production.plants = 2;
    p1.production.plants = 2;
    p0.hand = ['birds'];
    state.actionsTakenThisTurn = 0;
    res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'birds',
      payment: zeroPayment(10),
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectOpponent');
    if (res.state.pendingPrompt?.kind === 'selectOpponent') {
      expect(res.state.pendingPrompt.optional).toBe(false);
      expect(res.state.pendingPrompt.candidates.map((c) => c.playerId)).toEqual([p0.id, p1.id]);
      // Cannot skip mandatory attack
      expect(() =>
        step(res.state, {
          type: 'RESPOND_PROMPT',
          playerId: p0.id,
          promptId: res.state.pendingPrompt!.id,
        }),
      ).toThrow();
      // Can target self if desired; bot still prefers opponent
      const botPick = chooseBotCommand(res.state, p0.id);
      expect(botPick).toMatchObject({ type: 'RESPOND_PROMPT', targetPlayerId: p1.id });
    }
  });

  it('2. requires >= 1 energy production to activate Equatorial Magnetizer', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    p0.tableau.push('equatorial_magnetizer');
    p0.production.energy = 0;

    expect(canUseCardAction(state, p0.id, 'equatorial_magnetizer').ok).toBe(false);
    expect(() =>
      step(state, { type: 'USE_CARD_ACTION', playerId: p0.id, cardId: 'equatorial_magnetizer' }),
    ).toThrow();

    p0.production.energy = 1;
    expect(canUseCardAction(state, p0.id, 'equatorial_magnetizer').ok).toBe(true);
    const next = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'equatorial_magnetizer',
    }).state;
    expect(next.players[0].production.energy).toBe(0);
    expect(next.players[0].tr).toBe(21);
  });

  it('3 & 4. enforces Predators/Ants valid target checks, self-card targeting, Protected Habitats (opponents only), and Pets protection (Pets only)', () => {
    const state = makeActionState(2);
    const [p0, p1] = state.players;
    p0.tableau.push('predators', 'ants');
    p0.cardResources.predators = 2; // Cannot target Predators itself
    p0.cardResources.ants = 2; // Cannot target Ants itself
    p1.tableau.push('pets', 'fish');
    p1.cardResources.pets = 2;
    p1.cardResources.fish = 1;

    // Even when p1 owns Pets, Pets only protects Pets itself, NOT p1's Fish!
    expect(getRemovableCardResourceTargets(state, p0.id, 'animal', 'predators')).toEqual([
      `${p1.id}::fish`,
    ]);
    // No microbe cards other than Ants itself -> Ants cannot activate in multiplayer
    expect(canUseCardAction(state, p0.id, 'ants').ok).toBe(false);
    expect(() =>
      step(state, { type: 'USE_CARD_ACTION', playerId: p0.id, cardId: 'ants' }),
    ).toThrow();

    // Protected Habitats on p1 blocks p0 from attacking p1's Fish
    p1.tableau.push('protected_habitats');
    expect(canUseCardAction(state, p0.id, 'predators').ok).toBe(false);

    // Self-owned other card (Birds on p0) IS targetable even if p0 has Protected Habitats!
    p0.tableau.push('birds', 'protected_habitats');
    p0.cardResources.birds = 1;
    expect(getRemovableCardResourceTargets(state, p0.id, 'animal', 'predators')).toEqual([
      `${p0.id}::birds`,
    ]);
    expect(canUseCardAction(state, p0.id, 'predators').ok).toBe(true);
    let res = step(state, { type: 'USE_CARD_ACTION', playerId: p0.id, cardId: 'predators' });
    expect(res.state.pendingPrompt?.kind).toBe('selectCard');
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: [`${p0.id}::birds`],
      });
    }
    expect(res.state.players[0].cardResources.birds).toBe(0);
    expect(res.state.players[0].cardResources.predators).toBe(3);
  });

  it('5. allows Search For Life action above 6% O2 (shuffling discard) and Water Splitting Plant below 2 oceans', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    state.globals.oxygen = 10;
    state.globals.oceansPlaced = 0;
    p0.tableau.push('search_for_life', 'water_splitting_plant');
    p0.stock.energy = 3;

    // Water Splitting Plant works at < 2 oceans if already in play (e.g. via Ecology Experts)
    expect(canUseCardAction(state, p0.id, 'water_splitting_plant').ok).toBe(true);
    let next = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'water_splitting_plant',
    }).state;
    expect(next.globals.oxygen).toBe(11);

    // Search For Life works at > 6% O2 and reshuffles discardPile rather than taking unshuffled copy
    next.deck = [];
    next.discardPile = ['acquired_company', 'asteroid', 'ice_asteroid', 'ants', 'trees'];
    expect(canUseCardAction(next, p0.id, 'search_for_life').ok).toBe(true);
    next = step(next, { type: 'USE_CARD_ACTION', playerId: p0.id, cardId: 'search_for_life' }).state;
    expect(next.players[0].stock.megacredits).toBe(99);
    // 5 cards shuffled -> 1 drawn and placed in discardPile, 4 remain in deck
    expect(next.deck).toHaveLength(4);
    expect(next.discardPile).toHaveLength(1);
  });

  it('6 & 7. keeps Valley Trust unused Preludes out of project discard, refunds 15 M€ when unplayable, discounts Research by 4 M€, and discards unplayable Preludes in PRELUDE_PHASE', () => {
    let state = createGame({
      seed: 'valley-trust-fixes',
      players: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      options: { prelude: true, corporateEra: true, draftVariant: false },
    });
    const p1 = state.players[0];
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = 0;
    p1.corporationId = 'valley_trust';
    // Research has 2 Science tags -> Valley Trust discounts 2 per Science tag = 4 M€ (11 -> 7)
    expect(getEffectiveCardCost(state, p1.id, getCardOrThrow('research'))).toBe(7);

    // Valley Trust firstAction with 1 playable & 2 unplayable Preludes must NOT pollute project discardPile
    p1.stock.megacredits = 3; // Can afford Aquifer Turbines (3), NOT Business Empire (6) or Galilean Mining (5)
    state.preludeDeck = ['aquifer_turbines', 'business_empire', 'galilean_mining', 'donation'];
    const discardBefore = state.discardPile.length;
    p1.pendingFirstAction = true;
    // Trigger Valley Trust firstAction by advancing through Prelude -> Action with 0 preludes
    state.phase = 'PRELUDE_PHASE';
    p1.preludeHand = ['galilean_mining']; // unplayable at 3 M€ (non-Helion) -> should discard for +15 M€!
    state.players[1].preludeHand = [];

    expect(canPlayPreludeCard(state, p1.id, getCardOrThrow('galilean_mining')).ok).toBe(false);
    // Eccentric Sponsor is also unplayable if hand has no playable cards
    p1.hand = [];
    expect(canPlayPreludeCard(state, p1.id, getCardOrThrow('eccentric_sponsor')).ok).toBe(false);

    // Discarding Galilean Mining gives +15 M€ (3 -> 18) and never adds Prelude to discardPile, then enters ACTION_PHASE and triggers Valley Trust!
    state = step(state, {
      type: 'PLAY_PRELUDE',
      playerId: p1.id,
      cardId: 'galilean_mining',
    }).state;
    expect(state.phase).toBe('ACTION_PHASE');
    expect(state.players[0].stock.megacredits).toBe(18);
    expect(state.discardPile).toHaveLength(discardBefore);
    expect(state.pendingPrompt?.kind).toBe('selectCard');
    if (state.pendingPrompt?.kind === 'selectCard') {
      expect(state.pendingPrompt.mode).toBe('playPrelude');
      // Choose Donation so discard check is crystal clear
      state.pendingPrompt.candidateCardIds = ['aquifer_turbines', 'donation'];
      state = step(state, {
        type: 'RESPOND_PROMPT',
        playerId: p1.id,
        promptId: state.pendingPrompt.id,
        cardIds: ['donation'],
      }).state;
    }
    expect(state.discardPile).toHaveLength(discardBefore);
    expect(state.players[0].tableau).toContain('donation');

    // Valley Trust with ALL 3 drawn Preludes unplayable auto-grants +15 M€
    const vtState = createGame({
      seed: 'vt-all-unplayable',
      players: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }],
      options: { prelude: true },
    });
    vtState.activePlayerIndex = 0;
    vtState.players[0].corporationId = 'valley_trust';
    vtState.players[0].stock.megacredits = 0;
    vtState.players[0].hand = [];
    vtState.preludeDeck = ['business_empire', 'galilean_mining', 'eccentric_sponsor'];
    vtState.phase = 'PRELUDE_PHASE';
    vtState.players[1].preludeHand = [];
    vtState.players[0].pendingFirstAction = true;
    vtState.players[0].preludeHand = ['biosphere_support'];
    const vtNext = step(vtState, {
      type: 'PLAY_PRELUDE',
      playerId: 'p1',
      cardId: 'biosphere_support',
    }).state;
    expect(vtNext.pendingPrompt).toBeNull();
    expect(vtNext.players[0].stock.megacredits).toBe(15);
  });

  it('8. lets Helion spend Heat as M€ on Preludes, Research Buy, Inventors Guild, Search For Life, UNMI, and Robinson Industries', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    p0.corporationId = 'helion';
    p0.stock.megacredits = 0;
    p0.stock.heat = 20;

    // 1. M€-costing Prelude with 0 M€ + Heat
    state.phase = 'PRELUDE_PHASE';
    p0.preludeHand = ['business_empire'];
    state.players[1].preludeHand = [];
    expect(canPlayPreludeCard(state, p0.id, getCardOrThrow('business_empire')).ok).toBe(true);
    let next = step(state, {
      type: 'PLAY_PRELUDE',
      playerId: p0.id,
      cardId: 'business_empire',
      payment: { megacredits: 0, steel: 0, titanium: 0, heat: 6, microbes: 0 },
    }).state;
    expect(next.players[0].stock.heat).toBe(14);
    expect(next.players[0].production.megacredits).toBe(6);

    // 2. RESEARCH_PHASE buy using Heat
    next.phase = 'RESEARCH_PHASE';
    next.options.draftVariant = false;
    p0.researchOffer = next.players[0].researchOffer = ['trees', 'lichen'];
    next.players[0].draftHand = [];
    next.players[0].researchSubmitted = false;
    next.players[1].researchSubmitted = true;
    next = step(next, {
      type: 'SUBMIT_RESEARCH_BUY',
      playerId: p0.id,
      cardIds: ['trees'],
      payment: { megacredits: 0, steel: 0, titanium: 0, heat: 3, microbes: 0 },
    }).state;
    expect(next.players[0].stock.heat).toBe(11);
    expect(next.players[0].hand).toContain('trees');

    // 3. lookAndKeep (Inventors' Guild, buyCost: 3) with 0 M€ + Heat
    next.players[0].tableau.push('inventors_guild', 'search_for_life');
    next = step(next, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'inventors_guild',
    }).state;
    expect(next.pendingPrompt?.kind).toBe('selectCard');
    if (next.pendingPrompt?.kind === 'selectCard') {
      next = step(next, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: next.pendingPrompt.id,
        cardIds: next.pendingPrompt.candidateCardIds,
        payment: { megacredits: 0, steel: 0, titanium: 0, heat: 3, microbes: 0 },
      }).state;
    }
    expect(next.players[0].stock.heat).toBe(8);

    // 4. Search For Life (1 Heat)
    next = step(next, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'search_for_life',
      payment: { megacredits: 0, steel: 0, titanium: 0, heat: 1, microbes: 0 },
    }).state;
    expect(next.players[0].stock.heat).toBe(7);

    // 5. Robinson Industries (4 Heat) & UNMI (3 Heat)
    next.players[0].corporationId = 'robinson_industries';
    next.players[0].tableau.push('helion'); // keep payWithHeat modifier active
    next.actionsTakenThisTurn = 0;
    next.activePlayerIndex = 0;
    next = step(next, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'robinson_industries',
      payment: { megacredits: 0, steel: 0, titanium: 0, heat: 4, microbes: 0 },
    }).state;
    expect(next.pendingPrompt?.kind).toBe('chooseOption');
    if (next.pendingPrompt?.kind === 'chooseOption') {
      next = step(next, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: next.pendingPrompt.id,
        optionIndex: 0,
      }).state;
    }
    expect(next.players[0].stock.heat).toBe(3);

    next.players[0].corporationId = 'united_nations_mars_initiative';
    next.players[0].trRaisedThisGeneration = true;
    next.players[0].usedActionCardIds = [];
    next.actionsTakenThisTurn = 0;
    next.activePlayerIndex = 0;
    next = step(next, {
      type: 'USE_CARD_ACTION',
      playerId: p0.id,
      cardId: 'united_nations_mars_initiative',
      payment: { megacredits: 0, steel: 0, titanium: 0, heat: 3, microbes: 0 },
    }).state;
    expect(next.players[0].stock.heat).toBe(0);
    expect(next.players[0].tr).toBe(21);
  });

  it('9. allows Robotic Workforce to copy Building corporations, Medical Lab, Mining Area, and Mining Rights', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    p0.corporationId = 'mining_guild';
    p0.production.energy = 2;
    p0.production.steel = 1;
    p0.stock.steel = 5;
    p0.tableau.push('medical_lab', 'mining_rights');
    // Mining Rights placed on titanium space ('58') -> must copy +1 titanium prod
    const titaniumHex = state.spaces.find((s) => s.id === '58')!;
    titaniumHex.tile = { kind: 'mining_rights', ownerId: p0.id, miningResource: 'titanium' };

    // Copy Mining Guild corp -> +1 steel prod ONLY (NOT +5 steel stock)
    p0.hand = ['robotic_workforce'];
    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'robotic_workforce',
      payment: zeroPayment(9),
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectCard');
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      expect(res.state.pendingPrompt.candidateCardIds).toEqual(
        expect.arrayContaining(['mining_guild', 'medical_lab', 'mining_rights']),
      );
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: ['mining_guild'],
      });
    }
    expect(res.state.players[0].production.steel).toBe(2);
    expect(res.state.players[0].stock.steel).toBe(5);

    // Copy Mining Rights -> +1 titanium prod; Medical Lab -> +1 M€ per 2 building tags (mining_guild=2, mining_rights=1, robotic_workforce=1 -> 4 tags = +2 M€ prod)
    res.state.players[0].production.energy = 2;
    res.state.players[0].hand = ['robotic_workforce'];
    res.state.actionsTakenThisTurn = 0;
    res = step(res.state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'robotic_workforce',
      payment: zeroPayment(9),
    });
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: ['medical_lab'],
      });
    }
    // mining_guild(2) + mining_rights(1) + robotic_workforce(1, sci) -> medical_lab has building too(1) + robotic_workforce played in tableau? check robotic_workforce tag (science) -> medical_lab(1) + mining_rights(1) + mining_guild(2) = 4 building tags -> +2 M€ prod!
    expect(res.state.players[0].production.megacredits).toBe(2);

    res.state.players[0].production.energy = 2;
    res.state.players[0].hand = ['robotic_workforce'];
    res.state.activePlayerIndex = 0;
    res.state.actionsTakenThisTurn = 0;
    res = step(res.state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'robotic_workforce',
      payment: zeroPayment(9),
    });
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: ['mining_rights'],
      });
    }
    expect(res.state.players[0].production.titanium).toBe(1);
  });

  it('10. resolves Arctic Algae on Comet ocean BEFORE removing plants, and resolves Viral Enhancers before Moss / Nitrophilic Moss plant loss', () => {
    // Part A: Comet ocean triggers p2's Arctic Algae (+2 plants) before Comet's remove-3-plants
    const state = makeActionState(2);
    const [p0, p1] = state.players;
    p1.tableau.push('arctic_algae');
    p1.stock.plants = 0;
    p0.hand = ['comet'];
    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'comet',
      payment: zeroPayment(21),
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectSpace');
    if (res.state.pendingPrompt?.kind === 'selectSpace') {
      const targetOcean = res.state.pendingPrompt.validSpaceIds[0];
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        spaceId: targetOcean,
      });
    }
    // Arctic Algae granted 2 plants on ocean placement -> Comet's next step removes those 2 plants!
    expect(res.state.pendingPrompt?.kind).toBe('selectOpponent');
    if (res.state.pendingPrompt?.kind === 'selectOpponent') {
      expect(res.state.pendingPrompt.candidates[0].currentAmount).toBe(2);
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        targetPlayerId: p1.id,
      });
    }
    expect(res.state.players[1].stock.plants).toBe(0);

    // Part B: Viral Enhancers enables Moss at 0 plants (finishing at 0) and Nitrophilic Moss at 1 plant (finishing at 0)
    const mossState = makeActionState(2);
    mossState.globals.oceansPlaced = 3;
    const mp = mossState.players[0];
    mp.tableau.push('viral_enhancers');
    mp.stock.plants = 0;
    mp.hand = ['moss', 'nitrophilic_moss'];
    expect(canPlayProjectCard(mossState, mp.id, getCardOrThrow('moss')).ok).toBe(true);
    expect(canPlayProjectCard(mossState, mp.id, getCardOrThrow('nitrophilic_moss')).ok).toBe(false);

    let mNext = step(mossState, {
      type: 'PLAY_CARD',
      playerId: mp.id,
      cardId: 'moss',
      payment: zeroPayment(4),
    }).state;
    expect(mNext.players[0].stock.plants).toBe(0);
    expect(mNext.players[0].production.plants).toBe(1);

    mNext.players[0].stock.plants = 1;
    expect(canPlayProjectCard(mNext, mp.id, getCardOrThrow('nitrophilic_moss')).ok).toBe(true);
    mNext = step(mNext, {
      type: 'PLAY_CARD',
      playerId: mp.id,
      cardId: 'nitrophilic_moss',
      payment: zeroPayment(8),
    }).state;
    expect(mNext.players[0].stock.plants).toBe(0);
    expect(mNext.players[0].production.plants).toBe(3);
  });

  it('11. restricts Tharsis Republic +1 M€ production to Mars cities while keeping +3 M€ off-Mars and +2 M€ prod in Solo setup', () => {
    // Multiplayer: Phobos Space Haven gives Tharsis +3 M€ stock and +0 M€ production
    const state = makeActionState(2);
    const [p0, p1] = state.players;
    p0.corporationId = 'tharsis_republic';
    p0.hand = ['phobos_space_haven'];
    let res = step(state, {
      type: 'PLAY_CARD',
      playerId: p0.id,
      cardId: 'phobos_space_haven',
      payment: zeroPayment(25),
    });
    expect(res.state.players[0].stock.megacredits).toBe(100 - 25 + 3);
    expect(res.state.players[0].production.megacredits).toBe(0);
    expect(res.state.players[0].production.titanium).toBe(1);

    // Opponent placing Ganymede Colony gives Tharsis 0 M€ production
    res.state.activePlayerIndex = 1;
    res.state.actionsTakenThisTurn = 0;
    p1.hand = res.state.players[1].hand = ['ganymede_colony'];
    res = step(res.state, {
      type: 'PLAY_CARD',
      playerId: p1.id,
      cardId: 'ganymede_colony',
      payment: zeroPayment(20),
    });
    expect(res.state.players[0].production.megacredits).toBe(0);

    // Solo Mode Tharsis Republic receives +2 M€ production at game start for the 2 neutral Mars cities
    let solo = createGame({
      seed: 'solo-tharsis',
      players: [{ id: 's1', name: 'Solo' }],
      options: { corporateEra: false, prelude: false },
    });
    const offer = solo.players[0].setupOffer!;
    offer.corporationIds = ['tharsis_republic', offer.corporationIds[1]];
    solo = step(solo, {
      type: 'SUBMIT_SETUP',
      playerId: 's1',
      corporationId: 'tharsis_republic',
      preludeIds: [],
      keepCardIds: [],
    }).state;
    expect(solo.players[0].production.megacredits).toBe(2);
  });

  it('12. redacts private selectCard candidates for non-active viewers and logs tagFilter revealed cards', () => {
    const state = makeActionState(2);
    state.players[0].hand = ['ants', 'birds'];
    state.pendingPrompt = {
      kind: 'selectCard',
      id: 'prompt-priv',
      playerId: 'p1',
      title: 'Keep cards',
      mode: 'lookAndKeep',
      candidateCardIds: ['ants', 'birds'],
      minSelect: 0,
      maxSelect: 1,
      buyCost: 3,
    };

    const viewP1 = projectForPlayer(state, 'p1');
    const viewP2 = projectForPlayer(state, 'p2');
    expect(viewP1.pendingPrompt?.kind === 'selectCard' && viewP1.pendingPrompt.candidateCardIds).toEqual([
      'ants',
      'birds',
    ]);
    expect(viewP2.pendingPrompt?.kind === 'selectCard' && viewP2.pendingPrompt.candidateCardIds).toEqual(
      [],
    );

    // tagFilter draws log revealed cards
    state.deck = ['asteroid', 'trees', 'lichen'];
    const logLenBefore = state.log.length;
    const drawn = drawCards(state, 1, 'plant');
    expect(drawn).toEqual(['trees']);
    const addedLogs = state.log.slice(logLenBefore).map((l) => l.message).join(' ');
    expect(addedLogs).toContain('Revealed for plant tag');
    expect(addedLogs).toContain('Trees');
    expect(addedLogs).toContain('Asteroid');
  });

  it('13. initializes Solo Mode with 0 production (even when Corporate Era is off) and discards 4 cards before dealing hand for cost-counted neutral tiles', () => {
    const solo = createGame({
      seed: 'solo-setup-rules',
      players: [{ id: 's1', name: 'Solo' }],
      options: { corporateEra: false, prelude: false },
    });

    expect(solo.players[0].production).toEqual({
      megacredits: 0,
      steel: 0,
      titanium: 0,
      plants: 0,
      energy: 0,
      heat: 0,
    });
    expect(solo.discardPile).toHaveLength(4);
    expect(solo.players[0].setupOffer?.projectIds).toHaveLength(10);
    // Total non-overlapping cards: 4 discarded + 10 offered + remaining deck = 152 base project cards (base = 137)
    expect(solo.discardPile.length + 10 + solo.deck.length).toBe(
      137,
    );
    const neutralCities = solo.spaces.filter(
      (s) => s.tile?.ownerId === 'neutral' && s.tile.kind === 'city',
    );
    const neutralGreeneries = solo.spaces.filter(
      (s) => s.tile?.ownerId === 'neutral' && s.tile.kind === 'greenery',
    );
    expect(neutralCities).toHaveLength(2);
    expect(neutralGreeneries).toHaveLength(2);
  });

  it('14. blocks CONVERT_PLANTS and skips FINAL_GREENERY_PHASE when zero greenery spaces exist', () => {
    const state = makeActionState(2);
    state.players[0].stock.plants = 16;
    state.players[1].stock.plants = 0;

    // Fill every land space except Noctis with neutral special tiles
    for (const sp of state.spaces) {
      if (sp.spaceType === 'land' && !sp.noctis) {
        sp.tile = { kind: 'special', ownerId: 'neutral' };
      }
    }
    expect(getValidSpaces(state, 'p1', 'greenery', 'greenery')).toHaveLength(0);
    expect(() =>
      step(state, { type: 'CONVERT_PLANTS', playerId: 'p1' }),
    ).toThrow('No valid spaces for a Greenery tile.');

    // Max out globals and pass generation -> enters Game Over immediately instead of stranding p1 in Final Greenery Phase
    state.globals.temperature = 8;
    state.globals.oxygen = 14;
    state.globals.oceansPlaced = 9;
    state.players[1].passedThisGen = true;
    const ended = step(state, { type: 'PASS_GENERATION', playerId: 'p1' }).state;
    expect(ended.phase).toBe('GAME_OVER');
    expect(ended.players[0].stock.plants).toBe(16);
  });

  it('15. enforces minSelect=1 and honors custom PaymentSpec for Eccentric Sponsor & Ecology Experts', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    state.phase = 'PRELUDE_PHASE';
    p0.preludeHand = ['eccentric_sponsor'];
    state.players[1].preludeHand = [];
    // Ganymede Colony costs 20 -> 0? Try Space Station? Try Miranda Resort (12) -> 0.
    // Try Terraformers? Earth Catapult (23) -> 0. Try Asteroid Mining (30 M€, space tag) -> 30 - 25 = 5 M€!
    p0.hand = ['asteroid_mining'];
    p0.stock.megacredits = 2;
    p0.stock.titanium = 2;

    let res = step(state, {
      type: 'PLAY_PRELUDE',
      playerId: p0.id,
      cardId: 'eccentric_sponsor',
    });
    expect(res.state.pendingPrompt?.kind).toBe('selectCard');
    if (res.state.pendingPrompt?.kind === 'selectCard') {
      expect(res.state.pendingPrompt.minSelect).toBe(1);
      // Skipping when playable cards exist must throw
      expect(() =>
        step(res.state, {
          type: 'RESPOND_PROMPT',
          playerId: p0.id,
          promptId: res.state.pendingPrompt!.id,
          cardIds: [],
        }),
      ).toThrow();

      // Custom payment: pay 5 M€ using 1 Titanium (3) + 2 M€ instead of auto-spending 2 Titanium
      res = step(res.state, {
        type: 'RESPOND_PROMPT',
        playerId: p0.id,
        promptId: res.state.pendingPrompt.id,
        cardIds: ['asteroid_mining'],
        payment: { megacredits: 2, steel: 0, titanium: 1, heat: 0, microbes: 0 },
      });
    }
    expect(res.state.players[0].tableau).toContain('asteroid_mining');
    expect(res.state.players[0].stock.titanium).toBe(1);
    expect(res.state.players[0].stock.megacredits).toBe(0);
  });

  it('16. rejects unnecessary overpayments and disables no-op blue actions', () => {
    const state = makeActionState(2);
    const p0 = state.players[0];
    p0.stock.megacredits = 20;
    p0.stock.steel = 4;
    p0.stock.titanium = 2;

    // Overpaying with M€ rejected
    expect(
      validateAndDeductPayment(state, p0.id, zeroPayment(10), { cost: 8 }).ok,
    ).toBe(false);
    // Overpaying with unnecessary extra Steel unit rejected (4 steel = 8 M€ for 5 M€ building card when 3 steel = 6 suffices)
    expect(
      validateAndDeductPayment(
        state,
        p0.id,
        { megacredits: 0, steel: 4, titanium: 0, heat: 0, microbes: 0 },
        { cost: 5, tags: ['building'] },
      ).ok,
    ).toBe(false);
    // Minimal indivisible Steel overpay (3 steel = 6 M€ for 5 M€ card) IS legal
    expect(
      validateAndDeductPayment(
        structuredClone(state),
        p0.id,
        { megacredits: 0, steel: 3, titanium: 0, heat: 0, microbes: 0 },
        { cost: 5, tags: ['building'] },
      ).ok,
    ).toBe(true);

    // Symbiotic Fungus with 0 microbe cards cannot be activated
    p0.tableau.push('symbiotic_fungus', 'aquifer_pumping', 'electro_catapult');
    state.globals.temperature = -10;
    expect(canUseCardAction(state, p0.id, 'symbiotic_fungus').ok).toBe(false);
    // Electro Catapult at 0 plants & 0 steel cannot be activated
    p0.stock.steel = 0;
    p0.stock.plants = 0;
    expect(canUseCardAction(state, p0.id, 'electro_catapult').ok).toBe(false);
    // Aquifer Pumping at 9 oceans cannot be activated
    state.globals.oceansPlaced = 9;
    expect(canUseCardAction(state, p0.id, 'aquifer_pumping').ok).toBe(false);
  });

  it("17. removes spurious '1 VP' from CEO's Favorite Project description and scores 0 VP", () => {
    const ceo = getCardOrThrow('ceos_favorite_project');
    expect(ceo.description).not.toContain('1 VP');
    expect(ceo.vp).toBeUndefined();

    const state = makeActionState(2);
    state.players[0].playedEvents.push('ceos_favorite_project');
    const score = computeFinalScores(state).find((s) => s.playerId === state.players[0].id)!;
    expect(score.cards).toBe(0);
  });

  it('18. handles Vitor self-trigger (45 + 3 = 48 M€), non-negative VP rebates, and full-awards firstAction guard', () => {
    let state = createGame({
      seed: 'vitor-rules-check',
      players: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      options: { prelude: false, corporateEra: true, draftVariant: false },
    });

    // Give p1 Vitor and mark all 3 awards already funded before p1's first turn
    state.players[0].setupOffer!.corporationIds = ['vitor', 'credicor'];
    state.awards[0].fundedBy = 'p2';
    state.awards[1].fundedBy = 'p2';
    state.awards[2].fundedBy = 'p2';

    state = step(state, {
      type: 'SUBMIT_SETUP',
      playerId: 'p1',
      corporationId: 'vitor',
      preludeIds: [],
      keepCardIds: [],
    }).state;
    state = step(state, {
      type: 'SUBMIT_SETUP',
      playerId: 'p2',
      corporationId: state.players[1].setupOffer!.corporationIds[0],
      preludeIds: [],
      keepCardIds: [],
    }).state;

    // Vitor starts with 45 + 3 = 48 M€ ("including this"), scores 0 corp VP, and does not burn Action 1 when all 3 awards are funded
    expect(state.phase).toBe('ACTION_PHASE');
    expect(state.players[0].stock.megacredits).toBe(48);
    expect(state.actionsTakenThisTurn).toBe(0);
    expect(state.pendingPrompt).toBeNull();

    // Dynamic VP card (Search For Life, cost 3) triggers +3 M€ rebate; negative VP (Indentured Workers, cost 0) does not
    state.globals.oxygen = 0;
    state.players[0].hand = ['search_for_life', 'indentured_workers', 'asteroid'];
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'search_for_life',
      payment: zeroPayment(3),
    }).state;
    expect(state.players[0].stock.megacredits).toBe(48 - 3 + 3);

    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'indentured_workers',
      payment: zeroPayment(0),
    }).state;
    expect(state.players[0].stock.megacredits).toBe(48);

    // No-VP card (Asteroid, discounted 14 - 8 = 6) also triggers 0 M€ rebate
    state.activePlayerIndex = 0;
    state.actionsTakenThisTurn = 0;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'asteroid',
      payment: zeroPayment(6),
    }).state;
    expect(state.players[0].stock.megacredits).toBe(42);
  });

  it('19. omits beginner_corporation from setup corporation offers in solo and multiplayer', () => {
    const configs = [
      {
        seed: 'no-beginner-2p',
        players: [
          { id: 'p1', name: 'Alice' },
          { id: 'p2', name: 'Bob' },
        ],
        options: { prelude: true, corporateEra: true, draftVariant: false },
      },
      {
        seed: 'no-beginner-4p',
        players: [
          { id: 'p1', name: 'Alice' },
          { id: 'p2', name: 'Bob' },
          { id: 'p3', name: 'Carol' },
          { id: 'p4', name: 'Dave' },
        ],
        options: { prelude: false, corporateEra: true, draftVariant: false },
      },
      {
        seed: 'no-beginner-solo',
        players: [{ id: 'p1', name: 'Solo' }],
        options: { prelude: true, corporateEra: true, draftVariant: false },
      },
    ];

    for (const cfg of configs) {
      const state = createGame(cfg);
      for (const player of state.players) {
        expect(player.setupOffer?.corporationIds).toHaveLength(2);
        expect(player.setupOffer?.corporationIds).not.toContain('beginner_corporation');
      }
    }
  });
});
