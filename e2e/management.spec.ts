import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

test('admin sections save customer, publish CMS, record receipts and create named staff',async({page,request},testInfo)=>{
 test.setTimeout(90000);
 const tag=randomUUID().slice(0,8);
 await page.goto('/admin');await page.getByLabel('Admin access code').fill(process.env.FOND_ADMIN_CODE!);await page.getByRole('button',{name:'Unlock',exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Admin sections'})).toBeVisible();await expect(page.getByText('soon',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('img',{name:'Midpoint Hub',exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'Customers',exact:true}).click();await page.getByRole('button',{name:'Add customer',exact:true}).click();
 await page.getByLabel('Name',{exact:true}).fill('Customer '+tag);await page.getByLabel('Email',{exact:true}).fill(tag+'@example.test');
 await page.getByRole('button',{name:'Save customer',exact:true}).click();await expect(page.getByRole('button',{name:new RegExp('Customer '+tag)})).toBeVisible();
 await page.getByRole('button',{name:'Marketing & CMS',exact:true}).click();await page.getByLabel('Announcement',{exact:true}).fill('Fresh food '+tag);
 await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page.getByRole('status')).toContainText('Saved');
 await page.getByRole('button',{name:'Publish to website',exact:true}).click();await expect(page.getByRole('status')).toContainText('Saved');
 const store=await (await request.get('/api/store')).json();expect(store.content.announcement).toMatch(/^Fresh food/);
 // Create an actual isolated order, then reconcile it through the admin UI.
 const res=await request.post('/api/orders',{headers:{'Idempotency-Key':randomUUID()},data:{customerName:'Finance '+tag,contactNumber:'0821234567',collectionTime:'ASAP',lines:[{id:'espresso-single',quantity:1}]}});expect(res.status()).toBe(201);
 await page.getByRole('button',{name:'Finance',exact:true}).click();await expect(page.getByRole('heading',{name:'Record payment or refund'})).toBeVisible();
 const option=page.getByRole('combobox',{name:'Order',exact:true}).locator('option').filter({hasText:'Finance '+tag});
 await expect(option).toHaveCount(1);await page.getByRole('combobox',{name:'Order',exact:true}).selectOption((await option.getAttribute('value'))!);
 await page.getByLabel('Amount (R)',{exact:true}).fill(String((await res.json()).totalCents/100));await page.getByLabel('Unique receipt / reference').fill('receipt-'+tag);
 await page.getByRole('button',{name:'Record transaction'}).click();await expect(page.getByText('receipt-'+tag,{exact:false}).last()).toBeVisible();
 await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByLabel('Member name',{exact:true}).fill('Staff '+tag);await page.getByLabel('Username',{exact:true}).fill('staff'+tag);await page.getByLabel('Password (12+ characters)',{exact:true}).fill('local-test-password');
 await expect(page.getByLabel('Restaurant Sat',{exact:true})).toBeChecked();await expect(page.getByLabel('Food Truck Sat',{exact:true})).not.toBeChecked();await expect(page.getByLabel('Restaurant Sun',{exact:true})).not.toBeChecked();await expect(page.getByLabel('Food Truck Sun',{exact:true})).not.toBeChecked();
 await page.getByLabel('Restaurant closes on Saturday',{exact:true}).fill('11:00');await page.getByLabel('Food Truck opens',{exact:true}).fill('08:00');
 await page.getByLabel('New order (minutes)',{exact:true}).fill('7');await page.getByRole('button',{name:'Save settings'}).click();await expect(page.getByRole('status')).toContainText('Saved');
 const savedSettings=(await (await request.get('/api/store')).json()).settings;expect(savedSettings.newOrderMinutes).toBe(7);expect(savedSettings.saturdayClosingTime).toBe('11:00');expect(savedSettings.foodTruckOpeningTime).toBe('08:00');
 await expect(page.getByRole('heading',{name:'Change history & rollback'})).toBeVisible();
 const tradingChange=page.locator('.change-record').filter({hasText:'Trading & fulfilment settings'}).first();
 await expect(tradingChange).toContainText('Shared admin');await expect(tradingChange).toContainText('New order target');
 page.once('dialog',dialog=>dialog.accept());await tradingChange.getByRole('button',{name:'Roll back',exact:true}).click();await expect(page.getByRole('status')).toContainText('Saved');
 expect((await (await request.get('/api/store')).json()).settings.newOrderMinutes).not.toBe(7);
 await page.getByRole('button',{name:'Save team member'}).click();await expect(page.getByRole('button',{name:new RegExp('Staff '+tag)})).toBeVisible();
 const login=await request.post('/api/staff/login',{data:{username:'staff'+tag,password:'local-test-password'}});expect(login.status()).toBe(200);
 const headers={Cookie:login.headers()['set-cookie'].split(';')[0]};expect((await request.get('/api/staff/orders',{headers})).status()).toBe(200);expect((await request.get('/api/admin/manage/finance',{headers})).status()).toBe(401);
 await page.screenshot({path:testInfo.outputPath('settings.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('new management APIs and webhook reject anonymous or forged requests',async({request})=>{
 for(const section of ['settings','customers','finance','marketing','history'])expect((await request.get('/api/admin/manage/'+section)).status()).toBe(401);
 expect((await request.post('/api/admin/manage/team',{data:{name:'Bad'}})).status()).toBe(401);
 expect((await request.post('/api/admin/manage/rollback-change',{data:{id:'not-authorized'}})).status()).toBe(401);
 expect((await request.post('/api/payments/webhook',{data:{type:'payment.succeeded'}})).status()).toBe(401);
 expect((await request.post('/api/admin/yoco/test-checkout')).status()).toBe(403);
});

test('messaging studio shows the two-message journey and promotion previews for received and ready emails',async({page})=>{
 await page.goto('/admin');await page.getByLabel('Admin access code').fill(process.env.FOND_ADMIN_CODE!);await page.getByRole('button',{name:'Unlock',exact:true}).click();
 await page.getByRole('button',{name:'Marketing & CMS',exact:true}).click();
 await expect(page.getByText(/sends an order receipt first, then one ready email/i)).toBeVisible();
 const stages=page.getByLabel('Order stage');
 await expect(stages.locator('option')).toHaveCount(4);
 await expect(stages.locator('option')).toHaveText(['Order received','Ready · collection','Ready · delivery','Ready for table service']);
 await stages.selectOption('readyDelivery');
 await expect(page.locator('.email-mini-status.is-ready')).toContainText('ORDER READY');
 await expect(page.locator('.email-mini-status.is-ready')).toContainText('ready for delivery');
 await expect(page.locator('.email-mini-banner')).toContainText(/Order again from FOND|See the menu/);
 await stages.selectOption('readyDineIn');
 await expect(page.locator('.email-mini-status.is-ready')).toContainText('table service');
 await expect(page.locator('.email-mini-body')).toContainText('Dine in');
 await stages.selectOption('received');
 await expect(page.locator('.email-mini-status.is-ready')).toHaveCount(0);
 await expect(page.locator('.email-mini-banner')).toBeVisible();
 await page.getByLabel('Include this banner in received and ready emails').uncheck();
 await expect(page.locator('.email-mini-banner')).toHaveCount(0);
 await stages.selectOption('readyCollection');
 await expect(page.locator('.email-mini-banner')).toHaveCount(0);
 await page.getByLabel('Include this banner in received and ready emails').check();
 await expect(page.locator('.email-mini-banner')).toBeVisible();
});

test('notification log opens directly, validates access and applies filters', async ({ page, request }) => {
  expect((await request.get('/api/admin/manage/notifications')).status()).toBe(401);
  await page.goto('/admin?section=notifications');
  await page.getByLabel('Admin access code').fill(process.env.FOND_ADMIN_CODE!);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Notification log' })).toBeVisible();
  await page.getByLabel('Order or recipient').fill('NOT-A-REAL-ORDER');
  await page.getByLabel('Channel', { exact: true }).selectOption('whatsapp');
  const filtered = page.waitForResponse(response => response.url().includes('q=NOT-A-REAL-ORDER&channel=whatsapp'));
  await page.getByRole('button', { name: 'Apply filters' }).click();
  expect((await filtered).ok()).toBeTruthy();
  await expect(page.getByText('No recorded notifications match these filters.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh log' })).toBeEnabled();
});
