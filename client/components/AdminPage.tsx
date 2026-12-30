import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AFFIX_ICONS, type AffixId } from '@shared/affixes';
import { Activity, BarChart3, Check, Copy, ExternalLink, Map as MapIcon, MessageSquare, RotateCcw, Search, Shield, Swords, Users } from 'lucide-react';
import type { DailyStats, ModeStats, RunMode } from '@shared/analytics';
import { DIFFICULTY_MODIFIERS, DUNGEON_DEFS, type DifficultyId, type DungeonId } from '@shared/combat';
import { NODE_KIND_ICONS, NODE_KIND_LABELS, ROOM_KINDS, type RoomKind } from '@shared/dungeons';

interface Me {
  userId: string;
  username: string;
  admin: boolean;
}

interface StatusData {
  version: string;
  uptimeSec: number;
  online: number;
  rooms: Array<{ id: string; name: string; onlineCount: number }>;
  memoryMb: number;
  eventLoopLagMs: number;
  ticks: Array<{ kind: string; count: number; meanMs: number; overruns: number }>;
  errors: {
    client: number;
    server: number;
    recent: Array<{ fingerprint: string; origin: string; message: string; count: number; lastSeenAt: number }>;
  };
  sqliteMb: number;
  grafanaUrl: string | null;
}

interface FeedbackRow {
  id: string;
  userId: string;
  username: string;
  roomId: string;
  category: string;
  message: string;
  viewport: string | null;
  createdAt: number;
  resolvedAt: number | null;
}

interface PlayerHit {
  userId: string;
  username: string;
  provider: string;
  lastSeenAt: number | null;
}

interface PlayerDetail {
  profile: { userId: string; username: string; provider: string; avatarId: string; statusText?: string | null };
  lastSeenAt: number | null;
  onlineRoom: string | null;
  bannedAt: number | null;
  mapEditor: boolean;
  economy: Record<string, unknown>;
  combat: Record<string, unknown>;
  feedback: Array<{ id: string; category: string; message: string; createdAt: number; resolvedAt: number | null }>;
}

type Tab = 'status' | 'stats' | 'feedback' | 'players' | 'dungeons';

interface DungeonMetrics {
  days: number;
  rows: Array<{
    dungeonId: DungeonId;
    difficulty: DifficultyId;
    runs: number;
    victories: number;
    defeats: number;
    abandons: number;
    avgClearMs: number;
    avgMsByKind: Partial<Record<RoomKind, number>>;
    wipesByKind: Partial<Record<RoomKind, number>>;
  }>;
  recent: Array<{
    runId: string;
    seed: string;
    dungeonId: DungeonId;
    difficulty: DifficultyId;
    outcome: 'VICTORY' | 'DEFEAT' | 'ABANDONED';
    rank: string | null;
    activeElapsedMs: number;
    isUnranked: boolean;
    isOldVersion: boolean;
    createdAt: number;
    rooms: Array<{
      kind: RoomKind | null;
      ms: number;
      wiped: boolean;
      contents: { encounterId: string | null; eventId: string | null; mutatorId: string | null; affixes: AffixId[] } | null;
    }>;
    players: Array<{ username: string; damageDealt: number; kills: number; deaths: number; damageTaken: number | null; lowestHpPct: number | null }>;
  }>;
  anomalies: Array<{ runId: string; dungeonId: DungeonId; difficulty: DifficultyId; flags: string[]; createdAt: number }>;
}

const getJson = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
};

function ago(ts: number | null): string {
  if (!ts) return '—';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 86_400) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86_400)}d ago`;
}

function duration(sec: number): string {
  const d = Math.floor(sec / 86_400);
  const h = Math.floor((sec % 86_400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        });
      }}
      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function Card({ label, value, tone }: { label: string; value: ReactNode; tone?: 'warn' }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-1 text-xl font-extrabold ${tone === 'warn' ? 'text-amber-300' : 'text-white'}`}>{value}</div>
    </div>
  );
}

