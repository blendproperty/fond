import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

test('a designated manager can pause café orders without closing Shisanyama', async ({page, request, playwright, baseURL}, info) => {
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
  const fixtureSettings = {...baseline,enforceHours:false,orderingEnabled:true};
  expect((await root.post(settingsRoute, {data:fixtureSettings})).ok()).toBe(true);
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
    expect((await outsider.post(intake, {data: {paused: true,reason: ''}})).status()).toBe(403);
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
      data: {paused: true, reason: '', deliveryEnabled: false},
    })).status()).toBe(400);
    expect((await manager.post(intake, {
      data: {paused: true,reason: ''}, headers: {Origin: 'https://foreign.example'},
    })).status()).toBe(403);

    await manager.dispose();

    const reason='The café is temporarily closed for a private function.';
    await page.getByLabel('Message shown to customers').fill(reason);
    await page.getByRole('button', {name: 'Pause café orders'}).click();
    await expect(page.getByText('New café orders are paused.', {exact: false})).toBeVisible();
    expect((await (await root.get(settingsRoute)).json()).settings).toEqual(fixtureSettings);
    const store=(await (await request.get('/api/store')).json());
    expect(store.open).toBe(true);
    expect(store.cafePause).toEqual({paused:true,reason});

    const order = async (ids:string[])=>request.post('/api/orders',{
      headers:{'Idempotency-Key':randomUUID()},
      data:{customerName:'Isolated café pause fixture',contactNumber:'0821234567',
        collectionTime:'ASAP',lines:ids.map(id=>({id,quantity:1,modifierIds:id==='truck-kota-russian'?['truck-kota-chakalaka']:undefined}))},
    });
    for(const ids of [['espresso-single'],['espresso-single','truck-kota-russian']]){
      const blocked=await order(ids);
      expect(blocked.status()).toBe(400);
      expect((await blocked.json()).message).toContain(reason);
    }
    const truck=await order(['truck-kota-russian']);
    expect(truck.status(),await truck.text()).toBe(201);

    const customer=await page.context().newPage();
    await customer.goto('/fond/menu');
    await expect(customer.getByRole('status').filter({hasText:reason})).toContainText('Shisanyama is still taking orders.');
    await expect(customer.getByRole('button',{name:'Add Smashed Avo',exact:true})).toBeDisabled();
    await customer.getByRole('button',{name:'Food Truck menu',exact:true}).click();
    await customer.getByRole('tab',{name:'Kotas',exact:true}).click();
    await expect(customer.getByRole('button',{name:'Add Kota · Russian',exact:true})).toBeEnabled();

    await page.reload();
    await page.locator('.team-areas').getByRole('button', {name: /^FOND/}).click();
    await page.getByRole('button', {name: 'Orders', exact: true}).click();
    await expect(page.getByLabel('Message shown to customers')).toHaveValue(reason);
    await page.getByRole('button', {name: 'Resume café orders'}).click();
    await expect(page.getByRole('button', {name: 'Pause café orders'})).toBeVisible();
    await customer.reload();
    await expect(customer.getByRole('button',{name:'Add Smashed Avo',exact:true})).toBeEnabled();
    await expect(customer.getByText(reason)).toHaveCount(0);
    await customer.close();
    expect((await (await root.get(settingsRoute)).json()).settings).toEqual(fixtureSettings);
  } finally {
    await root.post(intake,{data:{paused:false,reason:''}});
    await root.post(settingsRoute, {data: baseline});
    db.prepare("DELETE FROM app_documents WHERE key='order-intake-manager'").run();
    db.close();
    await root.dispose();
  }
});
