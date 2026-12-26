# Maaars

> Single-viewport physical tabletop UI and data-driven trigger engine for **Terraforming Mars** (**Base Game + Corporate Era + Prelude**).

**Live Demo:** **[https://zkristo.github.io/maaars/](https://zkristo.github.io/maaars/)**

## Workspace Packages

| Package | Role |
|---|---|
| [`packages/cards`](./packages/cards) | Zod schema, `card.schema.json`, and 268-card JSON catalog (`Base` + `Corporate Era` + `Prelude` + `Tharsis` board + Standard Projects) |
| [`packages/engine`](./packages/engine) | Pure, deterministic game engine with zero-closure serializable `PendingPrompt` / `effectStack` / `reactionQueue` state and `projectForPlayer` redaction |
| [`packages/multiplayer`](./packages/multiplayer) | Authoritative **PartyKit** room server (`MaaarsPartyServer`), `PartyTransport`, and offline/saveable `LocalTransport` (Solo, vs MarsBots, Pass & Play) |
| [`packages/web`](./packages/web) | `100vw × 100vh` single-viewport tabletop UI (`React` + `Vite` + `Tailwind CSS`), Hadronikle card scans with schematic frame fallback |

## Card & Trigger Taxonomy (268 Cards)

`258` of `268` cards (`96.3%`) run purely from declarative JSON definitions grouped by expansion and card type; only `10` outlier mechanics (`3.7%`) use the compact `bespoke` registry:

- **Bucket 1 — Pure Math (`121` cards):** Direct `onPlay` resource, production, TR, VP, and global-step deltas.
- **Bucket 2 — One-Off + Prompt (`63` cards):** Straight-line effects plus `selectSpace`, `selectOpponent`, `chooseOne`, `lookAndKeep`, or corporation `firstAction` prompts.
- **Bucket 3 — Repeatable 1/Gen Actions (`34` cards):** Declarative once-per-generation activated actions on blue cards and corporations.
- **Bucket 4 — Passive Modifiers (`20` cards):** Pull-based discount, requirement tolerance, payment override, and protection queries.
- **Bucket 5 — Derived Observers (`20` cards):** Reactive triggers (`14` self-only, `6` any-player across `oceanPlaced`, `cityPlaced`, `tagAdded(jovian)`) rebuilt from cards in play and drained in turn order.
- **Bucket 6 — Bespoke Registry (`10` cards):** `robotic_workforce`, `search_for_life`, `flooding`, `land_claim`, `insulation`, `power_infrastructure`, `robinson_industries`, `unmi`, `eccentric_sponsor`, and `ecology_experts`.

## Quickstart

Requires **Node.js 22+**.

```bash
npm install
npm run dev              # Start Vite dev server for @maaars/web
                         # Dev mode: the button on the start screen, or Shift+D in a local game.
                         # ?dev=draft opens a table straight away (names: utils/devTables.ts).
                         # Only here and on the /dev/ site, never on the live site
npm test                 # Run Vitest suites across all 4 workspaces
npm run typecheck        # Typecheck cards, engine, multiplayer, and web
npm run build            # Typecheck + build static bundle to packages/web/dist
npm run generate:catalog # Re-generate packages/cards/data/card.schema.json & verify catalog
```

## Online Multiplayer (PartyKit)

The static GitHub Pages client supports offline **Solo**, **vs MarsBots**, **Pass & Play** (with `localStorage` persistence and JSON save export/import), plus **Online Room** multiplayer via PartyKit.

To run or self-host the PartyKit server:

```bash
cd packages/multiplayer
npx partykit dev       # Local WebSocket room server (default localhost:1999)
npx partykit deploy    # Deploy maaars-party to Cloudflare Workers / PartyKit
```

Point the web client at your deployed PartyKit host either at build time with `VITE_PARTYKIT_HOST=your-worker.your-name.partykit.dev` or at runtime using the **PartyKit Server Host** field in the **Online Room** tab.

See [`PLAN.md`](./PLAN.md) for the full card taxonomy, JSON schema specification, phase loop, and architecture notes.

---

## Disclaimer

This is an unofficial, non-commercial fan project created for personal play and reference. It is not affiliated with, endorsed by, or associated with Jacob Fryxelius or FryxGames in any way. *Terraforming Mars*, its rules concepts, card names, and externally linked card scans are the property of their respective owners. Source code in this repository is licensed under the [MIT License](./LICENSE).
