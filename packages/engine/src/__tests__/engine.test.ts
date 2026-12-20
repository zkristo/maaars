import { describe, expect, it } from 'vitest';
import { getCardOrThrow } from '@maaars/cards';
import {
  buildDefaultPayment,
  chooseBotCommand,
  computeFinalScores,
  createGame,
  getEffectiveCardCost,
  getGreeneryPlantCost,
  getValidSpaces,
  projectForPlayer,
  step,
  zeroPayment,
} from '../index';

function setupTwoPlayerActiveGame(opts?: { prelude?: boolean; draftVariant?: boolean }) {
  let state = createGame({
    seed: 'test-seed-1',
    players: [
      { id: 'p1', name: 'Alice', color: 'blue' },
      { id: 'p2', name: 'Bob', color: 'red' },
    ],
    options: {
      corporateEra: true,
      prelude: opts?.prelude ?? false,
      draftVariant: opts?.draftVariant ?? false,
    },
  });

  for (const p of state.players) {
    const offer = p.setupOffer!;
    const corpId = offer.corporationIds.find((id) => id !== 'beginner_corporation')!;
    state = step(state, {
      type: 'SUBMIT_SETUP',
      playerId: p.id,
      corporationId: corpId,
      preludeIds: opts?.prelude ? offer.preludeIds.slice(0, 2) : [],
      keepCardIds: offer.projectIds.slice(0, 2),
    }).state;
  }

  return state;
}

