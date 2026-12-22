# Combat HUD Redesign — Implementation Spec (for AGY)

## 1. Design Goal

Decouple the bottom-center combat box and chat input into an **edge-anchored, frameless MMO HUD** that reclaims \~65px of southern playfield visibility, unifies chat + input in the bottom-left, moves static reference info (`Title`, `PWR/HST/SPR`, weapon levels) out of combat space, and introduces clean, timescale-separated slots for buffs, debuffs, party frames, and boss bars.

---

## 2. HUD Zones & Placement Rules

### A. Top Utility Bar (Existing — Minor Addition)

* Keep the existing slim translucent bar (`#131722` @ \~85% opacity).
* **Profile Chip (`localhost ▾`):** Clicking opens a compact popover showing equipped **Title** (`Eclipse Victor`) and **Gear Stats** (`PWR / HST / SPR`). Remove both from the bottom combat bar.

### B. Contextual Dungeon & Group Zones (Hidden in Solo Overworld)

* **Top-Center Boss & Dungeon Strip:**
  * Slim status pills (`Room 3/6`, shared lives `❤️❤️❤️`, active timer `06:42`).
  * Boss HP bar + thin amber Poise/Stagger bar + mirrored target debuff chips (`Mark`, `Burn`, `Slow`).
* **Top-Left Party Stack:**
  * Compact teammate rows (`Avatar`, `Name`, thin emerald HP bar).
  * When a teammate enters `DOWNED`, highlight their row with a pulsing rose border and `DOWNED` badge.
* **Top-Right Persistent Run Boons Shelf:**
  * Anchored directly beneath the Sunbeams/Profile cluster, growing **right-to-left**.
  * Shows 15-minute dungeon merchant boons as compact `36×36px` icons with stack badges (`×2`). Show exact multiplier math only on hover.

### C. Bottom-Left Unified Chat & Input Dock

* Dock the `Room · Message...` input directly inside the bottom of the chat panel.
* Replace the 5 floating emote buttons with a single `☺` emote popover button.
* Auto-fade panel to `opacity: 0.5` when unfocused; snap to `opacity: 1` on hover, focus, or when `Enter` is pressed.

### D. Bottom-Center Frameless Combat Cluster (Flush to Bottom Edge)

Drop the large enclosing dark container; float crisp tiles directly over the playfield:

1. **Timed Effects Row (Directly above vitals; collapses to `0px` when empty):**
   * **Left-aligned (growing right):** Positive timed buffs (emerald/gold `1.5px` border, e.g., `Haste`, `Stoke`, `Fortune ×3`).
   * **Right-aligned (growing left):** Negative timed debuffs (red `1.5px` border, e.g., `Snare`, `Burn`).
   * Each `28×28px` icon renders a dark conic-gradient radial sweep, bold bottom-right timer (`4s`) or stack count (`×3`), and pulses when `<= 2s` remain.
2. **Floating Contextual Weapon Gauge:**
   * Appears directly above the HP bar only when the active weapon has a resource (e.g., Hammer's 3 Furnace Maw Heat pips, glowing orange at `3/3`).
3. **Vitals Row:**
   * Wide **HP bar** (`~65%` width, emerald fill; pulses red border below `30%` HP).
   * **Stamina / Guard bar** (`~35%` width, cyan/sky fill).
4. **Action Row:**
   * **Asymmetric Weapon Switcher:** Active weapon at full height (`58px`, gold border) + offhand weapon slightly smaller/dimmer (`48px`) beside it. Remove weapon levels (`Lv. 55`) from combat.
   * **Hero `Q` & `R` Ability Tiles:** Large `58×58px` squares with conic-gradient cooldown sweeps, bold numeric countdowns, and a brief gold border flash when coming off cooldown.
   * **Compact Utility Chips:** Remove `LMB Cleave` from the bar. Stack `RMB 🛡️` and `SPC 💨` as two compact `26px`-tall chips on the right.

### E. Bottom-Right Minimal Controls

* Keep a single `Controls (?)` button that opens a clean keybind popover (`LMB`, `RMB`, `SPACE`, `Q/R`, `1/2`, `ENTER`).

---

## 3. World-Space / Diegetic Rules

* **Target Debuffs:** Render tiny `16×16px` debuff icons (`Mark`, `Burn`, `Slow`) directly beneath enemy world-space HP bars (and mirror on the Top-Center Boss bar).
* **Sub-Second Player States (`parry_window`, `invuln`, `stunned`):** Do **not** spawn HUD icons for sub-second windows; communicate via sprite rim flash or overhead VFX.

---

## 4. Acceptance Criteria

1. Bottom-center combat cluster sits flush to the bottom edge with no chat bar underneath it.
2. Chat log, text input, and `☺` emote popover are unified in the bottom-left dock and fade when unfocused.
3. Timed buffs (left) and debuffs (right) sit above HP/Stamina with radial sweeps and collapse to `0px` when empty.
4. Persistent dungeon Run Boons render in the top-right shelf with stack badges and hover tooltips, separate from timed combat effects.
5. `Q` and `R` are prominent `58×58px` tiles with radial cooldown sweeps; `LMB` is removed and `RMB`/`Space` are compact utility chips.
6. Title and `PWR/HST/SPR` stats are accessible via the top-right Profile popover and removed from the combat bar.