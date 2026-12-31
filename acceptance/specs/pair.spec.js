const { test, expect } = require('../harness');

test('two phones meet by code and the guest flies the host’s ship', async ({ crew }) => {
  const { host, guest } = await crew.pair(); await host.calmSea();
  await expect(guest.$('#hud-level')).toHaveText(await host.$('#hud-level').textContent());
  await expect(guest.$('.st[data-st="1"]')).toHaveClass(/mine/); await expect(guest.$('.st[data-st="0"]')).toHaveClass(/partner/);
  // a station somebody holds cannot be taken; once they leave it, it can
  await guest.tap('.st[data-st="0"]'); await guest.page.waitForTimeout(400); expect(await host.sim(ls => ls.state.crew.map(c => c.st))).toEqual([0, 1]);
  await host.tap('.st[data-st="3"]'); await expect(guest.$('.st[data-st="3"]')).toHaveClass(/partner/);
  await guest.tap('.st[data-st="0"]'); await expect(guest.$('.st[data-st="0"]')).toHaveClass(/mine/);
  const x0 = await host.sim(ls => ls.state.ship.x);
  await guest.push(1, 0, () => host.until((ls, x) => ls.state.ship.x > x + 40, x0));
});

test('a code nobody is hosting says so', async ({ crew }) => {
  const p = await crew.phone('Guest'); await p.tap('#btn-join'); await p.$('#join-code').fill('ZZZZ'); await p.tap('#btn-join-go');
  await expect(p.$('#join-status')).toContainText('No game with that code yet');
});

test('either phone can pause for both', async ({ crew }) => {
  const { host, guest } = await crew.pair();
  await guest.tap('#btn-menu'); await expect(host.$('#wait-title')).toHaveText('Your partner paused the game');
  await guest.tap('#btn-resume'); await expect(host.$('#s-wait')).toBeHidden();
  await host.tap('#btn-menu'); await expect(guest.$('#wait-title')).toHaveText('Your partner paused the game');
  await host.tap('#btn-resume'); await expect(guest.$('#s-wait')).toBeHidden();
});

test('a conversation holds the sea until the guest taps it on', async ({ crew }) => {
  const { host, guest } = await crew.pair(); await host.calmSea();
  await host.sim(ls => ls.scene(['w2a', 'w2b']));
  await expect(guest.$('#dlg')).toHaveClass(/show/); const t = await host.sim(ls => ls.state.time);
  await expect(guest.$('#dlg')).toHaveClass(/done/); await guest.tap('#dlg');
  await host.until(ls => ls.state.scene[0] === 'w2b'); expect(await host.sim(ls => ls.state.time)).toBe(t);
  await expect(guest.$('#dlg')).toHaveClass(/done/); await guest.tap('#btn-talk-skip');
  await host.until((ls, was) => !ls.state.scene.length && ls.state.time > was, t); await expect(guest.$('#dlg')).not.toHaveClass(/show/);
});

test('a guest who drops can come back with the same code, and has the save', async ({ crew }) => {
  const { host, guest, code } = await crew.pair();
  await guest.until(ls => ls.save && ls.save.idx === 0);
  await guest.page.reload(); await expect(host.$('#s-wait')).toBeVisible(); await expect(host.$('#wait-code')).toHaveText(code);
  await expect(guest.$('#slots .slot').first()).toContainText('Sea 1');
  await guest.tap('#btn-join'); await guest.$('#join-code').fill(code); await guest.tap('#btn-join-go');
  await guest.readHowto(); await expect(host.$('#s-wait')).toBeHidden();
  const t = await host.sim(ls => ls.state.time); await host.until((ls, was) => ls.state.time > was + .3, t);
});

// the veil behind a conversation steps aside for an open screen
test('a guest can put the how-to away while a conversation is going', async ({ crew }) => {
  const { host, guest } = await crew.lobby(); await expect(guest.$('#s-howto')).toBeVisible();
  await host.readHowto(); await host.skipScene(); await host.calmSea(); await host.sim(ls => ls.scene(['w2a', 'w2b']));
  await expect(guest.$('#stage')).toHaveClass(/talking/);
  await guest.$('#btn-howto-skip').tap({ timeout: 3000 });
});

test('a new sea opens on the guest with the ship in the middle, not on the way there', async ({ crew }) => {
  const { host, guest } = await crew.pair(); await host.calmSea();
  await host.sim(ls => { const s = ls.state; Object.assign(s.ship, { x: 700, y: 700 }); }); await guest.page.waitForTimeout(600);
  await guest.page.evaluate(() => {   // how far the ship is from the middle of the picture, from the moment the new sea is announced
    const was = document.querySelector('#intro .t').textContent, b = document.querySelector('#c').getBoundingClientRect(); window.__off = [];
    (function look() { if (document.querySelector('#intro .t').textContent !== was) { const s = window.__ls.shipScreen; window.__off.push(Math.hypot(s.x - b.width / 2, s.y - b.height / 2)); } requestAnimationFrame(look); })();
  });
  await host.sim(ls => { ls.level(1); }); await guest.page.waitForFunction(() => window.__off.length > 30);
  expect(Math.max(...await guest.page.evaluate(() => window.__off.slice(2)))).toBeLessThan(150);
});
