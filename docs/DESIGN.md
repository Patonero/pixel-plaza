# PixelPlaza — Design Document

> **Tagline:** *Walk around. Say hi. Hang out in 2D.*
> **Genre:** Non-combat 2D social hangout ("cozy browser MMO")
> **Status:** v0.1 MVP in active development

---

## 1. Vision & Goals

PixelPlaza is a lightweight, zero-friction browser hangout where people log in with Discord (or jump in as a guest), pick one of the seeded avatars, walk around a cozy 2D town square, and chat in real time via floating speech bubbles and a compact chat log.

### MVP Scope (v0.1)
- **Discord OAuth2 Authentication** (plus a zero-friction **Guest Mode** fallback so local demos work immediately before Discord credentials are added).
- **Seeded Starter Avatars (6 presets)** rendered procedurally on canvas with walk-cycle bobbing, directional facing, shadows, and distinct silhouettes/accessories (plus Discord avatar badge support).
- **Interactive 2D Plaza World** with distinct social zones (*Central Fountain*, *Campfire Circle*, *Café Terrace*, *Arcade Nook*, *Sakura Park*), smooth click-to-walk & WASD/arrow movement, obstacle collision, and ambient details (flickering fire, shimmering fountain ripples, drifting petals).
- **Real-Time Multiplayer** over WebSockets: live presence, smooth position interpolation, live avatar switching, floating speech bubbles, quick emotes (`👋 ❤️ 😂 ✨ 🎉`), and a collapsible chat history drawer.
- **Seeded Resident NPCs (3 ambient avatars)** that casually stroll between plaza landmarks and drop cozy greeting bubbles so the plaza feels alive even when testing solo.

---

## 2. UI/UX Principles — Steve Krug's *"Don't Make Me Think!"*

Every interface decision maps directly to Krug's core usability laws:

| Principle | How PixelPlaza Applies It |
| :--- | :--- |
| **1. Don't Make Me Think (Self-Evident UI)** | The login screen renders *over the live animated 2D plaza*, immediately showing what the app is without reading a single paragraph. One unmistakable primary CTA (**Continue with Discord**) and one clear secondary CTA (**Play as Guest**). |
| **2. Design for Scanning, Not Reading** | No tutorial modals or instruction walls. Once in-world, a tiny 3-chip hint pill (`Click or WASD to walk` · `Enter to chat` · `1–5 Emotes`) sits quietly at the top and auto-dismisses once you move. |
| **3. Clear Visual Hierarchy & Conventions** | **85%+ of the viewport belongs to the 2D world.** Controls live at expected edges: room/online count (top-left), your avatar & switcher (top-right), chat log toggle (bottom-left), and a classic single-line chat bar + emote buttons (bottom-center). |
| **4. Make Clickable Things Obvious** | Hovering the ground shows a subtle destination reticle; clicking spawns an expanding walk-target ripple. Avatar cards in the 1-click switcher highlight on hover and apply **immediately**—no "Save/Apply" step. |
| **5. Omit Needless Words** | All UI chrome uses 1–3 word labels. No "happy talk", no welcome paragraphs, no confirmation dialogs for reversible actions like changing avatars. |
| **6. Preserve the User's Goodwill** | Keyboard shortcuts never hijack typing: `WASD`/arrows move the avatar only when the chat input isn't focused, `Enter` focuses chat (and sends + returns focus to the world). If Discord OAuth isn't configured in `.env` yet, Guest Mode still works seamlessly with a clear non-blocking setup hint. Auto-reconnect handles temporary drops gracefully. |
| **7. Trunk Test (Instant Orientation)** | At any moment you can see: *Where am I?* (**Sunbeam Plaza** + online count), *Who am I?* (highlighted nameplate + top-right chip), and *What can I do here?* (click ground to move, bottom bar to speak/emote). |

### Screen Layout Wireframe

```text
+-------------------------------------------------------------------+
| [● Sunbeam Plaza · 4 online]              [Avatar Chip v] [Mute]  |
|                 (fading hint: Click/WASD · Enter · 1-5)           |
|                                                                   |
|                      2D LIVE PLAZA CANVAS                         |
|           (Fountain, Campfire, Café, Arcade, Avatars,             |
|                   Floating Speech Bubbles)                        |
|                                                                   |
|  [Chat Log (collapsible)]                                         |
|  +-----------------------+                                        |
|  | Milo: Welcome to...   |                                        |
|  | You: Hey everyone!    |                                        |
|  +-----------------------+                                        |
|            [ Say something...          ] [Send] [👋][❤️][😂][✨][🎉] |
+-------------------------------------------------------------------+
```

---

## 3. Technical Architecture (2026 Modern Web Stack)

