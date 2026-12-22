# Armory UI Redesign — Implementation Spec (for AGY)

## 1. Goal

Replace the stacked, duplicated Weapon 1 / Weapon 2 picker in the Armory modal with a **Loadout Header + Master–Detail Workspace**. Players see both equipped weapons and their `Q`/`R` bindings at a glance at the top, and edit one slot at a time below—eliminating duplicate weapon lists, redundant `Q`/`R` summary bars, and error-red slot styling.

---

## 2. Layout & Visual Tokens

* **Color Palette:**
  * Modal background: `#171a24`
  * Card / row surface: `#1e2230` (hover `#24293a`)
  * Subtle borders: `#2d3348`
  * Active focus / `Q` / `R` / `Save`: Warm gold `#f5c518`
  * Slot 2 badge & subtle outline: Cool muted blue `#60a5fa` (**never** use red for Slot 2)
* **Modal Shell:** Max-width `740px`, centered over blurred backdrop, closes on `×` or `Escape` (discarding unsaved draft changes).
* **Loadout Header Strip (Always Visible):**
  * Two side-by-side slot cards (`Slot 1` and `Slot 2`) separated by a circular `⇄` swap button.
  * Active editing slot gets a gold border, subtle gold tint, and `Editing` tag.
  * Each card shows: Slot badge (`1` / `2`), weapon emoji + name, rank pill (`R54`), and compact `Q` / `R` binding summary.
* **Two-Column Workspace:**
  * **Left Rail (`~220px`):** Dynamic header `EQUIP TO SLOT 1` / `EQUIP TO SLOT 2`, followed by a single vertical scrollable list of all weapons (emoji, name, optional `1`/`2` slot badge, right-aligned `R#`).
  * **Right Panel (`flex-1`):** Selected weapon emoji + name + `Rank X` pill, slim `3px` XP progress bar, 1-line role subtitle, and 3 stacked horizontal ability rows.
  * **Ability Rows:** Left side shows ability emoji, name, cooldown pill (`10s`), and 1-line description. Right side shows `[Q]` and `[R]` square keycap buttons (`40×36px`).

---

## 3. State & Interaction Rules

* **Draft vs. Saved State:**
  * Hold local `draftState = { slots: [weaponId1, weaponId2], bindings: Record<weaponId, { q: abilityId, r: abilityId }> }`.
  * Persist per-weapon `Q`/`R` bindings when switching weapons (switching off Glaive and back remembers its last picks).
  * `Save` commits one atomic payload to the server; disabled/muted when clean, bright gold with unsaved indicator when dirty. Show `Reset` only when dirty.
* **Zero Dead Clicks:**
  * Clicking a weapon already equipped in the *other* slot cleanly swaps Slot 1 and Slot 2 (preserving each weapon's bindings), matching the center `⇄` button.
* **Clean `Q`/`R` Swapping:**
  * Clicking `[Q]` on an ability currently bound to `R` swaps `Q` and `R` (never leaves a key unbound).
* **Rank Unlocks:**
  * Keep all 3 ability rows visible so players see upcoming unlocks.
  * If `weapon.rank < ability.unlockRank` (Rank 1 = always, Rank 2 = 2nd, Rank 4 = 3rd), dim the row and replace `[Q]` `[R]` with a single `🔒 Rank X` pill.

---

## 4. Acceptance Criteria

1. All 7 weapons render in a single left-rail list with no awkward wrapping; adding an 8th+ weapon scrolls cleanly.
2. Both equipped weapons and their `Q`/`R` bindings remain visible in the top Loadout Header while editing either slot.
3. Clicking the other slot's weapon or the `⇄` button swaps Slot 1 and Slot 2 without losing per-weapon `Q`/`R` bindings.
4. Clicking `[Q]` on an `R`-bound ability swaps `Q` and `R`.
5. Locked abilities display dimmed with `🔒 Rank 2` / `🔒 Rank 4` and cannot be bound.
6. `Save` is disabled until changes are made, commits atomically, and `Escape` / `×` closes cleanly.