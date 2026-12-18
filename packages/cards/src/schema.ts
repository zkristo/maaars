import { z } from 'zod';

export const ResourceSchema = z.enum([
  'megacredits',
  'steel',
  'titanium',
  'plants',
  'energy',
  'heat',
]);
export type Resource = z.infer<typeof ResourceSchema>;

export const CardResourceSchema = z.enum([
  'microbe',
  'animal',
  'science',
  'fighter',
]);
export type CardResource = z.infer<typeof CardResourceSchema>;

export const TagSchema = z.enum([
  'building',
  'space',
  'power',
  'science',
  'jovian',
  'earth',
  'plant',
  'microbe',
  'animal',
  'city',
  'wild',
  'event',
]);
export type Tag = z.infer<typeof TagSchema>;

export const CardTypeSchema = z.enum([
  'automated',
  'event',
  'active',
  'prelude',
  'corporation',
]);
export type CardType = z.infer<typeof CardTypeSchema>;

export const CardSetSchema = z.enum(['base', 'corpera', 'prelude']);
export type CardSet = z.infer<typeof CardSetSchema>;

export const PlacementRuleSchema = z.enum([
  'standard_city',
  'ocean',
  'greenery',
  'land_any',
  'land_on_ocean',
  'between_two_cities',
  'volcanic',
  'volcanic_or_any_city',
  'noctis',
  'adjacent_to_city',
  'adjacent_to_greenery',
  'adjacent_to_own_tile',
  'isolated',
  'mining_area',
  'mining_rights',
  'special_land',
  'phobos',
  'ganymede',
]);
export type PlacementRule = z.infer<typeof PlacementRuleSchema>;

export const ResourceMapSchema = z.object({
  megacredits: z.number().optional(),
  steel: z.number().optional(),
  titanium: z.number().optional(),
  plants: z.number().optional(),
  energy: z.number().optional(),
  heat: z.number().optional(),
});
export type ResourceMap = z.infer<typeof ResourceMapSchema>;

export const TagMapSchema = z.object({
  building: z.number().optional(),
  space: z.number().optional(),
  power: z.number().optional(),
  science: z.number().optional(),
  jovian: z.number().optional(),
  earth: z.number().optional(),
  plant: z.number().optional(),
  microbe: z.number().optional(),
  animal: z.number().optional(),
  city: z.number().optional(),
  wild: z.number().optional(),
  event: z.number().optional(),
});
export type TagMap = z.infer<typeof TagMapSchema>;

export const RequirementSpecSchema = z.object({
  tempMin: z.number().optional(),
  tempMax: z.number().optional(),
  oxygenMin: z.number().optional(),
  oxygenMax: z.number().optional(),
  oceansMin: z.number().optional(),
  oceansMax: z.number().optional(),
  citiesMin: z.number().optional(),
  greeneriesMin: z.number().optional(),
  resourceOnSelfMin: z.number().optional(),
  tags: TagMapSchema.optional(),
  productionMin: ResourceMapSchema.optional(),
  minStock: ResourceMapSchema.optional(),
});
export type RequirementSpec = z.infer<typeof RequirementSpecSchema>;

export const CountPerSpecSchema = z.object({
  tag: TagSchema.optional(),
  tile: z.enum(['city', 'greenery', 'ocean']).optional(),
  citiesOnMars: z.boolean().optional(),
  owner: z.enum(['self', 'any', 'opponents']).optional(),
  divisor: z.number().positive().optional(),
  multiplier: z.number().optional(),
  includeThis: z.boolean().optional(),
});
export type CountPerSpec = z.infer<typeof CountPerSpecSchema>;

