import crypto from 'node:crypto';
import { accountIdFor, publicId } from './publicIds.js';
import type { ProfileStore } from './db.js';
import { sanitizeChatText } from './moderation.js';
import {
  STALL_MAX_LISTINGS,
  STALL_MAX_PRICE,
  STALL_MIN_PRICE,
  TRADE_MAX_ITEMS,
  TRADE_RANGE,
  getPocketItemDef,
  isItemTradable,
  type PlayerEconomyState,
  type PocketItemId,
  type PocketSlot,
} from '../shared/economy.js';
import type {
  ClientMessage,
  Direction,
  MarketStallState,
  ServerMessage,
  TradeSessionState,
  TradeSideState,
} from '../shared/protocol.js';
import { getRoomDefinition, type RoomId } from '../shared/world.js';

export interface TradingRoomBridge {
  getClientInfo(connectionId: string): {
    connectionId: string;
    userId: string;
    username: string;
    roomId: RoomId;
    x: number;
    y: number;
    provider: 'discord' | 'guest' | 'npc';
    send: (payload: ServerMessage) => void;
  } | null;
  seatClient(connectionId: string, x: number, y: number, facing: Direction): void;
  broadcastStalls(roomId: RoomId, stalls: MarketStallState[]): void;
  setUserHeldItem(userId: string, heldItemId: PocketItemId | null): void;
  pushEconomyUpdate(userId: string, economy: PlayerEconomyState, toast?: string): void;
}

interface PendingTradeInvite {
  tradeId: string;
  fromConnectionId: string;
  fromUserId: string;
  fromName: string;
  toConnectionId: string;
  toUserId: string;
  createdAt: number;
}

const MARKET_ROOM_ID: RoomId = 'lantern-market';
const STALL_AUTO_CLOSE_RADIUS = 76;
const TRADE_INVITE_TTL_MS = 60_000;

function snapshotStall(stall: MarketStallState): MarketStallState {
  return {
    ...stall,
    listings: stall.listings.map((listing) => ({ ...listing })),
  };
}

function snapshotTrade(trade: TradeSessionState): TradeSessionState {
  return {
    id: trade.id,
    a: { ...trade.a, userId: publicId(trade.a.userId), items: trade.a.items.map((slot) => ({ ...slot })) },
    b: { ...trade.b, userId: publicId(trade.b.userId), items: trade.b.items.map((slot) => ({ ...slot })) },
    updatedAt: trade.updatedAt,
  };
}

export class TradingManager {
  private readonly profiles: ProfileStore;
  private readonly bridge: TradingRoomBridge;
  private readonly stallsByMat = new Map<string, MarketStallState>();
  private readonly pendingInvites = new Map<string, PendingTradeInvite>();
  private readonly activeTrades = new Map<string, TradeSessionState>();

  constructor(profiles: ProfileStore, bridge: TradingRoomBridge) {
    this.profiles = profiles;
    this.bridge = bridge;
  }

  getStallsForRoom(roomId: RoomId): MarketStallState[] {
    if (roomId !== MARKET_ROOM_ID) return [];
    return Array.from(this.stallsByMat.values(), snapshotStall);
  }

  handleMessage(connectionId: string, msg: ClientMessage): boolean {
    switch (msg.type) {
      case 'stall_open':
        this.handleStallOpen(connectionId, msg);
        return true;
      case 'stall_close':
        this.handleStallClose(connectionId);
        return true;
      case 'stall_buy':
        this.handleStallBuy(connectionId, msg);
        return true;
      case 'trade_request':
        this.handleTradeRequest(connectionId, msg);
        return true;
      case 'trade_respond':
        this.handleTradeRespond(connectionId, msg);
        return true;
      case 'trade_update':
        this.handleTradeUpdate(connectionId, msg);
        return true;
      case 'trade_lock':
        this.handleTradeLock(connectionId, msg);
        return true;
      case 'trade_confirm':
        this.handleTradeConfirm(connectionId, msg);
        return true;
      case 'trade_cancel':
        this.handleTradeCancel(connectionId, msg);
        return true;
      default:
        return false;
    }
  }

  handlePlayerMoved(connectionId: string, x: number, y: number): void {
    const stall = this.findStallByConnection(connectionId);
    if (!stall) return;
    if (Math.hypot(x - stall.x, y - stall.y) > STALL_AUTO_CLOSE_RADIUS) {
      this.stallsByMat.delete(stall.matId);
      this.broadcastMarketStalls();
    }
  }

