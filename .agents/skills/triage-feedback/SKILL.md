---
name: triage-feedback
description: >-
  Interactively triage unresolved PixelPlaza player feedback from production SQLite,
  cluster and cross-reference reports against GitHub issues and the codebase, brainstorm
  dispositions with the user, and apply approved GitHub/DB updates. Use when the user
  asks to triage, review, or process player or beta feedback.
---

# PixelPlaza Feedback Triage Skill

Turn raw `beta_feedback` rows into crisp, evidence-backed decisions without letting GitHub Issues rot into an uncurated wish list.

## Hard Guardrails
1. **Read-only until Step 4:** Always open SQLite with `{ readOnly: true }` during Pull. Never `DELETE` feedback rows — only stamp `resolved_at` (reversible in `/admin`).
2. **No silent mutations:** Never run `gh issue create`, `gh issue comment`, or SQLite `UPDATE` without showing the exact execution plan and getting explicit user approval.
3. **Strip PII on public GitHub:** Before creating or commenting on any GitHub issue, strip `user_id`, raw `user_agent` strings (summarize as e.g. `Chrome / Windows, 1905x1062` only when relevant to a bug), emails/tokens, and player `username` (unless the user explicitly opts in).
4. **Verify against `main` before filing:** Always check `created_at` against recent commits, releases, and closed issues so already-fixed bugs are marked `Already Fixed` instead of duplicated.
5. **Respect `AGENTS.md`:** Keep UI/UX proposals aligned with PixelPlaza's Show-Don't-Explain rule, 85%+ open canvas HUD budget, and Ponytail minimalism.

---

## Step 1 — Pull (Read-Only)

1. **Fetch unresolved production feedback** (or local `./data/pixel-plaza.sqlite` if requested):
   ```powershell
   flyctl ssh console -a pixel-plaza -C "node -e \"const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/pixel-plaza.sqlite',{readOnly:true});console.log(JSON.stringify(db.prepare('SELECT id,username,room_id,category,message,viewport,user_agent,created_at FROM beta_feedback WHERE resolved_at IS NULL ORDER BY created_at ASC').all()))\""
   ```
   If 0 rows return, report **Inbox zero** and stop.

2. **Fetch GitHub backlog context:**
   ```powershell
   gh issue list --state open --limit 100 --json number,title,labels,url
   gh issue list --state closed --limit 40 --json number,title,closedAt,url
   ```

3. **Optional error logs** (only when feedback mentions crashes, freezes, disconnects, or blank screens):
   ```powershell
   flyctl logs -a pixel-plaza --no-tail | Select-String -Pattern '"client_error"|"server_error"|"server_crash"' | Select-Object -Last 30
   ```

---

## Step 2 — Pre-Analyze & Cluster (Before Presenting)

Do the legwork silently before interrupting the user:

1. **Split & cluster by root cause:** Split multi-topic messages into atomic items and group related reports into one cluster. Count unique players, not volume.
2. **Separate Symptom from Prescription:** Identify what the player *felt* (trust this) separately from what they *prescribed* (evaluate against cozy + combat pillars).
3. **Cross-reference GitHub & codebase:**
   - Matches an **open issue** → recommend `+1 Existing` (`gh issue comment`).
   - Fixed in a recent commit/release after `created_at` → recommend `Already Fixed`.
   - Novel bug or mechanic tweak → grep/read the relevant file(s) (`client/`, `server/`, `shared/`) to verify whether the behavior is real and note exact `file:line` context.
4. **Assign one disposition + priority (`P0`–`P3`):**

| Disposition | When to use | Action on approval |
|---|---|---|
| `Create Bug` | Verified defect not in open issues | `gh issue create` (`bug`, `player-feedback`) + resolve DB row |
| `Create Feature` | Scoped QoL/balance/feature aligned with current direction or quick win | `gh issue create` (`enhancement`/`ux`/`balance`, `player-feedback`) + resolve DB row |
| `+1 Existing` | Same root cause as an open issue | `gh issue comment` with anonymized context + resolve DB row |
| `Already Fixed` | Resolved in `main` or a release after `created_at` | Resolve DB row (optional `📢` patch-note bullet) |
| `Needs Repro` | Plausible bug, insufficient signal/repro | Leave unresolved (or note in triage) until 2nd report/error |
| `Parking Lot` | Valid long-term idea off current roadmap | Append to `docs/feedback-parking-lot.md` (keep out of Issues) + resolve DB row |
| `Won't Fix` | Intentional design or conflicts with cozy/combat pillars | Resolve DB row with 1-line rationale |
| `Noise / Thanks` | Pure praise, spam, or duplicate submission | Resolve DB row |

**Priority Tiers:** `P0` crash/data loss/exploit (hotfix now) · `P1` core loop/FTUE blocker (current sprint) · `P2` non-blocking bug/balance/milestone QoL (1–2 weeks) · `P3` minor polish/quick-win (<30 min pull forward; otherwise park).

---

## Step 3 — Interactive Review & Brainstorm (Decision Gate)

1. Show a compact numbered overview table (`#`, category, room, summary, codebase finding, recommended disposition & priority).
2. Group obvious items (e.g. `Already Fixed`, clear `P1`/`P2` bugs, long-term `Parking Lot` ideas) so the user can **batch-approve** them (e.g. *"approve bugs 1–2, park 6–8, let's brainstorm 3 & 4"*) and spend time discussing interesting design tradeoffs.
3. For each item approved for a GitHub issue, keep the draft issue terse and technical (matching repo style): **Context/Symptom**, **Codebase Finding (`file:line`)**, **Scope / Proposed Fix**, and **Done When** (tests + verification gate).

---

## Step 4 — Execute (Only After Explicit User Approval)

Print a compact **Execution Plan** listing exact GitHub creations/comments, parking-lot additions, and exact `beta_feedback.id` rows to resolve, then execute once confirmed:

1. **GitHub issues/comments:** Always pass bodies via `--body-file` (or Node `execFileSync`) rather than inline PowerShell double-quoted strings so markdown backticks never get mangled:
   ```powershell
   gh issue create --title "..." --body-file <file> --label "player-feedback,bug"
   gh issue comment <num> --body-file <file>
   ```
2. **Resolve approved prod DB rows** (never delete; use `busy_timeout=5000`):
   ```powershell
   flyctl ssh console -a pixel-plaza -C "node -e \"const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/pixel-plaza.sqlite');db.exec('PRAGMA busy_timeout=5000;');const ids=['<id1>'];const now=Date.now();const stmt=db.prepare('UPDATE beta_feedback SET resolved_at=? WHERE id=? AND resolved_at IS NULL');let n=0;for(const id of ids){n+=Number(stmt.run(now,id).changes);}console.log('Resolved:',n,'of',ids.length);\""
   ```
3. **Verify & summarize:** Confirm `Resolved: N of N`, print every created/updated GitHub issue URL, remaining unresolved count, and optional `📢` patch-note bullets for player-reported fixes.
