import { expect, test } from '@playwright/test';
import { enter, fast, press, see, until, watch, write } from './hall.ts';

test('a whole match alone: lose, write a rule, get experience and keep it', async ({ context }) => {
  // Only one computer. Then whoever does not win a round has lost it, and has to write.
  const page = await enter(context, '/', { goal: 3, bots: 1 });
  await press(page, 'Play');
  await expect(page.locator('.seat .name')).toHaveCount(2);
  await press(page, 'Blow the whistle');
  await until(page, (s) => s.phase === 'fight');
  await fast(page, 8);
  let mine = 0;
  await expect
    .poll(
      async () => {
        if (await write(page, true)) mine++;
        return (await see(page)).screen;
      },
      { timeout: test.info().timeout - 5000, intervals: [60] },
    )
    .toBe('result');
  expect(mine).toBeGreaterThan(0);
  const xp = await page.evaluate(() => JSON.parse(localStorage['loser-makes-the-rule']).xp);
  expect(xp).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('.badge')).toContainText('of 1 matches won');
});

test('two people at one keyboard have one half each', async ({ context }) => {
  const page = await enter(context, '/', { bots: 0 });
  await press(page, 'Play');
  await page.getByRole('button', { name: 'Add a friend next to you' }).first().click();
  await press(page, 'Right half of the keyboard');
  await expect(page.locator('.seat .name small')).toHaveText([
    'Left half of the keyboard',
    'Right half of the keyboard',
  ]);
  await press(page, 'Blow the whistle');
  await until(page, (s) => s.phase === 'fight');
  const at = () => page.evaluate(() => window.game.state!.players.map((p) => p.x));
  const [a, b] = await at();
  await page.keyboard.down('KeyD');
  await page.keyboard.down('ArrowLeft');
  await expect.poll(async () => (await at())[0]! - a!, { intervals: [50] }).toBeGreaterThan(1);
  await expect.poll(async () => (await at())[1]! - b!, { intervals: [50] }).toBeLessThan(-1);
});

test('the mouse shoves, throws and catches', async ({ context }) => {
  const page = await enter(context, '/', { bots: 1 });
  await press(page, 'Play');
  await press(page, 'Blow the whistle');
  await until(page, (s) => s.phase === 'fight');
  const most = await watch(page);
  // Somebody who is hit in this moment cannot do anything, so one more click is allowed
  const hold = (button: 'left' | 'right', works: () => Promise<number>) =>
    expect(async () => {
      await page.mouse.up({ button });
      await page.mouse.down({ button });
      await expect.poll(works, { timeout: 5000 }).toBeGreaterThan(0);
    }).toPass();
  // The key hints must not catch the click
  const hints = (await page.locator('.hints').boundingBox())!;
  await page.mouse.move(hints.x + hints.width / 2, hints.y + hints.height / 2);
  // Without a ball it is a shove, with one it is the start of a throw
  await hold('left', async () => (await most('shoveWait')) + (await most('charge')));
  // The left button stays down
  await hold('right', () => most('catchWait'));
});

test('thumbs on a phone run, jump and throw', async ({ browser }) => {
  const phone = { width: 844, height: 390 };
  const context = await browser.newContext({ viewport: phone, hasTouch: true, isMobile: true });
  const page = await enter(context, '/', { bots: 1 });
  await page.getByRole('button', { name: 'Play', exact: true }).tap();
  await page.getByRole('button', { name: 'Blow the whistle' }).tap();
  await until(page, (s) => s.phase === 'fight');
  const cdp = await context.newCDPSession(page);
  const me = () => page.evaluate(() => ({ ...window.game.state!.players[0]! }));
  const finger = async (type: string, on: string, dx = 0) => {
    const box = (await page.locator(on).boundingBox())!;
    const touchPoints =
      type === 'touchEnd' ? [] : [{ x: box.x + box.width * (0.5 + dx), y: box.y + box.height / 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints });
  };
  const from = (await me()).x;
  await finger('touchStart', '.stick', 0.45);
  await expect.poll(async () => (await me()).x - from, { intervals: [50] }).toBeGreaterThan(1);
  await finger('touchEnd', '.stick');
  const most = await watch(page);
  await finger('touchStart', '.jump');
  await expect.poll(() => most('vy')).toBeGreaterThan(1);
  await finger('touchEnd', '.jump');
  await context.close();
});

test('a gamepad is enough to start, to play and to stop', async ({ context }) => {
  await context.addInitScript(() => {
    const pad = {
      id: 'Test pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null];
  });
  const page = await enter(context, '/', { bots: 1 });
  const push = async (button: number) => {
    for (const on of [true, false]) {
      await page.evaluate(
        async ([b, o]) => {
          const p = (
            window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } }
          ).pad;
          Object.assign(p.buttons[b as number]!, { pressed: o, value: +(o as boolean) });
          // The game reads a gamepad once per picture
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        },
        [button, on] as const,
      );
    }
  };
  await push(0);
  await until(page, (s) => s.screen === 'lobby');
  await push(0);
  await until(page, (s) => s.screen === 'match');
  await until(page, (s) => s.phase === 'fight');
  await push(9);
  await expect(page.getByText('Break')).toBeVisible();
  const { tick } = await see(page);
  await page.waitForTimeout(300);
  expect((await see(page)).tick).toBe(tick);
  await push(1);
  await expect(page.getByText('Break')).toBeHidden();
});