  handlePlayerRoomChangeOrDisconnect(
    connectionId: string,
    reason: 'disconnected' | 'cancelled'
  ): void {
    const stall = this.findStallByConnection(connectionId);
    if (stall) {
      this.stallsByMat.delete(stall.matId);
      this.broadcastMarketStalls();
    }

    const message =
      reason === 'disconnected' ? 'Trade partner disconnected.' : 'Trade cancelled.';

    for (const [tradeId, invite] of Array.from(this.pendingInvites.entries())) {
      if (invite.fromConnectionId === connectionId || invite.toConnectionId === connectionId) {
        this.pendingInvites.delete(tradeId);
        const partnerId =
          invite.fromConnectionId === connectionId
            ? invite.toConnectionId
            : invite.fromConnectionId;
        this.sendToConnection(partnerId, {
          type: 'trade_closed',
          tradeId,
          reason,
          message,
        });
      }
    }

    for (const [tradeId, trade] of Array.from(this.activeTrades.entries())) {
      if (trade.a.connectionId === connectionId || trade.b.connectionId === connectionId) {
        this.activeTrades.delete(tradeId);
        const partnerId =
          trade.a.connectionId === connectionId ? trade.b.connectionId : trade.a.connectionId;
        this.sendToConnection(partnerId, {
          type: 'trade_closed',
          tradeId,
          reason,
          message,
        });
        if (reason === 'cancelled') {
          this.sendToConnection(connectionId, {
            type: 'trade_closed',
            tradeId,
            reason,
            message,
          });
        }
      }
    }
  }

