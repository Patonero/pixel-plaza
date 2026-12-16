# Observability runbook

How to see what the live game is doing, and get told when it breaks.
Decisions and research: https://claude.ai/artifact/PV7nbXStFQH5e1pnUvWcNP

## Where things are

| What | Where | Retention |
| --- | --- | --- |
| Metrics (Prometheus) | Fly scrapes `/metrics` every 15 s (`fly.toml [metrics]`) | ~15 days |
| Dashboards | fly-metrics.net now; Grafana Cloud after setup (below) | — |
| Logs (JSON lines) | `fly logs`; fly-metrics.net log search; Grafana Cloud Loki after setup | 7 days / 14 days |
| Error alerts | Discord, via `ALERT_WEBHOOK_URL` | — |
| Metric alerts | Grafana Cloud only (fly-metrics.net has no alerting) | — |

## Admin page (`/admin`)

Support view inside the game server: live status, recent error types, the feedback queue, and player lookup.

1. Sign in to the game, then open `https://pixel-plaza.fly.dev/admin`. It shows "No access" and your user id.
2. Allowlist that id (comma-separate several):
   ```bash
   fly secrets set ADMIN_USER_IDS="discord-1234567890"
   ```
3. Optional: `fly secrets set GRAFANA_URL="https://<stack>.grafana.net/d/pixel-plaza-ops"` adds a Grafana link to the Status tab.

| Tab | Shows |
| --- | --- |
| Status | Online, release, uptime, memory, loop lag, DB size, rooms with players, ticks since boot, error types since boot (refreshes every 10 s) |
| Feedback | Player feedback, newest first; Resolve / Reopen; click a name to open the player |
| Players | Search by name or id; online room, last seen, economy, combat build, feedback, and a copyable Loki query for their logs |

Every player record view and feedback resolve writes an `admin_player_view` / `admin_feedback_resolved` log line with the admin's id. Since-boot numbers reset on deploy; use Grafana for history.

## Look at metrics today (no setup)

1. Open https://fly-metrics.net, sign in with Fly, pick the org (lower-left menu).
2. Explore → Prometheus data source → query `{app="pixel-plaza", __name__=~"pixelplaza_.*"}`.
3. Raw text from the machine:
   ```bash
   fly ssh console -C "curl -s localhost:8080/metrics"
   ```

## Metric reference

| Metric | Type | Meaning |
| --- | --- | --- |
| `pixelplaza_online_humans` | gauge | Connected players |
| `pixelplaza_room_online_humans{room_id}` | gauge | Players per room |
| `pixelplaza_tick_duration_ms{kind}` | histogram | Room tick time. `kind` = social (budget 66 ms) or combat (budget 33 ms). Only rooms with players |
| `pixelplaza_tick_overruns_total{kind}` | counter | Ticks longer than their budget |
| `pixelplaza_event_loop_lag_ms` | gauge | Worst event-loop delay in the last 5 s |
| `pixelplaza_ws_messages_total{direction}` | counter | WebSocket messages in/out |
| `pixelplaza_ws_bytes_total{direction}` | counter | WebSocket payload size in/out |
| `pixelplaza_ws_closes_total{code}` | counter | Closes by code: normal, going_away, no_status, abnormal, policy, too_big, server_error, other |
| `pixelplaza_ws_connections_total`, `_disconnects_total`, `_errors_total`, `_rate_limited_total` | counter | Connection lifecycle |
| `pixelplaza_errors_total{origin}` | counter | Reported errors, client or server |
| `pixelplaza_error_fingerprints` | gauge | Distinct error types since boot |
| `pixelplaza_build_info{version}` | gauge | Running release tag (always 1) |
| `pixelplaza_http_requests_total{route,status}`, `_duration_ms_sum/_count` | counter | HTTP traffic and latency |
| `pixelplaza_activity_events_total{activity}` | counter | Gameplay activity (chat, trade, fish, ...) |
| `pixelplaza_process_resident_memory_bytes`, `pixelplaza_sqlite_size_bytes`, `pixelplaza_uptime_seconds` | gauge | Process health |

