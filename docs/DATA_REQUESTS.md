# Data requests (access, export, deletion)

The privacy policy (`/privacy`) promises an answer within 30 days. There is no self-serve tool yet; the operator handles requests by hand.

## 1. Verify the requester
- Discord account: ask for a DM or a message in the Pixel Plaza Discord from that account. The internal id is `discord-<Discord user id>`.
- Guest account: ask for the in-game name and the user id shown on `/admin` (they can open `/admin` while signed in; the "No access" page shows their id).
- Look the player up in `/admin` → Players.

## 2. Open the database
```sh
flyctl ssh console -a pixel-plaza
sqlite3 /data/pixel-plaza.sqlite   # path: DATABASE_PATH in fly.toml
```

## 3. Access / export
Run each `SELECT` below with `.mode json` and send the output to the requester.

## 4. Delete
Tables keyed by the user id (`:id`):

| Table | Column |
| --- | --- |
| user_profiles | user_id |
| player_economy | user_id |
| player_combat_progress | user_id |
| user_codex | user_id |
| player_rooms | user_id |
| club_members | user_id |
| friendships | user_id, friend_id |
| arcade_player_scores | player_key |
| beta_feedback | user_id |
| museum_donations | donor_user_id |
| events | user_id |

```sql
BEGIN;
DELETE FROM user_profiles WHERE user_id = :id;
DELETE FROM player_economy WHERE user_id = :id;
DELETE FROM player_combat_progress WHERE user_id = :id;
DELETE FROM user_codex WHERE user_id = :id;
DELETE FROM player_rooms WHERE user_id = :id;
DELETE FROM club_members WHERE user_id = :id;
DELETE FROM friendships WHERE user_id = :id OR friend_id = :id;
DELETE FROM arcade_player_scores WHERE player_key = :id;
DELETE FROM beta_feedback WHERE user_id = :id;
DELETE FROM museum_donations WHERE donor_user_id = :id;
DELETE FROM events WHERE user_id = :id;
COMMIT;
```

Rows keyed only by name, with no user id: `guestbook_entries.username` and legacy `arcade_player_scores` rows with a `name:<username>` key. Delete them by name if the requester asks.

If the player hosts a club (`clubs.host_user_id = :id`), transfer the host role in the game first, or delete the club.

`daily_stats` holds totals only, with no ids. Keep it.

Backups (Fly volume snapshots) expire within 5 days. Tell the requester.

## 5. Record it
Log the date, the internal id and the action in a private note. Do not keep the deleted data.
