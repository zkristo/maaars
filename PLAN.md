# Maaars — Architecture & Implementation Plan

> Standalone, data-driven Terraforming Mars engine (**Base Game + Corporate Era + Prelude**), **single-viewport physical-style tabletop UI**, and **GitHub Pages + PartyKit multiplayer** architecture.

---

## 1. Goals & Scope

1. **Clean-Room Game Rules & Content Scope (`268` Playable Cards)**
   - **Base Game (`148` cards):** `137` Project cards + `11` Corporations (including *Beginner Corporation*).
   - **Corporate Era (`73` cards):** `71` Project cards + `2` Corporations.
   - **Prelude (`47` cards):** `7` Project cards + `35` Prelude cards + `5` Corporations.
   - **Shared Game Components:** `7` Standard Projects, `2` Standard Actions (Heat -> Temperature, Plants -> Greenery), Milestones (`5`) & Awards (`5`), and the **Tharsis** 61-hex Mars surface map plus Phobos & Ganymede off-world city slots.
   - *(Future expansions such as Hellas/Elysium boards, Venus Next, Colonies, and Turmoil remain out of scope for v1, though the board and card catalogs are structured cleanly for later expansion.)*

2. **Hybrid Trigger & Effect Architecture (Not Everything in TypeScript)**
   - Rather than ~270 imperative card classes with scattered callback methods and hardcoded card-name checks, **258 of 268 cards (`96.3%`)** are expressed as validated **JSON data** interpreted by 5 uniform engine primitives:
     1. **Direct one-off `onPlay` effects** (including resumable interactive prompts)
     2. **Repeatable 1/gen `action` declarations**
     3. **Pulled passive `modifiers`** queried on demand
     4. **Derived `observers`** rebuilt from cards in play and drained through a deterministic turn-ordered `reactionQueue`
     5. **A 10-card `bespoke` code registry (`3.7%`)** for genuinely one-of-a-kind mechanics
   - Observers are **derived on demand** from `players[*].tableau` and `corporation`, never serialized into saved state.

3. **Zero-Ops Static Hosting + Authoritative Online Multiplayer**
   - **Frontend (`packages/web`):** Static React + TypeScript + Vite + Tailwind CSS app deployed automatically to **GitHub Pages** (`https://zkristo.github.io/maaars/`). Supports **Solo**, **Pass & Play**, and **Local Bot** completely offline with `IndexedDB`/`localStorage` persistence.
   - **Online Multiplayer (`packages/multiplayer`):** **PartyKit (Cloudflare Workers / Durable Objects)** room server running the exact same pure engine, enforcing turn identity, persisting room state, and applying `projectForPlayer(state, viewerId)` so deck order and opponents' hands remain hidden over the wire.

4. **Physical-Style Single-Viewport Tabletop UI**
   - `100vw × 100vh` layout with **zero page scroll** during active gameplay.
   - Physical card feel using `cards.hadronikle.com` 800-DPI thumbnails/full-res scans with live gameplay overlays (discounted cost badge, resource tokens on cards, tapped action cube, requirement lock tooltip) plus an automatic HTML/CSS schematic card fallback (with `Prototype` typography) for offline mode or custom JSON cards.

---

## 2. Monorepo Structure (`npm workspaces`)

