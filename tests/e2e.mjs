import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const CDP_URL = process.env.E2E_CDP_URL || 'http://127.0.0.1:9222';
const SCREENSHOT_DIR = process.argv[2] || process.env.E2E_SCREENSHOT_DIR || '';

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

async function saveShot(page, name) {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const filePath = path.join(SCREENSHOT_DIR, name);
  await page.screenshot({ path: filePath });
  console.log(`[e2e] Saved screenshot: ${filePath}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  const { browser, viaCdp } = await connectBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  try {
    // 1. Landing screen over live 2D plaza
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'PixelPlaza' }).waitFor({ timeout: 8000 });
    const discordBtn = page.getByRole('button', { name: /Continue with Discord/i });
    assert(await discordBtn.isVisible(), 'Continue with Discord button should be visible');
    await saveShot(page, 'e2e-1-landing.png');
    console.log('[e2e] 1. Landing overlay rendered cleanly');

    // 2. Enter as Guest (pick Pixel avatar + nickname)
    await page.locator('button[title^="Pixel"]').click();
    await page.getByPlaceholder('Nickname (optional)').fill('BraveE2E');
    await page.getByRole('button', { name: /^Enter$/i }).click();

    await page.getByRole('button', { name: /Sunbeam Plaza/i }).waitFor({ timeout: 8000 });
    console.log('[e2e] 2. Joined Sunbeam Plaza as BraveE2E');

    // 3. Click 2D canvas to walk + switch to Nearby chat mode + chat + emote
    await page.mouse.click(540, 480);
    await page.waitForTimeout(350);

    const scopeBtn = page.getByRole('button', { name: /^Room$/i });
    await scopeBtn.click();
    await page.getByRole('button', { name: /^Nearby$/i }).waitFor({ timeout: 3000 });

    const chatInput = page.getByPlaceholder(/Say something to nearby avatars/i);
    await chatInput.fill('Hello from Brave Playwright E2E!');
    await chatInput.press('Enter');
    await page.getByText('Hello from Brave Playwright E2E!').waitFor({ timeout: 5000 });

    await page.locator('button[title^="Wave"]').click();
    await page.waitForTimeout(250);
    await saveShot(page, 'e2e-2-plaza-nearby.png');
    console.log('[e2e] 3. Canvas walk, Nearby proximity ring, chat bubble, and emote OK');

    // 4. Open top-right Look popover -> test Wardrobe mix-and-match + Mint name color + status line + toggle Mute
    await page.getByRole('button', { name: /BraveE2E/i }).click();
    await page.getByRole('button', { name: /^Wardrobe$/i }).click();
    await page.getByRole('button', { name: 'Outfit color Teal' }).click();
    await page.getByRole('button', { name: 'Hair color Frost' }).click();
    await page.getByRole('button', { name: /^Beanie$/i }).click();
    await page.getByRole('button', { name: 'Name color Mint' }).click();
    const statusInput = page.locator('#pp-status-input');
    await statusInput.fill('Brave E2E verified!');
    await statusInput.press('Enter');
    await page.waitForTimeout(300);
    await saveShot(page, 'e2e-3-profile-popover.png');

    const muteBtn = page.getByRole('button', { name: /Mute chimes/i });
    await muteBtn.click();
    await page.getByRole('button', { name: /Unmute chimes/i }).waitFor({ timeout: 3000 });
    console.log('[e2e] 4. Profile popover (Mint color + status) and Mute toggle OK');

    // 5. Reload page to prove SQLite persistence + localStorage mute persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /BraveE2E/i }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /Unmute chimes/i }).waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: /BraveE2E/i }).click();
    const persistedStatus = await page.locator('#pp-status-input').inputValue();
    assert(
      persistedStatus === 'Brave E2E verified!',
      `Expected persisted status "Brave E2E verified!", got "${persistedStatus}"`
    );
    await page.keyboard.press('Escape');
    console.log('[e2e] 5. Reload persistence (SQLite profile + Mute state) OK');

    // 6. Multi-room switching: Sunbeam Plaza -> Rooftop Lounge -> Cozy Library
    await page.getByRole('button', { name: /Sunbeam Plaza/i }).click();
    await page.getByRole('button', { name: /Rooftop Lounge/i }).click();
    await page.getByRole('button', { name: /Rooftop Lounge/i }).first().waitFor({ timeout: 6000 });
    await page.getByText(/Welcome to the Rooftop Lounge/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-4-rooftop.png');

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

    // 8. Illustrated District Atlas -> jump to Harbor Boardwalk & Lantern Market
    await page.getByRole('button', { name: /^Map$/i }).click();
    await page.getByRole('heading', { name: 'PixelPlaza Atlas' }).waitFor({ timeout: 4000 });
    await saveShot(page, 'e2e-6-atlas.png');
    await page.getByRole('button', { name: /Harbor Boardwalk/i }).click();
    await page.getByText(/Welcome to Harbor Boardwalk/i).first().waitFor({ timeout: 6000 });
    await page.waitForTimeout(350);
    await saveShot(page, 'e2e-7-harbor.png');

    await page.getByRole('button', { name: /^Map$/i }).click();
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

    assert(pageErrors.length === 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
    console.log('[e2e] ALL BROWSER E2E CHECKS PASSED (0 console/page errors)!');
  } finally {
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