  private handleStallOpen(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'stall_open' }>
  ): void {
    const client = this.bridge.getClientInfo(connectionId);
    if (!client) return;

    if (client.roomId !== MARKET_ROOM_ID) {
      client.send({ type: 'error', message: 'Stalls can only be opened in Lantern Market.' });
      return;
    }

    const marketRoom = getRoomDefinition(MARKET_ROOM_ID);
    const mat = marketRoom.props.find((prop) => prop.id === msg.matId && prop.kind === 'market_mat');
    if (!mat) {
      client.send({ type: 'error', message: 'Invalid market mat.' });
      return;
    }

    if (this.stallsByMat.has(mat.id)) {
      client.send({ type: 'error', message: 'This market mat is already occupied.' });
      return;
    }

    if (this.hasOpenStall(client.connectionId, client.userId)) {
      client.send({ type: 'error', message: 'You already have an open stall.' });
      return;
    }

    if (this.hasActiveTrade(client.connectionId, client.userId)) {
      client.send({ type: 'error', message: 'Finish your active trade before opening a stall.' });
      return;
    }

    const title = sanitizeChatText(msg.title).slice(0, 32);
    if (!title) {
      client.send({ type: 'error', message: 'Stall title cannot be empty.' });
      return;
    }

    const merged = new Map<PocketItemId, { qty: number; unitPrice: number }>();
    for (const entry of msg.listings) {
      if (!isItemTradable(entry.itemId)) {
        client.send({ type: 'error', message: 'Bound items cannot be vended.' });
        return;
      }
      if (
        !Number.isInteger(entry.qty) ||
        entry.qty < 1 ||
        entry.qty > 99 ||
        !Number.isInteger(entry.unitPrice) ||
        entry.unitPrice < STALL_MIN_PRICE ||
        entry.unitPrice > STALL_MAX_PRICE
      ) {
        client.send({ type: 'error', message: 'Invalid stall listing.' });
        return;
      }
      const existing = merged.get(entry.itemId);
      if (existing) {
        existing.qty += entry.qty;
        existing.unitPrice = entry.unitPrice;
      } else {
        if (merged.size >= STALL_MAX_LISTINGS) {
          client.send({
            type: 'error',
            message: `Stalls can list at most ${STALL_MAX_LISTINGS} items.`,
          });
          return;
        }
        merged.set(entry.itemId, { qty: entry.qty, unitPrice: entry.unitPrice });
      }
    }

    if (merged.size === 0) {
      client.send({ type: 'error', message: 'Add at least one item to open a stall.' });
      return;
    }

    const economy = this.profiles.getEconomy(client.userId);
    for (const [itemId, { qty }] of merged.entries()) {
      const owned = economy.pocket.find((slot) => slot.itemId === itemId)?.qty ?? 0;
      if (owned < qty) {
        client.send({ type: 'error', message: 'You do not have enough items to list.' });
        return;
      }
    }

    const seatX = mat.seatX ?? mat.x;
    const seatY = mat.seatY ?? mat.y;
    const seatFacing = mat.seatFacing ?? 'down';

    const stall: MarketStallState = {
      matId: mat.id,
      ownerConnectionId: client.connectionId,
      ownerUserId: client.userId,
      ownerName: client.username,
      title,
      x: mat.x,
      y: mat.y,
      listings: Array.from(merged.entries()).map(([itemId, { qty, unitPrice }]) => ({
        id: crypto.randomUUID(),
        itemId,
        qty,
        unitPrice,
      })),
      openedAt: Date.now(),
    };

    this.stallsByMat.set(mat.id, stall);
    this.bridge.seatClient(client.connectionId, seatX, seatY, seatFacing);
    this.broadcastMarketStalls();
  }

  private handleStallClose(connectionId: string): void {
    const stall = this.findStallByConnection(connectionId);
    if (!stall) return;
    this.stallsByMat.delete(stall.matId);
    this.broadcastMarketStalls();
  }

  private handleStallBuy(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'stall_buy' }>
  ): void {
    const buyer = this.bridge.getClientInfo(connectionId);
    if (!buyer) return;

    if (buyer.roomId !== MARKET_ROOM_ID) {
      buyer.send({ type: 'error', message: 'Visit Lantern Market to buy from stalls.' });
      return;
    }

    const stall = this.stallsByMat.get(msg.matId);
    if (!stall) {
      buyer.send({ type: 'error', message: 'This stall is no longer open.' });
      return;
    }

    if (stall.ownerUserId === buyer.userId || stall.ownerConnectionId === buyer.connectionId) {
      buyer.send({ type: 'error', message: 'Cannot buy from your own stall.' });
      return;
    }

    const listingIdx = stall.listings.findIndex((entry) => entry.id === msg.listingId);
    if (listingIdx === -1) {
      buyer.send({ type: 'error', message: 'That item is no longer listed.' });
      return;
    }

    const listing = stall.listings[listingIdx];
    const requestedQty = msg.qty ?? 1;
    if (!Number.isInteger(requestedQty) || requestedQty < 1 || requestedQty > listing.qty) {
      buyer.send({ type: 'error', message: 'Not enough stock left in this stall.' });
      return;
    }

    const res = this.profiles.executeStallPurchase(
      buyer.userId,
      stall.ownerUserId,
      listing.itemId,
      requestedQty,
      listing.unitPrice
    );
    if (!res.ok) {
      // Reconcile ghost listings if seller consumed/moved items while stall remained open
      const sellerEcon = this.profiles.getEconomy(stall.ownerUserId);
      const ownedQty =
        sellerEcon.pocket.find((s) => s.itemId === listing.itemId)?.qty ?? 0;
      if (ownedQty < listing.qty) {
        if (ownedQty <= 0) {
          stall.listings.splice(listingIdx, 1);
          if (stall.listings.length === 0) {
            this.stallsByMat.delete(stall.matId);
          }
        } else {
          listing.qty = ownedQty;
        }
        this.broadcastMarketStalls();
      }
      buyer.send({ type: 'error', message: res.error });
      return;
    }

    listing.qty -= requestedQty;
    if (listing.qty <= 0) {
      stall.listings.splice(listingIdx, 1);
      if (stall.listings.length === 0) {
        this.stallsByMat.delete(stall.matId);
      }
    }

    this.broadcastMarketStalls();
    this.bridge.setUserHeldItem(stall.ownerUserId, res.sellerEconomy.equippedItemId);

    const item = getPocketItemDef(listing.itemId);
    this.bridge.pushEconomyUpdate(
      buyer.userId,
      res.buyerEconomy,
      `Bought ${item.emoji} ${item.name} (-${res.total} ☀)`
    );
    this.bridge.pushEconomyUpdate(
      stall.ownerUserId,
      res.sellerEconomy,
      `Sold ${item.emoji} ${item.name} (+${res.sellerNet} ☀)`
    );
  }

  private handleTradeRequest(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_request' }>
  ): void {
    const sender = this.bridge.getClientInfo(connectionId);
    if (!sender) return;

    if (msg.targetId === connectionId || accountIdFor(msg.targetId) === sender.userId) {
      sender.send({ type: 'error', message: 'Cannot trade with yourself.' });
      return;
    }

    const target = this.bridge.getClientInfo(msg.targetId);
    if (!target) {
      sender.send({ type: 'error', message: 'Player is not available to trade.' });
      return;
    }

    if (target.userId === sender.userId) {
      sender.send({ type: 'error', message: 'Cannot trade with yourself.' });
      return;
    }

    if (target.provider === 'npc') {
      sender.send({ type: 'error', message: 'You cannot trade with townsfolk.' });
      return;
    }

    if (target.roomId !== sender.roomId) {
      sender.send({ type: 'error', message: 'Player must be in the same room to trade.' });
      return;
    }

    if (Math.hypot(sender.x - target.x, sender.y - target.y) > TRADE_RANGE) {
      sender.send({ type: 'error', message: 'Move closer to trade.' });
      return;
    }

    if (this.isBusy(sender.connectionId, sender.userId)) {
      sender.send({
        type: 'error',
        message: 'Close your stall or finish your current trade first.',
      });
      return;
    }

    if (this.isBusy(target.connectionId, target.userId)) {
      sender.send({ type: 'error', message: `${target.username} is currently busy.` });
      return;
    }

    // Prune expired invites and replace any superseded pending invite for sender or target
    const now = Date.now();
    for (const [existingId, existing] of Array.from(this.pendingInvites.entries())) {
      if (now - existing.createdAt > TRADE_INVITE_TTL_MS) {
        this.pendingInvites.delete(existingId);
        continue;
      }
      if (
        existing.toConnectionId === target.connectionId ||
        existing.fromConnectionId === sender.connectionId
      ) {
        this.pendingInvites.delete(existingId);
        if (existing.fromConnectionId !== sender.connectionId) {
          this.bridge.getClientInfo(existing.fromConnectionId)?.send({
            type: 'trade_closed',
            tradeId: existingId,
            reason: 'cancelled',
            message: 'Trade invite expired.',
          });
        }
      }
    }

    const tradeId = crypto.randomUUID();
    this.pendingInvites.set(tradeId, {
      tradeId,
      fromConnectionId: sender.connectionId,
      fromUserId: sender.userId,
      fromName: sender.username,
      toConnectionId: target.connectionId,
      toUserId: target.userId,
      createdAt: now,
    });

    target.send({
      type: 'trade_invite',
      invite: {
        tradeId,
        fromId: sender.connectionId,
        fromName: sender.username,
      },
    });
  }

  private handleTradeRespond(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_respond' }>
  ): void {
    const responder = this.bridge.getClientInfo(connectionId);
    const invite = this.pendingInvites.get(msg.tradeId);

    if (!invite || invite.toConnectionId !== connectionId) {
      responder?.send({ type: 'error', message: 'Trade invite is no longer valid.' });
      return;
    }

    this.pendingInvites.delete(msg.tradeId);
    if (Date.now() - invite.createdAt > TRADE_INVITE_TTL_MS) {
      responder?.send({ type: 'error', message: 'Trade invite expired.' });
      return;
    }
    const requester = this.bridge.getClientInfo(invite.fromConnectionId);

    if (!msg.accept) {
      requester?.send({
        type: 'trade_closed',
        tradeId: msg.tradeId,
        reason: 'declined',
        message: `${responder?.username ?? 'Player'} declined the trade.`,
      });
      return;
    }

    if (!requester || !responder) {
      responder?.send({
        type: 'trade_closed',
        tradeId: msg.tradeId,
        reason: 'disconnected',
        message: 'Trade partner disconnected.',
      });
      return;
    }

    if (requester.roomId !== responder.roomId) {
      const closed: ServerMessage = {
        type: 'trade_closed',
        tradeId: msg.tradeId,
        reason: 'cancelled',
        message: 'Both players must be in the same room to trade.',
      };
      requester.send(closed);
      responder.send(closed);
      return;
    }

    if (Math.hypot(requester.x - responder.x, requester.y - responder.y) > TRADE_RANGE) {
      const closed: ServerMessage = {
        type: 'trade_closed',
        tradeId: msg.tradeId,
        reason: 'cancelled',
        message: 'Move closer to trade.',
      };
      requester.send(closed);
      responder.send(closed);
      return;
    }

    if (
      this.isBusy(requester.connectionId, requester.userId) ||
      this.isBusy(responder.connectionId, responder.userId)
    ) {
      const closed: ServerMessage = {
        type: 'trade_closed',
        tradeId: msg.tradeId,
        reason: 'cancelled',
        message: 'Trade could not start because a player is busy.',
      };
      requester.send(closed);
      responder.send(closed);
      return;
    }

    const trade: TradeSessionState = {
      id: msg.tradeId,
      a: {
        connectionId: requester.connectionId,
        userId: requester.userId,
        username: requester.username,
        items: [],
        sunbeams: 0,
        locked: false,
        confirmed: false,
      },
      b: {
        connectionId: responder.connectionId,
        userId: responder.userId,
        username: responder.username,
        items: [],
        sunbeams: 0,
        locked: false,
        confirmed: false,
      },
      updatedAt: Date.now(),
    };

    this.activeTrades.set(trade.id, trade);
    this.sendTradeState(trade);
  }

  private handleTradeUpdate(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_update' }>
  ): void {
    const sender = this.bridge.getClientInfo(connectionId);
    if (!sender) return;

    const trade = this.activeTrades.get(msg.tradeId);
    const side = trade ? this.getTradeSide(trade, connectionId) : null;
    if (!trade || !side) {
      sender.send({ type: 'error', message: 'Trade session not found.' });
      return;
    }

    const merged = new Map<PocketItemId, number>();
    for (const entry of msg.items) {
      if (!isItemTradable(entry.itemId)) {
        sender.send({ type: 'error', message: 'Bound items cannot be traded.' });
        return;
      }
      if (!Number.isInteger(entry.qty) || entry.qty < 1) {
        sender.send({ type: 'error', message: 'Invalid item quantity.' });
        return;
      }
      if (!merged.has(entry.itemId) && merged.size >= TRADE_MAX_ITEMS) {
        sender.send({
          type: 'error',
          message: `You can offer at most ${TRADE_MAX_ITEMS} item stacks.`,
        });
        return;
      }
      merged.set(entry.itemId, (merged.get(entry.itemId) ?? 0) + entry.qty);
    }

    const economy = this.profiles.getEconomy(sender.userId);
    if (msg.sunbeams > economy.sunbeams) {
      sender.send({ type: 'error', message: 'Not enough Sunbeams!' });
      return;
    }

    const items: PocketSlot[] = [];
    for (const [itemId, qty] of merged.entries()) {
      const owned = economy.pocket.find((slot) => slot.itemId === itemId)?.qty ?? 0;
      if (owned < qty) {
        sender.send({ type: 'error', message: 'You do not have enough of that item.' });
        return;
      }
      items.push({ itemId, qty });
    }

    side.items = items;
    side.sunbeams = msg.sunbeams;

    // Anti-scam: any offer change unlocks & unconfirms BOTH sides
    trade.a.locked = false;
    trade.a.confirmed = false;
    trade.b.locked = false;
    trade.b.confirmed = false;
    trade.updatedAt = Date.now();

    this.sendTradeState(trade);
  }

  private handleTradeLock(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_lock' }>
  ): void {
    const sender = this.bridge.getClientInfo(connectionId);
    if (!sender) return;

    const trade = this.activeTrades.get(msg.tradeId);
    const side = trade ? this.getTradeSide(trade, connectionId) : null;
    if (!trade || !side) {
      sender.send({ type: 'error', message: 'Trade session not found.' });
      return;
    }

    side.locked = true;
    trade.updatedAt = Date.now();
    this.sendTradeState(trade);
  }

  private handleTradeConfirm(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_confirm' }>
  ): void {
    const sender = this.bridge.getClientInfo(connectionId);
    if (!sender) return;

    const trade = this.activeTrades.get(msg.tradeId);
    const side = trade ? this.getTradeSide(trade, connectionId) : null;
    if (!trade || !side) {
      sender.send({ type: 'error', message: 'Trade session not found.' });
      return;
    }

    if (!trade.a.locked || !trade.b.locked) {
      sender.send({ type: 'error', message: 'Both sides must lock first.' });
      return;
    }

    side.confirmed = true;
    trade.updatedAt = Date.now();

    if (!trade.a.confirmed || !trade.b.confirmed) {
      this.sendTradeState(trade);
      return;
    }

    this.activeTrades.delete(trade.id);
    const res = this.profiles.executeP2PTrade(
      trade.a.userId,
      { items: trade.a.items, sunbeams: trade.a.sunbeams },
      trade.b.userId,
      { items: trade.b.items, sunbeams: trade.b.sunbeams }
    );

    if (!res.ok) {
      this.sendTradeClosed(trade.a.connectionId, trade.b.connectionId, trade.id, 'cancelled', res.error);
      return;
    }

    this.bridge.setUserHeldItem(trade.a.userId, res.economyA.equippedItemId);
    this.bridge.setUserHeldItem(trade.b.userId, res.economyB.equippedItemId);
    this.bridge.pushEconomyUpdate(trade.a.userId, res.economyA, 'Trade complete!');
    this.bridge.pushEconomyUpdate(trade.b.userId, res.economyB, 'Trade complete!');
    this.sendTradeClosed(
      trade.a.connectionId,
      trade.b.connectionId,
      trade.id,
      'completed',
      'Trade complete!'
    );
  }

  private handleTradeCancel(
    connectionId: string,
    msg: Extract<ClientMessage, { type: 'trade_cancel' }>
  ): void {
    const sender = this.bridge.getClientInfo(connectionId);
    const actorName = sender?.username ?? 'Player';

    const trade = this.activeTrades.get(msg.tradeId);
    if (trade && this.getTradeSide(trade, connectionId)) {
      this.activeTrades.delete(trade.id);
      this.sendTradeClosed(
        trade.a.connectionId,
        trade.b.connectionId,
        trade.id,
        'cancelled',
        `${actorName} cancelled the trade.`
      );
      return;
    }

    const invite = this.pendingInvites.get(msg.tradeId);
    if (
      invite &&
      (invite.fromConnectionId === connectionId || invite.toConnectionId === connectionId)
    ) {
      this.pendingInvites.delete(invite.tradeId);
      this.sendTradeClosed(
        invite.fromConnectionId,
        invite.toConnectionId,
        invite.tradeId,
        'cancelled',
        `${actorName} cancelled the trade.`
      );
    }
  }

  private broadcastMarketStalls(): void {
    this.bridge.broadcastStalls(MARKET_ROOM_ID, this.getStallsForRoom(MARKET_ROOM_ID));
  }

  private sendTradeState(trade: TradeSessionState): void {
    const payload: ServerMessage = { type: 'trade_state', trade: snapshotTrade(trade) };
    this.sendToConnection(trade.a.connectionId, payload);
    this.sendToConnection(trade.b.connectionId, payload);
  }

  private sendTradeClosed(
    connA: string,
    connB: string,
    tradeId: string,
    reason: 'completed' | 'cancelled' | 'declined' | 'disconnected',
    message: string
  ): void {
    const payload: ServerMessage = { type: 'trade_closed', tradeId, reason, message };
    this.sendToConnection(connA, payload);
    this.sendToConnection(connB, payload);
  }

  private sendToConnection(connectionId: string, payload: ServerMessage): void {
    this.bridge.getClientInfo(connectionId)?.send(payload);
  }

  private getTradeSide(trade: TradeSessionState, connectionId: string): TradeSideState | null {
    if (trade.a.connectionId === connectionId) return trade.a;
    if (trade.b.connectionId === connectionId) return trade.b;
    return null;
  }

  private findStallByConnection(connectionId: string): MarketStallState | null {
    for (const stall of this.stallsByMat.values()) {
      if (stall.ownerConnectionId === connectionId) return stall;
    }
    return null;
  }

  private hasOpenStall(connectionId: string, userId: string): boolean {
    for (const stall of this.stallsByMat.values()) {
      if (stall.ownerConnectionId === connectionId || stall.ownerUserId === userId) {
        return true;
      }
    }
    return false;
  }

  private hasActiveTrade(connectionId: string, userId: string): boolean {
    for (const trade of this.activeTrades.values()) {
      if (
        trade.a.connectionId === connectionId ||
        trade.b.connectionId === connectionId ||
        trade.a.userId === userId ||
        trade.b.userId === userId
      ) {
        return true;
      }
    }
    return false;
  }

  isBusyConnection(connectionId: string): boolean {
    const userId = this.bridge.getClientInfo(connectionId)?.userId;
    return userId !== undefined && this.isBusy(connectionId, userId);
  }

  private isBusy(connectionId: string, userId: string): boolean {
    return this.hasOpenStall(connectionId, userId) || this.hasActiveTrade(connectionId, userId);
  }
}