function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-slate-900/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-white">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function StatusTab() {
  const [data, setData] = useState<StatusData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      getJson<StatusData>('/api/admin/status')
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (error) return <p className="text-sm text-rose-300">Status failed ({error})</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;
  const overruns = data.ticks.reduce((sum, t) => sum + t.overruns, 0);

  return (
    <div className="flex flex-col gap-4" data-admin-status>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card label="Online" value={data.online} />
        <Card label="Release" value={data.version} />
        <Card label="Uptime" value={duration(data.uptimeSec)} />
        <Card label="Memory" value={`${data.memoryMb} MB`} tone={data.memoryMb > 400 ? 'warn' : undefined} />
        <Card label="Loop lag" value={`${data.eventLoopLagMs} ms`} tone={data.eventLoopLagMs > 100 ? 'warn' : undefined} />
        <Card label="Database" value={`${data.sqliteMb} MB`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Rooms">
          {data.rooms.length === 0 ? (
            <p className="text-sm text-slate-400">Empty</p>
          ) : (
            <ul className="divide-y divide-white/5 text-sm">
              {data.rooms.map((room) => (
                <li key={room.id} className="flex justify-between py-1.5 text-slate-200">
                  <span>{room.name}</span>
                  <span className="font-bold">{room.onlineCount}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Ticks since boot">
          <table className="w-full text-sm text-slate-200">
            <thead className="text-left text-[11px] uppercase text-slate-400">
              <tr>
                <th className="py-1">Kind</th>
                <th>Ticks</th>
                <th>Mean</th>
                <th>Overruns</th>
              </tr>
            </thead>
            <tbody>
              {data.ticks.map((t) => (
                <tr key={t.kind}>
                  <td className="py-1 capitalize">{t.kind}</td>
                  <td>{t.count.toLocaleString()}</td>
                  <td>{t.meanMs} ms</td>
                  <td className={t.overruns > 0 ? 'text-amber-300' : ''}>{t.overruns}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {overruns > 0 && <p className="mt-2 text-xs text-amber-300">{overruns} slow ticks</p>}
        </Panel>
      </div>

      <Panel
        title={`Errors since boot · ${data.errors.client} client · ${data.errors.server} server`}
        action={
          data.grafanaUrl ? (
            <a
              href={data.grafanaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-sky-300 hover:text-sky-200"
            >
              Grafana <ExternalLink className="h-3 w-3" />
            </a>
          ) : undefined
        }
      >
        {data.errors.recent.length === 0 ? (
          <p className="text-sm text-slate-400">None</p>
        ) : (
          <table className="w-full table-fixed text-sm text-slate-200">
            <thead className="text-left text-[11px] uppercase text-slate-400">
              <tr>
                <th className="w-28 py-1">Fingerprint</th>
                <th className="w-16">Origin</th>
                <th>Message</th>
                <th className="w-14">Count</th>
                <th className="w-20">Last</th>
              </tr>
            </thead>
            <tbody>
              {data.errors.recent.map((e) => (
                <tr key={e.fingerprint} className="border-t border-white/5">
                  <td className="py-1.5 font-mono text-xs">{e.fingerprint}</td>
                  <td>{e.origin}</td>
                  <td className="truncate" title={e.message}>
                    {e.message}
                  </td>
                  <td>{e.count}</td>
                  <td className="text-slate-400">{ago(e.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

const DAY_MS = 86_400_000;

/** "3/8 · 38%", or a dash with no sample. */
function ratio(part: number, whole: number): string {
  return whole > 0 ? `${part}/${whole} · ${Math.round((part / whole) * 100)}%` : '—';
}

function sumRecords(records: Array<Record<string, number>>): Array<[string, number]> {
  const totals = new Map<string, number>();
  for (const rec of records) for (const [k, v] of Object.entries(rec)) totals.set(k, (totals.get(k) ?? 0) + v);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

function sessionLength(sec: number | null): string {
  return sec === null ? '—' : sec < 60 ? `${sec}s` : duration(sec);
}

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-white/5">
      <div className="h-1.5 rounded-full bg-emerald-400/70" style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}

function StatsTab() {
  const [data, setData] = useState<{ today: DailyStats; days: DailyStats[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ today: DailyStats; days: DailyStats[] }>('/api/admin/stats')
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="text-sm text-rose-300">Stats failed ({error})</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;

  const { today } = data;
  const week = [today, ...data.days.slice(0, 6)];
  const todayStart = Date.parse(`${today.day}T00:00:00Z`);
  // Cohort cells fill in once the return day has ended.
  const pending = (day: string, offset: number) => Date.parse(`${day}T00:00:00Z`) + (offset + 1) * DAY_MS > todayStart;

  const funnel = week.reduce(
    (acc, d) => ({
      created: acc.created + d.funnel.created,
      moved: acc.moved + d.funnel.moved,
      npcTalk: acc.npcTalk + d.funnel.npcTalk,
      questDone: acc.questDone + d.funnel.questDone,
      dungeonEnter: acc.dungeonEnter + d.funnel.dungeonEnter,
    }),
    { created: 0, moved: 0, npcTalk: 0, questDone: 0, dungeonEnter: 0 }
  );
  const funnelSteps: Array<[string, number]> = [
    ['Created', funnel.created],
    ['Moved', funnel.moved],
    ['NPC talk', funnel.npcTalk],
    ['Quest done', funnel.questDone],
    ['Dungeon', funnel.dungeonEnter],
  ];

  const dungeons = new Map<string, { enter: number; clear: number; wipe: number }>();
  for (const d of week) {
    for (const [id, v] of Object.entries(d.dungeons)) {
      const acc = dungeons.get(id) ?? { enter: 0, clear: 0, wipe: 0 };
      dungeons.set(id, { enter: acc.enter + v.enter, clear: acc.clear + v.clear, wipe: acc.wipe + v.wipe });
    }
  }
  const weapons = sumRecords(week.map((d) => d.weapons));
  const activity = sumRecords(week.map((d) => d.activity));

  return (
    <div className="flex flex-col gap-4" data-admin-stats>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card label="DAU" value={today.dau} />
        <Card label="WAU" value={today.wau} />
        <Card label="New today" value={today.newPlayers} />
        <Card label="Sessions" value={today.sessions} />
        <Card label="Median session" value={sessionLength(today.medianSessionSec)} />
      </div>

      <Panel title="Daily (UTC)">
        <table className="w-full text-sm text-slate-200">
          <thead className="text-left text-[11px] uppercase text-slate-400">
            <tr>
              <th className="py-1">Day</th>
              <th>DAU</th>
              <th>WAU</th>
              <th>New</th>
              <th>Sessions</th>
              <th>Median</th>
              <th>D1</th>
              <th>D7</th>
            </tr>
          </thead>
          <tbody>
            {[today, ...data.days].map((d) => (
              <tr key={d.day} className="border-t border-white/5">
                <td className="py-1.5 font-mono text-xs">{d.day === today.day ? 'Today' : d.day}</td>
                <td>{d.dau}</td>
                <td>{d.wau}</td>
                <td>{d.newPlayers}</td>
                <td>{d.sessions}</td>
                <td>{sessionLength(d.medianSessionSec)}</td>
                <td>{pending(d.day, 1) ? '…' : ratio(d.d1.retained, d.d1.size)}</td>
                <td>{pending(d.day, 7) ? '…' : ratio(d.d7.retained, d.d7.size)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="First-session funnel · 7 days">
          <ul className="flex flex-col gap-2 text-sm text-slate-200">
            {funnelSteps.map(([label, n]) => (
              <li key={label}>
                <div className="flex justify-between">
                  <span>{label}</span>
                  <span className="text-slate-400">{ratio(n, funnel.created)}</span>
                </div>
                <Bar value={n} max={funnel.created} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Dungeons · 7 days">
          {dungeons.size === 0 ? (
            <p className="text-sm text-slate-400">None</p>
          ) : (
            <table className="w-full text-sm text-slate-200">
              <thead className="text-left text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-1">Dungeon</th>
                  <th>Entries</th>
                  <th>Clear</th>
                  <th>Wipe</th>
                </tr>
              </thead>
              <tbody>
                {[...dungeons].map(([id, v]) => (
                  <tr key={id} className="border-t border-white/5">
                    <td className="py-1.5">{id}</td>
                    <td>{v.enter}</td>
                    <td>{ratio(v.clear, v.enter)}</td>
                    <td>{ratio(v.wipe, v.enter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Weapon picks · 7 days (player-days)">
          {weapons.length === 0 ? (
            <p className="text-sm text-slate-400">None</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm text-slate-200">
              {weapons.map(([id, n]) => (
                <li key={id}>
                  <div className="flex justify-between">
                    <span>{id}</span>
                    <span className="text-slate-400">{n}</span>
                  </div>
                  <Bar value={n} max={weapons[0][1]} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Activity · 7 days">
          {activity.length === 0 ? (
            <p className="text-sm text-slate-400">None</p>
          ) : (
            <ul className="divide-y divide-white/5 text-sm">
              {activity.map(([kind, n]) => (
                <li key={kind} className="flex justify-between py-1.5 text-slate-200">
                  <span className="capitalize">{kind.replace('_', ' ')}</span>
                  <span className="font-bold">{n.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function FeedbackTab({ onOpenPlayer }: { onOpenPlayer: (userId: string) => void }) {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getJson<{ feedback: FeedbackRow[] }>('/api/admin/feedback?limit=200')
      .then((d) => setRows(d.feedback))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const setResolved = async (id: string, resolved: boolean) => {
    const res = await fetch(`/api/admin/feedback/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolved }),
    });
    if (res.ok) setRows((prev) => prev?.map((r) => (r.id === id ? { ...r, resolvedAt: resolved ? Date.now() : null } : r)) ?? null);
  };

  if (error) return <p className="text-sm text-rose-300">Feedback failed ({error})</p>;
  if (!rows) return <p className="text-sm text-slate-400">Loading…</p>;
  const visible = showResolved ? rows : rows.filter((r) => !r.resolvedAt);
  const openCount = rows.filter((r) => !r.resolvedAt).length;

  return (
    <Panel
      title={`Feedback · ${openCount} open`}
      action={
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-300">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
          Show resolved
        </label>
      }
    >
      {visible.length === 0 ? (
        <p className="text-sm text-slate-400">Inbox zero</p>
      ) : (
        <ul className="flex flex-col divide-y divide-white/5" data-admin-feedback>
          {visible.map((r) => (
            <li key={r.id} className={`flex gap-3 py-3 ${r.resolvedAt ? 'opacity-50' : ''}`}>
              <span
                className={`h-fit rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                  r.category === 'bug' ? 'bg-rose-500/20 text-rose-200' : r.category === 'idea' ? 'bg-sky-500/20 text-sky-200' : 'bg-white/10 text-slate-200'
                }`}
              >
                {r.category}
              </span>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-sm text-slate-100">{r.message}</p>
                <p className="mt-1 text-xs text-slate-400">
                  <button type="button" onClick={() => onOpenPlayer(r.userId)} className="cursor-pointer font-bold text-sky-300 hover:underline">
                    {r.username}
                  </button>{' '}
                  · {r.roomId} · {ago(r.createdAt)}
                  {r.viewport ? ` · ${r.viewport}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void setResolved(r.id, !r.resolvedAt)}
                className="h-fit cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-xs font-bold text-slate-100 hover:bg-white/20"
              >
                {r.resolvedAt ? (
                  <span className="inline-flex items-center gap-1">
                    <RotateCcw className="h-3 w-3" /> Reopen
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" /> Resolve
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PlayersTab({ initialUserId }: { initialUserId: string | null }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlayerHit[] | null>(null);
  const [selected, setSelected] = useState<string | null>(initialUserId);
  const [detail, setDetail] = useState<PlayerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setSelected(initialUserId), [initialUserId]);

  const loadDetail = useCallback((userId: string) => {
    getJson<PlayerDetail>(`/api/admin/players/${encodeURIComponent(userId)}`)
      .then((d) => (setDetail(d), setError(null)))
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!selected) return;
    setDetail(null);
    loadDetail(selected);
  }, [selected, loadDetail]);

  const moderate = async (action: 'kick' | 'ban' | 'editor', body?: { banned: boolean } | { editor: boolean }) => {
    if (!selected) return;
    const res = await fetch(`/api/admin/players/${encodeURIComponent(selected)}/${action}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) return setError(`${res.status}`);
    loadDetail(selected);
  };

  const search = (event: React.FormEvent) => {
    event.preventDefault();
    getJson<{ players: PlayerHit[] }>(`/api/admin/players?q=${encodeURIComponent(query)}`)
      .then((d) => setHits(d.players))
      .catch((e: Error) => setError(e.message));
  };

  const logQuery = selected ? `{app="pixel-plaza"} | json | userId="${selected}"` : '';

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <Panel title="Find player">
        <form onSubmit={search} className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or id"
            aria-label="Player name or id"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-1.5 text-sm text-white outline-none focus:border-sky-400"
          />
          <button type="submit" aria-label="Search" className="cursor-pointer rounded-xl bg-sky-500 px-3 text-slate-950 hover:bg-sky-400">
            <Search className="h-4 w-4" />
          </button>
        </form>
        {hits && (
          <ul className="mt-3 flex flex-col gap-1" data-admin-player-hits>
            {hits.length === 0 && <li className="text-sm text-slate-400">No match</li>}
            {hits.map((h) => (
              <li key={h.userId}>
                <button
                  type="button"
                  onClick={() => setSelected(h.userId)}
                  className={`w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-white/10 ${selected === h.userId ? 'bg-white/10' : ''}`}
                >
                  <span className="font-bold text-white">{h.username}</span>
                  <span className="block text-xs text-slate-400">
                    {h.provider} · {ago(h.lastSeenAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={detail ? detail.profile.username : 'Player'}>
        {error && <p className="text-sm text-rose-300">Lookup failed ({error})</p>}
        {!selected && !error && <p className="text-sm text-slate-400">None selected</p>}
        {selected && !detail && !error && <p className="text-sm text-slate-400">Loading…</p>}
        {detail && (
          <div className="flex flex-col gap-4 text-sm text-slate-200" data-admin-player-detail>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card label="Status" value={detail.onlineRoom ? 'Online' : 'Offline'} />
              <Card label="Room" value={detail.onlineRoom ?? '—'} />
              <Card label="Last seen" value={ago(detail.lastSeenAt)} />
              <Card label="Account" value={detail.bannedAt ? 'Banned' : detail.profile.provider} />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void moderate('kick')}
                className="cursor-pointer rounded-xl border border-white/10 px-3 py-1 text-xs font-bold hover:bg-white/10"
              >
                Kick
              </button>
              <button
                type="button"
                onClick={() => void moderate('ban', { banned: !detail.bannedAt })}
                className="cursor-pointer rounded-xl border border-rose-400/40 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                data-admin-ban
              >
                {detail.bannedAt ? 'Unban' : 'Ban'}
              </button>
              <button
                type="button"
                onClick={() => void moderate('editor', { editor: !detail.mapEditor })}
                aria-pressed={detail.mapEditor}
                className="cursor-pointer rounded-xl border border-emerald-400/40 px-3 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
                data-admin-editor
              >
                {detail.mapEditor ? 'Revoke editor' : 'Make editor'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase text-slate-400">Id</span>
              <code className="rounded bg-black/30 px-2 py-0.5 text-xs">{detail.profile.userId}</code>
              <CopyButton text={detail.profile.userId} label="Copy player id" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase text-slate-400">Logs</span>
              <code className="break-all rounded bg-black/30 px-2 py-0.5 text-xs">{logQuery}</code>
              <CopyButton text={logQuery} label="Copy log query" />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <div>
                <h3 className="mb-1 text-xs font-bold uppercase text-slate-400">Economy</h3>
                <pre className="overflow-auto rounded-xl bg-black/30 p-3 text-xs">{JSON.stringify(detail.economy, null, 2)}</pre>
              </div>
              <div>
                <h3 className="mb-1 text-xs font-bold uppercase text-slate-400">Combat</h3>
                <pre className="max-h-64 overflow-auto rounded-xl bg-black/30 p-3 text-xs">{JSON.stringify(detail.combat, null, 2)}</pre>
              </div>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-bold uppercase text-slate-400">Feedback</h3>
              {detail.feedback.length === 0 ? (
                <p className="text-slate-400">None</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.feedback.map((f) => (
                    <li key={f.id} className={f.resolvedAt ? 'opacity-50' : ''}>
                      <span className="font-bold uppercase text-slate-400">{f.category}</span> {f.message}{' '}
                      <span className="text-xs text-slate-500">{ago(f.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

const clock = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function DungeonName({ id, difficulty }: { id: DungeonId; difficulty: DifficultyId }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-extrabold text-white">{DUNGEON_DEFS[id]?.name ?? id}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
          difficulty === 'normal' ? 'bg-sky-400/15 text-sky-300' : 'bg-violet-400/15 text-violet-300'
        }`}
      >
        {(DIFFICULTY_MODIFIERS[difficulty]?.label ?? difficulty).replace(' Mode', '')}
      </span>
    </span>
  );
}

const OUTCOMES = {
  VICTORY: { label: 'Win', style: 'bg-emerald-400/15 text-emerald-300' },
  DEFEAT: { label: 'Wipe', style: 'bg-rose-400/15 text-rose-300' },
  ABANDONED: { label: 'Left', style: 'bg-slate-400/15 text-slate-300' },
} as const;

/** Ranked totals for one dungeon and difficulty, with time and wipes per room type. */
function DungeonHealth({ row }: { row: DungeonMetrics['rows'][number] }) {
  const kinds = ROOM_KINDS.filter((k) => row.avgMsByKind[k] || row.wipesByKind[k]);
  const longest = Math.max(1, ...kinds.map((k) => row.avgMsByKind[k] ?? 0));
  const stats: Array<[string, string | number]> = [
    ['Runs', row.runs],
    ['Clear', `${Math.round((row.victories / Math.max(1, row.runs)) * 100)}%`],
    ['Wipes', row.defeats],
    ['Left', row.abandons],
    ['Avg clear', row.avgClearMs > 0 ? clock(row.avgClearMs) : '—'],
  ];
  return (
    <section className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 text-sm">
      <DungeonName id={row.dungeonId} difficulty={row.difficulty} />
      <dl className="mt-3 grid grid-cols-5 gap-2">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-[11px] text-slate-400">{label}</dt>
            <dd className="text-lg font-extrabold tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
      {kinds.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-xs">
          {kinds.map((k) => {
            const ms = row.avgMsByKind[k] ?? 0;
            const wipes = row.wipesByKind[k] ?? 0;
            return (
              <li key={k} className="grid grid-cols-[5rem_1fr_3rem_4rem] items-center gap-2">
                <span className="text-slate-300">
                  {NODE_KIND_ICONS[k]} {NODE_KIND_LABELS[k]}
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-white/5">
                  <span className="block h-full rounded-full bg-sky-400/70" style={{ width: `${(ms / longest) * 100}%` }} />
                </span>
                <span className="text-right font-bold tabular-nums text-slate-200">{ms > 0 ? clock(ms) : '—'}</span>
                <span className="text-right tabular-nums text-rose-300">{wipes > 0 && `${wipes} ${wipes === 1 ? 'wipe' : 'wipes'}`}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecentRun({ run, onClone }: { run: DungeonMetrics['recent'][number]; onClone: () => void }) {
  const outcome = OUTCOMES[run.outcome];
  return (
    <li className="space-y-2.5 border-t border-white/5 py-3 text-sm first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${outcome.style}`}>
          {outcome.label}
          {run.rank && ` · ${run.rank}`}
        </span>
        <DungeonName id={run.dungeonId} difficulty={run.difficulty} />
        <span className="font-bold tabular-nums text-slate-200">{clock(run.activeElapsedMs)}</span>
        {run.isUnranked && <span className="text-xs text-amber-300">Unranked</span>}
        {run.isOldVersion && <span className="text-xs text-slate-400">Old version</span>}
        <span className="text-xs text-slate-400">{ago(run.createdAt)}</span>
        <button type="button" title={run.seed} onClick={onClone} className="ml-auto cursor-pointer text-xs font-bold text-sky-300 hover:underline">
          Clone
        </button>
      </div>
      <ol className="flex flex-wrap gap-1">
        {run.rooms.map((room, i) => (
          <li
            key={i}
            title={[room.kind ? NODE_KIND_LABELS[room.kind] : `${i + 1}`, room.contents?.encounterId, room.contents?.eventId, room.contents?.mutatorId, ...(room.contents?.affixes ?? [])]
              .filter(Boolean)
              .join(' · ')}
            className={`flex min-w-12 flex-col items-center rounded-lg px-2 py-1 text-xs ${
              room.wiped ? 'bg-rose-500/20 ring-1 ring-rose-400/60' : 'bg-white/5'
            }`}
          >
            <span>{room.kind ? NODE_KIND_ICONS[room.kind] : i + 1}</span>
            <span className={`tabular-nums ${room.wiped ? 'font-bold text-rose-300' : 'text-slate-300'}`}>
              {room.wiped ? 'Wipe' : room.ms > 0 ? clock(room.ms) : '—'}
            </span>
            {room.contents && room.contents.affixes.length > 0 && <span>{room.contents.affixes.map((a) => AFFIX_ICONS[a]).join('')}</span>}
          </li>
        ))}
      </ol>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-400">
        {run.players.map((p, i) => (
          <li key={i} className="tabular-nums">
            <span className="font-bold text-slate-200">{p.username}</span> {p.damageDealt.toLocaleString()} dmg · {p.kills} kills ·{' '}
            {p.deaths} {p.deaths === 1 ? 'death' : 'deaths'}
            {p.damageTaken !== null && <> · {p.damageTaken.toLocaleString()} taken</>}
            {p.lowestHpPct !== null && <> · low {Math.round(p.lowestHpPct * 100)}%</>}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Dungeon health, recent runs and run cloning (#132, #205). */
const MODE_LABELS: Record<RunMode, string> = { route: 'Route', deepways: 'Deepways' };
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

/** Mode comparison (#391): route vs Deepways, 7 and 30 days */
function ModesPanel() {
  const [data, setData] = useState<{ d7: Record<RunMode, ModeStats>; d30: Record<RunMode, ModeStats> } | null>(null);
  useEffect(() => {
    getJson<{ d7: Record<RunMode, ModeStats>; d30: Record<RunMode, ModeStats> }>('/api/admin/modes')
      .then(setData)
      .catch(() => setData(null));
  }, []);
  if (!data) return null;
  return (
    <Panel title="Modes">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-left text-[11px] uppercase text-slate-400">
          <tr>
            <th className="font-bold">Mode</th>
            <th className="font-bold">Days</th>
            <th className="text-right font-bold">Runs</th>
            <th className="text-right font-bold">Median</th>
            <th className="text-right font-bold">Clear</th>
            <th className="text-right font-bold">Quit</th>
            <th className="text-right font-bold">Repeat</th>
          </tr>
        </thead>
        <tbody className="text-slate-200">
          {(['route', 'deepways'] as const).flatMap((mode) =>
            (['d7', 'd30'] as const).map((w) => {
              const m = data[w][mode];
              return (
                <tr key={`${mode}${w}`} className="border-t border-white/5">
                  <td className="py-1 font-bold text-white">{w === 'd7' ? MODE_LABELS[mode] : ''}</td>
                  <td className="text-slate-400">{w === 'd7' ? 7 : 30}</td>
                  <td className="text-right">{m.runs}</td>
                  <td className="text-right">{m.medianSec === null ? '—' : clock(m.medianSec * 1000)}</td>
                  <td className="text-right">{pct(m.clears, m.runs)}</td>
                  <td className="text-right">{pct(m.quits, m.runs)}</td>
                  <td className="text-right">{m.players > 0 ? `${m.repeatPlayers}/${m.players}` : '—'}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </Panel>
  );
}

function DungeonsTab() {
  const [data, setData] = useState<DungeonMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloneInput, setCloneInput] = useState('');
  const [cloneResult, setCloneResult] = useState<string | null>(null);

  useEffect(() => {
    getJson<DungeonMetrics>('/api/admin/dungeons?days=7')
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  const clone = async (value: string) => {
    const v = value.trim();
    if (!v) return;
    const body = /^[A-Za-z]{2,8}-/.test(v) ? { seed: v } : { runId: v };
    const res = await fetch('/api/admin/dungeons/clone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; seed?: string; difficulty?: string };
    setCloneResult(res.ok ? `Cloned ${json.seed} (${json.difficulty})` : (json.error ?? `${res.status}`));
  };

  if (error) return <p className="text-sm text-rose-300">Dungeons failed ({error})</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;

  return (
    <div className="space-y-4">
      <ModesPanel />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.rows.map((r) => (
          <DungeonHealth key={`${r.dungeonId}:${r.difficulty}`} row={r} />
        ))}
      </div>

      <Panel title={`Recent runs · ${data.days} days`}>
        {data.recent.length === 0 ? (
          <p className="text-sm text-slate-400">None</p>
        ) : (
          <ul>
            {data.recent.map((r) => (
              <RecentRun key={r.runId} run={r} onClone={() => void clone(r.runId)} />
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Clone run">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void clone(cloneInput);
          }}
        >
          <input
            value={cloneInput}
            onChange={(e) => setCloneInput(e.target.value)}
            placeholder="Seed or run id"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <button type="submit" className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-extrabold text-slate-950">
            Clone
          </button>
        </form>
        {cloneResult && <p className="mt-2 text-xs text-slate-300">{cloneResult}</p>}
      </Panel>

      <Panel title={`Anomalies · ${data.anomalies.length}`}>
        {data.anomalies.length === 0 ? (
          <p className="text-sm text-slate-400">None</p>
        ) : (
          <ul className="space-y-1 text-xs text-slate-200">
            {data.anomalies.map((a) => (
              <li key={a.runId} className="flex items-center gap-2">
                <span className="font-bold text-amber-300">{a.flags.join(', ')}</span>
                <span className="text-slate-400">
                  <DungeonName id={a.dungeonId} difficulty={a.difficulty} /> {ago(a.createdAt)}
                </span>
                <button type="button" onClick={() => void clone(a.runId)} className="ml-auto text-sky-300 hover:underline">
                  Clone
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const TABS: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
  { id: 'status', label: 'Status', icon: Activity },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'players', label: 'Players', icon: Users },
  { id: 'dungeons', label: 'Dungeons', icon: Swords },
];

export default function AdminPage() {
  const [me, setMe] = useState<Me | null | 'signed-out'>(null);
  const [tab, setTab] = useState<Tab>('status');
  const [playerId, setPlayerId] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Admin · Pixel Plaza';
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then(async (res) => setMe(res.ok ? ((await res.json()) as Me) : 'signed-out'))
      .catch(() => setMe('signed-out'));
  }, []);

  const shell = (children: ReactNode) => (
    <div className="h-screen w-full overflow-auto bg-slate-950 p-4 font-sans text-slate-100 sm:p-6">{children}</div>
  );

  if (me === null) return shell(<p className="text-sm text-slate-400">Loading…</p>);
  if (me === 'signed-out') {
    return shell(
      <div className="mx-auto mt-24 max-w-xs text-center">
        <Shield className="mx-auto h-8 w-8 text-slate-500" />
        <h1 className="mt-3 text-base font-extrabold">Sign in first</h1>
        <a href="/" className="mt-4 inline-block rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950">
          Open game
        </a>
      </div>
    );
  }
  if (!me.admin) {
    return shell(
      <div className="mx-auto mt-24 max-w-sm text-center" data-admin-denied>
        <Shield className="mx-auto h-8 w-8 text-slate-500" />
        <h1 className="mt-3 text-base font-extrabold">No access</h1>
        <div className="mt-4 flex items-center justify-center gap-2">
          <code className="rounded bg-black/30 px-2 py-1 text-xs">{me.userId}</code>
          <CopyButton text={me.userId} label="Copy your user id" />
        </div>
      </div>
    );
  }

  return shell(
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-lg font-extrabold">
          <Shield className="h-5 w-5 text-emerald-300" /> Admin
        </h1>
        <nav role="tablist" className="flex gap-1 rounded-2xl bg-white/5 p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                tab === id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>
        <a href="/admin/maps" className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white">
          <MapIcon className="h-3.5 w-3.5" /> Maps
        </a>
        <span className="text-xs text-slate-400">{me.username}</span>
      </header>
      {tab === 'status' && <StatusTab />}
      {tab === 'stats' && <StatsTab />}
      {tab === 'feedback' && (
        <FeedbackTab
          onOpenPlayer={(id) => {
            setPlayerId(id);
            setTab('players');
          }}
        />
      )}
      {tab === 'players' && <PlayersTab initialUserId={playerId} />}
      {tab === 'dungeons' && <DungeonsTab />}
    </div>
  );
}
