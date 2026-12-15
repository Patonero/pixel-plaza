# PixelPlaza

> *Walk around. Say hi. Hang out in 2D.*

A cozy 2D multiplayer browser hangout with opt-in action-combat adventure zones, built with modern TypeScript web tech (**React 19**, **Vite 6**, **Tailwind CSS v4**, **HTML5 2D Canvas**, **Hono**, **WebSockets**, and **Discord OAuth2**), designed around Steve Krug's *"Don't Make Me Think!"* usability principles.

See [docs/DESIGN.md](docs/DESIGN.md) for the full design document, UX rationale, and GitHub Issue roadmap.

---

## Quick Start

```bash
npm install
npm run dev
```

Open **http://localhost:5173** in your browser!

- **Instant Guest Mode** works out of the box—pick one of the 6 seeded avatars and jump right in.
- Open a **second browser tab** to see real-time multiplayer movement, speech bubbles, and emotes live.

---

## Enabling Discord Login

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Under **OAuth2 → Redirects**, add:
   ```
   http://localhost:3001/api/auth/discord/callback
   ```
3. Copy `.env.example` to `.env` and fill in:
   ```env
   DISCORD_CLIENT_ID=your_client_id
   DISCORD_CLIENT_SECRET=your_client_secret
   SESSION_SECRET=any-long-random-string
   ```
4. Restart `npm run dev`. The **Continue with Discord** button becomes live immediately.

---

## Controls

- **Click / Tap** anywhere on the plaza or use **WASD / Arrow keys** to walk.
- Press **Enter** to focus chat, type, and press **Enter** to pop a floating speech bubble.
- Press **1–5** (or click the bottom-right emote pills) for quick emotes (`👋 ❤️ 😂 ✨ 🎉`).
- Click your **avatar chip (top-right)** to swap between the 6 seeded avatars in 1 click.
- **Adventure zones:** **LMB** attack (hold to charge), **RMB / Shift** hold to shield, **1–3** swap weapon, **Space** dodge-roll.

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run Vite client (`:5173`) and Hono + WebSocket server (`:3001`) together |
| `npm run typecheck` | Type-check `shared/`, `client/`, and `server/` |
| `npm test` | Run Vitest unit & HTTP/WebSocket integration tests |
| `npm run build` | Build production client (`dist/client`) and server (`dist/server`) |
| `npm start` | Serve the production build on `PORT` (default `3001`) |
