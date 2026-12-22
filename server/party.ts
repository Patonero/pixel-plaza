import crypto from 'node:crypto';
import type { AvatarId } from '../shared/avatars.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import {
  isPersistentAccountId,
  type ClientMessage,
  type PartyMemberState,
  type PartyState,
  type ServerMessage,
} from '../shared/protocol.js';
import type { RoomId } from '../shared/world.js';
import { accountIdFor, publicId } from './publicIds.js';

export interface PartyOnlinePlayer {
  connectionId: string;
  userId: string;
  username: string;
  avatarId: AvatarId;
  provider: 'discord' | 'guest' | 'npc';
  roomId: RoomId;
  inAdventureZone: boolean;
  vitals: { hp: number; maxHp: number; fainted: boolean } | null;
  send: (payload: ServerMessage) => void;
}

export interface PartyRoomBridge {
  getPartyClientInfo(connectionId: string): PartyOnlinePlayer | null;
  getPartyUserInfo(userId: string): PartyOnlinePlayer | null;
  findOnlinePlayerByIdOrName(targetId?: string, targetName?: string): PartyOnlinePlayer | null;
  sendToUser(userId: string, payload: ServerMessage): void;
  onPartyMemberRemoved?(
    userId: string,
    partyId: string,
    disbanded: boolean,
    remainingUserIds?: string[]
  ): void;
}

interface InternalPartyMember {
  userId: string;
  username: string;
  avatarId: AvatarId;
  joinedAt: number;
  online: boolean;
  offlineSince: number | null;
  lastRoomId: RoomId;
  lastInAdventureZone: boolean;
}

interface InternalParty {
  id: string;
  leaderId: string;
  members: InternalPartyMember[];
  lastVitalsKey: string;
}

interface InternalPendingInvite {
  partyId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  createdAt: number;
  expiresAt: number;
}

const PARTY_TICK_MS = 1_000;

export class PartyManager {
  private readonly bridge: PartyRoomBridge;
  private readonly parties = new Map<string, InternalParty>();
  private readonly partyByUser = new Map<string, string>();
  private readonly pendingByTarget = new Map<string, InternalPendingInvite>();
  private readonly provisionalPartyIdBySoloInviter = new Map<string, string>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;

  constructor(bridge: PartyRoomBridge, options?: { enableTimer?: boolean }) {
    this.bridge = bridge;
    if (options?.enableTimer !== false) {
      this.tickTimer = setInterval(() => this.tick(Date.now()), PARTY_TICK_MS);
      this.tickTimer.unref();
    }
  }

  stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  getPartyForUser(userId: string): PartyState | null {
    const partyId = this.partyByUser.get(userId);
    if (!partyId) return null;
    return this.getPartyById(partyId);
  }

  getPartyById(partyId: string): PartyState | null {
    const party = this.parties.get(partyId);
    if (!party) return null;
    return this.buildPartyState(party);
  }

  getPartyMemberIds(partyId: string): string[] {
    const party = this.parties.get(partyId);
    if (!party) return [];
    return party.members.map((m) => m.userId);
  }

  handleMessage(connectionId: string, msg: ClientMessage, now = Date.now()): boolean {
    switch (msg.type) {
      case 'party_invite':
        this.handleInvite(connectionId, msg, now);
        return true;
      case 'party_respond':
        this.handleRespond(connectionId, msg, now);
        return true;
      case 'party_leave':
        this.handleLeave(connectionId);
        return true;
      case 'party_kick':
        this.handleKick(connectionId, msg);
        return true;
      case 'party_promote':
        this.handlePromote(connectionId, msg);
        return true;
      default:
        return false;
    }
  }

