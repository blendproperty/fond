import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

test('a designated manager can pause café orders without closing Shisanyama', async ({page, request, playwright, baseURL}, info) => {
  const intake = '/api/admin/manage/order-intake';
  const settingsRoute = '/api/admin/manage/settings';
  const password = 'isolated-order-intake-password';
  const granted = 'intake-granted-' + info.project.name + '-' + Date.now();
  const second = 'intake-second-' + info.project.name + '-' + Date.now();
  const cafeBody=(paused:boolean,reason='')=>({outlet:'cafe',paused,reason});
  const truckBody=(paused:boolean,reason='')=>({outlet:'shisanyama',paused,reason});
  const other = 'intake-other-' + info.project.name + '-' + Date.now();

  const login = await request.post('/api/admin/login', {data: {code: 'isolated-hub-admin'}});
  expect(login.ok()).toBe(true);
  const root = await playwright.request.newContext({
    baseURL, extraHTTPHeaders: {Cookie: login.headers()['set-cookie'].split(';')[0]},
  });
  for (const username of [granted, second, other]) {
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
  const secondAccount = db.prepare('SELECT id FROM team_members WHERE username=?').get(second) as {id:string};
  db.prepare("INSERT INTO app_documents VALUES ('order-intake-additional-managers',?,?)").run(
    JSON.stringify(['team:'+secondAccount.id]),new Date().toISOString(),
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
    expect((await outsider.post(intake, {data: cafeBody(true)})).status()).toBe(403);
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
      data: {...cafeBody(true), deliveryEnabled:false},
    })).status()).toBe(400);
    expect((await manager.post(intake, {
      data: cafeBody(true), headers: {Origin: 'https://foreign.example'},
    })).status()).toBe(403);

    await manager.dispose();

    const reason='The café is temporarily closed for a private function.';
    const cafe=page.getByRole('region',{name:'Café order controls'});
    const reasonInput=cafe.getByLabel('Message shown to customers');
    const pauseButton=cafe.getByRole('button',{name:'Pause café orders'});
    const panel=page.getByRole('region',{name:'Pause online orders'});
    expect(await panel.evaluate(el=>parseFloat(getComputedStyle(el).marginBottom))).toBeGreaterThanOrEqual(20);
    const inputBox=await reasonInput.boundingBox(),buttonBox=await pauseButton.boundingBox();
    expect(buttonBox!.y-(inputBox!.y+inputBox!.height)).toBeGreaterThanOrEqual(12);
    await reasonInput.fill(reason);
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
    await expect(cafe.getByLabel('Message shown to customers')).toHaveValue(reason);
    await page.getByRole('button', {name: 'Resume café orders'}).click();
    await expect(page.getByRole('button', {name: 'Pause café orders'})).toBeVisible();
    await customer.reload();
    await expect(customer.getByRole('button',{name:'Add Smashed Avo',exact:true})).toBeEnabled();
    await expect(customer.getByText(reason)).toHaveCount(0);
    const ray=await managerClient(second);
    const truckReason='The Shisanyama kitchen is paused for maintenance.';
    expect((await ray.post(intake,{data:truckBody(true,truckReason)})).ok()).toBe(true);
    await customer.reload();
    await expect(customer.getByRole('status').filter({hasText:truckReason})).toContainText('The café is still taking orders.');
    await expect(customer.getByRole('button',{name:'Add Smashed Avo',exact:true})).toBeEnabled();
    const cafeOrder=await order(['espresso-single']);
    expect(cafeOrder.status(),await cafeOrder.text()).toBe(201);
    const blockedTruck=await order(['truck-kota-russian']);
    expect(blockedTruck.status()).toBe(400);
    expect((await blockedTruck.json()).message).toContain(truckReason);
    expect((await ray.post(intake,{data:cafeBody(true,reason)})).ok()).toBe(true);
    expect((await order(['espresso-single'])).status()).toBe(400);
    expect((await order(['truck-kota-russian'])).status()).toBe(400);
    await page.reload();
    await page.locator('.team-areas').getByRole('button', {name: /^FOND/}).click();
    await page.getByRole('button', {name: 'Orders', exact: true}).click();
    await page.getByRole('button',{name:'Resume Shisanyama orders'}).click();
    await expect(page.getByRole('button',{name:'Pause Shisanyama orders'})).toBeVisible();
    const afterResume=(await (await request.get('/api/store')).json());
    expect(afterResume.shisanyamaPause).toEqual({paused:false,reason:''});
    expect(afterResume.cafePause).toEqual({paused:true,reason});
    await ray.dispose();
    await customer.close();
    expect((await (await root.get(settingsRoute)).json()).settings).toEqual(fixtureSettings);
  } finally {
    await root.post(intake,{data:cafeBody(false)});
    await root.post(intake,{data:truckBody(false)});
    await root.post(settingsRoute, {data: baseline});
    db.prepare("DELETE FROM app_documents WHERE key IN ('order-intake-manager','order-intake-additional-managers')").run();
    db.close();
    await root.dispose();
  }
});
