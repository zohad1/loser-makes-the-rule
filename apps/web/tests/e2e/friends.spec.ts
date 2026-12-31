import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { enter, fast, press, see, until, write } from './hall.ts';

async function together(context: BrowserContext, save = {}) {
  const host = await enter(context, '/', { name: 'Ada', bots: 0, goal: 5, ...save });
  await press(host, 'Play');
  await press(host, 'Invite friends');
  await until(host, (s) => s.code.length === 5);
  const { code } = await see(host);
  const guest = await enter(context, `/?hall=${code}`, { name: 'Bo' });
  await until(guest, (s) => s.screen === 'lobby' && s.seats.length >= 2);
  await until(host, (s) => s.seats.some(([n]) => n === 'Bo'));
  return { host, guest, code };
}
/** Both let the ball lie until the clock is over. Then one of them has to write. */
async function round(pages: Page[], n: number) {
  await expect
    .poll(
      async () => {
        for (const p of pages) await write(p);
        return Math.min(...(await Promise.all(pages.map(async (p) => (await see(p)).round))));
      },
      { timeout: test.info().timeout - 10_000, intervals: [60] },
    )
    .toBeGreaterThan(n);
}

test('a friend comes in with a link, and both see the same match', async ({ context }) => {
  const { host, guest } = await together(context);
  await press(host, 'Blow the whistle');
  await Promise.all([host, guest].map((p) => until(p, (s) => s.phase === 'fight')));

  // The guest runs. The host sees it.
  const x = () => host.evaluate(() => window.game.state!.players[1]!.x);
  const from = await x();
  await guest.keyboard.down('KeyA');
  await expect
    .poll(async () => Math.abs((await x()) - from), { intervals: [50] })
    .toBeGreaterThan(1);
  await guest.keyboard.up('KeyA');

  await Promise.all([fast(host, 4), fast(guest, 4)]);
  await round([host, guest], 1);
  const [a, b] = await Promise.all([see(host), see(guest)]);
  expect(a.rules).toHaveLength(1);
  expect(b.rules).toEqual(a.rules);
  expect(b.points).toEqual(a.points);
});

test('the host stops the match, and everybody is back on the bench', async ({ context }) => {
  const { host, guest } = await together(context);
  await press(host, 'Blow the whistle');
  await until(guest, (s) => s.phase === 'fight');
  await press(host, 'Pause');
  await press(host, 'Stop the match for everybody');
  await Promise.all([host, guest].map((p) => until(p, (s) => s.screen === 'lobby')));
  await press(host, 'Blow the whistle');
  await Promise.all([host, guest].map((p) => until(p, (s) => s.phase === 'fight')));
});

for (const how of ['leaves', 'is gone without a word'])
  test(`the computer plays on for a friend who ${how}`, async ({ context }) => {
    // This keeps the page from saying goodbye, like a browser that crashes
    if (how !== 'leaves')
      await context.addInitScript(() =>
        addEventListener('pagehide', (e) => e.stopImmediatePropagation()),
      );
    const { host, guest } = await together(context);
    await press(host, 'Blow the whistle');
    await until(guest, (s) => s.phase === 'fight');
    await guest.close();
    const x = () => host.evaluate(() => window.game.state!.players[1]!.x);
    const from = await x();
    await expect
      .poll(async () => Math.abs((await x()) - from), {
        timeout: process.env.CI ? 60_000 : 20_000,
        intervals: [50],
      })
      .toBeGreaterThan(1);
    expect((await see(host)).screen).toBe('match');
  });

test('somebody who comes late watches, and hears when the host goes home', async ({ context }) => {
  const { host, code } = await together(context);
  await press(host, 'Blow the whistle');
  await until(host, (s) => s.phase === 'fight');
  const late = await enter(context, `/?hall=${code}`, { name: 'Cy' });
  await until(late, (s) => s.screen === 'match' && s.watching);
  const [a, b] = await Promise.all([see(host), see(late)]);
  expect(Math.abs(a.tick - b.tick)).toBeLessThan(process.env.CI ? 400 : 60);
  await host.close();
  await until(late, (s) => s.screen === 'title');
  await expect(late.getByRole('alert')).toBeVisible();
});

test('a wrong code says so', async ({ context }) => {
  const page = await enter(context);
  await page.getByLabel('Code from a friend').fill('ABCDE');
  await press(page, 'Join a friend');
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
});
