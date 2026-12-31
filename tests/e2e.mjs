import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const CDP_URL = process.env.E2E_CDP_URL || 'http://127.0.0.1:9222';
const SCREENSHOT_DIR = process.argv[2] || process.env.E2E_SCREENSHOT_DIR || '';

/** A map object from the shipped map file, so map edits move the clicks with them. */
function mapObj(roomId, objectId) {
  const map = JSON.parse(fs.readFileSync(path.resolve('shared', 'maps', `${roomId}.json`), 'utf8'));
  const obj = objectId === 'spawn' ? map.objects.find((o) => o.kind === 'spawn') : map.objects.find((o) => o.id === objectId);
  if (!obj) throw new Error(`${roomId} has no object ${objectId}`);
  return obj;
}
const GROVE_GATE = mapObj('lantern-grove', 'grove-dungeon-gate');
const DEEPWAY_GATE = mapObj('lantern-grove', 'grove-deepway-gate');
/** Deepways door slot centres (#379), N E S W; every crypt template shares them */
const DW_DOORS = [{ x: 900, y: 38 }, { x: 1162, y: 400 }, { x: 900, y: 762 }, { x: 38, y: 400 }];
const GROVE_SPAWN = mapObj('lantern-grove', 'spawn');
// Open ground south of the grove spawn: aim point for throws and the dash, away from the Armory and the north portal
const GROVE_SOUTH = { x: GROVE_SPAWN.x, y: GROVE_SPAWN.y + 250 };
const MUSEUM = mapObj('cozy-library', 'library-museum-case');
const INTRO_PILLAR = mapObj('crypt-intro', 'intro-pillar-w-2');
const INTRO_EXIT = mapObj('crypt-intro', 'crypt-intro-exit-0');

const CANDIDATE_BROWSERS = [
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

async function connectBrowser() {
  try {
    const browser = await chromium.connectOverCDP(CDP_URL, { timeout: 3500 });
    console.log(`[e2e] Connected to existing browser over CDP (${CDP_URL})`);
    return { browser, viaCdp: true };
  } catch {
    const executablePath = CANDIDATE_BROWSERS.find((p) => fs.existsSync(p));
    if (!executablePath) {
      throw new Error(
        `Could not connect to CDP (${CDP_URL}) and no Chromium browser binary was found.`
      );
    }
    console.log(`[e2e] Launching headless browser: ${executablePath}`);
    const browser = await chromium.launch({ executablePath, headless: true });
    return { browser, viaCdp: false };
  }
}

async function saveShot(page, name, clip) {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const filePath = path.join(SCREENSHOT_DIR, name);
  await page.screenshot({ path: filePath, clip });
  console.log(`[e2e] Saved screenshot: ${filePath}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const MILO_WORLD_POINTS = [
  [285, 185],
  [185, 205],
  [310, 245],
];

async function getSunbeams(page, timeoutMs = 6000) {
  const pill = page.locator('button[title="Sunbeams"]');
  await pill.waitFor({ timeout: timeoutMs });
  const text = (await pill.innerText()).trim();
  const value = Number.parseInt(text, 10);
  assert(!Number.isNaN(value), `Expected numeric Sunbeam balance, got "${text}"`);
  return value;
}

async function expectSunbeams(page, expected, timeoutMs = 6000) {
  const pill = page.locator('button[title="Sunbeams"]');
  await pill.waitFor({ timeout: timeoutMs });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const text = (await pill.innerText()).trim();
    if (text === String(expected)) return;
    await page.waitForTimeout(80);
  }
  const actual = (await pill.innerText()).trim();
  assert(actual === String(expected), `Expected Sunbeam balance ${expected}, got "${actual}"`);
}

async function waitUntil(predicate, message, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for condition: ${message}`);
}

/** Clicks a world point through the live camera hook (#167): HUD overscroll (#297) moves the view, so screen guesses miss. */
async function clickWorld(page, wx, wy, options) {
  // Two frames first: the canvas applies a room change (state reset, camera snap) on its next frame, and drops a
  // click that lands before it. A fixed sleep after a room jump is not enough on a loaded machine (museum/fishing flake)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at = await page.evaluate(([x, y]) => window.__plazaCamera.worldToScreen(x, y), [wx, wy]);
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? 'none', [at.x, at.y]);
  assert(hit === 'CANVAS', `World point (${wx}, ${wy}) is under the HUD (${hit}) at screen (${Math.round(at.x)}, ${Math.round(at.y)})`);
  await page.mouse.click(at.x, at.y, options);
}

/** Clicks the first live enemy that is on open canvas (#297: combat HUD overscroll can put enemies under the bar). */
async function clickVisibleFoe(page, enemies) {
  for (const foe of enemies ?? []) {
    if (!foe.alive) continue;
    const at = await page.evaluate(([x, y]) => window.__plazaCamera.worldToScreen(x, y), [foe.x, foe.y]);
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? 'none', [at.x, at.y]);
    if (hit !== 'CANVAS') continue;
    await page.mouse.click(at.x, at.y);
    return true;
  }
  return false;
}

async function walkAndTalkToMilo(page) {
  const clearTargetBtn = page.getByRole('button', { name: 'Clear target' });
  const closeDialogueBtn = page.getByRole('button', { name: 'Close dialogue' });
  for (let round = 0; round < 4; round += 1) {
    for (const [x, y] of MILO_WORLD_POINTS) {
      await clickWorld(page, x, y);
      await page.waitForTimeout(160);
      if (await clearTargetBtn.isVisible()) {
        // Walking to melee range via A* automatically opens the dedicated NPC dialogue on arrival
        await closeDialogueBtn.waitFor({ timeout: 6000 });
        return;
      }
    }
    await page.waitForTimeout(350);
  }
  throw new Error('Could not target and walk to Milo from Sunbeam Plaza waypoints');
}

async function catchFishOnPier(page) {
  const fishingDialog = page.getByRole('dialog', { name: /Pier Edge/i });
  const waitingLabel = fishingDialog.getByText(/Waiting…/i);
  const hookBtn = fishingDialog.getByRole('button', { name: /^Hook!/i });
  const holdReelBtn = fishingDialog.getByRole('button', { name: /Hold to Reel/i });
  const castAgainBtn = fishingDialog.getByRole('button', { name: /^Cast Again$/i });
  const doneBtn = fishingDialog.getByRole('button', { name: /^Done$/i });
  const rewardBadge = fishingDialog.getByText(/^\+\d+\s*☀$/);
  const escapedBadge = fishingDialog.getByText(/Line snapped!|Got away!/i);

  // Click Pier Edge fishing spot -> walks up and casts
  await clickWorld(page, 560, 650);
  await fishingDialog.waitFor({ timeout: 8000 });
  await fishingDialog.getByText(/Bamboo Rod/i).waitFor({ timeout: 4000 });
  await waitUntil(
    async () => (await waitingLabel.isVisible()) || (await hookBtn.isVisible()),
    'FishingOverlay should enter Waiting or Hook state',
    5000
  );

  let shotSaved = false;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await hookBtn.waitFor({ timeout: 6000 });
    await hookBtn.click();
    await holdReelBtn.waitFor({ timeout: 4000 });

    // Let the tug-of-war struggle run a beat before capturing the active reeling screenshot
    if (!shotSaved) {
      await page.waitForTimeout(260);
      await saveShot(page, 'e2e-p23-fishing.png');
      shotSaved = true;
    }

    // Steer inside the page on every frame: a Node-side loop lags (one round trip per step) and can hover the
    // struggle at a stalemate past the deadline on a busy machine
    await page.evaluate(() => {
      const press = (type) => window.dispatchEvent(new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true }));
      let holding = false;
      const step = () => {
        const dialog = document.querySelector('[role="dialog"][aria-label="Pier Edge"]');
        const catcher = dialog?.querySelector('[data-fishing-catcher]');
        const fish = dialog?.querySelector('[data-fishing-fish]');
        if (!catcher || !fish) {
          if (holding) press('keyup');
          window.__fishSteer = null;
          return;
        }
        const diff = Number.parseFloat(fish.style.left) - (Number.parseFloat(catcher.style.left) + Number.parseFloat(catcher.style.width) / 2);
        if (diff > 1.5 && !holding) {
          press('keydown');
          holding = true;
        } else if (diff < -1.5 && holding) {
          press('keyup');
          holding = false;
        }
        window.__fishSteer = requestAnimationFrame(step);
      };
      window.__fishSteer = requestAnimationFrame(step);
    });
    try {
      await waitUntil(
        async () => (await rewardBadge.isVisible()) || (await escapedBadge.isVisible()),
        'Tug-of-war should end in a catch or an escape',
        40000
      );
    } finally {
      await page.evaluate(() => {
        if (window.__fishSteer) cancelAnimationFrame(window.__fishSteer);
        window.__fishSteer = null;
        window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
      });
    }

    if (await rewardBadge.isVisible()) {
      await doneBtn.waitFor({ timeout: 4000 });
      return { fishingDialog, doneBtn };
    }

    if (await castAgainBtn.isVisible()) {
      await castAgainBtn.click();
      await waitUntil(
        async () => (await waitingLabel.isVisible()) || (await hookBtn.isVisible()),
        'FishingOverlay should restart Waiting or Hook after Cast Again',
        5000
      );
      continue;
    }

    throw new Error('Timed out during tug-of-war struggle before catch result or escape');
  }

  throw new Error('Failed to catch a fish within 4 pier attempts');
}