```text
maaars/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml         # CI tests, build, and GitHub Pages deploy
├── packages/
│   ├── cards/
│   │   ├── data/
│   │   │   ├── card.schema.json     # Generated JSON Schema for IDE autocomplete & validation
│   │   │   ├── base.projects.json   # 137 Base project cards (#001–#208 subset)
│   │   │   ├── corpera.projects.json# 71 Corporate Era project cards
│   │   │   ├── prelude.projects.json# 7 Prelude project cards (#P36–#P42)
│   │   │   ├── prelude.preludes.json# 35 Prelude cards (#P01–#P35)
│   │   │   ├── corporations.json    # 18 Corporations (Base + Corp Era + Prelude)
│   │   │   ├── standard-projects.json # 7 Standard Projects + 2 Plant/Heat Conversions
│   │   │   └── boards.json          # Tharsis 61-hex grid, bonuses, Phobos/Ganymede, M&A
│   │   └── src/
│   │       ├── schema.ts            # Zod schema + JSON Schema generator
│   │       └── index.ts             # Typed catalog loader & lookup helpers
│   ├── engine/
│   │   └── src/
│   │       ├── state.ts             # Serializable GameState, PlayerState, HexState
│   │       ├── rng.ts               # Seeded Mulberry32 PRNG stored in GameState
│   │       ├── board.ts             # Hex coordinates, neighbors, placement & adjacency rules
│   │       ├── modifiers.ts         # Pulled ModifierQuery functions
│   │       ├── observers.ts         # Derived observer matching & turn-ordered enqueueing
│   │       ├── effects.ts           # Resumable EffectRunner & PendingPrompt resolution
│   │       ├── bespoke.ts           # 10-card bespoke handler registry
│   │       ├── scoring.ts           # Endgame VP & tiebreaker calculation
│   │       ├── projection.ts        # projectForPlayer(state, viewerId) redaction
│   │       ├── step.ts              # Pure reducer: step(state, command) => { state, events }
│   │       └── __tests__/           # Comprehensive Vitest unit & integration suite
│   ├── multiplayer/
│   │   └── src/
│   │       ├── protocol.ts          # Client/Server WebSocket message types
│   │       ├── transport.ts         # Shared GameTransport (LocalTransport & PartyTransport)
│   │       └── server.ts            # PartyKit room worker (lobby, reconnects, persistence)
│   └── web/
│       └── src/
│           ├── components/          # Tabletop HUD, SVG Mars board, CardView, Dock, Modals
│           ├── hooks/               # Session store, keyboard shortcuts, hover previews
│           └── styles/              # Tabletop & physical card schematic fallback styles
├── LICENSE
├── PLAN.md
├── README.md
└── package.json
```

---

## 3. Empirical 268-Card Taxonomy & 4-Part Hybrid Engine Model

Auditing every playable card in the Base, Corporate Era, and Prelude sets yields **268 cards** that fall cleanly into **6 mutually exclusive primary engine buckets**:

| Bucket | Mechanism | Total | % | Base | Corp Era | Prelude | Engine Primitive |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **1. Pure Play & Adjust Math** | Straight-line production, stock, TR, global param, or draw N | 121 | 45.1% | 61 | 28 | 32 | Atomic `onPlay` executor; zero prompts, zero listeners |
| **2. One-Off + Single Prompt** | Tile placement (`37`), opponent target (`15`), or mode/card pick (`8`) | 60 | 22.4% | 41 | 14 | 5 | Pushes `PendingPrompt` onto `GameState` when >1 valid choice |
| **3. Repeatable 1/Gen Actions** | Tap card once per generation (`spend X -> gain Y`) | 34 | 12.7% | 21 | 12 | 1 | Listed from declarative `action`, tracked via `usedActionCardIds` |
| **4. Passive Modifiers** | Queried numbers: discounts, req +/-2, alloy value, protections | 23 | 8.6% | 9 | 10 | 4 | Pure `ModifierQuery` functions over active cards + next-card flags |
| **5. Event Observers (Triggers)** | Reacts to `cardPlayed`, `tilePlaced`, `standardProjectUsed`, etc. | 20 | 7.5% | 12 | 6 | 2 | Derived from `tableau` + `corporation`; queued in turn order |
| **6. Bespoke Code Hooks** | Truly one-of-a-kind mechanics isolated out of the schema | 10 | 3.7% | 4 | 3 | 3 | `bespokeHandlers` map keyed by card `bespoke` ID |
| **Total** | | **268** | **100%** | **148** | **73** | **47** | **96.3% pure JSON · 3.7% bespoke TypeScript hooks** |

### Deep Dive on Each Primitive

