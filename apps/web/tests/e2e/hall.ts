import { type BrowserContext, expect, type Page } from '@playwright/test';
import type { Game } from '../../src/game/game.ts';

declare global {
  interface Window {
    game: Game;
    peaks: Record<string, number>;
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
  // SLOW=600 makes every picture take that many milliseconds, like the machines on GitHub
  if (process.env.SLOW)
    await page.addInitScript((ms) => {
      const wait = () => {
        for (const end = performance.now() + ms; performance.now() < end; );
        requestAnimationFrame(wait);
      };
      requestAnimationFrame(wait);
    }, Number(process.env.SLOW));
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
 * Writes a rule if this page has to. `calm` slows the match down for it, because slow machines need
 * the time. Only for playing alone: two pages must keep the same speed.
 */
export async function write(page: Page, calm = false) {
  const slips = page.locator('.writer .slip');
  if (!(await slips.count())) return false;
  // One click may take four seconds on a machine without a graphics chip
  const timeout = calm ? 15_000 : 4000;
  const speed = await page.evaluate(() => window.game.speed);
  if (calm) await fast(page, 0.2);
  try {
    await slips.nth(1).click({ timeout });
    await slips.nth(4).click({ timeout });
    await page.getByRole('button', { name: 'Stick it on the wall' }).click({ timeout });
    return true;
  } catch {
    // Too late: the time was over
    return false;
  } finally {
    if (calm) await fast(page, speed);
  }
}
/**
 * Remembers the highest values of the first player, looking after every picture. A shove is over
 * after 26 ticks, and a slow machine may need longer than that to answer one question.
 */
export async function watch(page: Page) {
  await page.evaluate(() => {
    window.peaks = {};
    const look = () => {
      for (const [k, v] of Object.entries(window.game.state?.players[0] ?? {}))
        if (typeof v === 'number') window.peaks[k] = Math.max(window.peaks[k] ?? v, v);
      requestAnimationFrame(look);
    };
    look();
  });
  return (key: string) => page.evaluate((k) => window.peaks[k] ?? 0, key);
}
export const fast = (page: Page, speed: number) =>
  page.evaluate((s) => {
    window.game.speed = s;
  }, speed);
export const until = (page: Page, what: (s: Awaited<ReturnType<typeof see>>) => boolean) =>
  expect.poll(async () => what(await see(page)), { intervals: [100] }).toBe(true);
