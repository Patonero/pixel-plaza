# Weapon spec template

Copy the blank template into a new issue (or a new doc) for each weapon. Fill in what matters to you. Write **"your call"** for anything Claude may decide.

Give the whole spec before implementation starts: a mid-build rework throws work away. Intent and rough words ("slow", "huge", "a bit shorter than the sword") are enough; exact numbers get retuned in the tuning panel anyway. Section 2 (balance target) is the hardest part to guess, so please never skip it.

A worked example from the Raven Glaive (v0.6.0) follows the blank template.

---

## Blank template

### 1. Identity
- **Name:** (original; no franchise names)
- **Role, one line:**
- **Feel / references:** (pictures, games, "feels like ...")

### 2. Balance target
- **Compared to the current weapons** (sword, blaster, bomb, staff, axe, glaive):
  - Damage:
  - Reach:
  - Speed:
  - Risk (how punishable a miss is):
- **Beats:**
- **Loses to:**

### 3. Inputs
RMB (shield) and Space (dodge) are shared by all weapons. A weapon defines:

| Input | Move | Notes |
| --- | --- | --- |
| LMB tap, combo step 1 | | |
| LMB tap, combo step 2 | | |
| LMB tap, combo step 3 | | (2 steps is fine too) |
| LMB hold (charge) | | |
| LMB during or right after a dodge (dash attack) | | (optional) |

Ranged weapons: describe the shot, the reload or ammo, and the charged shot instead of the combo steps.

### 4. Each move
One row per move. Words or numbers.

| Move | Wind-up / recovery | Reach | Arc | Damage | Knockback | Poise damage | Special rule |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

### 5. Abilities (3)
One is always available, one unlocks at mastery rank 2, one at rank 4.

| Unlock | Name | Emoji | Cooldown | What it does | Tooltip line (what + when to use) |
| --- | --- | --- | --- | --- | --- |
| Always | | | | | |
| Rank 2 | | | | | |
| Rank 4 | | | | | |

### 6. Visuals
- **How it is held at rest** (which hand, angle, which way a blade or hook faces):
- **Swing arcs and trails:**
- **Hit particles** (per zone, if any):
- **Icon emoji:** (widely supported; avoid Emoji 15+)
- **Sounds:**

### 7. Fixed vs. flexible
- **Must keep:**
- **Can change while tuning:**

### 8. Test scenario
- One or two concrete situations, for example "2 players vs the Crypt boss: the X player should ...".

---

## Worked example: Raven Glaive (as shipped in v0.6.0)

### 1. Identity
- **Name:** Raven Glaive (the first draft used a franchise name and was renamed)
- **Role:** spacing polearm. It controls the distance to enemies and punishes those that come too close.
- **Feel:** long sweeping arcs, a sharp thrust finisher, a slide-in lunge after a dodge.

### 2. Balance target
- **Damage:** about sword level at the blade (82.5 DPS; sword 83.2, axe 88.2). The haft is weaker (56.7 DPS).
- **Reach:** the longest melee reach: 140–168 px (sword 90–108 px, axe 104–112 px).
- **Speed:** slower than the sword: 440–600 ms recovery per step (sword 220–480 ms).
- **Risk:** enemies inside the blade zone take haft hits, which do less damage.
- **Beats:** groups at mid range, enemies that rush in.
- **Loses to:** enemies hugging the player, fast ranged enemies.

### 3. Inputs

| Input | Move | Notes |
| --- | --- | --- |
| LMB 1 | Sweep | arc runs clockwise on screen |
| LMB 2 | Reverse Sweep | arc runs counter-clockwise |
| LMB 3 | Snap Thrust | narrow, longest reach, always a blade hit |
| LMB hold | Butt-End Shove | short arc, heavy push, short stun |
| LMB during or ≤ 250 ms after a dodge | Sliding-Grip Lunge | dash attack |

### 4. Each move

| Move | Recovery | Reach | Arc (half-angle) | Damage | Knockback | Poise | Special rule |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sweep | 440 ms | 140 px | 70° | 22 | 30 | 9 | Dual zone: the outer 40% of the reach is blade; inside it is haft (×0.45 damage, ×2.2 knockback, ×0.6 poise) |
| Reverse Sweep | 480 ms | 140 px | 70° | 24 | 34 | 10 | Same zones |
| Snap Thrust | 600 ms | 168 px | 12° | 36 | 60 | 16 | Always a blade hit |
| Sliding-Grip Lunge | 460 ms | 150 px (+60 px lunge) | 14° | 30 | 50 | 14 | Only during or right after a dodge |
| Butt-End Shove | 260 ms | 80 px | 60° | 12 | 140 | 20 | Stun = parry stun × 0.4; charge time 120 ms |

Combo window 820 ms. All values are knobs in the combat tuning panel (`COMBAT_TUNING.glaive`, `GLAIVE_COMBO_STEPS`).

### 5. Abilities

| Unlock | Name | Emoji | Cooldown | What it does | Tooltip line |
| --- | --- | --- | --- | --- | --- |
| Always | Pole Vault | 🤸 | 7 s | Vault up to 170 px toward the aim point; untouchable for 350 ms | Vault toward the aim point, untouchable mid-air. Escape or re-space. |
| Rank 2 | Raven Call | 🪶 | 10 s | 85 px zone up to 180 px away for 4 s; 6 damage every 0.5 s; marks enemies | Ravens strike an area and mark enemies inside. Mark, then sweep them. |
| Rank 4 | Fortune's Roll | 🎲 | 12 s | Roll 1–6; the next 3 glaive hits deal ×0.5 / 0.75 / 1 / 1.25 / 1.5 / 2 | Roll a die: your next 3 hits deal ×0.5 to ×2. Gamble before a big combo. |

### 6. Visuals
- **At rest:** held upright beside the avatar, with the curved blade hooking away from the head. This was fixed after the first playtest; the spec did not say it.
- **Trails:** only the outer blade leaves a trail.
- **Hit particles:** different for blade hits and haft hits.
- **Icon:** 🌙 (🐦‍⬛ was dropped because it needs Emoji 15).

### 7. Fixed vs. flexible
- **Must keep:** the dual-zone sweep, the 3-hit combo order, the dash lunge, the shove.
- **Flexible:** all numbers, the ability set.

### 8. Test scenario
- Lantern Grove slimes: sweeps keep a group at the blade edge; a slime that gets inside takes a haft hit and is pushed back out to blade range.
- The weapon can be tested at the Grove Armory (next to the spawn point) during the alpha.