Never add per-player or per-id labels: each label value is a new series.

## Errors

- Browser errors (`window.onerror`, unhandled rejections, React error boundary) go to `POST /api/client-error`. Max 10 per page load, 10/min per IP.
- Server errors in message handlers and crashes are logged the same way.
- Each error gets a `fingerprint` (message + top stack frame, numbers masked). The first sighting of a fingerprint since boot posts to Discord.
- Find all occurrences of one error in the logs: search for `"fingerprint":"<id>"`.
- Crashes log `server_crash`, post to Discord, then exit; Fly restarts the machine.
- Never put chat text, usernames or tokens in error messages.

## One-time setup (owner)

### 1. Discord error alerts
```bash
fly secrets set ALERT_WEBHOOK_URL="https://discord.com/api/webhooks/..."
```

### 2. Grafana Cloud (dashboards + alerts)
1. Create a free stack at https://grafana.com.
2. `fly tokens create readonly` and copy the token.
3. Grafana → Connections → Data sources → Prometheus:
   - URL `https://api.fly.io/prometheus/<org-slug>/`
   - Custom header `Authorization: FlyV1 <token>`
   - Save & test.
4. Dashboards → New → Import → upload `docs/grafana/pixel-plaza-dashboard.json`, pick the data source.
5. Alerting → Contact points → Discord → paste a webhook URL (can be the same channel) → Test.
6. Alerting → Alert rules: create the rules below with that contact point.
7. Testing & synthetics → add an HTTP check on `https://pixel-plaza.fly.dev/api/health`, every 1 min, assert body contains `"dbOk":true`.

### 3. Log search (Grafana Cloud Loki)
1. Grafana Cloud → Loki → copy the URL, user and an API token with logs:write.
2. ```bash
   fly launch --no-deploy --image ghcr.io/superfly/fly-log-shipper:latest --name pixel-plaza-logs
   fly secrets set -a pixel-plaza-logs ORG=<org-slug> ACCESS_TOKEN=$(fly tokens create readonly) \
     LOKI_URL=... LOKI_USERNAME=... LOKI_PASSWORD=...
   fly deploy -a pixel-plaza-logs --no-public-ips
   ```
   Remove the `[http_service]` section from the generated fly.toml first. Cost: one small machine (~$2/mo).
3. Saved queries:
   - One player: `{app="pixel-plaza"} | json | userId="<id>"`
   - One error type: `{app="pixel-plaza"} | json | fingerprint="<id>"`
   - Crashes: `{app="pixel-plaza"} | json | event="server_crash"`

## Alert rules

Start with these; tune after a week of real data.

| Alert | Query | Condition |
| --- | --- | --- |
| Game down | synthetic check on `/api/health` | 2 failures in a row |
| Restarted | `resets(pixelplaza_uptime_seconds{app="pixel-plaza"}[5m])` | > 0 |
| Combat tick slow | `histogram_quantile(0.99, sum by (le) (rate(pixelplaza_tick_duration_ms_bucket{app="pixel-plaza",kind="combat"}[5m])))` | > 33 for 1 min |
| Event loop blocked | `max(pixelplaza_event_loop_lag_ms{app="pixel-plaza"})` | > 100 for 2 min |
| Players dropped | `sum(pixelplaza_online_humans{app="pixel-plaza"}) < 0.5 * sum(pixelplaza_online_humans{app="pixel-plaza"} offset 2m)` | true, and the 2-min-ago value ≥ 4 |
| Abnormal disconnects | `sum(rate(pixelplaza_ws_closes_total{app="pixel-plaza",code="abnormal"}[5m])) * 60` | > 10 per min for 5 min |
| Memory high | `max(pixelplaza_process_resident_memory_bytes{app="pixel-plaza"})` | > 400 MB (machine has 512 MB) |
| New error types | Discord post from the server | automatic |