1. **Bucket 1 — Pure One-Off Math (`121` cards):**
   - Covers cards like *Algae*, *Adapted Lichen*, *Strip Mine*, *Asteroid Mining*, *Allied Banks*, and *Acquired Company*.
   - Validates `requirements` (with `ModifierQuery.getRequirementOffset`), computes payment, and executes `onPlay` steps atomically (`stock`, `production`, `scaledProduction`/`scaledStock`, `tr`, `global`, `draw`, `addCardResource` to self).

2. **Bucket 2 — One-Shot + Interactive Prompt (`60` cards):**
   - **Tile placements (`37`):** Expressive `placementRule` enum handles `standard_city`, `ocean`, `greenery`, `land_on_ocean`, `between_two_cities` (*Urbanized Area*), `volcanic` (*Lava Flows*, *Lava Tube Settlement*), `noctis` (*Noctis City*), `adjacent_to_city` (*Capital*), `adjacent_to_own_tile` (*Ecological Zone*), `adjacent_to_greenery` (*Protected Valley* / *Research Outpost* exclusion), `isolated` (*Natural Preserve*), and `mining_bonus` (*Mining Area* / *Mining Rights*).
   - **Opponent targeting (`15`):** `targetOpponentStock` and `targetOpponentProduction` automatically respect *Protected Habitats* (blocking Plant/Animal/Microbe removal) and auto-skip cleanly in solo mode or when no valid opponent target exists.
   - **Choices & Look-and-Keep (`8`):** `chooseOne` (*Artificial Photosynthesis*, *Imported Nitrogen*), `addCardResource` to any owned matching card (*CEO's Favorite Project*), and `lookAndKeep` (*Business Contacts*, *Invention Contest*).

3. **Bucket 3 — Repeatable 1/Gen Actions (`34` cards):**
   - Stored as declarative `action: { cost?, requires?, effects }`.
   - Blue/Corporation actions are automatically surfaced in the player's available action list whenever requirements and cost can be satisfied and the card ID is not in `player.usedActionCardIds`. Reset automatically during `PRODUCTION_SOLAR_PHASE`.

4. **Bucket 4 — Pulled Passive Modifiers (`23` cards):**
   - Rather than listening to events, modifiers are **pulled** at query time by `ModifierQuery`:
     - `cardDiscount` (global e.g. *Earth Catapult*, tag-filtered e.g. *Space Station* / *Earth Office* / *Teractor*, or transient next-card *Indentured Workers*)
     - `standardProjectDiscount` (*Thorgate* -3 M€ on Power Plant)
     - `globalRequirementOffset` (persistent +/-2 *Adaptation Technology*, *Inventrix*; next-card +/-2 *Special Design*)
     - `resourceValue` (+1 M€ per Steel/Titanium for *Advanced Alloys*, +1 Titanium for *PhoboLog*)
     - `greeneryPlantCost` (7 plants instead of 8 for *EcoLine*)
     - `payWithHeat` (*Helion*) and `payWithCardResource` (*Psychrophiles* microbes worth 2 M€ on Plant cards)
     - `protectResources` (*Protected Habitats*, *Pets* animal immunity)
     - `wildTag` (*Research Coordination*)

5. **Bucket 5 — Derived Event Observers (`20` cards):**
   - Split cleanly by listener scope:
     - **Any-Player Observers (`6` cards)** subscribe to only **3 events total**:
       1. `oceanPlaced` — *Arctic Algae*
       2. `cityPlaced` — *Rover Construction*, *Immigrant City*, *Pets*, *Tharsis Republic*
       3. `tagPlayed` (`jovian`) — *Saturn Systems*
     - **Self-Only Observers (`14` cards)** subscribe to:
       - `cardPlayed` / `tagAdded` — *Decomposers*, *Ecological Zone*, *Optimal Aerobraking*, *Media Group*, *Interplanetary Cinematics*, *Point Luna*, *CrediCor*, *Vitor*, *Olympus Conference*, *Mars University*, *Viral Enhancers*
       - `tilePlaced` / `placementBonusGained` — *Herbivores*, *Mining Guild*
       - `standardProjectUsed` — *CrediCor*, *Standard Technology*
   - **Placement & Self-Triggering Rule:** Project/Corporation cards are added to `player.tableau` **before** `cardPlayed` is emitted (so *Viral Enhancers*, *Olympus Conference*, and *Ecological Zone* naturally observe their own tags), while Event cards (`type: "event"`) are placed in `player.playedEvents` so their tags never remain active for future modifier queries or tag counts.
   - **Prompting Triggers:** Because triggered reactions execute through the exact same resumable `EffectRunner`, the 3 interactive observers (*Viral Enhancers*, *Mars University*, *Olympus Conference*) pause via `PendingPrompt` and resume seamlessly.

6. **Bucket 6 — The 10 Bespoke Cards (`3.7%`):**
   Isolating these 10 cards in `packages/engine/src/bespoke.ts` keeps the JSON schema small, strict, and readable:
   1. **Robotic Workforce** (`#086`) — Select a played Building card and replay its production box (`onPlay` `production` ops read straight from JSON).
   2. **Search for Life** (`#005`) — Action: spend 1 M€, reveal/discard top card, add science token if Microbe tag; flat 3 VP if `>= 1` token.
   3. **Flooding** (`#188`) — Place an Ocean tile, then optionally choose an adjacent tile owner to lose 4 M€.
   4. **Land Claim** (`#066`) — Place a player ownership marker (not a tile) reserving an empty non-reserved Mars hex.
   5. **Insulation** (`#152`) — Variable amount slider converting $X$ Heat production into $X$ M€ production.
   6. **Power Infrastructure** (`#194`) — Action with variable amount slider spending $X$ Energy to gain $X$ M€.
   7. **Robinson Industries** (`#R27`) — Corporation action: spend 4 M€ to increase any one of your tied-for-lowest productions by 1.
   8. **United Nations Mars Initiative (UNMI)** (`#R32`) — Corporation action: gated on `player.trRaisedThisGeneration`, spend 3 M€ for +1 TR.
   9. **Eccentric Sponsor** (`#P11`) — Prelude that immediately opens a nested `playCardFromHand` prompt with a temporary `-25 M€` discount.
   10. **Ecology Experts** (`#P12`) — Prelude that immediately opens a nested `playCardFromHand` prompt ignoring global requirements.

---

## 4. JSON Card Schema Specification

Why **JSON over YAML**:
1. Zero YAML parser dependency in both browser and PartyKit worker bundles.
2. No YAML 1.1 `on: -> true:` boolean key coercion pitfalls in observer definitions.
3. Native `card.schema.json` validation & IDE autocomplete directly in grouped JSON catalog files.

### Top-Level Card Shape

```jsonc
{
  "$schema": "./card.schema.json",
  "id": "string",                    // Snake-case slug, e.g. "immigrant_city"
  "number": "string",                // Official card #, e.g. "200", "P01", "R08"
  "name": "string",
  "set": "base | corpera | prelude",
  "type": "automated | event | active | prelude | corporation",
  "cost": 13,                        // Project cards only
  "startingMegaCredits": 57,       // Corporations only
  "tags": ["city", "building"],      // city | building | space | power | science | jovian | earth | plant | microbe | animal | wild | event
  "resourceType": "microbe | animal | science | fighter",
  "requirements": {
    "tempMin": -10, "tempMax": -12,
    "oxygenMin": 8, "oxygenMax": 6,
    "oceansMin": 5, "oceansMax": 4,
    "citiesMin": 3,
    "tags": { "science": 2 },
    "productionMin": { "titanium": 1 }
  },
  "onPlay": [ /* Effect[] */ ],
  "firstAction": [ /* Effect[] — Corporations only, e.g. Tharsis Republic, Valley Trust */ ],
  "action": {
    "cost": { "stock": { "energy": 6 } },
    "requires": { "resourceOnSelfMin": 1 },
    "effects": [ /* Effect[] */ ]
  },
  "modifiers": [ /* Modifier[] */ ],
  "observers": [ /* Observer[] */ ],
  "vp": 1,                           // number | { perResourceOnSelf, perTag, perAdjacentOcean, ... }
  "bespoke": "string",               // Only for the 10 Bucket-6 cards
  "image": {
    "thumbUrl": "https://cards.hadronikle.com/thumbs/...",
    "fullUrl": "https://cards.hadronikle.com/..."
  }
}
```

### Representative Card Examples

**Immigrant City (`#200` — Blue Trigger + Tile Placement):**
```json
{
  "id": "immigrant_city",
  "number": "200",
  "name": "Immigrant City",
  "set": "base",
  "type": "active",
  "cost": 13,
  "tags": ["city", "building"],
  "onPlay": [
    { "op": "production", "delta": { "energy": -1, "megacredits": -2 } },
    { "op": "placeTile", "tile": "city", "rule": "standard_city" }
  ],
  "observers": [
    {
      "on": "tilePlaced",
      "actor": "any",
      "where": { "tile": "city" },
      "effects": [{ "op": "production", "delta": { "megacredits": 1 } }]
    }
  ]
}
```

**Physics Complex (`#095` — Blue 1/Gen Action + Stored Resource VP):**
```json
{
  "id": "physics_complex",
  "number": "095",
  "name": "Physics Complex",
  "set": "base",
  "type": "active",
  "cost": 12,
  "tags": ["science", "building"],
  "resourceType": "science",
  "action": {
    "cost": { "stock": { "energy": 6 } },
    "effects": [{ "op": "addCardResource", "target": "self", "resource": "science", "amount": 1 }]
  },
  "vp": { "perResourceOnSelf": 2 }
}
```

**Earth Catapult (`#070` — Pure Passive Modifier):**
```json
{
  "id": "earth_catapult",
  "number": "070",
  "name": "Earth Catapult",
  "set": "corpera",
  "type": "active",
  "cost": 23,
  "tags": ["earth"],
  "modifiers": [
    { "kind": "cardDiscount", "amount": 2 }
  ],
  "vp": 2
}
```

**Viral Enhancers (`#074` — Self-Triggering Observer with Choice):**
```json
{
  "id": "viral_enhancers",
  "number": "074",
  "name": "Viral Enhancers",
  "set": "corpera",
  "type": "active",
  "cost": 9,
  "tags": ["science", "microbe"],
  "observers": [
    {
      "on": "tagAdded",
      "actor": "self",
      "forEachMatchingTag": ["plant", "microbe", "animal"],
      "effects": [
        {
          "op": "if",
          "test": { "eventCardHoldsResource": ["microbe", "animal"] },
          "then": [
            {
              "op": "chooseOne",
              "options": [
                { "label": "Add 1 resource to played card", "effects": [{ "op": "addCardResource", "target": "eventCard", "amount": 1 }] },
                { "label": "Gain 1 plant", "effects": [{ "op": "stock", "delta": { "plants": 1 } }] }
              ]
            }
          ],
          "else": [
            { "op": "stock", "delta": { "plants": 1 } }
          ]
        }
      ]
    }
  ]
}
```

---

## 5. Game Loop, Serializable Resolution Stack & Projection

### Macro Phase Machine

```text
LOBBY ──▶ SETUP_CHOICE (simultaneous Corp + 2 Preludes + keep cards @ 3 M€)
              │
              ▼
         PRELUDE_PHASE (turn order: each player resolves 2 Preludes + Corp firstAction)
              │
              ▼
      ┌──▶ ACTION_PHASE (turn order: 1 or 2 actions per turn, or Pass)
      │       │ (all players passed)
      │       ▼
      │   PRODUCTION_SOLAR_PHASE (energy→heat, TR+M€ & resource prod, reset 1/gen actions, rotate 1st player)
      │       │
      │       ├──[Temp < +8°C || O2 < 14% || Oceans < 9]──▶ RESEARCH_PHASE (draw 4, optional draft, buy @ 3 M€) ──┘
      │       │
      │       └──[All 3 Global Params Maxed]──▶ FINAL_GREENERY_PHASE (turn order plant conversions) ──▶ GAME_OVER
```

### Micro Resolution Stack (Zero Closures)

Upstream uses TypeScript `DeferredAction` callbacks (`andThen(() => ...)`), which cannot be serialized cleanly mid-resolution. `maaars` stores the entire resolution state as plain JSON inside `GameState`:

- `effectStack: QueuedStep[]` — LIFO/FIFO steps for the currently resolving card, action, or triggered effect.
- `reactionQueue: QueuedReaction[]` — Triggered observer steps ordered strictly **active player first, then clockwise turn order**.
- `pendingPrompt: PendingPrompt | null` — Active player choice (`selectSpace`, `selectOpponent`, `selectCard`, `chooseOption`, `selectAmount`) tagged with `playerId`.

**Deterministic `drainResolution(state)` loop:**
1. While `pendingPrompt === null`:
   - If `effectStack` is non-empty, pop the head step and execute it.
   - Else if `reactionQueue` is non-empty, promote the head reaction into `effectStack`.
   - Else resolution is complete; advance action counter / turn / phase.
2. Any step that requires player input (`placeTile` with valid spaces, `chooseOne`, `targetOpponent` with >1 target, etc.) sets `state.pendingPrompt` and returns immediately.
3. Because the entire queue is plain JSON, **PartyKit Durable Objects** and **`IndexedDB`** persist mid-trigger pauses cleanly across page reloads or reconnects, and resume deterministically on `RESPOND_PROMPT`.

### Hidden-Information Projection (`projectForPlayer`)

Before broadcasting state over WebSockets (or updating a remote/local seat view), `projectForPlayer(state, viewerPlayerId)` produces a `PlayerView`:
- Redacts `deck` and `discardPile` card IDs (exposing only counts, plus top discard if public rules require).
- Redacts every other player's `hand`, `draftHand`, and uncommitted `SETUP_CHOICE` / `RESEARCH_PHASE` selections (exposing only card counts and ready flags).
- Exposes full `tableau`, `playedEvents`, resources, productions, `pendingPrompt` target, and action log.

---

## 6. Single-Viewport Physical-Style Tabletop UI

The client (`packages/web`) locks to **`100vw × 100vh` with zero outer page scroll**:

- **Top Player Mat HUD:**
  - Active Corporation plaque, TR shield, Generation & Action counter (`1/2`), and clickable turn-order player tabs (inspect any opponent's tableau, tags, and resources).
  - Physical-style resource slots (`M€`, `Steel`, `Titanium`, `Plants`, `Energy`, `Heat`) pairing numeric stock with authentic diagonal-striped brown production boxes.
- **Left Rail (Global Parameters & Standard Projects):**
  - Stepped Thermometer (`-30°C` to `+8°C` highlighting `+0°C` ocean and heat-prod bonus thresholds), Oxygen gauge (`0%` to `14%` highlighting `+8%` temp bonus), Ocean supply (`0/9`), and 1-click Heat/Plant Conversions + Standard Projects.
- **Center Tabletop Stage (Mars Board):**
  - Shaded Mars globe SVG containing the exact 61-hex Tharsis layout + Phobos & Ganymede off-world city spots.
  - Crystal ocean, lush greenery, domed city, and special tile visuals with colored player ownership cubes and live hover preview of placement bonuses and ocean/city adjacency rebates.
  - Milestones (`0/3`) & Awards (`0/3`) plaques directly beneath the planet.
- **Right Contextual Rail (Non-Blocking Prompts & Ready Actions):**
  - **Prompt & Smart Payment Allocator:** Appears beside the map without obscuring valid hexes. Auto-allocates optimal Steel/Titanium/Heat/Microbe payment with `+ / -` steppers, previews queued triggers, and confirms in one click.
  - **Ready 1/Gen Actions Panel:** Surfaces untapped Blue/Corporation actions at the top of the rail so active engine abilities are never forgotten before passing.
- **Bottom Collapsible Dock:**
  - Tabs for **Hand**, **My Tableau**, and **Played Events**, plus filter chips (`All`, `Playable`, `Blue Actions`) and quick **Pass / End Turn**.
- **Card Rendering (`<CardView />`):**
  - Renders physical 800-DPI thumbnails from `cards.hadronikle.com` (with full-resolution hover/click lightbox) plus live gameplay overlays (discounted M€ badge, 3D resource tokens on storage cards, player color cube when 1/gen action is tapped, and requirement lock reasons).
  - Automatically falls back to a faithful HTML/CSS schematic Mars card frame (`Prototype` typography, brushed silver border, colored metallic banner, striped production box) when offline or rendering custom JSON cards.

---

## 7. Milestones & Verification Plan

### Milestone 1 — Workspace, Card Schema & 268-Card JSON Catalog
- Set up npm workspaces (`packages/cards`, `packages/engine`, `packages/multiplayer`, `packages/web`) with shared TypeScript config and Vitest runner.
- Finalize `packages/cards/src/schema.ts` and generate `card.schema.json`.
- Author complete, verified JSON catalogs for all **268 cards** (`base.projects.json`, `corpera.projects.json`, `prelude.projects.json`, `prelude.preludes.json`, `corporations.json`), `standard-projects.json`, and `boards.json` (Tharsis hex coordinates, bonuses, ocean reservations, milestones, awards).
- **Verification:** Schema validation tests pass on every card (`268/268`), verifying zero duplicate IDs/numbers, valid image URLs, and 100% manifest parity with Base + Corporate Era + Prelude.

### Milestone 2 — Deterministic Pure Engine & Full Rules Test Suite
- Implement `GameState`, seeded PRNG, Tharsis board placement & adjacency validation, `ModifierQuery`, `EffectRunner` + `PendingPrompt` stack, derived `Observers` + turn-ordered `reactionQueue`, the 10 `bespokeHandlers`, full generation loop (`SETUP_CHOICE` -> `GAME_OVER`), endgame VP/tiebreaker scoring, and `projectForPlayer`.
- **Verification:** Vitest suite covering every game phase, placement rule, payment modifier, all 20 trigger observers (including chain reactions & opponent-order priority), all 10 bespoke cards, serialization round-trips mid-prompt, and hidden-information redaction.

### Milestone 3 — Single-Viewport Physical Tabletop UI & GitHub Pages Deploy
- Build `packages/web` single-viewport UI, `<CardView />` (with Hadronikle scans + schematic fallback), interactive SVG Mars board, smart payment allocator, setup/draft modals, VP breakdown scoreboard, and `LocalTransport` (Solo, Pass & Play, Local Bot) backed by `IndexedDB`.
- Configure `.github/workflows/deploy-pages.yml` and Vite `base: '/maaars/'` for automatic deployment to `https://zkristo.github.io/maaars/`.
- **Verification:** Production Vite build succeeds cleanly (`npm run build`), UI/component tests pass, and live GitHub Pages deployment renders cleanly at desktop and tablet/mobile viewports.

### Milestone 4 — Authoritative Online Multiplayer (`PartyKit`)
- Implement `packages/multiplayer` PartyKit room worker (`server.ts`) and `PartyTransport` client adapter: create/join room codes, seat assignment + reconnect tokens, Durable Object persistence, simultaneous draft/setup locking, and filtered `PlayerView` broadcasts.
- **Verification:** Multi-client integration tests simulating full turn cycles, mid-trigger pauses, simultaneous research drafting, reconnect recovery, and verifying that hidden hands/deck state are never exposed in serialized broadcasts.
