import { useEffect, useState, type FormEvent } from 'react';
import { AVATAR_IDS, type AvatarId } from '@shared/avatars';
import {
  CLUB_EMBLEMS,
  CLUB_MAX_MEMBERS,
  CLUB_NAME_MAX,
  CLUB_NAME_MIN,
  getHearthVibeTier,
  normalizeClubTag,
  type ClubDetail,
  type ClubEmblemId,
  type ClubSummary,
} from '@shared/clubs';
import type { AuthUser } from '@shared/protocol';
import { DoorOpen, Flame, LogOut, Shield, Users, X } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';
import { ClubEmblemIcon } from './ClubEmblemIcon';

interface ClubModalProps {
  user: AuthUser;
  myClub: ClubDetail | null;
  publicClubs: ClubSummary[];
  activeLoungeClubId: string | null;
  onClubChanged: (nextClub: ClubDetail | null) => void;
  onRefreshClubs: () => Promise<void> | void;
  onVisitLounge: (clubId: string) => void;
  onClose: () => void;
}

function toAvatarId(raw: string): AvatarId {
  return (AVATAR_IDS as readonly string[]).includes(raw) ? (raw as AvatarId) : 'sprout';
}

function ToggleSwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left transition hover:border-white/20 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="text-xs font-semibold text-slate-200">{label}</span>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
          checked ? 'bg-amber-400' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-slate-950 shadow transition ${
            checked ? 'translate-x-4.5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

export function ClubModal({
  user,
  myClub,
  publicClubs,
  activeLoungeClubId,
  onClubChanged,
  onRefreshClubs,
  onVisitLounge,
  onClose,
}: ClubModalProps) {
  const [tab, setTab] = useState<'my' | 'browse'>('my');
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [emblemId, setEmblemId] = useState<ClubEmblemId>('sun');
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [membersCanDecorate, setMembersCanDecorate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void onRefreshClubs();
  }, [onRefreshClubs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const userBaseId = user.id.split('#')[0] ?? user.id;
  const isHost = Boolean(
    myClub && (myClub.hostUserId === user.id || myClub.hostUserId === userBaseId)
  );
  const canCreate = name.trim().length >= CLUB_NAME_MIN && tag.length >= 2 && !busy;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/clubs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          tag,
          emblemId,
          isPublicRoom,
          membersCanDecorate,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        club?: ClubDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.club) {
        setError(data?.error ?? 'Could not create club.');
        return;
      }
      onClubChanged(data.club);
      setName('');
      setTag('');
    } catch {
      setError('Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (clubId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/join`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => null)) as {
        club?: ClubDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.club) {
        setError(data?.error ?? 'Could not join club.');
        return;
      }
      onClubChanged(data.club);
      setTab('my');
    } catch {
      setError('Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/clubs/leave', { method: 'POST' });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? 'Could not leave club.');
        return;
      }
      onClubChanged(null);
    } catch {
      setError('Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchSettings = async (patch: {
    isPublicRoom?: boolean;
    membersCanDecorate?: boolean;
  }) => {
    if (!myClub || !isHost) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${encodeURIComponent(myClub.id)}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => null)) as {
        club?: ClubDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.club) {
        setError(data?.error ?? 'Update failed.');
        return;
      }
      onClubChanged(data.club);
    } catch {
      setError('Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!myClub || !isHost) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/clubs/${encodeURIComponent(myClub.id)}/members/${encodeURIComponent(memberId)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => null)) as {
        club?: ClubDetail;
        error?: string;
      } | null;
      if (!res.ok || !data?.club) {
        setError(data?.error ?? 'Could not remove member.');
        return;
      }
      onClubChanged(data.club);
    } catch {
      setError('Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const vibeTier = myClub ? getHearthVibeTier(myClub.vibePoints) : null;
  const vibePct =
    myClub && vibeTier
      ? vibeTier.nextThreshold === null
        ? 100
        : myClub.vibePoints <= vibeTier.minPoints
          ? 0
          : Math.min(
              100,
              Math.max(
                6,
                Math.round(
                  ((myClub.vibePoints - vibeTier.minPoints) /
                    (vibeTier.nextThreshold - vibeTier.minPoints)) *
                    100
                )
              )
            )
      : 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cozy Clubs"
        className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-200/20 bg-slate-900/95 shadow-2xl shadow-black/65 backdrop-blur-xl"
      >
        {/* Header + Segmented Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
              <Shield className="h-4 w-4" />
            </span>
            <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setTab('my');
                  setError(null);
                }}
                className={`cursor-pointer rounded-lg px-3 py-1 transition ${
                  tab === 'my'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                My Club
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('browse');
                  setError(null);
                  void onRefreshClubs();
                }}
                className={`cursor-pointer rounded-lg px-3 py-1 transition ${
                  tab === 'browse'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Browse
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4">
          {tab === 'my' ? (
            myClub && vibeTier ? (
              <div className="space-y-3.5">
                {/* Club Header */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ClubEmblemIcon
                      emblemId={myClub.emblemId}
                      size={40}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="truncate text-sm font-extrabold text-white">
                          {myClub.name}
                        </h2>
                        <span className="shrink-0 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                          [{myClub.tag}]
                        </span>
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-300">
                        <Users className="h-3 w-3 text-amber-300" />
                        <span>
                          {myClub.members.length}/{CLUB_MAX_MEMBERS}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={activeLoungeClubId === myClub.id}
                    onClick={() => onVisitLounge(myClub.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                      activeLoungeClubId === myClub.id
                        ? 'cursor-default border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                        : 'cursor-pointer bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/20 hover:bg-amber-300'
                    }`}
                  >
                    <DoorOpen className="h-3.5 w-3.5" />
                    <span>
                      {activeLoungeClubId === myClub.id ? 'In Lounge' : 'Visit Lounge'}
                    </span>
                  </button>
                </div>

                {/* Weekly Hearth Vibe */}
                <div className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.06] px-3.5 py-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5 text-amber-200">
                      <Flame className="h-3.5 w-3.5" style={{ color: vibeTier.color }} />
                      <span>Hearth Vibe</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                        style={{ backgroundColor: vibeTier.color }}
                      >
                        {vibeTier.label}
                      </span>
                    </span>
                    <span className="tabular-nums text-amber-100">
                      {vibeTier.nextThreshold !== null
                        ? `${myClub.vibePoints}/${vibeTier.nextThreshold}`
                        : `${myClub.vibePoints} pts`}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-950/70">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-fuchsia-400 transition-all duration-300"
                      style={{ width: `${vibePct}%` }}
                    />
                  </div>
                </div>

                {/* Settings (Host switches vs Member pills) */}
                {isHost ? (
                  <div className="grid grid-cols-2 gap-2">
                    <ToggleSwitch
                      label="Public Lounge"
                      checked={myClub.isPublicRoom}
                      disabled={busy}
                      onChange={(next) => void handlePatchSettings({ isPublicRoom: next })}
                    />
                    <ToggleSwitch
                      label="Members Decorate"
                      checked={myClub.membersCanDecorate}
                      disabled={busy}
                      onChange={(next) =>
                        void handlePatchSettings({ membersCanDecorate: next })
                      }
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                      {myClub.isPublicRoom ? 'Public Lounge' : 'Private Lounge'}
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                      {myClub.membersCanDecorate ? 'Members Decorate' : 'Host Decorates'}
                    </span>
                  </div>
                )}

                {/* Roster */}
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                  {myClub.members.map((m) => (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-2.5 py-1.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10">
                          <AvatarPortrait avatarId={toAvatarId(m.avatarId)} size={26} />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-slate-900 ${
                              m.online ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                        </div>
                        <span className="truncate text-xs font-bold text-white">
                          {m.username}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            m.role === 'host'
                              ? 'bg-amber-400/20 text-amber-200'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {m.role === 'host' ? 'Host' : 'Member'}
                        </span>
                        {isHost && m.role !== 'host' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveMember(m.userId)}
                            title="Remove"
                            aria-label={`Remove ${m.username}`}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {error && <p className="text-xs font-semibold text-rose-300">{error}</p>}

                {/* Footer */}
                <div className="flex items-center justify-end border-t border-white/10 pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLeave()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Leave Club</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Create Club Form */
              <form onSubmit={(e) => void handleCreate(e)} className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={CLUB_NAME_MAX}
                    placeholder="Club name"
                    className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      type="text"
                      value={tag}
                      onChange={(e) => setTag(normalizeClubTag(e.target.value))}
                      maxLength={4}
                      placeholder="TAG"
                      className="w-16 rounded-xl border border-white/15 bg-slate-950/70 px-2.5 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-white placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                    />
                    <span className="rounded-lg bg-amber-400/15 px-2 py-1.5 text-[11px] font-extrabold text-amber-200">
                      [{tag || 'TAG'}]
                    </span>
                  </div>
                </div>

                {/* 12-Emblem Picker (6x2) */}
                <div className="grid grid-cols-6 gap-1.5">
                  {CLUB_EMBLEMS.map((em) => {
                    const selected = emblemId === em.id;
                    return (
                      <button
                        key={em.id}
                        type="button"
                        onClick={() => setEmblemId(em.id)}
                        title={em.label}
                        aria-label={em.label}
                        className={`flex cursor-pointer items-center justify-center rounded-xl p-1.5 transition ${
                          selected
                            ? 'bg-amber-400/20 ring-2 ring-amber-300'
                            : 'bg-white/[0.04] hover:bg-white/10'
                        }`}
                      >
                        <ClubEmblemIcon emblemId={em.id} size={28} />
                      </button>
                    );
                  })}
                </div>

                {/* Toggles */}
                <div className="grid grid-cols-2 gap-2">
                  <ToggleSwitch
                    label="Public Lounge"
                    checked={isPublicRoom}
                    disabled={busy}
                    onChange={setIsPublicRoom}
                  />
                  <ToggleSwitch
                    label="Members Decorate"
                    checked={membersCanDecorate}
                    disabled={busy}
                    onChange={setMembersCanDecorate}
                  />
                </div>

                {error && <p className="text-xs font-semibold text-rose-300">{error}</p>}

                <button
                  type="submit"
                  disabled={!canCreate}
                  className="w-full cursor-pointer rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-400/20 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Create Club
                </button>
              </form>
            )
          ) : (
            /* Browse Public Clubs */
            <div className="space-y-2.5">
              {error && <p className="text-xs font-semibold text-rose-300">{error}</p>}
              {publicClubs.length === 0 ? (
                <p className="py-10 text-center text-xs font-semibold text-slate-400">
                  No public clubs
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                  {publicClubs.map((club) => {
                    const inThisLounge = activeLoungeClubId === club.id;
                    return (
                      <div
                        key={club.id}
                        className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ClubEmblemIcon
                            emblemId={club.emblemId}
                            size={32}
                            className="shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-extrabold text-white">
                                {club.name}
                              </p>
                              <span className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                                [{club.tag}]
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Users className="h-3 w-3" />
                                {club.memberCount}
                              </span>
                              {club.onlineInLounge > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  {club.onlineInLounge} live
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={inThisLounge}
                            onClick={() => onVisitLounge(club.id)}
                            className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                              inThisLounge
                                ? 'cursor-default bg-emerald-500/15 text-emerald-200'
                                : 'cursor-pointer bg-white/10 text-white hover:bg-white/20'
                            }`}
                          >
                            {inThisLounge ? 'In Lounge' : 'Visit'}
                          </button>
                          {!myClub && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleJoin(club.id)}
                              className="cursor-pointer rounded-xl bg-amber-400 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                            >
                              Join
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
