/* Two devices on networks that do not let them through to each other. */
const { test, expect } = require('../harness');
const { startRelay } = require('../relay-server');

const apart = async (world, use) => { const relay = await startRelay(); Object.assign(world, { apart: true, relays: relay.list }); try { await use(relay); } finally { relay.stop(); } };

test('two phones that cannot reach each other play through a relay', async ({ world, crew }) => {
  await apart(world, async relay => {
    const { host, guest } = await crew.pair(); await host.calmSea();
    expect(relay.carried).toBeGreaterThan(0);
    await host.tap('.st[data-st="3"]'); await host.until(ls => ls.state.crew[0].station === 3);
    await guest.tap('.st[data-st="0"]'); await host.until(ls => ls.state.crew[1].station === 0);
    const x = await host.sim(ls => ls.state.ship.x);
    await guest.push(1, 0, () => host.until((ls, x) => ls.state.ship.x > x + 40, x));
  });
});

test('a phone that cannot reach the TV steers through a relay', async ({ world, crew }) => {
  await apart(world, async relay => { 
    const { tv, pads } = await crew.tvSail(1); await tv.calmSea(); expect(relay.carried).toBeGreaterThan(0);
    const x = await tv.sim(ls => ls.state.ship.x);
    await pads[0].push(1, 0, () => tv.until((ls, x) => ls.state.ship.x > x + 40, x));
   });
});

test('with no relay to be had, two phones that cannot reach each other are told so', async ({ world, crew }) => {
  world.apart = true; const { guest } = await crew.lobby();
  await expect(guest.$('#join-status')).toContainText('same Wi-Fi', { timeout: 30_000 });
});