  handlePlayerConnected(connectionId: string, userId: string, now = Date.now()): void {
    this.pruneExpiredInvites(now);
    const partyId = this.partyByUser.get(userId);
    if (!partyId) {
      this.bridge.getPartyClientInfo(connectionId)?.send({ type: 'party_state', party: null });
      return;
    }
    const party = this.parties.get(partyId);
    if (!party) {
      this.partyByUser.delete(userId);
      this.bridge.getPartyClientInfo(connectionId)?.send({ type: 'party_state', party: null });
      return;
    }
    const member = party.members.find((m) => m.userId === userId);
    if (!member) {
      this.partyByUser.delete(userId);
      this.bridge.getPartyClientInfo(connectionId)?.send({ type: 'party_state', party: null });
      return;
    }

    if (
      !member.online &&
      member.offlineSince !== null &&
      now - member.offlineSince >= this.getOfflineGraceMs()
    ) {
      this.removeMemberFromParty(party, userId);
      this.bridge.getPartyClientInfo(connectionId)?.send({ type: 'party_state', party: null });
      return;
    }

    const live = this.bridge.getPartyUserInfo(userId);
    member.online = true;
    member.offlineSince = null;
    if (live) {
      member.username = live.username;
      member.avatarId = live.avatarId;
      member.lastRoomId = live.roomId;
      member.lastInAdventureZone = live.inAdventureZone;
    }

    const leader = party.members.find((m) => m.userId === party.leaderId);
    if (!leader || !leader.online) {
      this.electNextLeader(party);
    }

    this.broadcastPartyState(party);
  }

  handlePlayerDisconnected(_connectionId: string, userId: string, now = Date.now()): void {
    // If another live socket exists for this account, player is still online.
    if (this.bridge.getPartyUserInfo(userId)) return;

    // Clear any incoming invite targeting the disconnected player so it doesn't hold a cap slot.
    const incoming = this.pendingByTarget.get(userId);
    if (incoming) {
      this.pendingByTarget.delete(userId);
      const invParty = this.parties.get(incoming.partyId);
      if (invParty) {
        this.broadcastPartyState(invParty);
      } else {
        this.cleanupProvisionalIfUnused(incoming.fromUserId);
      }
    }

    const partyId = this.partyByUser.get(userId);
    if (!partyId) {
      // Cancel provisional outgoing invites if a solo inviter disconnects before anyone accepts.
      this.cancelOutgoingProvisionalInvites(userId);
      return;
    }

    const party = this.parties.get(partyId);
    if (!party) {
      this.partyByUser.delete(userId);
      return;
    }

    const member = party.members.find((m) => m.userId === userId);
    if (!member) return;

    member.online = false;
    member.offlineSince = now;

    if (party.leaderId === userId) {
      this.electNextLeader(party);
    }

    this.broadcastPartyState(party);
  }

  handlePlayerRoomChanged(userId: string): void {
    const partyId = this.partyByUser.get(userId);
    if (!partyId) return;
    const party = this.parties.get(partyId);
    if (!party) return;

    const member = party.members.find((m) => m.userId === userId);
    const live = this.bridge.getPartyUserInfo(userId);
    if (member && live) {
      member.username = live.username;
      member.avatarId = live.avatarId;
      member.lastRoomId = live.roomId;
      member.lastInAdventureZone = live.inAdventureZone;
    }

    this.broadcastPartyState(party);
  }

  tick(now = Date.now()): void {
    this.pruneExpiredInvites(now);

    const graceMs = this.getOfflineGraceMs();
    for (const party of Array.from(this.parties.values())) {
      const expiredUserIds: string[] = [];
      for (const member of [...party.members]) {
        if (!member.online && member.offlineSince !== null && now - member.offlineSince >= graceMs) {
          party.members = party.members.filter((m) => m.userId !== member.userId);
          this.partyByUser.delete(member.userId);
          expiredUserIds.push(member.userId);
        }
      }

      if (expiredUserIds.length > 0) {
        const remainingUserIds = party.members.map((m) => m.userId);
        const disbanded = party.members.length <= 1;
        if (disbanded) {
          this.disbandParty(party);
        } else {
          if (!party.members.some((m) => m.userId === party.leaderId)) {
            this.electNextLeader(party);
          }
          this.broadcastPartyState(party);
        }
        for (const uid of expiredUserIds) {
          this.bridge.onPartyMemberRemoved?.(uid, party.id, disbanded, remainingUserIds);
        }
        continue;
      }

      // Sync adventure-zone HP vitals across rooms when changed.
      const vitalsKey = this.computeVitalsKey(party);
      if (vitalsKey !== party.lastVitalsKey) {
        party.lastVitalsKey = vitalsKey;
        this.broadcastPartyState(party);
      }
    }
  }