export const ModifierSpecSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cardDiscount'),
    amount: z.number(),
    tag: TagSchema.optional(),
    perTag: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('standardProjectDiscount'),
    project: z.string().optional(),
    amount: z.number(),
  }),
  z.object({
    kind: z.literal('standardProjectRebate'),
    amount: z.number(),
    excludeSellPatents: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('globalRequirementOffset'),
    amount: z.number(),
  }),
  z.object({
    kind: z.literal('resourceValue'),
    resource: z.enum(['steel', 'titanium']),
    bonus: z.number(),
  }),
  z.object({
    kind: z.literal('greeneryPlantCost'),
    value: z.number(),
  }),
  z.object({
    kind: z.literal('payWithHeat'),
  }),
  z.object({
    kind: z.literal('payWithCardResource'),
    cardTag: TagSchema,
    resourceType: CardResourceSchema,
    value: z.number(),
  }),
  z.object({
    kind: z.literal('protectResources'),
    resources: z.array(z.union([z.literal('plants'), CardResourceSchema])),
  }),
  z.object({
    kind: z.literal('wildTag'),
  }),
]);
export type ModifierSpec = z.infer<typeof ModifierSpecSchema>;

export type Effect =
  | { op: 'stock'; delta: ResourceMap }
  | { op: 'production'; delta: ResourceMap }
  | { op: 'scaledStock'; resource: Resource; per: CountPerSpec }
  | { op: 'scaledProduction'; resource: Resource; per: CountPerSpec }
  | { op: 'tr'; steps: number }
  | { op: 'scaledTr'; per: CountPerSpec }
  | { op: 'global'; param: 'temperature' | 'oxygen'; steps: number }
  | {
      op: 'placeTile';
      tile: string;
      rule: PlacementRule;
      raiseOxygenIfGreenery?: boolean;
      grantHexBonusProduction?: boolean;
    }
  | { op: 'draw'; count: number; tagFilter?: Tag }
  | { op: 'lookAndKeep'; draw: number; keep: number; buyCost?: number }
  | { op: 'discardAndDraw'; maxDiscard?: number; optional?: boolean }
  | { op: 'discardForMc' }
  | { op: 'fundFreeAward' }
  | { op: 'playPreludeFromDraw'; draw: number; keep: number }
  | {
      op: 'addCardResource';
      target: 'self' | 'eventCard' | 'chooseOwnCard';
      resourceType?: CardResource;
      tagFilter?: Tag;
      minExisting?: number;
      amount: number;
    }
  | {
      op: 'removeCardResource';
      target: 'self' | 'anyCard';
      resourceType?: CardResource;
      amount: number;
    }
  | { op: 'targetOpponentStock'; resource: Resource; maxAmount: number; steal?: boolean }
  | { op: 'targetOpponentProduction'; resource: Resource; amount: number; mandatory?: boolean }
  | { op: 'transientModifier'; modifier: ModifierSpec }
  | {
      op: 'chooseOne';
      title?: string;
      options: Array<{
        label: string;
        requires?: RequirementSpec;
        cost?: {
          stock?: ResourceMap;
          removeResourceOnSelf?: number;
          canUseSteel?: boolean;
          canUseTitanium?: boolean;
        };
        effects: Effect[];
      }>;
    }
  | {
      op: 'if';
      test: {
        eventCardHoldsResource?: CardResource[];
        globalNotMaxed?: 'temperature' | 'oxygen' | 'oceans';
        minResourceOnSelf?: number;
        minTags?: TagMap;
      };
      then: Effect[];
      else?: Effect[];
    };