```mermaid
flowchart LR
  subgraph Client["client/ (React 19 + Vite 6 + Tailwind v4)"]
    UI["Krug HUD Overlay"]
    Canvas["60fps HTML5 2D Canvas Engine"]
    WSClient["WebSocket Sync Client"]
  end

  subgraph Shared["shared/ (TypeScript)"]
    Types["Protocol & State Types"]
    Avatars["Seeded Avatar Catalog"]
    World["Map Layout & Collision"]
  end

  subgraph Server["server/ (Node 22 + Hono + ws)"]
    Auth["Discord OAuth2 + HMAC Sessions"]
    Room["Realtime Plaza Room & NPC Loop"]
  end

  Discord["Discord OAuth2 API"]

  Client --> Shared
  Server --> Shared
  WSClient <-->|JSON WS Events| Room
  UI -->|Cookie Auth| Auth
  Auth <-->|OAuth2 Code Flow| Discord
```

### Stack Choices
- **Frontend**: React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), native HTML5 2D Canvas (HiDPI DPR-scaled, zero heavy game-engine bundle bloat).
- **Backend**: Node.js 22, Hono 4 (`@hono/node-server`), `ws` for low-latency WebSockets, `zod` for strict runtime message validation.
- **Auth**: Standard Discord OAuth2 Authorization Code flow (`identify` scope) with CSRF `state` verification and HMAC-SHA256 signed `HttpOnly` session cookies (`crypto.timingSafeEqual`).
- **Testing**: Vitest for unit & integration tests (collision math, session signing, realtime room logic).

---

## 4. World & Seeded Avatars

### Seeded Selectable Avatars (6 Presets)
1. **Sprout** — Sage hood, leafy sprout antenna, warm cream scarf.
2. **Cosmo** — Deep indigo jacket, star visor, cyan boots.
3. **Mochi** — Pastel rose beanie with cat ears, cozy sweater.
4. **Cinder** — Amber adventure cloak, brass goggles, charcoal boots.
5. **Breeze** — Sky-blue cardigan, round glasses, mint satchel.
6. **Pixel** — Violet hoodie, retro pixel headphones, neon sneakers.

### Seeded Plaza Residents (Ambient NPCs)
1. **Milo (Barista)** — Hangs out near the *Café Terrace*, greets newcomers.
2. **Pip (Explorer)** — Strolls between the *Central Fountain* and *Sakura Park*.
3. **Nova (Stargazer)** — Relaxes by the *Campfire Circle* with cozy quips.

### Plaza Zones (1200 × 800 logical world)
- **Central Fountain** (center) — Gathering hub & spawn perimeter.
- **Campfire Circle** (bottom-left) — Warm flickering fire + sitting logs.
- **Café Terrace** (top-left) — Striped awning, bistro tables, warm lights.
- **Sakura Park** (top-right) — Blossoming trees, wooden bench, drifting petals.
- **Arcade Nook** (bottom-right) — Glowing retro cabinets & neon rug.

---

## 5. Realtime Protocol (`shared/protocol.ts`)

### Client → Server
- `move`: `{ type: 'move', x: number, y: number, facing: Direction }` (validated & clamped server-side)
- `chat`: `{ type: 'chat', text: string }` (trimmed, max 160 chars, rate-limited)
- `emote`: `{ type: 'emote', emote: EmoteId }`
- `avatar`: `{ type: 'avatar', avatarId: AvatarId }`

### Server → Client
- `welcome`: `{ type: 'welcome', selfId, players, chatHistory }`
- `player_join`: `{ type: 'player_join', player }`
- `player_leave`: `{ type: 'player_leave', id }`
- `player_move`: `{ type: 'player_move', id, x, y, facing }`
- `player_avatar`: `{ type: 'player_avatar', id, avatarId }`
- `chat`: `{ type: 'chat', message }`
- `emote`: `{ type: 'emote', id, emote, timestamp }`

---

## 6. Discord OAuth2 Setup

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Under **OAuth2 → Redirects**, add:
   `http://localhost:3001/api/auth/discord/callback`
3. Copy `.env.example` to `.env` and set:
   - `DISCORD_CLIENT_ID`
   - `DISCORD_CLIENT_SECRET`
   - `SESSION_SECRET` (any random 32+ char string)
4. Restart the dev server — **Continue with Discord** becomes active automatically!

---

## 7. Future Roadmap (Ready for GitHub Issues)

- [ ] **Issue #1: Persistent User Profiles (SQLite/Drizzle)** — Save chosen avatar, bio, and custom name colors per Discord ID.
- [ ] **Issue #2: Multi-Room Portals** — Walk through edge portals to switch between *Sunbeam Plaza*, *Rooftop Lounge*, and *Cozy Library*.
- [ ] **Issue #3: Proximity Voice / Spatial Audio Chimes** — Soft footstep/bubble chimes and optional proximity chat radius.
- [ ] **Issue #4: Custom Avatar Wardrobe** — Mix-and-match hats, outfits, accessories, and unlockable badges.
- [ ] **Issue #5: Interactive Props** — Sit on benches/logs, toggle jukebox tracks at the Café, and play mini-games at the Arcade Nook.
- [ ] **Issue #6: Moderation & Room Links** — Invite links, mute/block controls, and Discord role badges.
