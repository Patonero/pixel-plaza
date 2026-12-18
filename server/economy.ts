import { Hono } from 'hono';
import { z } from 'zod';
import {
  FOUNTAIN_WISH_COST,
  POCKET_ITEM_IDS,
  TREAT_GIFT_COST,
  getErrandDef,
  getPocketItemDef,
  type PocketItemId,
  type TreatKind,
} from '../shared/economy.js';
import type {
  EmoteId,
  PlayerState,
  RoomCelebrationState,
  TreatGiftEvent,
} from '../shared/protocol.js';
import type { AppConfig } from './config.js';
import type { ProfileStore } from './db.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

export interface EconomyRoomBroadcaster {
  setUserHeldItem(userId: string, heldItemId: PocketItemId | null): void;
  triggerUserEmote(userId: string, emote: EmoteId): void;
  isUserRoomCelebrating(userId: string): boolean;
  findTargetInUserRoom(userId: string, targetId: string): PlayerState | null;
  triggerRoomCelebration(userId: string, wishedBy: string): RoomCelebrationState;
  broadcastTreatGift(
    fromUserId: string,
    fromName: string,
    toId: string,
    toName: string,
    treat: TreatKind
  ): TreatGiftEvent;
}

const ItemActionSchema = z.object({
  itemId: z.enum(POCKET_ITEM_IDS),
});

const AcceptErrandSchema = z.object({
  errandId: z.string().trim().min(1).max(64),
});

const GiftTreatSchema = z.object({
  targetId: z.string().trim().min(1).max(64),
  targetName: z.string().trim().min(1).max(24),
  treat: z.enum(['cocoa', 'blossom']).default('cocoa'),
});

export function createEconomyRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: EconomyRoomBroadcaster
): Hono {
  const economy = new Hono();

  const getUser = (cookieHeader: string | undefined) => {
    const cookies = parseCookies(cookieHeader);
    return verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret, profiles.getSessionVersion);
  };

  economy.get('/', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    return c.json({ economy: profiles.getEconomy(user.id) });
  });

  economy.post('/pocket/use', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = ItemActionSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid item' }, 400);

    const res = profiles.useOrEquipPocketItem(user.id, parsed.data.itemId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    const def = getPocketItemDef(parsed.data.itemId);
    if (res.action !== 'used') {
      roomManager.setUserHeldItem(user.id, res.economy.equippedItemId);
    } else if (def.useEmote) {
      roomManager.triggerUserEmote(user.id, def.useEmote);
    }

    const toast =
      res.action === 'used'
        ? (def.useToast ?? `Used ${def.emoji} ${def.name}`)
        : res.action === 'equipped'
          ? `Holding ${def.emoji} ${def.name}`
          : `Tucked ${def.name} back in your pocket`;

    return c.json({ ok: true, action: res.action, economy: res.economy, toast });
  });

  economy.post('/shop/buy', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = ItemActionSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid item' }, 400);

    const res = profiles.buyShopItem(user.id, parsed.data.itemId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    const def = getPocketItemDef(parsed.data.itemId);
    return c.json({
      ok: true,
      economy: res.economy,
      toast: `Bought ${def.emoji} ${def.name}!`,
    });
  });

  economy.post('/errands/accept', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = AcceptErrandSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid errand' }, 400);

    const res = profiles.acceptErrand(user.id, parsed.data.errandId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    const def = getErrandDef(parsed.data.errandId);
    return c.json({
      ok: true,
      economy: res.economy,
      ...(def ? { toast: `Errand pinned: ${def.chipLabel}` } : {}),
    });
  });

  economy.post('/errands/abandon', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    return c.json({ ok: true, economy: profiles.abandonErrand(user.id) });
  });

  economy.post('/wish', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    if (roomManager.isUserRoomCelebrating(user.id)) {
      return c.json({ error: 'A Fountain Wish is already glowing!' }, 400);
    }

    const res = profiles.spendSunbeams(user.id, FOUNTAIN_WISH_COST);
    if (!res.ok) return c.json({ error: res.error, economy: res.economy }, 400);

    const celebration = roomManager.triggerRoomCelebration(user.id, user.username);
    return c.json({
      ok: true,
      economy: res.economy,
      celebration,
    });
  });

  economy.post('/gift', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = GiftTreatSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid gift payload' }, 400);

    const targetBaseId = parsed.data.targetId.split('#')[0] ?? parsed.data.targetId;
    if (targetBaseId === user.id) {
      return c.json({ error: 'Cannot gift a treat to yourself' }, 400);
    }

    const target = roomManager.findTargetInUserRoom(user.id, parsed.data.targetId);
    if (!target) {
      return c.json({ error: 'That neighbor is no longer in this room!' }, 400);
    }

    const res = profiles.spendSunbeams(user.id, TREAT_GIFT_COST);
    if (!res.ok) return c.json({ error: res.error, economy: res.economy }, 400);

    const event = roomManager.broadcastTreatGift(
      user.id,
      user.username,
      target.id,
      target.username,
      parsed.data.treat
    );
    return c.json({
      ok: true,
      economy: res.economy,
      event,
    });
  });

  return economy;
}