describe('@maaars/engine', () => {
  it('handles Bucket 1 pure math, tag scaling, and global threshold bonuses', () => {
    let state = setupTwoPlayerActiveGame();
    state.players[0].hand = ['cartel', 'strip_mine'];
    state.players[0].tableau.push('earth_office'); // +1 earth tag
    state.players[0].stock.megacredits = 60;
    state.players[0].stock.steel = 0;
    state.players[0].production.energy = 2;
    state.globals.oxygen = 7;

    // Cartel counts earth tags (earth_office + cartel itself = 2, or more if corp has earth)
    const prevMcProd = state.players[0].production.megacredits;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'cartel',
      payment: zeroPayment(getEffectiveCardCost(state, 'p1', getCardOrThrow('cartel'))),
    }).state;
    expect(state.players[0].production.megacredits).toBeGreaterThanOrEqual(prevMcProd + 2);

    // Strip Mine raises oxygen 7% -> 9%, crossing 8% threshold (+2°C temp -> -28°C) and +2 TR +1 temp TR = +3 TR
    const prevTr = state.players[0].tr;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'strip_mine',
      payment: zeroPayment(25),
    }).state;
    expect(state.globals.oxygen).toBe(9);
    expect(state.globals.temperature).toBe(-28);
    expect(state.players[0].tr).toBe(prevTr + 3);
    expect(state.players[0].production.energy).toBe(0);
    expect(state.players[0].production.steel).toBeGreaterThanOrEqual(2);
  });

  it('handles Bucket 2 board placement rules, ocean adjacency rebates, and Protected Habitats', () => {
    let state = setupTwoPlayerActiveGame();
    state.players[0].hand = ['noctis_city', 'capital', 'asteroid'];
    state.players[0].stock.megacredits = 100;
    state.players[0].production.energy = 3;
    state.globals.oceansPlaced = 4;

    // Noctis City auto-places on Noctis hex ('31') since validSpaceIds has length 1
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'noctis_city',
      payment: zeroPayment(18),
    }).state;
    const noctisHex = state.spaces.find((s) => s.id === '31')!;
    expect(noctisHex.tile?.kind).toBe('city');
    expect(noctisHex.tile?.ownerId).toBe('p1');

    // Place an ocean on hex '04' and check Capital adjacent ocean VP & M€ rebate
    const hex04 = state.spaces.find((s) => s.id === '04')!;
    hex04.tile = { kind: 'ocean', ownerId: 'neutral' };
    // End p1 turn after 2nd action
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'capital',
      payment: zeroPayment(26),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectSpace');
    if (state.pendingPrompt?.kind === 'selectSpace') {
      // Pick '03' adjacent to ocean '04' (also gives 2 steel!)
      expect(state.pendingPrompt.validSpaceIds).toContain('03');
      const mcBefore = state.players[0].stock.megacredits;
      state = step(state, {
        type: 'RESPOND_PROMPT',
        playerId: 'p1',
        promptId: state.pendingPrompt.id,
        spaceId: '03',
      }).state;
      expect(state.players[1].id).toBe('p2'); // action 2 completed -> rotated to p2
      expect(state.players[0].stock.megacredits).toBe(mcBefore + 2); // +2 M€ ocean rebate
      expect(state.players[0].stock.steel).toBeGreaterThanOrEqual(2);
    }

    // Protected Habitats blocks Asteroid plant removal
    state.players[1].tableau.push('protected_habitats');
    state.players[1].stock.plants = 6;
    state = step(state, { type: 'PASS_GENERATION', playerId: 'p2' }).state;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'asteroid',
      payment: zeroPayment(14),
    }).state;
    expect(state.pendingPrompt).toBeNull();
    expect(state.players[1].stock.plants).toBe(6);
  });

  it('handles Bucket 3 repeatable 1/gen actions and resets on Production Phase', () => {
    let state = setupTwoPlayerActiveGame();
    state.players[0].tableau.push('physics_complex');
    state.players[0].stock.energy = 12;

    state = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'physics_complex',
    }).state;
    expect(state.players[0].cardResources.physics_complex).toBe(1);
    expect(state.players[0].stock.energy).toBe(6);

    // Cannot tap twice in the same generation
    expect(() =>
      step(state, {
        type: 'USE_CARD_ACTION',
        playerId: 'p1',
        cardId: 'physics_complex',
      }),
    ).toThrow();

    // End turn / pass both players -> Production phase clears usedActionCardIds
    state = step(state, { type: 'END_TURN', playerId: 'p1' }).state;
    state = step(state, { type: 'PASS_GENERATION', playerId: 'p2' }).state;
    state = step(state, { type: 'PASS_GENERATION', playerId: 'p1' }).state;

    expect(state.phase).toBe('RESEARCH_PHASE');
    expect(state.players[0].usedActionCardIds).toEqual([]);
  });

  it('handles Bucket 4 pulled modifiers (discounts, Ecoline, Helion, Indentured Workers, Advanced Alloys)', () => {
    let state = setupTwoPlayerActiveGame();
    state.players[0].corporationId = 'ecoline';
    state.players[0].tableau.push('earth_catapult', 'space_station', 'advanced_alloys');
    state.players[0].hand = ['indentured_workers', 'ganymede_colony'];
    state.players[0].stock.megacredits = 20;
    state.players[0].stock.titanium = 2; // worth 4 each with Advanced Alloys!

    expect(getGreeneryPlantCost(state, 'p1')).toBe(7);
    expect(getEffectiveCardCost(state, 'p1', getCardOrThrow('ganymede_colony'))).toBe(16); // 20 - 2 - 2

    // Play Indentured Workers -> next card gets -8 M€
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'indentured_workers',
      payment: zeroPayment(0),
    }).state;
    expect(getEffectiveCardCost(state, 'p1', getCardOrThrow('ganymede_colony'))).toBe(8); // 20 - 2 - 2 - 8

    // Pay 8 M€ using 2 titanium (worth 8 with Advanced Alloys!) and transient discount clears
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'ganymede_colony',
      payment: { megacredits: 0, steel: 0, titanium: 2, heat: 0, microbes: 0 },
    }).state;
    expect(state.players[0].stock.titanium).toBe(0);
    expect(state.players[0].transientModifiers).toEqual([]);
  });

  it('handles Bucket 5 derived observers, JSON round-trip mid-prompt, and active-player-first turn order', () => {
    let state = setupTwoPlayerActiveGame();
    state.players[0].hand = ['viral_enhancers', 'birds', 'immigrant_city'];
    state.players[0].stock.megacredits = 50;
    state.players[0].production.energy = 2;
    state.players[0].production.megacredits = 0;
    state.globals.oxygen = 13;

    // Playing Viral Enhancers self-triggers on its own Microbe tag (+1 plant)
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'viral_enhancers',
      payment: zeroPayment(9),
    }).state;
    expect(state.players[0].stock.plants).toBe(1);

    // Playing Birds triggers Viral Enhancers with an Animal card -> pauses on PendingPrompt chooseOption
    state.players[1].production.plants = 2;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'birds',
      payment: zeroPayment(10),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('chooseOption');

    // Serialize & deserialize full GameState mid-prompt! (Zero closures, derived observers preserved)
    const rehydrated = JSON.parse(JSON.stringify(state));
    const promptId = rehydrated.pendingPrompt.id;
    state = step(rehydrated, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId,
      optionIndex: 0, // Add 1 animal to Birds
    }).state;
    expect(state.players[0].cardResources.birds).toBe(1);

    // Cross-player turn-order triggers: p2 has Rover Construction, p1 plays Immigrant City (from -4 M€ prod!)
    state.players[0].corporationId = 'credicor';
    state.players[1].corporationId = 'mining_guild';
    state.players[1].tableau.push('rover_construction');
    state.players[1].stock.megacredits = 0;
    state.players[0].production.megacredits = -4;
    state = step(state, { type: 'PASS_GENERATION', playerId: 'p2' }).state;

    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'immigrant_city',
      payment: zeroPayment(13),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectSpace');
    if (state.pendingPrompt?.kind === 'selectSpace') {
      state = step(state, {
        type: 'RESPOND_PROMPT',
        playerId: 'p1',
        promptId: state.pendingPrompt.id,
        spaceId: state.pendingPrompt.validSpaceIds[0],
      }).state;
    }
    // Immigrant City (-2 + 1 = -5 clamped cleanly) AND Bob's Rover Construction gave Bob +2 M€!
    expect(state.players[0].production.megacredits).toBe(-5);
    expect(state.players[1].stock.megacredits).toBe(2);
  });

  it('handles all 10 Bucket 6 bespoke cards cleanly', () => {
    let state = setupTwoPlayerActiveGame();
    const p1 = state.players[0];
    p1.stock.megacredits = 100;
    p1.stock.energy = 5;
    p1.production.heat = 4;
    p1.tableau.push('strip_mine', 'search_for_life', 'power_infrastructure');
    p1.hand = [
      'robotic_workforce',
      'land_claim',
      'insulation',
      'moss',
      'adapted_lichen',
    ];

    // 1. Land Claim
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'land_claim',
      payment: zeroPayment(1),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectSpace');
    const claimSpace = (state.pendingPrompt as any).validSpaceIds[0];
    state = step(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: state.pendingPrompt!.id,
      spaceId: claimSpace,
    }).state;
    expect(state.spaces.find((s) => s.id === claimSpace)?.claimedBy).toBe('p1');
    // Opponent cannot place on p1's claimed space
    expect(getValidSpaces(state, 'p2', 'greenery', 'land_any').some((s) => s.id === claimSpace)).toBe(
      false,
    );

    // 2. Insulation slider (4 heat prod -> 4 MC prod)
    const oldMcProd = state.players[0].production.megacredits;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'insulation',
      payment: zeroPayment(2),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectAmount');
    state = step(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: state.pendingPrompt!.id,
      amount: 3,
    }).state;
    expect(state.players[0].production.heat).toBe(1);
    expect(state.players[0].production.megacredits).toBe(oldMcProd + 3);

    // Pass p2 so p1 gets another turn
    state = step(state, { type: 'PASS_GENERATION', playerId: 'p2' }).state;

    // 3. Search for Life action with guaranteed Microbe card on top of deck
    state.deck.unshift('ants');
    state.globals.oxygen = 6;
    state = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'search_for_life',
    }).state;
    expect(state.players[0].cardResources.search_for_life).toBe(1);
    const scores = computeFinalScores(state);
    expect(scores.find((s) => s.playerId === 'p1')!.cards).toBeGreaterThanOrEqual(3);

    // 4. Power Infrastructure action slider
    state = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'power_infrastructure',
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectAmount');
    const mcPre = state.players[0].stock.megacredits;
    state = step(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: state.pendingPrompt!.id,
      amount: 5,
    }).state;
    expect(state.players[0].stock.energy).toBe(0);
    expect(state.players[0].stock.megacredits).toBe(mcPre + 5);

    // 5. UNMI + Robinson Industries
    state.players[0].corporationId = 'united_nations_mars_initiative';
    state.players[0].trRaisedThisGeneration = true;
    const preUnmiTr = state.players[0].tr;
    state = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'united_nations_mars_initiative',
    }).state;
    expect(state.players[0].tr).toBe(preUnmiTr + 1);

    state.players[0].corporationId = 'robinson_industries';
    state = step(state, {
      type: 'USE_CARD_ACTION',
      playerId: 'p1',
      cardId: 'robinson_industries',
    }).state;
    expect(state.pendingPrompt?.kind).toBe('chooseOption');
    state = step(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: state.pendingPrompt!.id,
      optionIndex: 0,
    }).state;

    // 6. Robotic Workforce copying Strip Mine (-2 energy prod, +2 steel, +1 titanium)
    state.players[0].production.energy = 2;
    const preSteelProd = state.players[0].production.steel;
    state = step(state, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'robotic_workforce',
      payment: zeroPayment(9),
    }).state;
    expect(state.pendingPrompt?.kind).toBe('selectCard');
    state = step(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: state.pendingPrompt!.id,
      cardIds: ['strip_mine'],
    }).state;
    expect(state.players[0].production.steel).toBe(preSteelProd + 2);
    expect(state.players[0].production.energy).toBe(0);

    // 7. Eccentric Sponsor & Ecology Experts preludes
    let preState = createGame({
      seed: 'prelude-bespoke-test',
      players: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      options: { prelude: true, draftVariant: false },
    });
    for (const pl of preState.players) {
      const offer = pl.setupOffer!;
      preState = step(preState, {
        type: 'SUBMIT_SETUP',
        playerId: pl.id,
        corporationId: offer.corporationIds[0],
        preludeIds: offer.preludeIds.slice(0, 2),
        keepCardIds: offer.projectIds.slice(0, 1),
      }).state;
    }
    preState.players[0].preludeHand = ['ecology_experts', 'eccentric_sponsor'];
    preState.players[0].hand = ['algae', 'strip_mine']; // Algae normally needs 5 oceans!
    preState.players[0].stock.megacredits = 20;
    preState.players[0].production.energy = 2;
    preState.globals.oceansPlaced = 0;

    // Ecology Experts ignores Algae's 5-ocean requirement
    preState = step(preState, {
      type: 'PLAY_PRELUDE',
      playerId: 'p1',
      cardId: 'ecology_experts',
    }).state;
    expect(preState.pendingPrompt?.kind).toBe('selectCard');
    preState = step(preState, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: preState.pendingPrompt!.id,
      cardIds: ['algae'],
    }).state;
    expect(preState.players[0].tableau).toContain('algae');
    expect(preState.players[0].production.plants).toBeGreaterThanOrEqual(3); // +1 eco +2 algae

    // Eccentric Sponsor reduces Strip Mine (25 -> 0 M€)
    preState = step(preState, {
      type: 'PLAY_PRELUDE',
      playerId: 'p1',
      cardId: 'eccentric_sponsor',
    }).state;
    expect(preState.pendingPrompt?.kind).toBe('selectCard');
    const mcBeforeEco = preState.players[0].stock.megacredits;
    preState = step(preState, {
      type: 'RESPOND_PROMPT',
      playerId: 'p1',
      promptId: preState.pendingPrompt!.id,
      cardIds: ['strip_mine'],
    }).state;
    expect(preState.players[0].tableau).toContain('strip_mine');
    expect(preState.players[0].stock.megacredits).toBe(mcBeforeEco);
  });

  it('redacts hidden hands and deck in projectForPlayer', () => {
    const state = setupTwoPlayerActiveGame();
    state.players[1].playedEvents = ['asteroid'];
    const view1 = projectForPlayer(state, 'p1');
    expect(view1.viewerId).toBe('p1');
    expect(view1.viewerPrivate?.hand).toEqual(state.players[0].hand);
    expect((view1 as any).deck).toBeUndefined();
    expect((view1.players[1] as any).hand).toBeUndefined();
    expect(view1.players[1].handCount).toBe(state.players[1].hand.length);
    expect(view1.players[1].playedEvents).toEqual(['asteroid']);
    expect(view1.players[1].playedEventsCount).toBe(1);
  });

  it('simulates a complete 2-player game with Prelude and Draft to GAME_OVER', () => {
    let state = createGame({
      seed: 'full-sim-42',
      players: [
        { id: 'p1', name: 'Bot Alpha', isBot: true },
        { id: 'p2', name: 'Bot Beta', isBot: true },
      ],
      options: { corporateEra: true, prelude: true, draftVariant: true },
    });

    let steps = 0;
    while (state.phase !== 'GAME_OVER' && steps < 4000) {
      let acted = false;
      if (state.pendingPrompt) {
        const cmd = chooseBotCommand(state, state.pendingPrompt.playerId);
        if (cmd) {
          state = step(state, cmd).state;
          acted = true;
        }
      } else {
        for (const p of state.players) {
          const cmd = chooseBotCommand(state, p.id);
          if (cmd) {
            state = step(state, cmd).state;
            acted = true;
            break;
          }
        }
      }
      expect(acted).toBe(true);
      steps++;
    }

    expect(state.phase).toBe('GAME_OVER');
    expect(state.globals.temperature).toBe(8);
    expect(state.globals.oxygen).toBe(14);
    expect(state.globals.oceansPlaced).toBe(9);
    expect(state.finalScores).toHaveLength(2);
    expect(state.finalScores![0].total).toBeGreaterThan(20);
  });

  it('simulates a complete 1-player Solo game with Prelude (12 gens) to GAME_OVER', () => {
    let state = createGame({
      seed: 'solo-sim-7',
      players: [{ id: 'p1', name: 'Solo Bot', isBot: true }],
      options: { corporateEra: true, prelude: true },
    });

    expect(state.players[0].tr).toBe(14);
    expect(state.soloMaxGenerations).toBe(12);
    expect(state.spaces.filter((s) => s.tile?.ownerId === 'neutral')).toHaveLength(4);

    let steps = 0;
    while (state.phase !== 'GAME_OVER' && steps < 3000) {
      const targetId = state.pendingPrompt?.playerId ?? 'p1';
      const cmd = chooseBotCommand(state, targetId);
      expect(cmd).not.toBeNull();
      state = step(state, cmd!).state;
      steps++;
    }

    expect(state.phase).toBe('GAME_OVER');
    expect(state.soloWon).toBeTypeOf('boolean');
    expect(state.finalScores).toHaveLength(1);
  });
});
