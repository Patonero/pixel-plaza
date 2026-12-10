# PixelPlaza — Project Rules & Game UX Standards

## 1. UI Copy: Show, Don't Explain (Anti-AI-Bloat Rule)
- **Never add helper sentences explaining how to use obvious UI.** Cut filler like `"Click an item to use or hold it instantly"`, `"Click Bram right here to accept"`, `"Completes automatically when done!"`, `"Press L anytime"`, or multi-sentence empty-state tutorials.
- **Communicate intent through visual design** — clear icons, badges, hover states, progress counters (`0/1`), and familiar MMO conventions instead of prose.
- Keep UI labels scannable (1–3 words). Reserve full sentences strictly for **in-world NPC character dialogue** and **1-line landmark lore**.
- During E2E visual review, audit every screenshot for noisy explanatory text and trim it before shipping.

## 2. MMO Interaction & Targeting Model
- **Proximity Walk-to-Interact:** Clicking an NPC or interactive world prop walks the player into melee/talk range (`<= 76px`) via A* pathfinding and automatically triggers the interaction on arrival. Walking away (`> 115px`) auto-closes NPC dialogue.
- **Target Frame + Right-Click Context Menu:**
  - Left-clicking an avatar sets them as your active **Target** in a compact top-center **Target Frame** (scales cleanly across Players, NPCs, and future Phase 3 Mobs/Bosses).
  - Right-clicking an avatar on canvas or right-clicking the Target Frame opens a compact **Context Menu** scoped to the target's type (Players: `Wave`, `Gift`, `Friend`, `Follow`, `Mute`, `Hide`, future `Trade`; NPCs: `Talk`, `Gift`).
- **Dedicated NPC Dialogue UI:** NPC quests and conversations open in a standalone NPC dialogue window — completely separate from player inspect/moderation controls. NPCs are never given player-only actions (`Mute`, `Hide`, `Add Friend`).
- **Clear Hover & Entity Signifiers:**
  - Hovering interactive props, NPCs, or players must show unobtrusive visual feedback (pointer cursor, soft ground ring, and a crisp micro-label on hovered props) so interactables never blend into static scenery.
  - NPCs must be visually distinct from human players at a glance (warm amber nameplate & subtle ground marker vs. cool slate player plates).

## 3. Architecture & Verification
- Follow **Ponytail minimalism** (reuse existing primitives, avoid speculative abstractions, keep hot-path Canvas 2D loops allocation-free).
- Maintain Steve Krug's **85%+ open 2D world canvas** HUD budget.
- Before claiming work complete, pass `npm run typecheck`, `npm test`, `npm run build`, and live browser E2E (`tests/e2e.mjs`) with **0 console/page errors** and visually inspected screenshots.
