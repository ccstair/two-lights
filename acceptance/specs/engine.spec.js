/* The engine is for any game. The smallest one there is, examples/two-dots, uses nothing else. */
const { test, expect } = require('../harness');

test('two phones can play a game that is not Lantern Ship', async ({ crew }) => {
  const host = await crew.phone('Host', '../examples/two-dots/'), guest = await crew.guest('../examples/two-dots/'), dots = d => d.page.evaluate(() => window.__dots.state.dots);
  await host.tap('#host'); await expect(host.$('#word')).toHaveText('Waiting for your partner…');
  await guest.$('#code').fill(await host.$('#code').inputValue()); await guest.tap('#join');
  await expect(guest.$('#menu')).toBeHidden(); await expect(host.$('#menu')).toBeHidden();
  const [mine, theirs] = await dots(host);
  await guest.push(1, 0, () => expect.poll(async () => (await dots(host))[1].x, { message: 'the guest’s thumb moves its dot on the host' }).toBeGreaterThan(theirs.x + 60));
  await host.push(-1, 0, () => expect.poll(async () => (await dots(guest))[0].x, { message: 'and the guest sees the host’s dot move' }).toBeLessThan(mine.x - 60));
});