export const EffectSchema: z.ZodType<Effect> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z.object({ op: z.literal('stock'), delta: ResourceMapSchema }),
    z.object({ op: z.literal('production'), delta: ResourceMapSchema }),
    z.object({ op: z.literal('scaledStock'), resource: ResourceSchema, per: CountPerSpecSchema }),
    z.object({
      op: z.literal('scaledProduction'),
      resource: ResourceSchema,
      per: CountPerSpecSchema,
    }),
    z.object({ op: z.literal('tr'), steps: z.number() }),
    z.object({ op: z.literal('scaledTr'), per: CountPerSpecSchema }),
    z.object({
      op: z.literal('global'),
      param: z.enum(['temperature', 'oxygen']),
      steps: z.number(),
    }),
    z.object({
      op: z.literal('placeTile'),
      tile: z.string(),
      rule: PlacementRuleSchema,
      raiseOxygenIfGreenery: z.boolean().optional(),
      grantHexBonusProduction: z.boolean().optional(),
    }),
    z.object({ op: z.literal('draw'), count: z.number(), tagFilter: TagSchema.optional() }),
    z.object({
      op: z.literal('lookAndKeep'),
      draw: z.number(),
      keep: z.number(),
      buyCost: z.number().optional(),
    }),
    z.object({
      op: z.literal('discardAndDraw'),
      maxDiscard: z.number().optional(),
      optional: z.boolean().optional(),
    }),
    z.object({ op: z.literal('discardForMc') }),
    z.object({ op: z.literal('fundFreeAward') }),
    z.object({ op: z.literal('playPreludeFromDraw'), draw: z.number(), keep: z.number() }),
    z.object({
      op: z.literal('addCardResource'),
      target: z.enum(['self', 'eventCard', 'chooseOwnCard']),
      resourceType: CardResourceSchema.optional(),
      tagFilter: TagSchema.optional(),
      minExisting: z.number().optional(),
      amount: z.number(),
    }),
    z.object({
      op: z.literal('removeCardResource'),
      target: z.enum(['self', 'anyCard']),
      resourceType: CardResourceSchema.optional(),
      amount: z.number(),
    }),
    z.object({
      op: z.literal('targetOpponentStock'),
      resource: ResourceSchema,
      maxAmount: z.number(),
      steal: z.boolean().optional(),
    }),
    z.object({
      op: z.literal('targetOpponentProduction'),
      resource: ResourceSchema,
      amount: z.number(),
      mandatory: z.boolean().optional(),
    }),
    z.object({ op: z.literal('transientModifier'), modifier: ModifierSpecSchema }),
    z.object({
      op: z.literal('chooseOne'),
      title: z.string().optional(),
      options: z.array(
        z.object({
          label: z.string(),
          requires: RequirementSpecSchema.optional(),
          cost: z
            .object({
              stock: ResourceMapSchema.optional(),
              removeResourceOnSelf: z.number().optional(),
              canUseSteel: z.boolean().optional(),
              canUseTitanium: z.boolean().optional(),
            })
            .optional(),
          effects: z.array(EffectSchema),
        }),
      ),
    }),
    z.object({
      op: z.literal('if'),
      test: z.object({
        eventCardHoldsResource: z.array(CardResourceSchema).optional(),
        globalNotMaxed: z.enum(['temperature', 'oxygen', 'oceans']).optional(),
        minResourceOnSelf: z.number().optional(),
        minTags: TagMapSchema.optional(),
      }),
      then: z.array(EffectSchema),
      else: z.array(EffectSchema).optional(),
    }),
  ]),
);

export const ActionSpecSchema = z.object({
  label: z.string().optional(),
  cost: z
    .object({
      stock: ResourceMapSchema.optional(),
      removeResourceOnSelf: z.number().optional(),
      canUseSteel: z.boolean().optional(),
      canUseTitanium: z.boolean().optional(),
    })
    .optional(),
  requires: RequirementSpecSchema.optional(),
  effects: z.array(EffectSchema),
});
export type ActionSpec = z.infer<typeof ActionSpecSchema>;