async function main() {
  const { browser, viaCdp } = await connectBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const peerContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  const peerPage = await peerContext.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  // Latest server combat & dungeon state, so the run step can aim at enemies and see room changes
  const live = { combat: null, dungeon: null, deepways: false, roomId: '' };
  // Proxied, so the run step can also send dev-only messages (dev_dungeon_jump, dev_combat_tuning)
  let devSend = () => {};
  await page.routeWebSocket(/.*/, (ws) => {
    const server = ws.connectToServer();
    devSend = (msg) => server.send(JSON.stringify(msg));
    ws.onMessage((m) => server.send(m));
    server.onMessage((raw) => {
      ws.send(raw);
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m.type === 'welcome') {
        live.combat = m.combat ?? null;
        live.dungeon = m.dungeon ?? null;
        live.deepways = m.deepways === true;
        live.roomId = m.roomId;
      } else if (m.type === 'combat_state') live.combat = m.state;
      else if (m.type === 'dungeon_state') live.dungeon = m.dungeon;
    });
  });
  peerPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[peer] ${msg.text()}`);
  });
  peerPage.on('pageerror', (err) => pageErrors.push(`[peer] ${err.message}`));

  try {
    // 1. Landing screen over live 2D plaza
    await page.goto(`${BASE_URL}/?perf`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'PixelPlaza' }).waitFor({ timeout: 8000 });
    const discordBtn = page.getByRole('button', { name: /Continue with Discord/i });
    assert(await discordBtn.isVisible(), 'Continue with Discord button should be visible');
    await saveShot(page, 'e2e-1-landing.png');
    console.log('[e2e] 1. Landing overlay rendered cleanly');

    // 2. Enter as Guest (pick Pixel avatar + nickname)
    await page.locator('button[title^="Pixel"]').click();
    await page.getByPlaceholder('Nickname').fill('BraveE2E');
    await page.getByRole('button', { name: /^Enter$/i }).click();

    const plazaPill = page.getByRole('button', { name: /Sunbeam Plaza/i });
    await plazaPill.waitFor({ timeout: 8000 });
    await waitUntil(
      async () => ((await plazaPill.innerText()).match(/\d+/)?.[0] ?? '') === '1',
      'Room pill should display human-only count of 1 (excluding NPCs)',
      4000
    );
    await expectSunbeams(page, 35);
    const pocketBtn = page.getByRole('button', { name: 'Pocket' });
    await pocketBtn.waitFor({ timeout: 6000 });
    assert(await pocketBtn.isVisible(), 'Pocket button should be visible');
    console.log('[e2e] 2. Joined Sunbeam Plaza as BraveE2E (human count 1, 35 Sunbeams + Pocket visible)');

    // 3. Click 2D canvas to walk + switch to Nearby chat mode + chat + emote
    await page.mouse.click(540, 480);
    await page.waitForTimeout(350);

    const scopeBtn = page.getByRole('button', { name: /^Room$/i });
    await scopeBtn.click();
    await page.getByRole('button', { name: /^Nearby$/i }).waitFor({ timeout: 3000 });

    const chatInput = page.getByPlaceholder(/Message nearby/i);
    await chatInput.fill('Hello from Brave Playwright E2E!');
    await chatInput.press('Enter');
    await page.getByText('Hello from Brave Playwright E2E!').waitFor({ timeout: 5000 });

    await page.getByRole('button', { name: /^Emotes$/i }).click();
    await page.locator('button[title^="Wave"]').click();
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-2-plaza-nearby.png');
    console.log('[e2e] 3. Canvas walk, Nearby proximity ring, chat bubble, and emote OK');

    // 3b. P2.1 Pocket Inventory: instant hold Star Sparkler -> instant sip Warm Cocoa -> Shop buy Honey Scone
    await pocketBtn.click();
    const sparklerBtn = page.getByRole('button', { name: /^Star Sparkler$/i });
    await sparklerBtn.waitFor({ timeout: 4000 });
    await sparklerBtn.click();
    const heldSparklerBtn = page.getByRole('button', { name: 'Star Sparkler (Held)' });
    await heldSparklerBtn.waitFor({ timeout: 5000 });
    assert(
      (await heldSparklerBtn.getAttribute('aria-pressed')) === 'true',
      'Star Sparkler should be held immediately with aria-pressed="true"'
    );

    const cocoaBtn = page.getByRole('button', { name: 'Warm Cocoa' });
    await cocoaBtn.waitFor({ timeout: 4000 });
    assert(
      (await cocoaBtn.innerText()).includes('×2'),
      'Starter Warm Cocoa slot should initially show ×2'
    );
    await cocoaBtn.click();
    await waitUntil(
      async () => (await cocoaBtn.isVisible()) && !(await cocoaBtn.innerText()).includes('×2'),
      'Warm Cocoa qty should decrement immediately from 2 to 1'
    );

    await page.getByRole('button', { name: /^shop$/i }).click();
    const honeySconeBuyBtn = page
      .locator('div.rounded-xl', { hasText: 'Honey Scone' })
      .getByRole('button', { name: /10/ });
    await honeySconeBuyBtn.waitFor({ timeout: 4000 });
    await honeySconeBuyBtn.click();
    await expectSunbeams(page, 25);
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-p2-pocket.png');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^shop$/i }).waitFor({ state: 'hidden', timeout: 3000 });
    console.log('[e2e] 3b. P2.1 Pocket hold/use & Shop purchase (35 -> 25 Sunbeams) OK');

    // 3c. MMO Walk-to-Interact NPC (Milo) -> Target Frame + dedicated NpcDialogueModal + Quest Journal + Target Context Menu Gift
    await walkAndTalkToMilo(page);
    await page.getByText('Deliver Latte to Rooftop').waitFor({ timeout: 4000 });
    await page.getByText(/skyline view is worth the stroll/i).waitFor({ timeout: 4000 });
    const acceptQuestBtn = page.getByRole('button', { name: /^Accept Quest$/i });
    assert(await acceptQuestBtn.isVisible(), 'Accept Quest button should be visible in Milo dialogue');
    await saveShot(page, 'e2e-p2-npc-dialogue.png');
    await acceptQuestBtn.click();

    const questChip = page.getByRole('button', { name: /Visit Rooftop Lounge · 0\/1/ });
    await questChip.waitFor({ timeout: 5000 });

    // Click pinned quest chip -> opens clean Quest Journal (no AI filler)
    await questChip.click();
    await page.getByRole('heading', { name: /^Quests$/i }).waitFor({ timeout: 4000 });
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-p2-quest-journal.png');
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: /^Quests$/i }).waitFor({ state: 'hidden', timeout: 3000 });

    // Open Target Frame context menu on Milo -> verify NPC-scoped actions & Gift ☕ 10☀ (25 -> 15 Sunbeams)
    const targetMenuBtn = page.getByRole('button', { name: /Target actions/i });
    await targetMenuBtn.waitFor({ timeout: 4000 });
    await targetMenuBtn.click();
    const giftBtn = page.getByRole('menuitem', { name: /Gift ☕ 10☀/ });
    await giftBtn.waitFor({ timeout: 4000 });
    assert(
      (await page.getByRole('menuitem', { name: /Mute/i }).count()) === 0 &&
        (await page.getByRole('menuitem', { name: /Hide/i }).count()) === 0,
      'NPC context menu must not expose player Mute/Hide actions'
    );
    await saveShot(page, 'e2e-p2-context-menu.png');
    await giftBtn.click();
    await page.getByText(/shared Cozy Cocoa with Milo!/i).waitFor({ timeout: 5000 });
    await expectSunbeams(page, 15);
    console.log('[e2e] 3c. MMO Walk-to-Interact Milo, Target Frame, Context Menu & Quest Journal OK');

    // 3d. 2-Player MMO Targeting & P2.2 Face-to-Face 2-Step P2P Trade (BraveE2E <-> SunnyPeer)
    // Walk BraveE2E west of the fountain (world 440, 400 -> screen 480, 400) so both players are within TRADE_RANGE
    await clickWorld(page, 440, 400);

    await peerPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    await peerPage.locator('button[title^="Sprout"]').click();
    await peerPage.getByPlaceholder('Nickname').fill('SunnyPeer');
    await peerPage.getByRole('button', { name: /^Enter$/i }).click();
    await peerPage.getByRole('button', { name: /Sunbeam Plaza/i }).waitFor({ timeout: 8000 });
    await waitUntil(
      async () => ((await plazaPill.innerText()).match(/\d+/)?.[0] ?? '') === '2',
      'Room pill should update human-only count to 2 when SunnyPeer joins',
      4000
    );
    await expectSunbeams(peerPage, 35);
    // Walk SunnyPeer to a clear open spot west of the fountain (world 470, 400 -> screen 510, 400)
    await clickWorld(peerPage, 470, 400);
    const playerMenuWave = page.getByRole('menuitem', { name: /^Wave$/i });
    await waitUntil(async () => {
      await clickWorld(page, 470, 394, { button: 'right' });
      await page.waitForTimeout(180);
      return await playerMenuWave.isVisible();
    }, 'Player right-click context menu should open on SunnyPeer', 7000);
    const playerMenuTrade = page.getByRole('menuitem', { name: /^Trade$/i });
    assert(
      (await playerMenuTrade.isVisible()) &&
        (await page.getByRole('menuitem', { name: /^Follow$/i }).isVisible()) &&
        (await page.getByRole('menuitem', { name: /^Mute$/i }).isVisible()) &&
        (await page.getByRole('menuitem', { name: /^Hide$/i }).count()) === 0 &&
        (await page.getByRole('menuitem', { name: /^Talk$/i }).count()) === 0,
      'Player right-click context menu must show Wave/Trade/Follow/Mute and NOT Hide or NPC Talk'
    );
    await saveShot(page, 'e2e-p2-player-target.png');
    await playerMenuTrade.click();

    // SunnyPeer accepts incoming trade invite pill from BraveE2E
    await peerPage.getByText(/⇄\s*BraveE2E/).waitFor({ timeout: 5000 });
    await peerPage.getByRole('button', { name: /^Accept$/i }).click();

    // Both players open TradeModal: BraveE2E offers Honey Scone + 0 ☀; SunnyPeer offers Warm Cocoa + 5 ☀
    const tradeHeading = page.getByRole('heading', { name: /Trade · SunnyPeer/i });
    const peerTradeHeading = peerPage.getByRole('heading', { name: /Trade · BraveE2E/i });
    await tradeHeading.waitFor({ timeout: 5000 });
    await peerTradeHeading.waitFor({ timeout: 5000 });

    await page.getByRole('button', { name: 'Add Honey Scone' }).click();
    await page.getByRole('button', { name: 'Remove Honey Scone' }).waitFor({ timeout: 4000 });

    await peerPage.getByRole('button', { name: 'Add Warm Cocoa' }).click();
    await peerPage.getByRole('button', { name: 'Remove Warm Cocoa' }).waitFor({ timeout: 4000 });
    await peerPage.getByLabel('Offer Sunbeams').fill('5');
    await page.getByText('☀ 5').waitFor({ timeout: 4000 });

    // 2-step handshake: both Lock Offer -> screenshot -> both Confirm Trade
    await page.getByRole('button', { name: /^Lock Offer$/i }).click();
    await page.getByRole('button', { name: /Waiting for SunnyPeer/i }).waitFor({ timeout: 4000 });
    await peerPage.getByRole('button', { name: /^Lock Offer$/i }).click();

    const confirmTradeBtn = page.getByRole('button', { name: /^Confirm Trade$/i });
    const peerConfirmTradeBtn = peerPage.getByRole('button', { name: /^Confirm Trade$/i });
    await confirmTradeBtn.waitFor({ timeout: 4000 });
    await peerConfirmTradeBtn.waitFor({ timeout: 4000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-p22-trade.png');

    await confirmTradeBtn.click();
    await peerConfirmTradeBtn.click();
    await page.getByText('Trade complete!').waitFor({ timeout: 5000 });
    await tradeHeading.waitFor({ state: 'hidden', timeout: 4000 });
    await peerTradeHeading.waitFor({ state: 'hidden', timeout: 4000 });
    await expectSunbeams(page, 20);
    await expectSunbeams(peerPage, 30);
    await page.getByRole('button', { name: 'Clear target' }).click();
    console.log(
      '[e2e] 3d. 2-Player Target Frame, Context Menu & P2.2 2-Step P2P Trade (BraveE2E 15 -> 20, SunnyPeer 35 -> 30 Sunbeams) OK'
    );

    // 3d-2. #54 Scroll-to-zoom: wheel over the canvas, click-to-walk while zoomed, keys reset to 1x (persisted)
    // BraveE2E stands at world (440, 400). At 1.5x the camera centers on it: screen = (-20, -200) + world * 1.5
    await page.mouse.move(900, 300);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(1200);
    await saveShot(page, 'e2e-zoom-in.png');
    assert(
      (await page.evaluate(() => localStorage.getItem('pp_zoom'))) === '1.5',
      'Wheel up should zoom to the 1.5x cap and persist it'
    );
    // Click world (380, 470) -> zoomed screen (550, 505); SunnyPeer (1x) must find BraveE2E there
    await page.mouse.click(550, 505);
    await page.waitForTimeout(1200);
    const peerMenuWave = peerPage.getByRole('menuitem', { name: /^Wave$/i });
    await waitUntil(async () => {
      await peerPage.mouse.click(420, 464, { button: 'right' });
      await peerPage.waitForTimeout(180);
      return await peerMenuWave.isVisible();
    }, 'Zoomed click-to-walk should land BraveE2E on world (380, 470)', 5000);
    await peerPage.keyboard.press('Escape');
    await page.mouse.move(900, 300);
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(1200);
    await saveShot(page, 'e2e-zoom-out.png');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Equal');
    await waitUntil(
      async () => (await page.evaluate(() => localStorage.getItem('pp_zoom'))) === '1',
      'Three + presses from 0.75x should snap back to 1x',
      3000
    );
    await page.waitForTimeout(900);
    console.log('[e2e] 3d-2. Wheel zoom in/out, zoomed click-to-walk & +/- keys OK');

    // 3e. P2.4 Co-op Café Buff Brewing (BraveE2E + SunnyPeer) & Pentatonic Jam Circle
    const beforeBrewBrave = await getSunbeams(page);
    const beforeBrewPeer = await getSunbeams(peerPage);

    // BraveE2E walks to Café Brew Bar (world 132, 177) & starts Sunbeam Latte
    await clickWorld(page, 132, 177);
    const brewDialog = page.getByRole('dialog', { name: /Café Brew Bar/i });
    await brewDialog.waitFor({ timeout: 8000 });
    const startLatteBtn = brewDialog
      .locator('div.rounded-2xl', { hasText: 'Sunbeam Latte' })
      .getByRole('button', { name: /^Brew$/i });
    await startLatteBtn.waitFor({ timeout: 4000 });
    await startLatteBtn.click();
    const brewProgress = brewDialog.locator('[data-brew-progress]');
    await brewProgress.waitFor({ timeout: 5000 });

    // SunnyPeer walks to Café Brew Bar -> sees Help Stir! -> helps stir
    await clickWorld(peerPage, 132, 177);
    const peerBrewDialog = peerPage.getByRole('dialog', { name: /Café Brew Bar/i });
    await peerBrewDialog.waitFor({ timeout: 8000 });
    const helpStirBtn = peerBrewDialog.getByRole('button', { name: /Help Stir!/i });
    await helpStirBtn.waitFor({ timeout: 5000 });
    await helpStirBtn.click();

    // BraveE2E sees +1 Helper pill -> capture co-op brewing screenshot -> stirs to speed up finish
    await brewDialog.getByText(/\+1 Helper/i).waitFor({ timeout: 5000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-p24-brew.png');

    const hostStirBtn = brewDialog.getByRole('button', { name: /^Stir!$/i });
    if ((await hostStirBtn.isVisible()) && (await hostStirBtn.isEnabled())) {
      await hostStirBtn.click();
    }

    // Wait for brew completion: BraveE2E +4 ☀, SunnyPeer +6 ☀, overlay returns to recipe picker
    await expectSunbeams(page, beforeBrewBrave + 4, 14000);
    await expectSunbeams(peerPage, beforeBrewPeer + 6, 14000);
    await startLatteBtn.waitFor({ timeout: 10000 });
    await page.keyboard.press('Escape');
    await brewDialog.waitFor({ state: 'hidden', timeout: 3000 });
    await peerPage.keyboard.press('Escape');
    await peerBrewDialog.waitFor({ state: 'hidden', timeout: 3000 });

    const afterP24Brave = await getSunbeams(page);
    const afterP24Peer = await getSunbeams(peerPage);

    // BraveE2E walks to Campfire Jam (world 255, 544, radius 76) & plays pentatonic notes.
    // Its centre starts under the chat HUD: walk to the top edge first, then click the centre once the camera follows.
    await clickWorld(page, 255, 500);
    await page.waitForTimeout(1500);
    await clickWorld(page, 255, 544);
    const jamDialog = page.getByRole('dialog', { name: /Campfire Jam/i });
    await jamDialog.waitFor({ timeout: 8000 });
    await jamDialog.getByRole('button', { name: 'Play C4' }).click();
    await page.waitForTimeout(80);
    await page.keyboard.press('d');
    await page.waitForTimeout(80);
    await page.keyboard.press('g');
    await jamDialog.getByText('♪ BraveE2E').waitFor({ timeout: 4000 });
    await page.waitForTimeout(120);
    await saveShot(page, 'e2e-p24-jam.png');
    await page.keyboard.press('Escape');
    await jamDialog.waitFor({ state: 'hidden', timeout: 3000 });
    console.log(
      `[e2e] 3e. P2.4 Co-op Café Brew (BraveE2E ${beforeBrewBrave} -> ${afterP24Brave}, SunnyPeer ${beforeBrewPeer} -> ${afterP24Peer} Sunbeams) & Campfire Jam OK`
    );

    // 3f. P2.5 Drop-in Minigame Suite: Connect 4 vs Café Bot, 2P Sketch Easel, 3-Game Arcade Suite
    // 3f-1. Connect 4 Café Tabletop vs Café Bot
    await clickWorld(page, 368, 242);
    const tabletopDialog = page.getByRole('dialog', { name: /Connect 4 Table/i });
    await tabletopDialog.waitFor({ timeout: 8000 });
    await tabletopDialog.getByRole('button', { name: /vs Café Bot/i }).click();
    const dropCol4Btn = tabletopDialog.getByRole('button', { name: 'Drop column 4' });
    await dropCol4Btn.waitFor({ timeout: 5000 });
    await dropCol4Btn.click();
    await page.waitForTimeout(650);
    await saveShot(page, 'e2e-p25-tabletop.png');
    await page.keyboard.press('Escape');
    await tabletopDialog.waitFor({ state: 'hidden', timeout: 3000 });

    // 3f-2. 2P Quick-Sketch Easel & Plaza Chat Guessing (world 835, 252 -> screen 875, 252)
    const beforeSketchBrave = await getSunbeams(page);
    const beforeSketchPeer = await getSunbeams(peerPage);
    await clickWorld(page, 835, 252);
    await clickWorld(peerPage, 835, 252);
    const sketchDialog = page.getByRole('dialog', { name: /Sketch Easel/i });
    const peerSketchDialog = peerPage.getByRole('dialog', { name: /Sketch Easel/i });
    await sketchDialog.waitFor({ timeout: 10000 });
    await peerSketchDialog.waitFor({ timeout: 10000 });
    await sketchDialog.getByText('2/4').waitFor({ timeout: 5000 });

    await sketchDialog.getByRole('button', { name: /Start Round/i }).click();
    const drawBadge = sketchDialog.getByText(/^Draw:\s+[a-z]+/i);
    await drawBadge.waitFor({ timeout: 5000 });
    const drawText = (await drawBadge.innerText()).trim();
    const secretWord = drawText.replace(/^Draw:\s+/i, '').trim();
    assert(secretWord.length > 0, `Expected sketch secret word, got "${drawText}"`);

    const sketchCanvas = sketchDialog.locator('canvas');
    const sketchBox = await sketchCanvas.boundingBox();
    assert(
      sketchBox && sketchBox.width > 0 && sketchBox.height > 0,
      'Sketch canvas should have a non-zero bounding box'
    );
    await page.mouse.move(sketchBox.x + sketchBox.width * 0.25, sketchBox.y + sketchBox.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(sketchBox.x + sketchBox.width * 0.75, sketchBox.y + sketchBox.height * 0.35, {
      steps: 6,
    });
    await page.mouse.up();
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-p25-sketch.png');

    const peerNearbyBtn = peerPage.getByRole('button', { name: /^Nearby$/i });
    if (await peerNearbyBtn.isVisible()) {
      await peerNearbyBtn.click();
    }
    const peerChatInput = peerPage.getByPlaceholder(/Message room/i);
    await peerChatInput.fill(secretWord);
    await peerChatInput.press('Enter');

    await sketchDialog.getByText(/SunnyPeer got/i).waitFor({ timeout: 5000 });
    await expectSunbeams(page, beforeSketchBrave + 8);
    await expectSunbeams(peerPage, beforeSketchPeer + 10);
    await page.keyboard.press('Escape');
    await sketchDialog.waitFor({ state: 'hidden', timeout: 3000 });
    await peerPage.keyboard.press('Escape');
    await peerSketchDialog.waitFor({ state: 'hidden', timeout: 3000 });

    // 3f-3. 3-Game Arcade Suite (arcade-meteor world 955, 590 -> screen 995, 590)
    await clickWorld(page, 954, 582);
    await page.getByRole('heading', { name: 'Meteor Dodge' }).waitFor({ timeout: 8000 });
    const starCatchTab = page.getByRole('button', { name: /Star Catch/i });
    const meteorDodgeTab = page.getByRole('button', { name: /Meteor Dodge/i });
    const synthTapTab = page.getByRole('button', { name: /Synth Tap/i });
    assert(
      (await starCatchTab.isVisible()) &&
        (await meteorDodgeTab.isVisible()) &&
        (await synthTapTab.isVisible()),
      'Arcade modal should show Star Catch, Meteor Dodge, and Synth Tap tabs'
    );
    await synthTapTab.click();
    await page.getByRole('heading', { name: 'Synth Tap' }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: /^Play$/i }).click();
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-p25-arcade.png');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Close arcade' }).waitFor({ state: 'hidden', timeout: 3000 });

    const afterP25Brave = await getSunbeams(page);
    const afterP25Peer = await getSunbeams(peerPage);
    console.log(
      `[e2e] 3f. P2.5 Minigame Suite: Connect 4 vs Café Bot, 2P Sketch Easel (BraveE2E ${beforeSketchBrave} -> ${afterP25Brave}, SunnyPeer ${beforeSketchPeer} -> ${afterP25Peer} Sunbeams), 3-Game Arcade Suite OK`
    );

    // 4. Open top-right Look popover -> test Wardrobe sub-tabs (Hair / Face / Outfit / Hats) + Mint name color + status line + toggle Mute
    await page.getByRole('button', { name: /BraveE2E/i }).click();
    await page.getByRole('button', { name: /^Wardrobe$/i }).click();
    // P4.2 paper-doll: randomize all slots, then pin Hair / Face / Outfit / Hats across sub-tabs
    await page.getByRole('button', { name: /^Surprise Me$/i }).click();
    // Default Hair sub-tab
    await page.getByRole('button', { name: /^Hair$/i, pressed: true }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Hair color Frost' }).click();
    await page.getByRole('button', { name: 'Hairstyle Twin Buns' }).click();
    await page
      .getByRole('button', { name: 'Hairstyle Twin Buns', pressed: true })
      .waitFor({ timeout: 3000 });
    // Verify Wardrobe popover does not push bottom chat input offscreen
    const bottomChatInput = page.locator('input[placeholder*="Message"]');
    assert(await bottomChatInput.isVisible(), 'Bottom chat input must remain visible while Wardrobe is open');
    const chatBox = await bottomChatInput.boundingBox();
    const vp = page.viewportSize();
    assert(
      chatBox && vp && chatBox.y >= 0 && chatBox.y + chatBox.height <= vp.height,
      `Bottom chat input must sit fully inside viewport while Wardrobe is open (box=${JSON.stringify(chatBox)}, vp=${JSON.stringify(vp)})`
    );
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-wardrobe-hair.png');
    // Respect profileCooldownMs (1s/token, burst 3) before Face tab edits
    await page.waitForTimeout(2_100);

    // Face sub-tab
    await page.getByRole('button', { name: /^Face$/i }).click();
    await page.getByRole('button', { name: /^Face$/i, pressed: true }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Skin tone 10' }).click();
    await page
      .getByRole('button', { name: 'Skin tone 10', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Face Pixel' }).click();
    await page
      .getByRole('button', { name: 'Face Pixel', pressed: true })
      .waitFor({ timeout: 3000 });
    const faceChatBox = await bottomChatInput.boundingBox();
    assert(
      faceChatBox && vp && faceChatBox.y >= 0 && faceChatBox.y + faceChatBox.height <= vp.height,
      `Bottom chat input must sit fully inside viewport while Wardrobe Face tab is open (box=${JSON.stringify(faceChatBox)}, vp=${JSON.stringify(vp)})`
    );
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-wardrobe-face.png');
    await page.waitForTimeout(3_100);

    // Outfit sub-tab
    await page.getByRole('button', { name: /^Outfit$/i }).click();
    await page.getByRole('button', { name: /^Outfit$/i, pressed: true }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Outfit color Amber' }).click();
    await page
      .getByRole('button', { name: 'Outfit color Amber', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Top Robe' }).click();
    await page.getByRole('button', { name: 'Outfit color Original' }).click();
    await page
      .getByRole('button', { name: 'Outfit color Original', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.waitForTimeout(1_100);
    await page.getByRole('button', { name: 'Back Wings' }).click();
    await page
      .getByRole('button', { name: 'Back Wings', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.waitForTimeout(200);
    const outfitChatBox = await bottomChatInput.boundingBox();
    assert(
      outfitChatBox && vp && outfitChatBox.y >= 0 && outfitChatBox.y + outfitChatBox.height <= vp.height,
      `Bottom chat input must sit fully inside viewport while Wardrobe Outfit tab is open (box=${JSON.stringify(outfitChatBox)}, vp=${JSON.stringify(vp)})`
    );
    await saveShot(page, 'e2e-wardrobe-outfit.png');
    // The server allows 10 profile updates per 10 s; start the next batch in a fresh window
    await page.waitForTimeout(10_000);

    // Hats sub-tab (#117 hats)
    await page.getByRole('button', { name: /^Hats$/i }).click();
    await page.getByRole('button', { name: /^Hats$/i, pressed: true }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Head Wizard' }).click();
    await page
      .getByRole('button', { name: 'Head Wizard', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-wardrobe-hats.png');
    await saveShot(page, 'e2e-p42-wardrobe.png');
    const statusInput = page.locator('#pp-status-input');
    await statusInput.fill('Brave E2E verified!');
    await statusInput.press('Enter');
    // #72/#97 rename: reserved and spaced names show field errors; a valid name updates the own chip
    const nameInput = page.locator('#pp-name-input');
    await nameInput.fill('Milo');
    await nameInput.press('Enter');
    await page.getByText('Name reserved').waitFor({ timeout: 3000 });
    await nameInput.fill('BraveE2E Prime');
    await nameInput.press('Enter');
    await page.getByText('Letters, numbers, - _').waitFor({ timeout: 3000 });
    await nameInput.fill('BraveE2E_Prime');
    await nameInput.press('Enter');
    await page.getByRole('button', { name: /BraveE2E_Prime/i }).first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-3-profile-popover.png');

    const muteBtn = page.getByRole('button', { name: /^Mute$/i });
    await muteBtn.click();
    await page.getByRole('button', { name: /^Unmute$/i }).waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await saveShot(
      page,
      'e2e-p42-avatar.png',
      vp ? { x: vp.width / 2 - 160, y: vp.height / 2 - 140, width: 320, height: 280 } : undefined
    );
    console.log('[e2e] 4. Profile popover (status + rename), P4.2 wardrobe and Mute toggle OK');

    // 5. Reload page to prove SQLite persistence + localStorage mute persistence + P2.1 economy/errand persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /BraveE2E/i }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /^Unmute$/i }).waitFor({ timeout: 3000 });
    await expectSunbeams(page, afterP25Brave);
    await questChip.waitFor({ timeout: 6000 });
    await page.getByRole('button', { name: /BraveE2E/i }).click();
    const persistedName = await page.locator('#pp-name-input').inputValue();
    assert(persistedName === 'BraveE2E_Prime', `Expected persisted name, got "${persistedName}"`);
    const persistedStatus = await page.locator('#pp-status-input').inputValue();
    assert(
      persistedStatus === 'Brave E2E verified!',
      `Expected persisted status "Brave E2E verified!", got "${persistedStatus}"`
    );
    await page.getByRole('button', { name: /^Wardrobe$/i }).click();
    await page
      .getByRole('button', { name: 'Hairstyle Twin Buns', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: /^Face$/i }).click();
    await page
      .getByRole('button', { name: 'Face Pixel', pressed: true })
      .waitFor({ timeout: 3000 });
    await page
      .getByRole('button', { name: 'Skin tone 10', pressed: true })
      .waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: /^Outfit$/i }).click();
    for (const name of ['Outfit color Original', 'Top Robe', 'Back Wings']) {
      await page.getByRole('button', { name, pressed: true }).waitFor({ timeout: 3000 });
    }
    await page.keyboard.press('Escape');
    console.log(
      `[e2e] 5. Reload persistence (SQLite profile, ${afterP25Brave} Sunbeams, pinned errand & Mute state) OK`
    );

    // 6. Multi-room switching: Sunbeam Plaza -> Rooftop Lounge (auto-completes Milo's errand: +25 Sunbeams) -> Cozy Library
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).click();
    await page.getByRole('button', { name: /^Rooftop Lounge/i }).click();
    await page.getByRole('button', { name: /^Rooftop Lounge/i }).first().waitFor({ timeout: 6000 });
    await page.getByText(/Welcome to the Rooftop Lounge/i).first().waitFor({ timeout: 6000 });
    await questChip.waitFor({ state: 'hidden', timeout: 6000 });
    await expectSunbeams(page, afterP25Brave + 25);
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-4-rooftop.png');
    console.log(
      `[e2e] 6a. Rooftop Lounge switch auto-completed Milo errand (${afterP25Brave} -> ${afterP25Brave + 25} Sunbeams) OK`
    );

    await page.getByRole('button', { name: /Rooftop Lounge/i }).first().click();
    await page.getByRole('button', { name: /Cozy Library/i }).click();
    await page.getByText(/Welcome to the Cozy Library/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-5-library.png');

    // 7. Invite link button copies & shows Copied!, and URL reflects ?room=cozy-library
    assert(
      page.url().includes('room=cozy-library'),
      `Expected URL to contain room=cozy-library, got ${page.url()}`
    );
    await page.getByRole('button', { name: /Invite/i }).click();
    await page.getByRole('button', { name: /Copied!/i }).waitFor({ timeout: 3000 });

    // 8. Illustrated District Atlas -> jump to Harbor Boardwalk
    await page.getByRole('button', { name: /^Map$/i }).click();
    await page.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    await saveShot(page, 'e2e-6-atlas.png');
    await page.getByRole('button', { name: /Harbor Boardwalk/i }).click();
    await page.getByText(/Welcome to Harbor Boardwalk/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-7-harbor.png');

    // 8b. P2.3 Playable Pier Fishing Tug-of-War Minigame in Harbor Boardwalk
    const beforeFish = await getSunbeams(page);
    const { fishingDialog, doneBtn } = await catchFishOnPier(page);
    await fishingDialog.getByText('NEW!', { exact: true }).waitFor({ timeout: 4000 });
    const sizeText = (await fishingDialog.getByText(/^\d+\s*cm$/).innerText()).trim();
    assert(/^\d+\s*cm$/.test(sizeText), `Expected fish size in cm, got "${sizeText}"`);
    assert(await doneBtn.isVisible(), 'Catch result Done button should be visible');
    const fishRewardText = (await fishingDialog.getByText(/^\+\d+\s*☀$/).innerText()).trim();
    const fishRewardMatch = fishRewardText.match(/\+(\d+)/);
    const fishGranted = fishRewardMatch ? Number.parseInt(fishRewardMatch[1], 10) : 0;
    assert(fishGranted > 0, `Expected positive fish Sunbeam reward, got "${fishRewardText}"`);
    await expectSunbeams(page, beforeFish + fishGranted);
    const afterFish = await getSunbeams(page);
    assert(
      afterFish > beforeFish,
      `Expected Sunbeams to increase after fishing (${beforeFish} -> ${afterFish})`
    );
    await doneBtn.click();
    await fishingDialog.waitFor({ state: 'hidden', timeout: 4000 });
    console.log(
      `[e2e] 8b. P2.3 Pier Fishing tug-of-war catch (${sizeText}), NEW! discovery & reward (${beforeFish} -> ${afterFish} Sunbeams, +${fishGranted}) OK`
    );

    // 8c. P2.3 Cozy Library Museum & Silhouette Codex donation
    await page.getByRole('button', { name: /^Map$/i }).click();
    const atlasHeading = page.getByRole('heading', { name: 'PixelPlaza Atlas' });
    await atlasHeading.waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Cozy Library/i }).click();
    await atlasHeading.waitFor({ state: 'hidden', timeout: 4000 });
    await waitUntil(
      () => page.url().includes('room=cozy-library'),
      'URL should switch to room=cozy-library',
      6000
    );
    await page.getByRole('button', { name: /Cozy Library/i }).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);

    // Click Museum Display -> walks up & opens Cozy Library Museum
    const beforeDonate = await getSunbeams(page);
    await clickWorld(page, MUSEUM.x, MUSEUM.y);
    const museumHeading = page.getByRole('heading', { name: 'Cozy Library Museum' });
    await museumHeading.waitFor({ timeout: 8000 });
    await page.getByText(sizeText, { exact: true }).waitFor({ timeout: 4000 });
    const donateBtn = page.getByRole('button', { name: /Donate \+30☀/i }).first();
    await donateBtn.waitFor({ timeout: 4000 });
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-p23-museum.png');

    await donateBtn.click();
    await page.getByText('★ BraveE2E').waitFor({ timeout: 5000 });
    await page.getByText('1/12 donated').waitFor({ timeout: 5000 });
    await expectSunbeams(page, beforeDonate + 30);
    await page.getByRole('button', { name: 'Keywords', exact: true }).click();
    await page.getByText('Element', { exact: true }).waitFor({ timeout: 3000 });
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-p23-keywords.png');
    const afterDonate = await getSunbeams(page);
    assert(
      afterDonate > beforeDonate,
      `Expected Sunbeams to increase after museum donation (${beforeDonate} -> ${afterDonate})`
    );
    await page.keyboard.press('Escape');
    await museumHeading.waitFor({ state: 'hidden', timeout: 3000 });
    console.log(
      `[e2e] 8c. P2.3 Cozy Library Museum & Codex donation (${beforeDonate} -> ${afterDonate} Sunbeams, ★ BraveE2E plaque) OK`
    );

    // Jump to Lantern Market via Atlas
    await page.getByRole('button', { name: /^Map$/i }).click();
    await atlasHeading.waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Lantern Market/i }).click();
    await page.getByText(/Welcome to Lantern Market/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-8-market.png');

    // 9. P1.3 Social: Guest Friends tab prompts persistent Discord sign-in
    await page.getByRole('button', { name: /Lantern Market/i }).first().click();
    await page.getByRole('button', { name: /Friends/i }).click();
    await page.getByRole('link', { name: /Sign in with Discord/i }).waitFor({ timeout: 3000 });
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-9-friends-tab.png');
    await page.keyboard.press('Escape');
    console.log('[e2e] 6. Multi-room switches, Atlas, Districts, Invite & Friends tab OK');

    // 9b. P2.2 Lantern Market Pop-Up Stall: SunnyPeer opens stall on Market Mat 1 -> BraveE2E clicks floating sign & buys (5% fee sink)
    await peerPage.getByRole('button', { name: /^Map$/i }).click();
    await peerPage.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    await peerPage.getByRole('button', { name: /Lantern Market/i }).click();
    await peerPage.getByText(/Welcome to Lantern Market/i).first().waitFor({ timeout: 6000 });
    await peerPage.waitForTimeout(350);

    // Click Market Mat 1 (world 858, 261 -> screen 898, 261) -> walks up & opens StallModal setup
    await clickWorld(peerPage, 858, 261);
    const openStallHeading = peerPage.getByRole('heading', { name: /^Open Stall$/i });
    await openStallHeading.waitFor({ timeout: 6000 });
    await peerPage.getByLabel('Stall title').fill('Sunny Cocoa');
    await peerPage.getByRole('button', { name: /Warm Cocoa/i }).click();
    await peerPage.getByLabel('Warm Cocoa price').fill('10');
    await peerPage.getByRole('button', { name: /^Open Stall$/i }).click();
    await openStallHeading.waitFor({ state: 'hidden', timeout: 4000 });
    await peerPage.getByText(/Sunny Cocoa/).waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);

    // BraveE2E clicks floating RO overhead shop sign (world 858, 210 -> screen 898, 210) -> walks up & browses stall
    await clickWorld(page, 858, 210);
    const stallBrowseHeading = page.getByRole('heading', { name: /Sunny Cocoa/i });
    await stallBrowseHeading.waitFor({ timeout: 6000 });
    await page.waitForTimeout(200);
    await saveShot(page, 'e2e-p22-stall.png');

    // 1-click buy Warm Cocoa for 10 ☀ (BraveE2E -10 ☀, SunnyPeer +9 ☀ after 5% / 1 ☀ stall fee)
    const beforeStallBuy = await getSunbeams(page);
    const beforePeerStall = await getSunbeams(peerPage);
    const stallBuyBtn = page
      .locator('div.rounded-xl', { hasText: 'Warm Cocoa' })
      .getByRole('button', { name: /10/ });
    await stallBuyBtn.waitFor({ timeout: 4000 });
    await stallBuyBtn.click();
    await stallBrowseHeading.waitFor({ state: 'hidden', timeout: 5000 });
    await expectSunbeams(page, beforeStallBuy - 10);
    await expectSunbeams(peerPage, beforePeerStall + 9);
    console.log(
      `[e2e] 9b. P2.2 Lantern Market Pop-Up Stall open, RO sign browse & buy (BraveE2E ${beforeStallBuy} -> ${beforeStallBuy - 10}, SunnyPeer ${beforePeerStall} -> ${beforePeerStall + 9} Sunbeams; 1 ☀ fee) OK`
    );

    // 9c. #98 Party Core + #99 Slash Commands, Social Context Menu & Combat-Gated Menus
    const marketChatInput = page.getByPlaceholder(/Message room/i);
    // Slash command error handling: unknown command is NOT sent to chat
    await marketChatInput.fill('/unknowncmd');
    await marketChatInput.press('Enter');
    await page.getByText('Unknown command').waitFor({ timeout: 4000 });
    await page.waitForTimeout(150);
    assert(
      (await page.getByText('/unknowncmd').count()) === 0,
      '/unknowncmd must not be sent as a chat message'
    );

    // Missing name on /inv shows usage error
    await marketChatInput.fill('/inv');
    await marketChatInput.press('Enter');
    await page.getByText('Usage: /inv name').waitFor({ timeout: 4000 });

    // Offline / unknown name shows short error
    await marketChatInput.fill('/inv NobodyOnline');
    await marketChatInput.press('Enter');
    await page.getByText('Player is not online').waitFor({ timeout: 4000 });

    // /leave while solo shows short error
    await marketChatInput.fill('/leave');
    await marketChatInput.press('Enter');
    await page.getByText('Not in a party').waitFor({ timeout: 4000 });

    // Case-insensitive /inv sunnypeer -> popup -> accept -> Party Frame -> /leave
    await marketChatInput.fill('/inv sunnypeer');
    await marketChatInput.press('Enter');
    const partyInvitePopup = peerPage.getByRole('region', { name: 'Party invite' });
    await partyInvitePopup.waitFor({ timeout: 5000 });
    await partyInvitePopup.getByText(/Party · BraveE2E_Prime/).waitFor({ timeout: 3000 });
    await peerPage.waitForTimeout(150);
    await saveShot(peerPage, 'e2e-party-invite.png');

    await partyInvitePopup.getByRole('button', { name: /^Accept$/i }).click();
    const partyFrame = page.locator('section[aria-label="Party"]');
    const peerPartyFrame = peerPage.locator('section[aria-label="Party"]');
    await partyFrame.waitFor({ timeout: 5000 });
    await peerPartyFrame.waitFor({ timeout: 5000 });
    await partyFrame.getByText('2/4').waitFor({ timeout: 3000 });
    await partyFrame.getByText('SunnyPeer').waitFor({ timeout: 3000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-party-frame.png');

    await marketChatInput.fill('/leave');
    await marketChatInput.press('Enter');
    await partyFrame.waitFor({ state: 'hidden', timeout: 5000 });
    await peerPartyFrame.waitFor({ state: 'hidden', timeout: 5000 });

    // Social room canvas right-click -> context menu Invite -> accept -> Promote & Kick visible for leader
    // SunnyPeer stands right on the top-left Pop-Up Mat at screen (898, 255)
    const socialInviteItem = page.getByRole('menuitem', { name: /^Invite$/i });
    await waitUntil(async () => {
      await clickWorld(page, 858, 255, { button: 'right' });
      await page.waitForTimeout(180);
      return await socialInviteItem.isVisible();
    }, 'Social room right-click on SunnyPeer opens context menu with Invite', 6000);
    await saveShot(page, 'e2e-99-social-context-menu.png');
    await socialInviteItem.click();
    await partyInvitePopup.waitFor({ timeout: 5000 });
    await partyInvitePopup.getByRole('button', { name: /^Accept$/i }).click();
    await partyFrame.waitFor({ timeout: 5000 });
    await peerPartyFrame.waitFor({ timeout: 5000 });

    // Leave before testing Adventure Zone Invite via context menu
    await partyFrame.getByRole('button', { name: 'Leave party' }).click();
    await partyFrame.waitFor({ state: 'hidden', timeout: 5000 });
    await peerPartyFrame.waitFor({ state: 'hidden', timeout: 5000 });
    await page.getByRole('button', { name: 'Clear target' }).click();

    // 9d. #99 Adventure Zone (Lantern Grove): LMB target, OOC RMB Invite/Promote/Kick, empty-ground Shield, in-combat RMB Shield
    await page.getByRole('button', { name: /^Map$/i }).click();
    await atlasHeading.waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Lantern Grove/i }).click();
    await page.getByText(/Welcome to Lantern Grove/i).first().waitFor({ timeout: 6000 });

    await peerPage.getByRole('button', { name: /^Map$/i }).click();
    await peerPage.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    await peerPage.getByRole('button', { name: /Lantern Grove/i }).click();
    await peerPage.getByText(/Welcome to Lantern Grove/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(500);

    // Move BraveE2E slightly west so both players stand cleanly apart near spawn (camera offset = 0,0)
    await page.keyboard.down('KeyA');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyA');
    await page.waitForTimeout(250);

    // Locate SunnyPeer near the grove spawn (±32 px, through the camera hook) via left-click -> sets Target Frame (no attack!)
    const clearTargetBtn = page.getByRole('button', { name: 'Clear target' });
    let grovePeerPt = null;
    const probeOffsets = [0, -18, 18, -32, 32];
    for (const dy of probeOffsets) {
      for (const dx of probeOffsets) {
        const { x: px, y: py } = await page.evaluate(([x, y]) => window.__plazaCamera.worldToScreen(x, y), [GROVE_SPAWN.x + dx, GROVE_SPAWN.y + dy]);
        await page.mouse.click(px, py);
        await page.waitForTimeout(100);
        if (await clearTargetBtn.isVisible()) {
          grovePeerPt = { x: px, y: py };
          break;
        }
      }
      if (grovePeerPt) break;
    }
    assert(grovePeerPt !== null, 'Left-clicking SunnyPeer in Lantern Grove should open Target Frame');
    await clearTargetBtn.click();
    await clearTargetBtn.waitFor({ state: 'hidden', timeout: 3000 });

    // Out of combat: RMB on empty ground raises Shield
    const groveShieldBtn = page.getByRole('button', { name: 'Raise Shield' });
    await groveShieldBtn.waitFor({ timeout: 4000 });
    await page.mouse.move(480, 185);
    await page.mouse.down({ button: 'right' });
    await waitUntil(
      async () => (await groveShieldBtn.getAttribute('aria-pressed')) === 'true',
      'RMB on empty ground in Lantern Grove raises Shield'
    );
    await page.mouse.up({ button: 'right' });
    await waitUntil(
      async () => (await groveShieldBtn.getAttribute('aria-pressed')) === 'false',
      'Releasing RMB lowers Shield'
    );
    // A quick tap can release before the server echoes the raise; let that echo pass
    await page.waitForTimeout(400);

    // Out of combat: RMB on SunnyPeer opens Context Menu with Invite (does NOT raise Shield)
    await page.mouse.click(grovePeerPt.x, grovePeerPt.y, { button: 'right' });
    const groveInviteItem = page.getByRole('menuitem', { name: /^Invite$/i });
    await groveInviteItem.waitFor({ timeout: 4000 });
    assert(
      (await groveShieldBtn.getAttribute('aria-pressed')) === 'false',
      'Out-of-combat RMB on peer must not raise Shield'
    );
    await saveShot(page, 'e2e-99-grove-ooc-invite-menu.png');
    await groveInviteItem.click();

    await partyInvitePopup.waitFor({ timeout: 5000 });
    await partyInvitePopup.getByRole('button', { name: /^Accept$/i }).click();
    await partyFrame.waitFor({ timeout: 5000 });
    await peerPartyFrame.waitFor({ timeout: 5000 });
    await partyFrame.locator('[data-party-member]').getByText(/^\d+\/\d+$/).first().waitFor({ timeout: 5000 });
    await peerPartyFrame.locator('[data-party-member]').getByText(/^\d+\/\d+$/).first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-party-adventure.png');

    // Out of combat, already in party as leader: RMB on SunnyPeer shows Promote & Kick (not Invite)
    await page.mouse.click(grovePeerPt.x, grovePeerPt.y, { button: 'right' });
    const grovePromoteItem = page.getByRole('menuitem', { name: /^Promote$/i });
    const groveKickItem = page.getByRole('menuitem', { name: /^Kick$/i });
    await grovePromoteItem.waitFor({ timeout: 4000 });
    await groveKickItem.waitFor({ timeout: 4000 });
    assert(
      (await page.getByRole('menuitem', { name: /^Invite$/i }).count()) === 0,
      'Invite should be hidden for an existing party member'
    );
    await saveShot(page, 'e2e-99-grove-party-menu.png');
    await page.keyboard.press('Escape');

    // Enter combat: stand near grove-wisp-west and hit it with Starbow (slot 2), leaving the Lantern Stag untouched.
    // The camera stays clamped to the top of the grove, so the peer's screen point stays valid.
    const wispPost = mapObj('lantern-grove', 'grove-wisp-west');
    devSend({ type: 'dev_teleport', x: wispPost.x + 110, y: Math.min(wispPost.y - 110, 380) });
    await page.waitForTimeout(400);
    await page.keyboard.press('2');
    await page.waitForTimeout(120);
    for (let i = 0; i < 2; i++) {
      const wisp = (live.combat?.enemies ?? []).filter((e) => e.alive && e.enemyId === 'grove-wisp').sort((a, b) => Math.hypot(a.x - wispPost.x, a.y - wispPost.y) - Math.hypot(b.x - wispPost.x, b.y - wispPost.y))[0];
      assert(wisp, 'A live grove wisp should be near its spawn');
      await clickWorld(page, wisp.x, wisp.y);
      await page.waitForTimeout(i ? 450 : 280);
    }

    // While in combat (< 5000ms): RMB directly over SunnyPeer MUST raise Shield (no menu!)
    await page.mouse.move(grovePeerPt.x, grovePeerPt.y);
    await page.mouse.down({ button: 'right' });
    await waitUntil(
      async () => (await groveShieldBtn.getAttribute('aria-pressed')) === 'true',
      'In-combat RMB over peer must raise Shield instead of opening menu'
    );
    assert(
      (await page.getByRole('menu').count()) === 0,
      'In-combat RMB over peer must not open context menu'
    );
    await page.mouse.up({ button: 'right' });
    await waitUntil(
      async () => (await groveShieldBtn.getAttribute('aria-pressed')) === 'false',
      'Releasing in-combat RMB lowers Shield'
    );

    // Target Frame right-click still opens menu at any time (even in combat) -> Promote SunnyPeer
    const targetFrameWaveBtn = page.getByRole('button', { name: /^Wave$/i }).first();
    await targetFrameWaveBtn.click({ button: 'right' });
    await grovePromoteItem.waitFor({ timeout: 4000 });
    await grovePromoteItem.click();
    await peerPartyFrame.getByRole('button', { name: 'Kick BraveE2E_Prime' }).waitFor({ timeout: 5000 });

    // Leader SunnyPeer disconnects -> stays in party as Offline, leader crown hands back to BraveE2E_Prime
    await peerPage.close();
    await partyFrame.getByText('Offline', { exact: true }).waitFor({ timeout: 5000 });
    await partyFrame.getByRole('button', { name: 'Kick SunnyPeer' }).waitFor({ timeout: 5000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-party-offline.png');

    // BraveE2E leaves -> party disbands and Party Frame hides cleanly
    await partyFrame.getByRole('button', { name: 'Leave party' }).click();
    await partyFrame.waitFor({ state: 'hidden', timeout: 5000 });
    console.log(
      '[e2e] 9c-9d. #98 Party core + #99 slash commands, social/adventure context menus & combat-gated RMB shield OK'
    );

    // 10. Return to Sunbeam Plaza via Map
    await page.getByRole('button', { name: /^Map$/i }).click();
    await page.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).click();
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).first().waitFor({ timeout: 6000 });
    await page.getByText(/Welcome to Sunbeam Plaza/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);

    console.log('[e2e] 10. Return to Sunbeam Plaza via Map OK');

    // 11. Launch.1-3: In-game Friends-Beta Feedback modal + /api/health & Prometheus /metrics check
    await page.getByRole('button', { name: 'Feedback' }).click();
    const feedbackDialog = page.getByRole('dialog', { name: 'Send Feedback' });
    await feedbackDialog.waitFor({ timeout: 4000 });
    await feedbackDialog.getByRole('button', { name: /^Idea$/i }).click();
    await feedbackDialog.getByPlaceholder('What happened?').fill('Tug-of-war fishing feels great!');
    await saveShot(page, 'e2e-launch-feedback.png');
    await feedbackDialog.getByRole('button', { name: /^Send$/i }).click();
    await feedbackDialog.waitFor({ state: 'hidden', timeout: 4000 });
    await page.getByText('Thanks for the feedback!').waitFor({ timeout: 4000 });

    const opsCheck = await page.evaluate(async () => {
      const [h, m] = await Promise.all([fetch('/api/health'), fetch('/metrics')]);
      const health = await h.json();
      const metrics = await m.text();
      return {
        healthStatus: h.status,
        dbOk: health.dbOk,
        metricsStatus: m.status,
        hasOnlineMetric: metrics.includes('pixelplaza_online_humans'),
        hasFeedbackMetric: metrics.includes('pixelplaza_activity_events_total{activity="feedback"} 1'),
      };
    });
    assert(
      opsCheck.healthStatus === 200 &&
        opsCheck.dbOk === true &&
        opsCheck.metricsStatus === 200 &&
        opsCheck.hasOnlineMetric &&
        opsCheck.hasFeedbackMetric,
      `Unexpected Launch /api/health or /metrics output: ${JSON.stringify(opsCheck)}`
    );
    console.log('[e2e] 11. Launch.1-3 Feedback modal, /api/health (dbOk) & Prometheus /metrics OK');

    // 12. P3.1 Spiral Knights Action Combat & Lantern Grove Adventure Zone
    const plazaDodgeCount = await page.getByRole('button', { name: 'Dodge Roll' }).count();
    assert(
      plazaDodgeCount === 0,
      `Expected Combat Bar hidden in peaceful Sunbeam Plaza, found ${plazaDodgeCount} Dodge Roll button(s)`
    );

    // 12a. P3.4 Armory (world 470, 150 -> screen 510, 150): build Sword + Bomb (Healing Mist on Q)
    await clickWorld(page, 470, 150);
    const armoryDialog = page.getByRole('dialog', { name: 'Armory' });
    await armoryDialog.waitFor({ timeout: 8000 });
    await armoryDialog.locator('[data-armory-slot="1"]').click();
    await armoryDialog.locator('[data-armory-weapon="hearth-mender"]').click();
    await armoryDialog.getByRole('button', { name: 'Healing Mist Q' }).waitFor({ timeout: 2000 });
    // Ability description is now rendered inline inside the ability card
    await armoryDialog
      .locator('[data-ability-id="healing-mist"]')
      .getByText(/Places a zone that heals/i)
      .waitFor({ state: 'visible', timeout: 2000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-p34-armory.png');
    await armoryDialog.getByRole('button', { name: /^Save$/ }).click();
    await armoryDialog.waitFor({ state: 'hidden', timeout: 5000 });
    console.log('[e2e] 12a. P3.4 Armory build saved (Sword + Bomb, Healing Mist on Q) OK');

    await page.getByRole('button', { name: /^Map$/i }).click();
    await page.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    const groveAtlasBtn = page.getByRole('button', { name: /Lantern Grove/i });
    await groveAtlasBtn.waitFor({ timeout: 4000 });
    await groveAtlasBtn.getByText('⚔️ Adventure').waitFor({ timeout: 4000 });
    await groveAtlasBtn.click();

    await page.getByText(/Welcome to Lantern Grove/i).first().waitFor({ timeout: 6000 });
    const swordBtn = page.getByRole('button', { name: /^.*Sword/i });
    const bombBtn = page.getByRole('button', { name: /Bomb/i });
    const shieldBtn = page.getByRole('button', { name: 'Raise Shield' });
    const dodgeBtn = page.getByRole('button', { name: 'Dodge Roll' });
    const controlsBtn = page.getByRole('button', { name: 'Controls' });
    await swordBtn.first().waitFor({ timeout: 6000 });
    await bombBtn.first().waitFor({ timeout: 4000 });
    await shieldBtn.waitFor({ timeout: 4000 });
    await dodgeBtn.waitFor({ timeout: 4000 });
    await controlsBtn.waitFor({ timeout: 4000 });
    assert(
      (await page.getByRole('button', { name: 'Attack' }).count()) === 0,
      'Legacy LMB Attack button should not render on the frameless combat dock'
    );
    assert(
      (await page.getByRole('button', { name: 'Combat Gear' }).count()) === 0,
      'Legacy Combat Gear button should not render on the frameless combat dock'
    );
    assert(
      (await page.getByRole('button', { name: /Blaster/i }).count()) === 0,
      'Blaster should not be on the combat bar for a Sword + Bomb build'
    );
    await swordBtn.first().getByText('1', { exact: true }).waitFor({ timeout: 2000 });
    await bombBtn.first().getByText('2', { exact: true }).waitFor({ timeout: 2000 });
    await page.getByRole('button', { name: 'Lunge Strike' }).waitFor({ timeout: 2000 });
    await page.waitForTimeout(1200); // room-entry fade
    await page.getByRole('button', { name: 'Lunge Strike' }).hover();
    await page.locator('#ability-tip-Q').waitFor({ state: 'visible', timeout: 2000 });
    assert(
      (await page.locator('#ability-tip-Q').innerText()).includes('Dash forward'),
      'Combat bar Q tooltip shows the Lunge Strike description'
    );
    await saveShot(page, 'e2e-ability-tooltip.png');
    await page.mouse.move(680, 400);

    // Perform a 3-hit Sword Combo (rhythmic LMB clicks aimed toward center-east)
    await page.mouse.click(680, 400);
    await page.waitForTimeout(450);
    await page.mouse.click(680, 400);
    await page.waitForTimeout(520);
    await page.mouse.click(680, 400);
    await page.waitForTimeout(720);

    // Hold-to-Charge Attack (hold LMB until golden Charge spiral + READY ring appears, then release)
    await page.mouse.move(680, 400);
    await page.mouse.down();
    await page.waitForTimeout(1050);
    await page.mouse.up();
    await page.waitForTimeout(450);

    // Hold Active Energy Shield (Shift) while capturing cyan Shield Bubble + 360° crosshair + 2-row CombatBar
    await page.mouse.move(700, 390);
    await page.keyboard.down('Shift');
    await waitUntil(
      async () => (await shieldBtn.getAttribute('aria-pressed')) === 'true',
      'Active Energy Shield raised while holding Shift'
    );
    await page.waitForTimeout(180);
    await saveShot(page, 'e2e-sk-sword-shield.png');
    await page.keyboard.up('Shift');
    await waitUntil(
      async () => (await shieldBtn.getAttribute('aria-pressed')) === 'false',
      'Active Energy Shield lowered after releasing Shift'
    );
    await page.waitForTimeout(350);

    // Q: Lunge Strike (Sword ability), aimed north up the trail, away from every enemy
    await page.mouse.move(640, 220);
    await page.keyboard.press('q');
    await page.waitForTimeout(160);
    await saveShot(page, 'e2e-p34-lunge-strike.png');
    await page.waitForTimeout(700);

    // Swap to Bomb (2 key), plant a bomb, cast Healing Mist (Q)
    await page.keyboard.press('2');
    await waitUntil(
      async () => (await bombBtn.first().getAttribute('aria-pressed')) === 'true',
      'Swap to Bomb via key 2'
    );
    await page.getByRole('button', { name: 'Healing Mist' }).waitFor({ timeout: 2000 });
    // Throw south: the Lunge leaves the player beside the Armory, and a click on it opens the modal
    const bombAim = await page.evaluate(([x, y]) => window.__plazaCamera.worldToScreen(x, y), [GROVE_SOUTH.x, GROVE_SOUTH.y]);
    await page.mouse.click(bombAim.x, bombAim.y);
    await page.waitForTimeout(1000);
    await page.keyboard.press('q');
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-sk-bomb-blaster.png');
    await saveShot(page, 'e2e-p31-lantern-grove.png');

    // Trigger Dodge Roll (Space — face and aim south so we never dash back into the north Meadow portal), switch back to Sword (1 key) & verify Controls (?) keybind popover
    const dashAim = await page.evaluate(([x, y]) => window.__plazaCamera.worldToScreen(x, y), [GROVE_SOUTH.x, GROVE_SOUTH.y]);
    await page.mouse.move(dashAim.x, dashAim.y);
    await page.keyboard.down('KeyS');
    await page.keyboard.press('Space');
    await page.keyboard.up('KeyS');
    await page.waitForTimeout(220);
    await page.keyboard.press('1');
    await waitUntil(
      async () => (await swordBtn.first().getAttribute('aria-pressed')) === 'true',
      'Swap back to Sword via key 1'
    );
    const controlsDialog = page.getByRole('dialog', { name: 'Combat Controls' });
    await controlsBtn.click();
    await controlsDialog.waitFor({ timeout: 4000 });
    await controlsDialog.getByText('LMB', { exact: true }).waitFor({ timeout: 2000 });
    await controlsDialog.getByText('Q / R', { exact: true }).waitFor({ timeout: 2000 });
    await controlsBtn.click();
    await controlsDialog.waitFor({ state: 'hidden', timeout: 4000 });
    console.log(
      '[e2e] 12. Lantern Grove combat (combo, charge, Shield, Q Lunge Strike, swap to Bomb, Q Healing Mist, Dash & Controls) OK'
    );

    // 13. P3.2 Tiered Adventure Content: Adventure Gate, Tier 2 Sunken Lantern Crypt & Tier 3 Eclipse Sanctum (★ Hard)
    // Click grove-dungeon-gate directly on the northwest clearing -> walks up & opens Adventure Gate
    await saveShot(page, 'e2e-p32-before-gate.png');
    await clickWorld(page, GROVE_GATE.x, GROVE_GATE.y);
    const gateDialog = page.getByRole('dialog', { name: 'Adventure Gate' });
    await gateDialog.waitFor({ timeout: 10000 });
    await gateDialog.getByRole('heading', { name: 'Sunken Lantern Crypt' }).waitFor({ timeout: 4000 });
    await gateDialog.getByRole('heading', { name: 'Eclipse Sanctum' }).waitFor({ timeout: 4000 });
    assert(
      (await gateDialog.getByText(/Bring Nearby/i).count()) === 0,
      'Adventure Gate modal must not render legacy Bring Nearby checkbox'
    );
    await gateDialog.getByText('1–4p').first().waitFor({ timeout: 3000 });
    await saveShot(page, 'e2e-p32-gate.png');

    // Enter Tier 2 Sunken Lantern Crypt (first Enter button)
    await gateDialog.getByRole('button', { name: /^Enter$/i }).first().click();
    await gateDialog.waitFor({ state: 'hidden', timeout: 5000 });

    const dungeonExitBtn = page.getByRole('button', { name: /^Exit$/i });
    const dungeonPill = page.locator('div.rounded-full', { has: dungeonExitBtn });
    await dungeonExitBtn.waitFor({ timeout: 6000 });
    await dungeonPill.getByText('Sunken Lantern Crypt').waitFor({ timeout: 4000 });
    await dungeonPill.getByText('Get Ready').waitFor({ timeout: 4000 });
    // #131 intro line-up: Space votes to skip; solo, that starts room 1 at once
    const introBanner = page.getByRole('button', { name: 'Skip intro' });
    await introBanner.waitFor({ timeout: 4000 });
    await saveShot(page, 'e2e-124-intro.png');
    const skipAt = Date.now();
    await page.keyboard.press('Space');
    await introBanner.waitFor({ state: 'hidden', timeout: 2000 });
    assert(Date.now() - skipAt < 2000, 'Space should skip the intro');

    // #124/#163 map run: clear room 1, walk out the east exit, arrive on row 2 (a fight, chest, shrine or shop)
    await dungeonPill.getByText('Act 1 · 1/10').waitFor({ timeout: 8000 });
    await page.getByRole('img', { name: 'Route map' }).waitFor({ timeout: 4000 });
    await dodgeBtn.waitFor({ timeout: 4000 });
    // #318: server-side vision culling hides out-of-sight foes; disable fog during the automated room-clear loop
    devSend({ type: 'dev_combat_tuning', overrides: { 'tuning.dungeonRun.visibility.enabledInDungeons': 0 } });
    await page.waitForTimeout(150);
    const fightStart = Date.now();
    // Room layouts change in the map editor: step next to a live foe each swing instead of waiting for it to come
    while (live.dungeon?.roomState !== 'CLEARED') {
      assert(Date.now() - fightStart < 60000, 'Room 1 should clear within 60s');
      const foe = (live.combat?.enemies ?? []).find((e) => e.alive);
      if (foe) {
        devSend({ type: 'dev_teleport', x: foe.x - foe.radius - 30, y: foe.y });
        await page.waitForTimeout(150);
      }
      await clickVisibleFoe(page, live.combat?.enemies);
      await page.waitForTimeout(220);
    }
    // #164 two doors with node plates; walking into the north door picks column 0
    await dungeonPill.getByText('Pick a Door').waitFor({ timeout: 4000 });
    assert(live.dungeon.doors?.length === 2, 'A cleared intro should open two doors');
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-p32-crypt.png');
    // #311 frame-time baseline in a dungeon room (headless, so compare runs, not absolute numbers)
    console.log('perf crypt room 1:', JSON.stringify(await page.evaluate(() => window.__plazaPerf)));
    // #315/#318 fog of war + world ping: re-enable fog, stand above a pillar, ping with G
    devSend({ type: 'dev_combat_tuning', overrides: { 'tuning.dungeonRun.visibility.enabledInDungeons': 1 } });
    devSend({ type: 'dev_teleport', x: INTRO_PILLAR.x, y: INTRO_PILLAR.y - 90 });
    await page.waitForTimeout(1200);
    await page.mouse.move(720, 360);
    await page.keyboard.press('g');
    await page.waitForTimeout(180);
    await saveShot(page, 'e2e-los-fog.png');
    console.log('perf crypt fog:', JSON.stringify(await page.evaluate(() => window.__plazaPerf)));
    // #167 dev teleport next to the north door, then a short walk east through it
    devSend({ type: 'dev_teleport', x: INTRO_EXIT.x - 44, y: INTRO_EXIT.y + INTRO_EXIT.height / 2 });
    await page.waitForTimeout(300);
    await page.keyboard.down('d');
    for (const start = Date.now(); live.dungeon?.roomIndex !== 1; await page.waitForTimeout(100)) {
      assert(Date.now() - start < 8000, 'Walking out the exit should reach row 2');
    }
    await page.keyboard.up('d');
    assert(live.dungeon.pathNodeIds?.at(-1) === '1.0', 'The north door should lead to column 0');
    await page.waitForTimeout(400);
    await saveShot(page, 'e2e-124-room2.png');

    // #123 reload mid-run: the reconnect lands back in the same instance and room
    const runInstanceId = live.dungeon?.instanceId;
    await page.reload({ waitUntil: 'networkidle' });
    await dungeonPill.waitFor({ timeout: 8000 });
    for (const start = Date.now(); live.dungeon?.roomIndex !== 1; await page.waitForTimeout(100)) {
      assert(Date.now() - start < 8000, 'Reload should land back on row 2');
    }
    assert(live.dungeon?.instanceId === runInstanceId, 'Reload should rejoin the same dungeon instance');
    await saveShot(page, 'e2e-123-reload.png');

    // #128 merchant: dev-jump to the rest room with 1-shard prices, buy the first offer
    devSend({
      type: 'dev_combat_tuning',
      overrides: Object.fromEntries(
        ['quick-hands', 'heavy-impact', 'keen-edge', 'arcane-cadence'].map((id) => [`tuning.dungeonRun.runBuffs.${id}.costShards`, 1])
      ),
    });
    const restIndex = 4; // MAP_ROWS: intro, 3 Act 1 rows, rest, 3 Act 2 rows, elite, boss
    devSend({ type: 'dev_dungeon_jump', roomIndex: restIndex });
    for (const start = Date.now(); live.dungeon?.roomKind !== 'rest'; await page.waitForTimeout(100)) {
      assert(Date.now() - start < 6000, 'Dev jump should reach the rest room');
    }
    // #166 M expands the route map in the rest room only
    await page.keyboard.press('m');
    const routeMap = page.getByRole('img', { name: 'Route map' });
    for (const start = Date.now(); (await routeMap.getAttribute('width')) !== '520'; await page.waitForTimeout(100)) {
      assert(Date.now() - start < 3000, 'M should expand the route map in the rest room');
    }
    await saveShot(page, 'e2e-166-map.png');
    await page.keyboard.press('m');
    assert(live.dungeon.emberShards > 0, 'Room 1 kills should drop Ember Shards');
    await page.waitForTimeout(400);
    await clickWorld(page, 420, 330); // Ember Merchant prop
    const merchant = page.getByRole('dialog', { name: 'Ember Merchant' });
    await merchant.waitFor({ timeout: 8000 });
    const shardsBefore = live.dungeon.emberShards;
    await merchant.getByRole('button', { name: '◆ 1' }).first().click();
    const buyStart = Date.now();
    while (live.dungeon.emberShards !== shardsBefore - 1) {
      assert(Date.now() - buyStart < 4000, 'Buying should spend 1 shard from the pool');
      await page.waitForTimeout(100);
    }
    await merchant.getByText(/^1\/\d+$/).first().waitFor({ timeout: 3000 });
    await saveShot(page, 'e2e-128-merchant.png');
    await merchant.getByRole('button', { name: 'Close' }).click();
    await page.locator('#run-boons-shelf').waitFor({ state: 'visible', timeout: 4000 });

    // #131 summary: dev-jump to the boss with near-zero enemy HP, win, read the summary modal
    devSend({ type: 'dev_combat_tuning', overrides: { 'tuning.global.enemyHpMult': 0.01 } });
    await page.waitForTimeout(200);
    devSend({ type: 'dev_dungeon_jump', roomIndex: live.dungeon.roomCount - 1 });
    await dungeonPill.getByText(`Act 2 · ${live.dungeon.roomCount}/${live.dungeon.roomCount}`).waitFor({ timeout: 6000 });
    await page.locator('#boss-bar').waitFor({ state: 'visible', timeout: 6000 });
    await saveShot(page, 'e2e-294-boss-bar.png');
    const bossStart = Date.now();
    while (live.dungeon?.lifecycle !== 'SUMMARY') {
      assert(Date.now() - bossStart < 30000, 'Boss room should clear within 30s');
      await clickVisibleFoe(page, live.combat?.enemies);
      await page.waitForTimeout(220);
    }
    devSend({ type: 'dev_combat_tuning', overrides: {}, reset: true });
    const summaryDialog = page.getByRole('dialog', { name: 'Run Summary' });
    await summaryDialog.waitFor({ timeout: 4000 });
    await summaryDialog.getByRole('heading', { name: 'Victory' }).waitFor({ timeout: 2000 });
    await summaryDialog.getByRole('columnheader', { name: 'Damage' }).waitFor({ timeout: 2000 });
    assert(live.dungeon.summary?.rank, 'A victory should carry a rank');
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-131-summary.png');
    // Run Again: a fresh run in the same instance, back to the intro
    await summaryDialog.getByRole('button', { name: 'Run Again' }).click();
    await introBanner.waitFor({ timeout: 6000 });
    assert(live.dungeon?.instanceId === runInstanceId, 'Run Again should stay in the same instance');

    // Exit back to Lantern Grove (spawns right beside grove-dungeon-gate)
    await dungeonExitBtn.click();
    await dungeonExitBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await page.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 6000 });

    // Re-click grove-dungeon-gate directly and enter Tier 3 Eclipse Sanctum (Starlit Hard Mode)
    await page.waitForTimeout(400);
    await clickWorld(page, GROVE_GATE.x, GROVE_GATE.y);
    await gateDialog.waitFor({ timeout: 6000 });
    await gateDialog.getByRole('button', { name: /^Enter$/i }).nth(1).click();
    await gateDialog.waitFor({ state: 'hidden', timeout: 5000 });

    await dungeonExitBtn.waitFor({ timeout: 6000 });
    await dungeonPill.getByText('Eclipse Sanctum').waitFor({ timeout: 4000 });
    await dungeonPill.getByText('★ Hard').waitFor({ timeout: 4000 });
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-p32-eclipse.png');

    // Exit Eclipse Sanctum cleanly back to Lantern Grove.
    // Run Again, Exit and Enter can spend the room-switch burst: retry while the server says "Slow down"
    for (let attempt = 0; ; attempt++) {
      await dungeonExitBtn.click();
      try {
        await dungeonExitBtn.waitFor({ state: 'hidden', timeout: 2000 });
        break;
      } catch (err) {
        if (attempt >= 2) throw err;
      }
    }
    await page.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 6000 });
    console.log(
      '[e2e] 13. P3.2 Adventure Gate, Crypt run (intro, room 1 clear, room 2) & Tier 3 Eclipse Sanctum (★ Hard) OK'
    );

    // 13a. #100 Party Dungeons: form party -> leader enters Crypt -> peer elsewhere gets Join prompt -> late-join -> leave party evicts peer to gate
    const partyPeerPage = await peerContext.newPage();
    partyPeerPage.on('pageerror', (err) => pageErrors.push(`[party-peer] ${err.message}`));
    partyPeerPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[party-peer] ${msg.text()}`);
    });
    await partyPeerPage.goto(`${BASE_URL}/?room=lantern-grove`, { waitUntil: 'networkidle' });
    await partyPeerPage.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 8000 });

    // BraveE2E_Prime (at the gate) invites SunnyPeer (at Grove spawn, away from gate)
    await page.getByRole('button', { name: /Lantern Grove/i }).first().click();
    await page.getByRole('button', { name: /^Rooms$/i }).click();
    const partyDungeonInviteBtn = page.getByRole('button', { name: 'Party invite SunnyPeer' });
    await partyDungeonInviteBtn.waitFor({ timeout: 5000 });
    await partyDungeonInviteBtn.click();
    // Close room dropdown
    await page.keyboard.press('Escape');

    const peerPartyInvite = partyPeerPage.getByRole('region', { name: 'Party invite' });
    await peerPartyInvite.waitFor({ timeout: 5000 });
    await peerPartyInvite.getByRole('button', { name: /^Accept$/i }).click();
    await partyFrame.waitFor({ timeout: 5000 });
    const partyPeerFrame = partyPeerPage.locator('section[aria-label="Party"]');
    await partyPeerFrame.waitFor({ timeout: 5000 });

    // Leader BraveE2E Prime opens the gate and enters Sunken Lantern Crypt
    await page.waitForTimeout(300);
    await clickWorld(page, GROVE_GATE.x, GROVE_GATE.y);
    await gateDialog.waitFor({ timeout: 6000 });
    await gateDialog.getByRole('button', { name: /^Enter$/i }).first().click();
    await gateDialog.waitFor({ state: 'hidden', timeout: 5000 });
    await dungeonExitBtn.waitFor({ timeout: 6000 });
    await dungeonPill.getByText('Sunken Lantern Crypt').waitFor({ timeout: 4000 });

    // SunnyPeer elsewhere receives the Join prompt pill -> screenshot -> clicks Join
    const peerDungeonPrompt = partyPeerPage.getByRole('region', { name: 'Party dungeon prompt' });
    await peerDungeonPrompt.waitFor({ timeout: 5000 });
    await peerDungeonPrompt.getByText('Sunken Lantern Crypt').waitFor({ timeout: 3000 });
    await partyPeerPage.waitForTimeout(200);
    await saveShot(partyPeerPage, 'e2e-party-dungeon-prompt.png');

    await peerDungeonPrompt.getByRole('button', { name: /^Join$/i }).click();
    await peerDungeonPrompt.waitFor({ state: 'hidden', timeout: 5000 });

    const peerDungeonExitBtn = partyPeerPage.getByRole('button', { name: /^Exit$/i });
    const peerDungeonPill = partyPeerPage.locator('div.rounded-full', { has: peerDungeonExitBtn });
    await peerDungeonExitBtn.waitFor({ timeout: 6000 });
    await peerDungeonPill.getByText('Sunken Lantern Crypt').waitFor({ timeout: 4000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-party-dungeon-inside.png');

    // #260 SunnyPeer exits the run: the prompt comes back; Decline hides it, the party frame keeps Rejoin
    await peerDungeonExitBtn.click();
    await peerDungeonExitBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await peerDungeonPrompt.waitFor({ timeout: 5000 });
    await peerDungeonPrompt.getByRole('button', { name: /^Decline$/i }).click();
    await peerDungeonPrompt.waitFor({ state: 'hidden', timeout: 3000 });
    const peerRejoin = partyPeerFrame.getByRole('button', { name: /^Rejoin$/i });
    await peerRejoin.waitFor({ timeout: 3000 });
    await partyPeerPage.waitForTimeout(200);
    await saveShot(partyPeerPage, 'e2e-260-rejoin.png');
    await peerRejoin.click();
    await peerDungeonExitBtn.waitFor({ timeout: 6000 });
    await peerRejoin.waitFor({ state: 'hidden', timeout: 3000 });
    console.log('[e2e] 13a-1. #260 Exit, prompt back, Decline, party-frame Rejoin into the same run OK');

    // SunnyPeer leaves the party inside the dungeon -> evicted to Lantern Grove gate, BraveE2E stays inside solo
    await partyPeerFrame.getByRole('button', { name: 'Leave party' }).click();
    await peerDungeonExitBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await partyPeerPage.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 6000 });
    await partyFrame.waitFor({ state: 'hidden', timeout: 5000 });
    assert(await dungeonExitBtn.isVisible(), 'Leader should remain inside dungeon after peer leaves party');

    // BraveE2E Prime exits cleanly back to Lantern Grove and close partyPeerPage
    await dungeonExitBtn.click();
    await dungeonExitBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await page.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 6000 });
    await partyPeerPage.close();
    console.log(
      '[e2e] 13a. #100 Party dungeon (leader enter, remote Join prompt, late-join & leave-party eviction) OK'
    );

    // 13b. #55 Per-room size: walk east past x=1200 in the 2400px Lantern Grove; camera scrolls with the player
    await page.waitForTimeout(400);
    await page.mouse.move(1200, 455);
    await page.keyboard.down('d');
    await page.waitForTimeout(3600);
    await page.keyboard.up('d');
    await page.waitForTimeout(900);
    await saveShot(page, 'e2e-grove-scrolled.png');
    console.log('[e2e] 13b. Walked east into the enlarged Lantern Grove (camera follow) OK');

    // 14. P3.3 Cozy Clubs, Instanced Club Lounge & Grid Decor (#191)
    // Return to peaceful Sunbeam Plaza via Atlas before opening Cozy Clubs
    await page.getByRole('button', { name: /^Map$/i }).click();
    await atlasHeading.waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).click();
    await atlasHeading.waitFor({ state: 'hidden', timeout: 4000 });
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).first().waitFor({ timeout: 6000 });
    await dodgeBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await page.waitForTimeout(300);

    // Open Cozy Clubs modal from top-left Club button
    await page.getByRole('button', { name: /^Club$/i }).click();
    const clubDialog = page.getByRole('dialog', { name: 'Cozy Clubs' });
    await clubDialog.waitFor({ timeout: 4000 });
    await clubDialog.getByRole('button', { name: /^My Club$/i }).waitFor({ timeout: 3000 });
    await clubDialog.getByRole('button', { name: /^Browse$/i }).waitFor({ timeout: 3000 });
    await page.waitForTimeout(150);
    await saveShot(page, 'e2e-p33-club-modal.png');

    // Create club "Cozy Hearth" [COZY] with Lantern emblem
    await clubDialog.getByPlaceholder('Club name').fill('Cozy Hearth');
    await clubDialog.getByPlaceholder('TAG').fill('COZY');
    await clubDialog.getByRole('button', { name: 'Lantern' }).click();
    await clubDialog.getByRole('button', { name: /^Create Club$/i }).click();

    await clubDialog.getByRole('heading', { name: 'Cozy Hearth' }).waitFor({ timeout: 6000 });
    await clubDialog.getByText('[COZY]', { exact: true }).waitFor({ timeout: 4000 });
    const clubHudBtn = page.locator('button[title="Clubs"]');
    await clubHudBtn.getByText('[COZY]').waitFor({ timeout: 5000 });

    // Visit instanced Club Lounge
    await clubDialog.getByRole('button', { name: /^Visit Lounge$/i }).click();
    await clubDialog.waitFor({ state: 'hidden', timeout: 5000 });

    const loungeExitBtn = page.getByRole('button', { name: /^Exit$/i });
    const loungePill = page.locator('div.rounded-full', { has: loungeExitBtn });
    await loungeExitBtn.waitFor({ timeout: 6000 });
    await loungePill.getByText('Cozy Hearth').waitFor({ timeout: 4000 });
    await loungePill.getByText('[COZY]').waitFor({ timeout: 4000 });
    await page.waitForTimeout(700);
    await saveShot(page, 'e2e-p33-lounge.png');

    // #191 grid decor: Edit -> Rugs -> Starlit Rug -> drop at world (600, 425) through the camera hook -> Done
    const loungeEditBtn = loungePill.getByRole('button', { name: 'Edit lounge' });
    await loungeEditBtn.click();
    await page.getByRole('tab', { name: 'Rugs' }).click();
    await page.getByRole('button', { name: 'Starlit Rug' }).click();
    const rugAt = await page.evaluate(() => window.__plazaCamera.worldToScreen(600, 425));
    await page.mouse.move(rugAt.x, rugAt.y);
    await page.waitForTimeout(120);
    await saveShot(page, 'e2e-191-lounge-grid.png');
    await clickWorld(page, 600, 425);
    await page.getByRole('button', { name: 'Starlit Rug', pressed: false }).waitFor({ timeout: 4000 });
    await loungeEditBtn.click();
    await page.getByRole('tab', { name: 'Rugs' }).waitFor({ state: 'hidden', timeout: 4000 });

    // Send a short chat message in lounge to tick Weekly Hearth Vibe & capture [COZY] nameplate + speech bubble + Starlit Rug
    const loungeChatInput = page.getByPlaceholder(/Message (room|nearby)/i);
    await loungeChatInput.fill('Cozy hearth vibes!');
    await loungeChatInput.press('Enter');
    await page.getByText('Cozy hearth vibes!').waitFor({ timeout: 5000 });
    await loungePill.getByText(/🔥\s+\w+\s+·\s+[1-9]\d*/).waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-p33-decor.png');

    // Exit Club Lounge cleanly back to Sunbeam Plaza
    await loungeExitBtn.click();
    await loungeExitBtn.waitFor({ state: 'hidden', timeout: 6000 });
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).first().waitFor({ timeout: 6000 });
    console.log(
      '[e2e] 14. P3.3 Cozy Clubs ([COZY]), instanced Club Lounge, grid Starlit Rug & Hearth Vibe OK'
    );

    // 14b. #104 Club invite: host right-clicks SunnyPeer -> Club Invite -> peer accepts -> [COZY] badge
    const invitePeer = await peerContext.newPage();
    invitePeer.on('pageerror', (err) => pageErrors.push(`[invitePeer] ${err.message}`));
    invitePeer.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[invitePeer] ${msg.text()}`);
    });
    await invitePeer.goto(BASE_URL, { waitUntil: 'networkidle' });
    await invitePeer.getByRole('button', { name: /Sunbeam Plaza/i }).first().waitFor({ timeout: 8000 });
    await clickWorld(page, 440, 400);
    await clickWorld(invitePeer, 470, 400);
    const clubInviteItem = page.getByRole('menuitem', { name: /^Club Invite$/i });
    await waitUntil(async () => {
      await clickWorld(page, 470, 394, { button: 'right' });
      await page.waitForTimeout(180);
      return await clubInviteItem.isVisible();
    }, 'Host context menu should offer Club Invite on SunnyPeer', 7000);
    await clubInviteItem.click();
    const invitePill = invitePeer.locator('[data-club-invite]');
    await invitePill.getByText(/Cozy Hearth/).waitFor({ timeout: 5000 });
    await saveShot(invitePeer, 'e2e-104-club-invite.png');
    await invitePill.getByRole('button', { name: /^Accept$/i }).click();
    await invitePeer.locator('button[title="Clubs"]').getByText('[COZY]').waitFor({ timeout: 5000 });
    await invitePeer.close();
    console.log('[e2e] 14b. #104 Club invite -> accept -> peer joins [COZY] OK');

    // 15. P4.1 Personal Lofts: My Loft -> edit (place, rotate) -> door Open -> sit -> share -> exit via door
    // Loft clicks go through the camera hook (clickWorld): world coordinates below
    await page.getByRole('button', { name: /BraveE2E/i }).click();
    await page.getByRole('button', { name: /^My Loft$/ }).click();
    const loftPill = page.getByRole('button', { name: /BraveE2E_Prime's Loft/ });
    await loftPill.waitFor({ timeout: 8000 });
    await page.waitForTimeout(400);

    const editLoftBtn = page.getByRole('button', { name: 'Edit loft' });
    await editLoftBtn.click();
    const catalog = page.getByRole('tablist', { name: 'Catalog' });
    await catalog.waitFor({ timeout: 4000 });
    const loftCount = page.getByText(/^\d+\/40$/);

    // Sofa (seating) at tiles 5-6, row 4
    await page.locator('button[data-loft-item="sofa"]').click();
    await clickWorld(page, 288, 216);
    await waitUntil(async () => (await loftCount.innerText()) === '1/40', 'sofa placed', 5000);

    // Plant (decor) at tile 9, row 4
    await catalog.getByRole('tab', { name: 'Decor' }).click();
    await page.locator('button[data-loft-item="plant"]').click();
    await clickWorld(page, 456, 216);
    await waitUntil(async () => (await loftCount.innerText()) === '2/40', 'plant placed', 5000);

    // Rug rotated once (2x3) at tiles 14-15, rows 5-7
    await page.locator('button[data-loft-item="rug"]').click();
    await page.keyboard.press('r');
    await clickWorld(page, 720, 312);
    await waitUntil(async () => (await loftCount.innerText()) === '3/40', 'rotated rug placed', 5000);

    const doorOpenBtn = page.getByRole('radio', { name: 'Door Open' });
    await doorOpenBtn.click();
    await waitUntil(
      async () => (await doorOpenBtn.getAttribute('aria-checked')) === 'true',
      'door set to Open',
      5000
    );

    // Hold a stool ghost over the floor for the edit screenshot, then cancel
    await catalog.getByRole('tab', { name: 'Seating' }).click();
    await page.locator('button[data-loft-item="stool"]').click();
    await page.mouse.move(456, 408);
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-p41-loft-edit.png');
    await page.keyboard.press('Escape');

    await editLoftBtn.click();
    await catalog.waitFor({ state: 'hidden', timeout: 4000 });
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-p41-loft.png');

    // Sit on the sofa (walks up via A*, then sits)
    await clickWorld(page, 288, 216);
    await page.waitForTimeout(2500);
    await saveShot(page, 'e2e-p41-loft-sit.png');

    // Share code to clipboard (clipboard may be unavailable headless)
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });
    } catch {
      // Not supported over every CDP connection
    }
    await page.getByRole('button', { name: 'Share layout' }).click();
    await page.getByText(/^(Copied|Copy failed)$/).first().waitFor({ timeout: 4000 });
    const shareCode = await page
      .evaluate(() => navigator.clipboard?.readText?.() ?? '')
      .catch(() => '');
    if (shareCode) assert(shareCode.startsWith('PPL1.'), `Unexpected share code "${shareCode}"`);

    // Invalid import code is rejected inline
    const importBtn = page.getByRole('button', { name: 'Import layout' });
    await importBtn.click();
    await page.getByRole('textbox', { name: 'Share code' }).fill('not-a-code');
    await page.getByRole('button', { name: /^Load$/ }).click();
    await page.getByText('Invalid code').waitFor({ timeout: 3000 });
    await importBtn.click();

    // Exit through the left-wall door portal (world 24, 360)
    await clickWorld(page, 24, 360);
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).first().waitFor({ timeout: 10000 });

    // Open Lofts directory lists the loft
    await page.getByRole('button', { name: /^Map$/i }).click();
    await atlasHeading.waitFor({ timeout: 4000 });
    await page.getByRole('tab', { name: 'Open Lofts' }).click();
    await page.locator('li button', { hasText: 'BraveE2E' }).waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await atlasHeading.waitFor({ state: 'hidden', timeout: 4000 });
    console.log('[e2e] 15. P4.1 Personal Loft edit, rotate, door Open, sit, share, door exit & Open Lofts OK');

    // 16. Client error reporting reaches the server (synthetic event: no real throw, no console error)
    const clientErrorCount = async () => {
      const text = await (await fetch(`${BASE_URL}/metrics`)).text();
      return Number(/pixelplaza_errors_total\{origin="client"\} (\d+)/.exec(text)?.[1] ?? 'NaN');
    };
    const errorsBefore = await clientErrorCount();
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('e2e probe error'), message: 'e2e probe error' }));
    });
    let errorsAfter = errorsBefore;
    for (let i = 0; i < 20 && errorsAfter === errorsBefore; i += 1) {
      await page.waitForTimeout(150);
      errorsAfter = await clientErrorCount();
    }
    assert(errorsAfter === errorsBefore + 1, `client error not reported (${errorsBefore} -> ${errorsAfter})`);
    console.log('[e2e] 16. Client error reporting reaches /api/client-error OK');

    // 16a. #392 Deepways (server started with DEEPWAYS=on; skipped when the welcome says it is closed)
    if (!live.deepways) {
      console.log('[e2e] 16a. Deepways closed on this server (DEEPWAYS unset): skipped');
    } else {
      const dwFight = async (label) => {
        const start = Date.now();
        while (live.dungeon?.roomState !== 'CLEARED' || (live.combat?.enemies ?? []).some((e) => e.alive)) {
          assert(Date.now() - start < 60000, `${label} should clear within 60s`);
          const foe = (live.combat?.enemies ?? []).find((e) => e.alive);
          if (foe) {
            devSend({ type: 'dev_teleport', x: foe.x - foe.radius - 30, y: foe.y });
            await page.waitForTimeout(150);
            await clickVisibleFoe(page, live.combat?.enemies);
          }
          await page.waitForTimeout(200);
        }
      };
      // Floor map nodes: row/col are the grid cell (x, y). Unvisited rooms hide their kind, so explore door by door:
      // head for a seen room of `kind`, else the nearest unvisited room
      const dwWalkTo = async (kind) => {
        for (let step = 0; step < 30; step++) {
          const nodes = new Map(live.dungeon.map.map((n) => [n.id, n]));
          const cur = nodes.get(live.dungeon.nodeId);
          if (cur.kind === kind) return;
          await dwFight(`Deepway room ${cur.id}`);
          const prev = new Map([[cur.id, null]]);
          const queue = [cur];
          for (let i = 0; i < queue.length; i++) for (const id of queue[i].next) if (nodes.has(id) && !prev.has(id)) (prev.set(id, queue[i].id), queue.push(nodes.get(id)));
          const seen = new Set(live.dungeon.pathNodeIds);
          let target = queue.find((n) => n.kind === kind && seen.has(n.id)) ?? queue.find((n) => !seen.has(n.id));
          assert(target, `Floor should hold a ${kind} room`);
          while (prev.get(target.id) !== cur.id) target = nodes.get(prev.get(target.id));
          const side = [0, 1, 2, 3].find((s) => target.row === cur.row + [0, 1, 0, -1][s] && target.col === cur.col + [-1, 0, 1, 0][s]);
          devSend({ type: 'dev_teleport', ...DW_DOORS[side] });
          for (const start = Date.now(); live.dungeon.nodeId === cur.id; await page.waitForTimeout(80)) assert(Date.now() - start < 6000, `Door ${side} from ${cur.id} should move the party`);
          await page.waitForTimeout(300);
        }
        throw new Error(`No ${kind} room reached`);
      };
      devSend({ type: 'switch_room', roomId: 'lantern-grove' });
      await page.getByRole('button', { name: /Lantern Grove/i }).first().waitFor({ timeout: 8000 });
      devSend({ type: 'dev_teleport', x: DEEPWAY_GATE.x, y: DEEPWAY_GATE.y + DEEPWAY_GATE.radius + 20 });
      await page.waitForTimeout(500);
      await clickWorld(page, DEEPWAY_GATE.x, DEEPWAY_GATE.y);
      const gate = page.getByRole('dialog', { name: 'Deepway Gate' });
      await gate.waitFor({ timeout: 8000 });
      // Starter words
      for (const word of ['Ember', 'Hollow', 'Shallow']) await gate.getByRole('radio', { name: word }).click();
      await page.waitForTimeout(200);
      await saveShot(page, 'e2e-392-picker.png');
      await gate.getByRole('button', { name: 'Enter', exact: true }).click();
      for (const start = Date.now(); !live.dungeon?.arenaId?.startsWith('dw-'); await page.waitForTimeout(100)) assert(Date.now() - start < 8000, 'Enter should open a Deepway');
      devSend({ type: 'dev_combat_tuning', overrides: { 'tuning.global.enemyHpMult': 0.01, 'tuning.global.enemyDamageMult': 0, 'tuning.dungeonRun.visibility.enabledInDungeons': 0, 'tuning.deepways.circleTelegraphMs': 1500 } });
      await page.keyboard.press('Space');
      for (const start = Date.now(); live.dungeon?.lifecycle !== 'ACTIVE'; await page.waitForTimeout(100)) assert(Date.now() - start < 6000, 'Space should start the Deepway');
      // Clear a fight room, then open one of its Wisp Circles
      await dwWalkTo('combat');
      await dwFight('Deepway fight room');
      const circle = live.dungeon.circles?.[0];
      assert(circle, 'A fight room should hold a Wisp Circle');
      devSend({ type: 'dev_teleport', x: circle.x, y: circle.y });
      for (const start = Date.now(); live.dungeon.circles[0].state === 'idle'; await page.waitForTimeout(80)) assert(Date.now() - start < 4000, 'Stepping in should wake the circle');
      await page.waitForTimeout(300);
      await saveShot(page, 'e2e-392-circle.png');
      for (const start = Date.now(); live.dungeon.circles[0].state !== 'open'; await page.waitForTimeout(80)) assert(Date.now() - start < 4000, 'The circle should release');
      await dwFight('Wisp Circle mobs');
      // Stairs: dev jump to the last floor, then walk to the Lantern Idol
      devSend({ type: 'dev_dungeon_jump', roomIndex: live.dungeon.roomCount - 1 });
      for (const start = Date.now(); live.dungeon.roomIndex !== live.dungeon.roomCount - 1; await page.waitForTimeout(100)) assert(Date.now() - start < 6000, 'Dev jump should reach the last floor');
      await page.waitForTimeout(300);
      await dwWalkTo('boss');
      await dwFight('Lantern Idol room');
      const idolChest = live.dungeon.chests?.find((c) => c.kind === 'idol');
      assert(idolChest, 'The Idol room should hold the Idol chest');
      devSend({ type: 'dev_teleport', x: idolChest.x, y: idolChest.y });
      for (const start = Date.now(); live.dungeon.chests.find((c) => c.kind === 'idol').state !== 'open'; await page.waitForTimeout(80)) assert(Date.now() - start < 4000, 'Walking up should open the Idol chest');
      devSend({ type: 'dev_teleport', x: idolChest.x, y: idolChest.y + 160 });
      await page.waitForTimeout(800);
      await saveShot(page, 'e2e-392-idol-beat.png');
      const dwSummary = page.getByRole('dialog', { name: 'Run Summary' });
      await dwSummary.waitFor({ timeout: 8000 });
      await dwSummary.getByRole('heading', { name: 'Victory' }).waitFor({ timeout: 2000 });
      await dwSummary.getByRole('columnheader', { name: 'Loot' }).waitFor({ timeout: 2000 });
      devSend({ type: 'dev_combat_tuning', overrides: {}, reset: true });
      await page.waitForTimeout(300);
      await saveShot(page, 'e2e-392-summary.png');
      await dwSummary.getByRole('button', { name: 'Return' }).click();
      await dwSummary.waitFor({ state: 'hidden', timeout: 6000 });
      for (const start = Date.now(); live.dungeon?.arenaId?.startsWith('dw-'); await page.waitForTimeout(100)) {
        if (Date.now() - start > 8000) break;
      }
      console.log('[e2e] 16a. #392 Deepways: picker, fight room, Wisp Circle, last floor, Idol chest, summary OK');
    }

    // 17. /admin for a non-admin: denied screen shows the player's own id (to allowlist)
    const adminPage = await context.newPage();
    adminPage.on('pageerror', (err) => pageErrors.push(`[admin] ${err.message}`));
    adminPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[admin] ${msg.text()}`);
    });
    await adminPage.goto(`${BASE_URL}/admin`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-admin-denied]').waitFor({ timeout: 5000 });
    const deniedText = await adminPage.locator('[data-admin-denied]').innerText();
    assert(/No access/.test(deniedText) && /guest-|discord-/.test(deniedText), `admin denied screen: ${deniedText}`);
    await saveShot(adminPage, 'e2e-admin-denied.png');
    await adminPage.goto(`${BASE_URL}/admin/maps`, { waitUntil: 'networkidle' });
    await adminPage.locator('[data-admin-denied]').waitFor({ timeout: 5000 });
    assert(/No access/.test(await adminPage.locator('[data-admin-denied]').innerText()), 'map editor must deny non-admins');
    await adminPage.close();
    console.log('[e2e] 17. /admin and /admin/maps deny non-admins OK');

    // 17b. One live session per account (#80): a second tab takes over, the first offers "Play here"
    const twinPage = await context.newPage();
    twinPage.on('pageerror', (err) => pageErrors.push(`[twin] ${err.message}`));
    await twinPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    await twinPage.getByRole('button', { name: 'Pocket' }).waitFor({ timeout: 8000 });
    const playHere = page.getByRole('button', { name: 'Play here' });
    await playHere.waitFor({ timeout: 6000 });
    await saveShot(page, 'e2e-17b-replaced.png');
    await twinPage.close();
    console.log('[e2e] 17b. Second tab replaces the first (Play here) OK');

    // 18. #67 public privacy policy page
    const privacyPage = await context.newPage();
    await privacyPage.goto(`${BASE_URL}/privacy`, { waitUntil: 'networkidle' });
    await privacyPage.locator('[data-privacy-page]').waitFor({ timeout: 5000 });
    await privacyPage.getByRole('heading', { name: 'Privacy Policy' }).waitFor({ timeout: 3000 });
    await saveShot(privacyPage, 'e2e-privacy.png');
    await privacyPage.close();
    console.log('[e2e] 18. /privacy page renders OK');

    assert(pageErrors.length === 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
    console.log('[e2e] ALL BROWSER E2E CHECKS PASSED (0 console/page errors)!');
  } catch (err) {
    // One screenshot of the moment it broke, next to the step screenshots
    await saveShot(page, 'e2e-failure.png').catch(() => {});
    throw err;
  } finally {
    await peerContext.close();
    await context.close();
    if (!viaCdp) {
      await browser.close();
    }
  }
}

main().catch((err) => {
  console.error('[e2e] FAILED:', err);
  process.exit(1);
});
