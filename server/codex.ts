import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  FISHING_LUCK_RADIUS,
  FORAGE_COOLDOWN_MS,
  SPECIES_IDS,
  buildFishingStruggleParams,
  getBestOwnedRod,
  rollFishSize,
  rollSpeciesForHabitat,
  type FishingRodDef,
  type RolledFishSize,
  type SpeciesDef,
  type SpeciesId,
} from '../shared/codex.js';
import {
  ROOM_IDS,
  getRoomDefinition,
  type InteractiveProp,
  type PropKind,
  type RoomId,
} from '../shared/world.js';
import type { AppConfig } from './config.js';
import type { ProfileStore } from './db.js';
import type { RoomManager } from './room.js';
import { SESSION_COOKIE_NAME, parseCookies, verifySession } from './session.js';

const FISHING_ATTEMPT_TTL_MS = 60_000;

const FishStartSchema = z.object({
  spotId: z.string().trim().min(1).max(40),
});

const FishCompleteSchema = z.object({
  attemptId: z.string().trim().min(1).max(64),
  perfect: z.boolean().optional(),
});

const ForageSchema = z.object({
  propId: z.string().trim().min(1).max(40),
});

const DonateSchema = z.object({
  speciesId: z.enum(SPECIES_IDS),
});

interface PendingFishingAttempt {
  attemptId: string;
  userId: string;
  species: SpeciesDef;
  size: RolledFishSize;
  rod: FishingRodDef;
  hasLuckBoost: boolean;
  createdAt: number;
}

function findPropRoom(
  propId: string,
  kindList: readonly PropKind[]
): { roomId: RoomId; prop: InteractiveProp } | null {
  for (const roomId of ROOM_IDS) {
    const def = getRoomDefinition(roomId);
    const prop = def.props.find((p) => p.id === propId && kindList.includes(p.kind));
    if (prop) return { roomId, prop };
  }
  return null;
}