  private getMaxSize(): number {
    return Math.max(2, Math.floor(COMBAT_TUNING.party.maxSize));
  }

  private getInviteTimeoutMs(): number {
    return Math.max(1, COMBAT_TUNING.party.inviteTimeoutMs);
  }

  private getOfflineGraceMs(): number {
    return Math.max(0, COMBAT_TUNING.party.offlineGraceMs);
  }

  private handleInvite(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'party_invite' }>,
    now: number
  ): void {
    this.pruneExpiredInvites(now);

    const sender = this.bridge.getPartyClientInfo(connectionId);
    if (!sender) return;

    if (!msg.targetId && !msg.targetName) {
      sender.send({ type: 'error', message: 'Player not found' });
      return;
    }

    if (msg.targetId?.startsWith('npc-')) {
      sender.send({ type: 'error', message: 'Cannot invite townsfolk' });
      return;
    }

    const maxSize = this.getMaxSize();
    const existingPartyId = this.partyByUser.get(sender.userId);
    const existingParty = existingPartyId ? this.parties.get(existingPartyId) ?? null : null;

    if (existingParty) {
      if (existingParty.leaderId !== sender.userId) {
        sender.send({ type: 'error', message: 'Only the party leader can invite' });
        return;
      }
      const pendingCount = this.countPendingForParty(existingParty.id);
      if (existingParty.members.length + pendingCount >= maxSize) {
        sender.send({ type: 'error', message: 'Party is full' });
        return;
      }
    } else {
      const pendingCount = this.countPendingFromInviter(sender.userId);
      if (1 + pendingCount >= maxSize) {
        sender.send({ type: 'error', message: 'Party is full' });
        return;
      }
    }

    const target = this.bridge.findOnlinePlayerByIdOrName(msg.targetId, msg.targetName);
    if (!target) {
      sender.send({ type: 'error', message: 'Player is not online' });
      return;
    }

    if (target.provider === 'npc') {
      sender.send({ type: 'error', message: 'Cannot invite townsfolk' });
      return;
    }

    if (target.userId === sender.userId) {
      sender.send({ type: 'error', message: 'Cannot invite yourself' });
      return;
    }

    if (this.partyByUser.has(target.userId)) {
      sender.send({ type: 'error', message: 'Already in a party' });
      return;
    }

    if (this.pendingByTarget.has(target.userId)) {
      sender.send({ type: 'error', message: 'Player already has an invite' });
      return;
    }

    let partyId: string;
    if (existingParty) {
      partyId = existingParty.id;
    } else {
      const existingProvisional = this.provisionalPartyIdBySoloInviter.get(sender.userId);
      if (existingProvisional) {
        partyId = existingProvisional;
      } else {
        partyId = crypto.randomUUID();
        this.provisionalPartyIdBySoloInviter.set(sender.userId, partyId);
      }
    }

    const expiresAt = now + this.getInviteTimeoutMs();
    const invite: InternalPendingInvite = {
      partyId,
      fromUserId: sender.userId,
      fromName: sender.username,
      toUserId: target.userId,
      toName: target.username,
      createdAt: now,
      expiresAt,
    };

    this.pendingByTarget.set(target.userId, invite);
    target.send({
      type: 'party_invite',
      invite: {
        partyId,
        fromId: publicId(sender.userId),
        fromName: sender.username,
        expiresAt,
      },
    });

    if (existingParty) {
      this.broadcastPartyState(existingParty);
    }
  }

  private handleRespond(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'party_respond' }>,
    now: number
  ): void {
    this.pruneExpiredInvites(now);

    const responder = this.bridge.getPartyClientInfo(connectionId);
    if (!responder) return;

    const invite = this.pendingByTarget.get(responder.userId);
    if (!invite || invite.partyId !== msg.partyId) {
      responder.send({ type: 'party_invite_cleared', partyId: msg.partyId });
      responder.send({ type: 'error', message: 'Party invite expired' });
      return;
    }

    this.pendingByTarget.delete(responder.userId);
    responder.send({ type: 'party_invite_cleared', partyId: invite.partyId });

    if (!msg.accept) {
      const party = this.parties.get(invite.partyId);
      if (party) {
        this.broadcastPartyState(party);
      } else {
        this.cleanupProvisionalIfUnused(invite.fromUserId);
      }
      return;
    }

    if (this.partyByUser.has(responder.userId)) {
      responder.send({ type: 'error', message: 'Already in a party' });
      return;
    }

    const maxSize = this.getMaxSize();
    let party = this.parties.get(invite.partyId);

    if (party) {
      if (party.members.length >= maxSize) {
        responder.send({ type: 'error', message: 'Party is full' });
        this.broadcastPartyState(party);
        return;
      }
      party.members.push({
        userId: responder.userId,
        username: responder.username,
        avatarId: responder.avatarId,
        joinedAt: now,
        online: true,
        offlineSince: null,
        lastRoomId: responder.roomId,
        lastInAdventureZone: responder.inAdventureZone,
      });
      this.partyByUser.set(responder.userId, party.id);
    } else {
      const inviter = this.bridge.getPartyUserInfo(invite.fromUserId);
      if (!inviter || this.partyByUser.has(inviter.userId)) {
        this.cleanupProvisionalIfUnused(invite.fromUserId);
        responder.send({ type: 'error', message: 'Party invite expired' });
        return;
      }

      party = {
        id: invite.partyId,
        leaderId: inviter.userId,
        members: [
          {
            userId: inviter.userId,
            username: inviter.username,
            avatarId: inviter.avatarId,
            joinedAt: invite.createdAt,
            online: true,
            offlineSince: null,
            lastRoomId: inviter.roomId,
            lastInAdventureZone: inviter.inAdventureZone,
          },
          {
            userId: responder.userId,
            username: responder.username,
            avatarId: responder.avatarId,
            joinedAt: now,
            online: true,
            offlineSince: null,
            lastRoomId: responder.roomId,
            lastInAdventureZone: responder.inAdventureZone,
          },
        ],
        lastVitalsKey: '',
      };
      this.parties.set(party.id, party);
      this.partyByUser.set(inviter.userId, party.id);
      this.partyByUser.set(responder.userId, party.id);
      this.provisionalPartyIdBySoloInviter.delete(inviter.userId);
    }

    // If responder had sent provisional solo invites before accepting, cancel them cleanly.
    this.cancelOutgoingProvisionalInvites(responder.userId);
    this.broadcastPartyState(party);
  }

  private handleLeave(connectionId: string): void {
    const sender = this.bridge.getPartyClientInfo(connectionId);
    if (!sender) return;

    const partyId = this.partyByUser.get(sender.userId);
    if (!partyId) return;
    const party = this.parties.get(partyId);
    if (!party) {
      this.partyByUser.delete(sender.userId);
      return;
    }

    this.removeMemberFromParty(party, sender.userId);
    sender.send({ type: 'party_state', party: null });
  }

  private handleKick(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'party_kick' }>
  ): void {
    const sender = this.bridge.getPartyClientInfo(connectionId);
    if (!sender) return;

    const partyId = this.partyByUser.get(sender.userId);
    const party = partyId ? this.parties.get(partyId) : undefined;
    if (!party) {
      sender.send({ type: 'error', message: 'You are not in a party' });
      return;
    }

    if (party.leaderId !== sender.userId) {
      sender.send({ type: 'error', message: 'Only the party leader can kick' });
      return;
    }

    const targetBase = msg.targetId.split('#')[0] ?? msg.targetId;
    const resolvedAccountId = accountIdFor(msg.targetId);
    const target = party.members.find(
      (m) =>
        (resolvedAccountId !== undefined && m.userId === resolvedAccountId) ||
        m.userId === msg.targetId ||
        m.userId === targetBase
    );
    if (!target) {
      sender.send({ type: 'error', message: 'Player is not in your party' });
      return;
    }

    if (target.userId === sender.userId) {
      sender.send({ type: 'error', message: 'Cannot kick yourself' });
      return;
    }

    this.removeMemberFromParty(party, target.userId);
    this.bridge.sendToUser(target.userId, { type: 'party_state', party: null });
  }

  private handlePromote(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'party_promote' }>
  ): void {
    const sender = this.bridge.getPartyClientInfo(connectionId);
    if (!sender) return;

    const partyId = this.partyByUser.get(sender.userId);
    const party = partyId ? this.parties.get(partyId) : undefined;
    if (!party) {
      sender.send({ type: 'error', message: 'You are not in a party' });
      return;
    }

    if (party.leaderId !== sender.userId) {
      sender.send({ type: 'error', message: 'Only the party leader can promote' });
      return;
    }

    const targetBase = msg.targetId.split('#')[0] ?? msg.targetId;
    const resolvedAccountId = accountIdFor(msg.targetId);
    const target = party.members.find(
      (m) =>
        (resolvedAccountId !== undefined && m.userId === resolvedAccountId) ||
        m.userId === msg.targetId ||
        m.userId === targetBase
    );
    if (!target) {
      sender.send({ type: 'error', message: 'Player is not in your party' });
      return;
    }

    if (target.userId === sender.userId) return;

    if (!target.online) {
      sender.send({ type: 'error', message: 'Player must be online to be promoted' });
      return;
    }

    party.leaderId = target.userId;
    this.broadcastPartyState(party);
  }

  private removeMemberFromParty(party: InternalParty, userId: string): void {
    party.members = party.members.filter((m) => m.userId !== userId);
    this.partyByUser.delete(userId);

    const remainingUserIds = party.members.map((m) => m.userId);
    const disbanded = party.members.length <= 1;
    if (disbanded) {
      this.disbandParty(party);
    } else {
      if (party.leaderId === userId) {
        this.electNextLeader(party);
      }
      this.broadcastPartyState(party);
    }
    this.bridge.onPartyMemberRemoved?.(userId, party.id, disbanded, remainingUserIds);
  }

  private electNextLeader(party: InternalParty): void {
    // Members are kept in join order; earliest-joined online member becomes leader.
    const nextOnline = party.members.find((m) => m.online);
    if (nextOnline) {
      party.leaderId = nextOnline.userId;
    } else if (party.members[0]) {
      party.leaderId = party.members[0].userId;
    }
  }

  private disbandParty(party: InternalParty): void {
    this.parties.delete(party.id);
    for (const member of party.members) {
      this.partyByUser.delete(member.userId);
      if (member.online) {
        this.bridge.sendToUser(member.userId, { type: 'party_state', party: null });
      }
    }
    for (const [targetId, inv] of Array.from(this.pendingByTarget.entries())) {
      if (inv.partyId === party.id) {
        this.pendingByTarget.delete(targetId);
        this.bridge.sendToUser(targetId, { type: 'party_invite_cleared', partyId: party.id });
      }
    }
  }

  private cancelOutgoingProvisionalInvites(userId: string): void {
    const provisionalId = this.provisionalPartyIdBySoloInviter.get(userId);
    if (!provisionalId) return;
    this.provisionalPartyIdBySoloInviter.delete(userId);
    for (const [targetId, inv] of Array.from(this.pendingByTarget.entries())) {
      if (inv.partyId === provisionalId && inv.fromUserId === userId) {
        this.pendingByTarget.delete(targetId);
        this.bridge.sendToUser(targetId, {
          type: 'party_invite_cleared',
          partyId: provisionalId,
        });
      }
    }
  }

  private cleanupProvisionalIfUnused(inviterUserId: string): void {
    const provisionalId = this.provisionalPartyIdBySoloInviter.get(inviterUserId);
    if (!provisionalId) return;
    for (const inv of this.pendingByTarget.values()) {
      if (inv.partyId === provisionalId) return;
    }
    this.provisionalPartyIdBySoloInviter.delete(inviterUserId);
  }

  private pruneExpiredInvites(now: number): void {
    const touchedPartyIds = new Set<string>();
    const touchedSoloInviters = new Set<string>();

    for (const [targetId, inv] of Array.from(this.pendingByTarget.entries())) {
      if (inv.expiresAt <= now) {
        this.pendingByTarget.delete(targetId);
        this.bridge.sendToUser(targetId, {
          type: 'party_invite_cleared',
          partyId: inv.partyId,
        });
        if (this.parties.has(inv.partyId)) {
          touchedPartyIds.add(inv.partyId);
        } else {
          touchedSoloInviters.add(inv.fromUserId);
        }
      }
    }

    for (const inviterId of touchedSoloInviters) {
      this.cleanupProvisionalIfUnused(inviterId);
    }
    for (const partyId of touchedPartyIds) {
      const party = this.parties.get(partyId);
      if (party) this.broadcastPartyState(party);
    }
  }

  private countPendingForParty(partyId: string): number {
    let count = 0;
    for (const inv of this.pendingByTarget.values()) {
      if (inv.partyId === partyId) count += 1;
    }
    return count;
  }

  private countPendingFromInviter(userId: string): number {
    let count = 0;
    for (const inv of this.pendingByTarget.values()) {
      if (inv.fromUserId === userId) count += 1;
    }
    return count;
  }

  private computeVitalsKey(party: InternalParty): string {
    let key = '';
    for (const member of party.members) {
      if (!member.online) continue;
      const live = this.bridge.getPartyUserInfo(member.userId);
      if (!live || !live.inAdventureZone) continue;
      const v = live.vitals;
      key += `${member.userId}:${v ? `${v.hp}/${v.maxHp}:${v.fainted ? 1 : 0}` : '-'};`;
    }
    return key;
  }

  private buildPartyState(party: InternalParty): PartyState {
    const members: PartyMemberState[] = party.members.map((member) => {
      const live = member.online ? this.bridge.getPartyUserInfo(member.userId) : null;
      if (live) {
        member.username = live.username;
        member.avatarId = live.avatarId;
        member.lastRoomId = live.roomId;
        member.lastInAdventureZone = live.inAdventureZone;
      }
      const inAdventureZone = live ? live.inAdventureZone : member.lastInAdventureZone;
      const vitals = live && inAdventureZone ? live.vitals : null;
      return {
        userId: publicId(member.userId),
        connectionId: live?.connectionId ?? null,
        username: member.username,
        avatarId: member.avatarId,
        persistent: isPersistentAccountId(member.userId),
        isLeader: party.leaderId === member.userId,
        online: member.online && Boolean(live),
        roomId: live ? live.roomId : member.lastRoomId,
        inAdventureZone,
        ...(vitals ? { hp: vitals.hp, maxHp: vitals.maxHp, fainted: vitals.fainted } : {}),
      };
    });

    const pendingInvites: PartyState['pendingInvites'] = [];
    for (const inv of this.pendingByTarget.values()) {
      if (inv.partyId === party.id) {
        pendingInvites.push({
          targetId: publicId(inv.toUserId),
          targetName: inv.toName,
          expiresAt: inv.expiresAt,
        });
      }
    }

    return {
      id: party.id,
      leaderId: publicId(party.leaderId),
      members,
      pendingInvites,
    };
  }

  private broadcastPartyState(party: InternalParty): void {
    party.lastVitalsKey = this.computeVitalsKey(party);
    const snapshot = this.buildPartyState(party);
    const payload: ServerMessage = { type: 'party_state', party: snapshot };
    for (const member of party.members) {
      if (member.online) {
        this.bridge.sendToUser(member.userId, payload);
      }
    }
  }
}
