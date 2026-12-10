# Deploying PixelPlaza to Fly.io

Runbook for deploying PixelPlaza as a single always-on Fly Machine backed by a persistent SQLite volume.

## Prerequisites

- [flyctl](https://fly.io/docs/flyctl/install/) installed and authenticated (`flyctl auth login`).
- Pick a unique Fly app name (replace `<app>` below, and update `app = "<app>"` in `fly.toml` or pass `-a <app>` to every command).

## 1. Create the App & Persistent Volume

Create the Fly app and a 1 GB volume in `sjc` (must match `primary_region` and `[[mounts]].source` in `fly.toml`):

```bash
flyctl apps create <app>
flyctl volumes create pixel_plaza_data --size 1 --region sjc -a <app>
```

## 2. Configure Secrets

Generate a strong random `SESSION_SECRET` (minimum 16 characters; production startup refuses weak/default values) and configure your public origin:

```bash
# Generate a 32-byte hex secret (macOS/Linux/Git Bash)
openssl rand -hex 32

flyctl secrets set -a <app> \
  SESSION_SECRET="<generated-secret>" \
  CLIENT_ORIGIN="https://<app>.fly.dev"
```

### Optional: Discord OAuth2

In the [Discord Developer Portal](https://discord.com/developers/applications), add the redirect URI `https://<app>.fly.dev/api/auth/discord/callback`, then set:

```bash
flyctl secrets set -a <app> \
  DISCORD_CLIENT_ID="<client-id>" \
  DISCORD_CLIENT_SECRET="<client-secret>" \
  DISCORD_REDIRECT_URI="https://<app>.fly.dev/api/auth/discord/callback"
```

### Optional: Friends-Beta Feedback Webhook

Forward in-game bug reports directly to a Discord channel:

```bash
flyctl secrets set -a <app> \
  FEEDBACK_WEBHOOK_URL="https://discord.com/api/webhooks/..."
```

*(Note: `METRICS_TOKEN` is only needed if you scrape `/metrics` externally; Fly's internal Prometheus scraper works automatically.)*

## 3. Deploy (Single Machine)

Deploy with `--ha=false` so Fly provisions a single machine attached to the `pixel_plaza_data` volume:

```bash
flyctl deploy --ha=false -a <app>
```

> **Why `--ha=false`?** PixelPlaza keeps live room state in memory and persists profiles/economy to a single attached SQLite volume. Running more than one machine would split players across isolated rooms and fail to share the SQLite volume. Multi-machine horizontal scaling is deferred until Phase 4 (`#30`).

## 4. Monitoring & Verification

- **Health check:**
  ```bash
  curl -fsS https://<app>.fly.dev/api/health
  ```
- **Live logs:**
  ```bash
  flyctl logs -a <app>
  ```
- **Metrics & Grafana:** `fly.toml` exposes `/metrics` on port `8080` to Fly's built-in Prometheus scraper. View dashboards and create alerts at [https://fly-metrics.net](https://fly-metrics.net).

## 5. Live SQLite Backups

### Automatic Fly Volume Snapshots

Fly takes daily volume snapshots automatically (retained for 5 days by default). List them with:

```bash
flyctl volumes list -a <app>
flyctl volumes snapshots list <volume-id> -a <app>
```

### On-Demand Consistent SQLite Snapshot

Run `scripts/backup-db.mjs` over SSH to create a live, transactionally consistent snapshot using SQLite `VACUUM INTO` without stopping the server:

```bash
flyctl ssh console -a <app> -C "node scripts/backup-db.mjs"
```

Backups are written to `/data/backups/pixel-plaza-<ISO-timestamp>.sqlite` (or pass a custom path as an argument). Download a backup locally via `flyctl ssh sftp get`:

```bash
flyctl ssh sftp get /data/backups/pixel-plaza-<timestamp>.sqlite ./backup.sqlite -a <app>
```

## 6. Automated Releases & Changelogs (GitHub Actions)

PixelPlaza uses **tagged releases (`v*`)** so merging PRs to `main` never restarts the live world while friends are playing:

1. Create a scoped Fly deploy token and store it as the `FLY_API_TOKEN` GitHub repository secret:
   ```bash
   flyctl tokens create deploy -x 999999h -a <app>
   gh secret set FLY_API_TOKEN
   ```
2. Tag and push a release from `main` whenever you are ready to ship:
   ```bash
   git checkout main && git pull
   git tag v0.2.0
   git push origin v0.2.0
   ```
3. `.github/workflows/deploy.yml` verifies `typecheck`, `test`, and `build`, deploys to Fly.io (`flyctl deploy --remote-only --ha=false`), and publishes a categorized **GitHub Release** changelog automatically. You can also trigger a manual deploy anytime via **Actions → Release & Deploy to Fly.io → Run workflow**.
