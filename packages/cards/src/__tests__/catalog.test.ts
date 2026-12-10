import { describe, expect, it } from 'vitest';
import {
  ALL_CARDS,
  BASE_PROJECTS,
  BoardDefSchema,
  CardDefSchema,
  CARDS_BY_ID,
  CORPORATION_CARDS,
  CORPERA_PROJECTS,
  PRELUDE_CARDS,
  PRELUDE_PROJECTS,
  PROJECT_CARDS,
  STANDARD_PROJECTS,
  StandardProjectDefSchema,
  THARSIS_BOARD,
} from '../index';

describe('@maaars/cards catalog', () => {
  it('contains exact card counts across Base, Corporate Era, and Prelude', () => {
    expect(BASE_PROJECTS).toHaveLength(137);
    expect(CORPERA_PROJECTS).toHaveLength(71);
    expect(PRELUDE_PROJECTS).toHaveLength(7);
    expect(PROJECT_CARDS).toHaveLength(215);
    expect(PRELUDE_CARDS).toHaveLength(35);
    expect(CORPORATION_CARDS).toHaveLength(18);
    expect(ALL_CARDS).toHaveLength(268);
  });

  it('validates every card against CardDefSchema with unique IDs and valid non-automa images', () => {
    const ids = new Set<string>();
    for (const card of ALL_CARDS) {
      const parsed = CardDefSchema.parse(card);
      expect(ids.has(parsed.id)).toBe(false);
      ids.add(parsed.id);
      expect(parsed.description.length).toBeGreaterThan(0);
      expect(parsed.image.thumbUrl).toMatch(/^https:\/\/cards\.hadronikle\.com\/thumbs\//);
      expect(parsed.image.fullUrl).toMatch(/^https:\/\/cards\.hadronikle\.com\//);
      expect(parsed.image.thumbUrl.toLowerCase()).not.toContain('/automa/');
      expect(parsed.image.fullUrl.toLowerCase()).not.toContain('/automa/');
      if (parsed.type !== 'corporation') {
        expect(parsed.startingMegaCredits).toBeUndefined();
      } else {
        expect(parsed.startingMegaCredits).toBeTypeOf('number');
      }
    }
  });

  it('encodes tricky cards accurately', () => {
    expect(CARDS_BY_ID.business_network.action?.effects[0]).toEqual({
      op: 'lookAndKeep',
      draw: 1,
      keep: 1,
      buyCost: 3,
    });
    expect(CARDS_BY_ID.inventors_guild.action?.effects[0]).toEqual({
      op: 'lookAndKeep',
      draw: 1,
      keep: 1,
      buyCost: 3,
    });
    expect(CARDS_BY_ID.beginner_corporation.onPlay).toBeUndefined();
    expect(CARDS_BY_ID.viral_enhancers.observers?.[0]?.on).toBe('tagAdded');
    expect(ALL_CARDS.filter((c) => c.bucket === 6)).toHaveLength(10);
  });

  it('validates Tharsis board and standard projects', () => {
    BoardDefSchema.parse(THARSIS_BOARD);
    const marsHexes = THARSIS_BOARD.hexes.filter((h) => h.spaceType !== 'colony');
    const colonyHexes = THARSIS_BOARD.hexes.filter((h) => h.spaceType === 'colony');
    expect(marsHexes).toHaveLength(61);
    expect(colonyHexes).toHaveLength(2);
    expect(marsHexes.filter((h) => h.spaceType === 'ocean')).toHaveLength(12);
    expect(marsHexes.filter((h) => h.volcanic)).toHaveLength(4);
    expect(marsHexes.filter((h) => h.noctis)).toHaveLength(1);
    expect(THARSIS_BOARD.milestones).toHaveLength(5);
    expect(THARSIS_BOARD.awards).toHaveLength(5);

    expect(STANDARD_PROJECTS).toHaveLength(8);
    for (const sp of STANDARD_PROJECTS) {
      StandardProjectDefSchema.parse(sp);
    }
  });
});