export function createCodexRouter(
  config: AppConfig,
  profiles: ProfileStore,
  roomManager: RoomManager
): Hono {
  const codex = new Hono();
  const pendingFishingAttempts = new Map<string, PendingFishingAttempt>();
  const forageCooldowns = new Map<string, number>();

  const getUser = (cookieHeader: string | undefined) => {
    const cookies = parseCookies(cookieHeader);
    return verifySession(cookies[SESSION_COOKIE_NAME], config.sessionSecret);
  };

  codex.get('/', (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);
    return c.json({ codex: profiles.getCodexOverview(user.id) });
  });

  codex.post('/fish/start', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = FishStartSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid fishing spot' }, 400);

    const found = findPropRoom(parsed.data.spotId, ['fishing_spot']);
    if (!found) return c.json({ error: 'Invalid fishing spot' }, 400);

    const userRoomId = roomManager.getUserRoomId(user.id);
    if (userRoomId && userRoomId !== found.roomId) {
      return c.json({ error: 'Move to that room to fish there' }, 400);
    }
    const roomId = userRoomId ?? found.roomId;

    const now = Date.now();
    for (const [uid, attempt] of pendingFishingAttempts) {
      if (now - attempt.createdAt > FISHING_ATTEMPT_TTL_MS) {
        pendingFishingAttempts.delete(uid);
      }
    }

    const economy = profiles.getEconomy(user.id);
    const rod = getBestOwnedRod(economy.pocket.map((s) => s.itemId));
    const hasLuckBoost = roomManager.hasNearbyHuman(user.id, FISHING_LUCK_RADIUS);
    const species = rollSpeciesForHabitat(roomId, 'fish', hasLuckBoost, Math.random, rod.luckBonus);
    const size = rollFishSize(species, hasLuckBoost, rod.luckBonus);
    const attemptId = crypto.randomUUID();
    pendingFishingAttempts.set(user.id, {
      attemptId,
      userId: user.id,
      species,
      size,
      rod,
      hasLuckBoost,
      createdAt: now,
    });

    return c.json(buildFishingStruggleParams(attemptId, species, size, rod, hasLuckBoost));
  });

  codex.post('/fish/complete', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = FishCompleteSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid fishing attempt' }, 400);

    const attempt = pendingFishingAttempts.get(user.id);
    if (!attempt || attempt.attemptId !== parsed.data.attemptId) {
      return c.json({ error: 'Invalid fishing attempt' }, 400);
    }
    pendingFishingAttempts.delete(user.id);

    if (Date.now() - attempt.createdAt > FISHING_ATTEMPT_TTL_MS) {
      return c.json({ error: 'Fishing attempt expired' }, 400);
    }

    const rawReward =
      Math.round(
        attempt.species.rewardSunbeams * attempt.size.rewardMult * attempt.rod.sunbeamBonusMult
      ) + (parsed.data.perfect ? 4 : 0);
    const res = profiles.recordDiscovery(
      user.id,
      attempt.species.id as SpeciesId,
      rawReward,
      new Date(),
      attempt.size.sizeCm
    );

    roomManager.triggerUserEmote(
      user.id,
      attempt.species.rarity === 'mythic' || attempt.species.rarity === 'rare'
        ? 'party'
        : 'sparkle'
    );

    return c.json({
      ok: true,
      species: attempt.species,
      sizeCm: attempt.size.sizeCm,
      sizeTier: attempt.size.sizeTier,
      rodName: attempt.rod.name,
      isNewDiscovery: res.isNewDiscovery,
      isNewRecord: res.isNewRecord,
      granted: res.granted,
      economy: res.economy,
      codex: res.codex,
    });
  });

  codex.post('/forage', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = ForageSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid foraging spot' }, 400);

    const found = findPropRoom(parsed.data.propId, ['forage_spot', 'planter_box']);
    if (!found) return c.json({ error: 'Invalid foraging spot' }, 400);

    const userRoomId = roomManager.getUserRoomId(user.id);
    if (userRoomId && userRoomId !== found.roomId) {
      return c.json({ error: 'Move to that room to forage there' }, 400);
    }
    const roomId = userRoomId ?? found.roomId;

    const now = Date.now();
    const cooldownKey = `${user.id}:${found.prop.id}`;
    const lastForage = forageCooldowns.get(cooldownKey) ?? 0;
    const elapsed = now - lastForage;
    if (elapsed < FORAGE_COOLDOWN_MS) {
      const remaining = FORAGE_COOLDOWN_MS - elapsed;
      return c.json(
        { error: `Ready in ${Math.ceil(remaining / 1000)}s`, retryAfterMs: remaining },
        429
      );
    }

    if (forageCooldowns.size > 500) {
      for (const [key, ts] of forageCooldowns) {
        if (now - ts >= FORAGE_COOLDOWN_MS) forageCooldowns.delete(key);
      }
    }
    forageCooldowns.set(cooldownKey, now);

    const species = rollSpeciesForHabitat(roomId, 'forage', false);
    const res = profiles.recordDiscovery(
      user.id,
      species.id as SpeciesId,
      species.rewardSunbeams
    );

    roomManager.triggerUserEmote(user.id, 'sparkle');

    return c.json({
      ok: true,
      species,
      isNewDiscovery: res.isNewDiscovery,
      granted: res.granted,
      economy: res.economy,
      codex: res.codex,
    });
  });

  codex.post('/museum/donate', async (c) => {
    const user = getUser(c.req.header('cookie'));
    if (!user) return c.json({ error: 'Not signed in' }, 401);

    const raw = await c.req.json().catch(() => null);
    const parsed = DonateSchema.safeParse(raw);
    if (!parsed.success) return c.json({ error: 'Invalid specimen' }, 400);

    const res = profiles.donateToMuseum(user.id, user.username, parsed.data.speciesId);
    if (!res.ok) return c.json({ error: res.error }, 400);

    roomManager.triggerUserEmote(user.id, 'party');
    roomManager.setUserHeldItem(user.id, res.economy.equippedItemId);

    return c.json(res);
  });

  return codex;
}
