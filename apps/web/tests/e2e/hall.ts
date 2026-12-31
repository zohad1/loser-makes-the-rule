import { type BrowserContext, expect, type Page } from '@playwright/test';
import type { Game } from '../../src/game/game.ts';

declare global {
  interface Window {
    game: Game;
  }
}

/** A page with the game in it. Every error on the page is an error of the test. */
export async function enter(context: BrowserContext, path = '/', save: object = {}) {
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.addInitScript(
    (s) => {
      const key = 'loser-makes-the-rule';
      // Every page of a test is another person
      if (!sessionStorage.getItem('seen')) localStorage.setItem(key, JSON.stringify(s));
      sessionStorage.setItem('seen', '1');
    },
    { quality: 'low', ...save },
  );
  await page.goto(path);
  await page.waitForFunction(() => window.game);
  return page;
}
export const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).click();

export const see = (page: Page) =>
  page.evaluate(() => {
    const { screen, match, room, code } = window.game.view;
    return {
      screen,
      code,
      seats: room?.seats.map((s) => [s.name, s.bot]) ?? [],
      round: match?.round ?? 0,
      phase: match?.phase,
      points: match?.points ?? [],
      rules: match?.rules.map((r) => [r.when, r.what, r.house, r.by]) ?? [],
      watching: match?.watching ?? false,
      tick: window.game.state?.tick ?? 0,
    };
  });

/**
 * Writes a rule if this page has to. `calm` does it at normal speed, because slow machines need the
 * time. Only for playing alone: two pages must keep the same speed.
 */
export async function write(page: Page, calm = false) {
  const slips = page.locator('.writer .slip');
  if (!(await slips.count())) return false;
  const speed = await page.evaluate(() => window.game.speed);
  if (calm) await fast(page, 1);
  try {
    await slips.nth(1).click({ timeout: 4000 });
    await slips.nth(4).click({ timeout: 4000 });
    await page.getByRole('button', { name: 'Stick it on the wall' }).click({ timeout: 4000 });
    return true;
  } catch {
    // Too late: the time was over
    return false;
  } finally {
    if (calm) await fast(page, speed);
  }
}
export const fast = (page: Page, speed: number) =>
  page.evaluate((s) => {
    window.game.speed = s;
  }, speed);
export const until = (page: Page, what: (s: Awaited<ReturnType<typeof see>>) => boolean) =>
  expect.poll(async () => what(await see(page)), { intervals: [100] }).toBe(true);