export const ObserverSpecSchema = z.object({
  on: z.enum([
    'cardPlayed',
    'tagAdded',
    'tilePlaced',
    'placementBonusGained',
    'standardProjectUsed',
  ]),
  actor: z.enum(['self', 'any']),
  where: z
    .object({
      cardType: CardTypeSchema.optional(),
      minBaseCost: z.number().optional(),
      hasNonNegativeVp: z.boolean().optional(),
      tile: z.enum(['city', 'greenery', 'ocean']).optional(),
      onMarsOnly: z.boolean().optional(),
      bonusResources: z.array(ResourceSchema).optional(),
      excludeProject: z.string().optional(),
    })
    .optional(),
  forEachMatchingTag: z.array(TagSchema).optional(),
  effects: z.array(EffectSchema),
});
export type ObserverSpec = z.infer<typeof ObserverSpecSchema>;

export const VpRuleSchema = z.union([
  z.number(),
  z.object({
    kind: z.literal('perResourceOnSelf'),
    multiplier: z.number(),
    divisor: z.number().positive().optional(),
    minResourcesForFlat: z
      .object({
        min: z.number(),
        vp: z.number(),
      })
      .optional(),
  }),
  z.object({
    kind: z.literal('perTag'),
    tag: TagSchema,
    divisor: z.number().positive().optional(),
  }),
  z.object({
    kind: z.literal('perAdjacentTile'),
    tile: z.enum(['ocean', 'city', 'greenery']),
    multiplier: z.number(),
  }),
  z.object({
    kind: z.literal('perCityInPlay'),
    divisor: z.number().positive().optional(),
  }),
]);
export type VpRule = z.infer<typeof VpRuleSchema>;

export const BespokeIdSchema = z.enum([
  'robotic_workforce',
  'search_for_life',
  'flooding',
  'land_claim',
  'insulation',
  'power_infrastructure',
  'robinson_industries',
  'unmi',
  'eccentric_sponsor',
  'ecology_experts',
]);
export type BespokeId = z.infer<typeof BespokeIdSchema>;

export const CardDefSchema = z.object({
  id: z.string().min(1),
  number: z.string(),
  name: z.string().min(1),
  set: CardSetSchema,
  type: CardTypeSchema,
  bucket: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  cost: z.number().optional(),
  startingMegaCredits: z.number().optional(),
  tags: z.array(TagSchema),
  resourceType: CardResourceSchema.optional(),
  requirements: RequirementSpecSchema.optional(),
  onPlay: z.array(EffectSchema).optional(),
  firstAction: z.array(EffectSchema).optional(),
  action: ActionSpecSchema.optional(),
  modifiers: z.array(ModifierSpecSchema).optional(),
  observers: z.array(ObserverSpecSchema).optional(),
  vp: VpRuleSchema.optional(),
  bespoke: BespokeIdSchema.optional(),
  description: z.string(),
  image: z.object({
    thumbUrl: z.string().url(),
    fullUrl: z.string().url(),
  }),
});
export type CardDef = z.infer<typeof CardDefSchema>;

export const StandardProjectDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  cost: z.number(),
  kind: z.enum(['standard_project', 'conversion']),
  description: z.string(),
  effects: z.array(EffectSchema),
});
export type StandardProjectDef = z.infer<typeof StandardProjectDefSchema>;

export const BoardHexTemplateSchema = z.object({
  id: z.string(),
  row: z.number().int(),
  col: z.number().int(),
  q: z.number().int(),
  r: z.number().int(),
  spaceType: z.enum(['land', 'ocean', 'colony']),
  volcanic: z.boolean().optional(),
  noctis: z.boolean().optional(),
  bonuses: z.array(z.enum(['steel', 'titanium', 'plants', 'draw'])),
  label: z.string().optional(),
});
export type BoardHexTemplate = z.infer<typeof BoardHexTemplateSchema>;

export const MilestoneAwardDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});
export type MilestoneAwardDef = z.infer<typeof MilestoneAwardDefSchema>;

export const BoardDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  hexes: z.array(BoardHexTemplateSchema),
  milestones: z.array(MilestoneAwardDefSchema),
  awards: z.array(MilestoneAwardDefSchema),
});
export type BoardDef = z.infer<typeof BoardDefSchema>;
