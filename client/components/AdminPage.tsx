import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Activity, Check, Copy, ExternalLink, MessageSquare, RotateCcw, Search, Shield, Users } from 'lucide-react';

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
  economy: Record<string, unknown>;
  combat: Record<string, unknown>;
  feedback: Array<{ id: string; category: string; message: string; createdAt: number; resolvedAt: number | null }>;
}

type Tab = 'status' | 'feedback' | 'players';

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

  useEffect(() => {
    if (!selected) return;
    setDetail(null);
    getJson<PlayerDetail>(`/api/admin/players/${encodeURIComponent(selected)}`)
      .then((d) => (setDetail(d), setError(null)))
      .catch((e: Error) => setError(e.message));
  }, [selected]);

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
              <Card label="Account" value={detail.profile.provider} />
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

const TABS: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
  { id: 'status', label: 'Status', icon: Activity },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'players', label: 'Players', icon: Users },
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
        <span className="text-xs text-slate-400">{me.username}</span>
      </header>
      {tab === 'status' && <StatusTab />}
      {tab === 'feedback' && (
        <FeedbackTab
          onOpenPlayer={(id) => {
            setPlayerId(id);
            setTab('players');
          }}
        />
      )}
      {tab === 'players' && <PlayersTab initialUserId={playerId} />}
    </div>
  );
}
