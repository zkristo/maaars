# Maaars

> Single-viewport physical tabletop UI and data-driven trigger engine for **Terraforming Mars** (**Base Game + Corporate Era + Prelude**).

## Architecture Overview

- **Data-Driven Card Catalog (`packages/cards`):** `258` of `268` cards (`96.3%`) expressed in schema-validated JSON grouped by set and card type, leaving only `10` truly unique outlier cards in a compact `bespoke` registry.
- **4-Part Hybrid Deterministic Engine (`packages/engine`):**
  1. Direct straight-line `onPlay` effect runner with a closure-free, JSON-serializable `PendingPrompt` stack
  2. Declarative 1/gen repeatable `action` entries
  3. On-demand `ModifierQuery` functions for discounts, requirement shifts, payment overrides, and protections
  4. Derived `Observers` rebuilt from cards in play (`tableau` + `corporation`) and drained via a deterministic turn-ordered `reactionQueue`
- **Single-Viewport Physical Tabletop UI (`packages/web`):** `100vw × 100vh` React + TypeScript + Tailwind CSS interface designed for zero-scroll play, combining physical-style player mats, an interactive SVG Mars globe hex map, smart resource payment steppers, and card rendering via [tm.hadronikle.com](https://tm.hadronikle.com/) thumbnails (with an HTML/CSS schematic card fallback).
- **GitHub Pages + Authoritative Online Multiplayer (`packages/multiplayer`):** Static GitHub Pages hosting (`https://zkristo.github.io/maaars/`) for offline Solo, Local Bot, and Pass-and-Play, paired with **PartyKit** (Cloudflare Workers / Durable Objects) for real-time online rooms with hidden-hand redaction.

See [`PLAN.md`](./PLAN.md) for the full card taxonomy, JSON schema specification, phase loop, and implementation milestones.

---

## Disclaimer

This is an unofficial, non-commercial fan project created for personal play and reference. It is not affiliated with, endorsed by, or associated with Jacob Fryxelius or FryxGames in any way. *Terraforming Mars*, its rules concepts, card names, and externally linked card scans are the property of their respective owners. Source code in this repository is licensed under the [MIT License](./LICENSE).
