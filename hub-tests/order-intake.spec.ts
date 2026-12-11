import {test, expect} from '@playwright/test';
import {DatabaseSync} from 'node:sqlite';

test('a designated manager can pause and resume new orders only', async ({page, request, playwright, baseURL}, info) => {
  const intake = '/api/admin/manage/order-intake';
  const settingsRoute = '/api/admin/manage/settings';
  const password = 'isolated-order-intake-password';
  const granted = 'intake-granted-' + info.project.name + '-' + Date.now();
  const other = 'intake-other-' + info.project.name + '-' + Date.now();

  const login = await request.post('/api/admin/login', {data: {code: 'isolated-hub-admin'}});
  expect(login.ok()).toBe(true);
  const root = await playwright.request.newContext({
    baseURL, extraHTTPHeaders: {Cookie: login.headers()['set-cookie'].split(';')[0]},
  });
  for (const username of [granted, other]) {
    const response = await root.post('/api/admin/manage/team', {
      data: {name: username, username, role: 'manager', active: true, password},
    });
    expect(response.ok(), await response.text()).toBe(true);
  }

  const baseline = (await (await root.get(settingsRoute)).json()).settings;
  const db = new DatabaseSync(process.env.FOND_HUB_TEST_DB!);
  const account = db.prepare('SELECT id FROM team_members WHERE username=?').get(granted) as {id: string};
  db.prepare("INSERT INTO app_documents VALUES ('order-intake-manager',?,?)").run(
    JSON.stringify('team:' + account.id), new Date().toISOString(),
  );
  async function managerClient(username: string) {
    const login = await request.post('/api/team/session', {data: {username, password}});
    expect(login.ok()).toBe(true);
    const Cookie = login.headersArray().filter(h => h.name.toLowerCase() === 'set-cookie')
      .map(h => h.value.split(';')[0]).filter(value => !value.endsWith('=')).join('; ');
    return playwright.request.newContext({baseURL, extraHTTPHeaders: {Cookie}});
  }

  try {
    const outsider = await managerClient(other);
    expect((await outsider.get(intake)).status()).toBe(403);
    expect((await outsider.post(intake, {data: {orderingEnabled: false}})).status()).toBe(403);
    await outsider.dispose();

    await page.goto('/admin');
    await page.getByLabel('Team username').fill(granted);
    await page.getByLabel('Password', {exact: true}).fill(password);
    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.locator('.team-areas').getByRole('button', {name: /^FOND/}).click();
    await page.getByRole('button', {name: 'Orders', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Settings', exact: true})).toHaveCount(0);
    const manager = await managerClient(granted);
    expect((await manager.post(settingsRoute, {data: baseline})).status()).toBe(403);
    expect((await manager.post(intake, {
      data: {orderingEnabled: false, deliveryEnabled: false},
    })).status()).toBe(400);
    expect((await manager.post(intake, {
      data: {orderingEnabled: false}, headers: {Origin: 'https://foreign.example'},
    })).status()).toBe(403);

    await manager.dispose();

    if (!baseline.orderingEnabled) {
      await page.getByRole('button', {name: 'Resume new orders'}).click();
    }
    await page.getByRole('button', {name: 'Pause new orders'}).click();
    await expect(page.getByText('New online orders are paused.', {exact: false})).toBeVisible();
    const paused = (await (await root.get(settingsRoute)).json()).settings;
    expect(paused).toEqual({...baseline, orderingEnabled: false});
    expect((await (await request.get('/api/store')).json()).open).toBe(false);

    await page.reload();
    await page.locator('.team-areas').getByRole('button', {name: /^FOND/}).click();
    await page.getByRole('button', {name: 'Orders', exact: true}).click();
    await page.getByRole('button', {name: 'Resume new orders'}).click();
    await expect(page.getByRole('button', {name: 'Pause new orders'})).toBeVisible();
    const resumed = (await (await root.get(settingsRoute)).json()).settings;
    expect(resumed).toEqual({...baseline, orderingEnabled: true});
  } finally {
    await root.post(settingsRoute, {data: baseline});
    db.prepare("DELETE FROM app_documents WHERE key='order-intake-manager'").run();
    db.close();
    await root.dispose();
  }
});
