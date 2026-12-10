import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetDbForTests } from '../src/lib/db';
import { DEFAULT_SETTINGS, saveDocument } from '../src/lib/management';
import { getDb } from '../src/lib/db';
import { randomUUID } from 'node:crypto';
import { createOrder, recordPosEntry, updateOrderStatus } from '../src/lib/orders';
import { processNotifications } from '../src/lib/notifications';
import { providerSecret, saveProviderSecret } from '../src/lib/provider-secrets';
import { sendWhatChimpOrder, sendWhatChimpSessionTest, validateWhatChimpConfig, whatChimpConfigured, whatChimpDeliveryStatus } from '../src/lib/whatchimp';
import { sendWhatsAppNotification } from '../src/lib/whatsapp';
import { alertInvalidWhatsAppNumbers, alertWhatsAppFailures } from '../src/lib/whatsapp-failure-alerts';

process.env.FOND_DB_PATH = ':memory:';
const originalFetch = globalThis.fetch;
const config = { enabled: true, phoneNumberId: '123456789012345', acceptedTemplateId: '456012', readyTemplateId: '456014', nameParameter: '', referenceParameter: 'templateVariable-order_reference-2' };
beforeEach(() => {
  resetDbForTests(); process.env.FOND_CREDENTIALS_KEY = 'f'.repeat(64); process.env.FOND_PUBLIC_URL = 'https://fond-test.mid-point.co.za';
  saveDocument('whatchimp-config', validateWhatChimpConfig(config), 'test'); saveProviderSecret('whatchimp-api-token', 'wc_live_' + 'x'.repeat(40), 'test');
});
afterEach(() => { globalThis.fetch = originalFetch; delete process.env.FOND_CREDENTIALS_KEY; delete process.env.FOND_PUBLIC_URL; });
test('WhatChimp supports approved production domains and rejects other hosts or incomplete mappings', async () => {
  assert.equal(whatChimpConfigured(), true);
  assert.throws(() => validateWhatChimpConfig({ ...config, referenceParameter: '' }), /both approved templates/);
  assert.throws(() => validateWhatChimpConfig({ ...config, nameParameter: 'apiToken' }), /exact variable/);
  process.env.FOND_PUBLIC_URL = 'https://midpointhub.com';
  assert.equal(whatChimpConfigured(), true);
  process.env.FOND_PUBLIC_URL = 'https://fond.mid-point.co.za';
  assert.equal(whatChimpConfigured(), true);
  process.env.FOND_PUBLIC_URL = 'https://unapproved.example';
  globalThis.fetch = (async () => { throw new Error('must not send'); }) as typeof fetch;
  assert.equal(whatChimpConfigured(), false);
  assert.deepEqual(await sendWhatChimpOrder({ toE164: '+27821234567', templateName: 'order_ready', customerName: 'Tester', reference: 'TEST' }), { sent: false, reason: 'NOT_CONFIGURED' });
});
test('WhatChimp sends form-encoded template parameters and never places secrets in the URL', async () => {
  globalThis.fetch = (async (url, options) => {
    assert.equal(String(url), 'https://api.whatchimp.com/api/v1/whatsapp/send/template');
    assert.equal(options?.redirect, 'error');
    const body = options?.body as URLSearchParams;
    assert.equal(body.get('apiToken'), providerSecret('whatchimp-api-token'));
    assert.equal(body.get('phone_number'), '27821234567'); assert.equal(body.get('template_id'), '456014');
    assert.equal(body.has(''), false); assert.equal(body.get('templateVariable-Name-1'), 'Tester'); assert.equal(body.get(config.referenceParameter), 'FOND-TEST');
    return Response.json({ status: '1', wa_message_id: 'wamid.test' });
  }) as typeof fetch;
  assert.deepEqual(await sendWhatsAppNotification({ toE164: '+27821234567', templateName: 'order_ready', customerName: 'Tester', reference: 'FOND-TEST' }), { sent: true, providerId: 'wamid.test' });
});
test('Session test does not enable automated notifications and requires explicit provider acceptance', async () => {
  saveDocument('whatchimp-config', { ...config, enabled: false }, 'test');
  globalThis.fetch = (async (url, options) => {
    assert.equal(String(url), 'https://api.whatchimp.com/api/v1/whatsapp/send');
    assert.match((options?.body as URLSearchParams).get('message') ?? '', /connection test/);
    return Response.json({ status: '0', message: 'Rejected secret data must not be returned' });
  }) as typeof fetch;
  assert.deepEqual(await sendWhatChimpSessionTest('+27821234567'), { sent: false, reason: 'WHATCHIMP_REJECTED' });
  assert.deepEqual(await sendWhatChimpOrder({ toE164: '+27821234567', templateName: 'order_ready', customerName: 'Tester', reference: 'TEST' }), { sent: false, reason: 'NOT_CONFIGURED' });
  globalThis.fetch = (async () => Response.json({ status: '1' })) as typeof fetch;
  assert.deepEqual(await sendWhatChimpSessionTest('+27821234567'), { sent: false, reason: 'NETWORK_ERROR' });
});
test('Delivery lookup reads the documented status and filters provider data', async () => {
  globalThis.fetch = (async (_url, options) => {
    assert.equal((options?.body as URLSearchParams).get('wa_message_id'), 'wamid.test');
    return Response.json({ status: '1', message: { message_status: 'delivered', phone_number: 'private', failed_reason: 'private' } });
  }) as typeof fetch;
  assert.deepEqual(await whatChimpDeliveryStatus('wamid.test'), { ok: true, status: 'delivered' });
  await assert.rejects(() => whatChimpDeliveryStatus('bad-id'), /valid WhatsApp message ID/);
});
test('Controlled template testing works without switching the existing order provider', async () => {
  saveDocument('whatchimp-config', { ...config, enabled: false }, 'test');
  globalThis.fetch = (async () => Response.json({ status: '1', wa_message_id: 'wamid.test' })) as typeof fetch;
  const notification = { toE164: '+27821234567', templateName: 'order_ready' as const, customerName: 'Tester', reference: 'TEST' };
  assert.deepEqual(await sendWhatChimpOrder(notification), { sent: false, reason: 'NOT_CONFIGURED' });
  assert.deepEqual(await sendWhatChimpOrder(notification, true), { sent: true, providerId: 'wamid.test' });
});
test('Production order events send accepted and ready templates only for WhatsApp opt-in', async () => {
  process.env.FOND_PUBLIC_URL = 'https://midpointhub.com';
  saveDocument('trading', { ...DEFAULT_SETTINGS, enforceHours:false, whatsappEnabled:true }, 'fixture');
  const base = {customerName:'Customer', lines:[{id:'espresso-single',quantity:1}], collectionTime:'ASAP', source:'customer' as const, contactNumber:'0821234567'};
  const optedIn = createOrder({...base,submissionKey:randomUUID(),whatsappOptIn:true});
  const optedOut = createOrder({...base,submissionKey:randomUUID(),whatsappOptIn:false});
  const sent: string[] = [];
  globalThis.fetch = (async (url, options) => {
    assert.equal(String(url), 'https://api.whatchimp.com/api/v1/whatsapp/send/template');
    const body = options?.body as URLSearchParams;
    assert.equal(body.get(config.referenceParameter), optedIn.displayReference);
    sent.push(body.get('template_id')!);
    return Response.json({status:'1',wa_message_id:`wamid.test${sent.length}`});
  }) as typeof fetch;
  updateOrderStatus(optedIn.id, 'accepted', 'received'); updateOrderStatus(optedOut.id, 'accepted', 'received');
  await processNotifications();
  recordPosEntry(optedIn.id, 'FIXTURE-YOCO', 'fixture');
  updateOrderStatus(optedIn.id, 'ready', 'accepted'); await processNotifications();
  assert.deepEqual(sent, [config.acceptedTemplateId,config.readyTemplateId]);
  assert.equal((getDb().prepare('SELECT count(*) AS n FROM notification_jobs').get() as {n:number}).n, 2);
  assert.equal((getDb().prepare("SELECT count(*) AS n FROM notification_jobs WHERE status='provider-accepted'").get() as {n:number}).n, 2);
  assert.equal(getDb().prepare("SELECT provider_id FROM notification_jobs WHERE template='order_ready'").get()?.provider_id, 'wamid.test2');
});

test('A WhatChimp channel-scope denial is recorded once without an automatic retry', async () => {
  saveDocument('trading', { ...DEFAULT_SETTINGS, enforceHours: false, whatsappEnabled: true }, 'fixture');
  const order = createOrder({
    customerName: 'Customer', lines: [{ id: 'espresso-single', quantity: 1 }], collectionTime: 'ASAP',
    source: 'customer', contactNumber: '0821234567', submissionKey: randomUUID(), whatsappOptIn: true,
  });
  updateOrderStatus(order.id, 'accepted', 'received');
  let attempts = 0;
  globalThis.fetch = (async () => {
    attempts += 1;
    return Response.json({ status: '0', error: { code: 'contact_outside_key', message: 'Provider detail' } });
  }) as typeof fetch;

  await processNotifications();
  getDb().prepare('UPDATE notification_jobs SET next_at=0 WHERE order_id=?').run(order.id);
  await processNotifications();

  assert.equal(attempts, 1);
  const job = getDb().prepare('SELECT status, attempts, last_error FROM notification_jobs WHERE order_id=?').get(order.id);
  assert.equal(job?.status, 'failed');
  assert.equal(job?.attempts, 1);
  assert.equal(job?.last_error, 'WHATCHIMP_CONTACT_OUTSIDE_KEY');
});

test('A provider rejection sends one alert per channel using distinct credentials', async () => {
  process.env.FOND_WHATSAPP_ALERT_EMAIL = 'ops@example.test';
  process.env.FOND_WHATSAPP_ALERT_PHONE = '+27821234567';
  process.env.FOND_WHATSAPP_ALERT_TEMPLATE = 'fond_notification_failure_detail';
  try {
    saveProviderSecret('email-api', 're_' + 'a'.repeat(40), 'test');
    const alertKey = 'wc_live_' + 'a'.repeat(40);
    saveProviderSecret('whatchimp-alert-api-token', alertKey, 'test');
    saveDocument('email-from', 'orders@fond.mid-point.co.za', 'test');
    const now = Date.parse('2026-12-01T12:01:00Z');
    const calls: string[] = [];
    globalThis.fetch = (async (url, options) => {
      calls.push(String(url));
      if (String(url).startsWith('https://api.resend.com/')) {
        const email = JSON.parse(String(options?.body));
        assert.deepEqual(email.to, ['ops@example.test']);
        assert.match(email.text, /WhatChimp rejected the order API key \(HTTP 401\)/);
        assert.match(email.text, /Affected orders: 1 order/);
        assert.match(email.html, /<table[^>]*aria-label="Incident details"/);
        assert.match(email.html, /What to do next/);
        assert.match(email.html, /admin\?section=notifications/);
        return Response.json({ id: 'email-test-id' });
      }
      const body = options?.body as URLSearchParams;
      assert.equal(body.get('apiToken'), alertKey);
      assert.equal(body.get('phone_number'), '27821234567');
      assert.equal(body.get('template_id'), 'fond_notification_failure_detail');
      assert.equal(body.get('templateVariable-failure_reason-1'), 'WhatChimp rejected the order API key (HTTP 401)');
      assert.equal(body.get('templateVariable-order_references-2'), '1 order');
      return Response.json({ status: '1', wa_message_id: 'wamid.alert' });
    }) as typeof fetch;
    await alertWhatsAppFailures(now);
    assert.equal(calls.length, 0);
    getDb().prepare("INSERT INTO notification_jobs (id,order_id,template,status,attempts,last_error,next_at,updated_at) VALUES ('job','order','order_ready','pending',1,'WHATCHIMP_HTTP_401',?,?)")
      .run(now, new Date(now).toISOString());
    await Promise.all([alertWhatsAppFailures(now), alertWhatsAppFailures(now)]);
    await alertWhatsAppFailures(now + 120000);
    assert.deepEqual(calls, ['https://api.resend.com/emails', 'https://api.whatchimp.com/api/v1/whatsapp/send/template']);
    assert.deepEqual(getDb().prepare('SELECT status,provider_id FROM operations_notification_jobs ORDER BY channel').all()
      .map(row => [row.status, row.provider_id]), [['provider-accepted','email-test-id'], ['provider-accepted','wamid.alert']]);
  } finally {
    delete process.env.FOND_WHATSAPP_ALERT_EMAIL;
    delete process.env.FOND_WHATSAPP_ALERT_PHONE;
    delete process.env.FOND_WHATSAPP_ALERT_TEMPLATE;
  }
});

test('Invalid customer numbers flag the duty contact once per active order, even within the same alert window', async () => {
  process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE = '+27821234567';
  try {
    saveDocument('trading', { ...DEFAULT_SETTINGS, enforceHours: false, whatsappEnabled: true }, 'fixture');
    const alertKey = 'wc_live_' + 'a'.repeat(40);
    saveProviderSecret('whatchimp-alert-api-token', alertKey, 'test');
    const db = getDb();
    const makeOrder = () => createOrder({
      customerName: 'Private customer', lines: [{ id: 'espresso-single', quantity: 1 }], collectionTime: 'ASAP',
      source: 'customer', contactNumber: '0821234567', submissionKey: randomUUID(), whatsappOptIn: true,
    });
    const first = makeOrder();
    const second = makeOrder();
    const cancelled = makeOrder();
    const queueInvalidNumber = (order: ReturnType<typeof createOrder>) => {
      updateOrderStatus(order.id, 'accepted', 'received');
      db.prepare("UPDATE orders SET contact_number='invalid' WHERE id=?").run(order.id);
    };
    queueInvalidNumber(first);
    queueInvalidNumber(cancelled);
    updateOrderStatus(cancelled.id, 'cancelled', 'accepted');

    const references: string[] = [];
    globalThis.fetch = (async (_url, options) => {
      const body = options?.body as URLSearchParams;
      assert.equal(body.get('apiToken'), alertKey);
      assert.equal(body.get('phone_number'), '27821234567');
      assert.equal(body.get('template_id'), 'fond_notification_failure_detail');
      assert.match(body.get('templateVariable-failure_reason-1')!, /INVALID_PHONE/);
      assert.doesNotMatch(body.toString(), /Private\+customer/);
      references.push(body.get('templateVariable-order_references-2')!);
      return Response.json({ status: '1', wa_message_id: 'wamid.escalation' });
    }) as typeof fetch;

    await processNotifications();
    queueInvalidNumber(second);
    await processNotifications();
    await Promise.all([alertInvalidWhatsAppNumbers(), alertInvalidWhatsAppNumbers()]);

    assert.deepEqual(references, ['1 order, ' + first.displayReference, '1 order, ' + second.displayReference]);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM operations_notification_jobs WHERE status='provider-accepted' AND attempts=1").get()?.n, 2);
  } finally {
    delete process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE;
  }
});

test('Production verification uses the duty route and labels a single send without creating an order', async () => {
  process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE = '+27821234567';
  try {
    saveProviderSecret('whatchimp-alert-api-token', 'wc_live_' + 'a'.repeat(40), 'test');
    let attempts = 0;
    globalThis.fetch = (async (_url, options) => {
      attempts += 1;
      const body = options?.body as URLSearchParams;
      assert.equal(body.get('phone_number'), '27821234567');
      assert.equal(body.get('template_id'), 'fond_notification_failure_detail');
      assert.match(body.get('templateVariable-failure_reason-1')!, /^TEST ONLY/);
      assert.equal(body.get('templateVariable-order_references-2'), 'None. This was a controlled test');
      return Response.json({ status: '1', wa_message_id: 'wamid.test' });
    }) as typeof fetch;
    const revision = 'a'.repeat(40);
    await alertInvalidWhatsAppNumbers(Date.now(), revision);
    await alertInvalidWhatsAppNumbers(Date.now(), revision);
    assert.equal(attempts, 1);
    assert.equal(getDb().prepare('SELECT COUNT(*) n FROM orders').get()?.n, 0);
    assert.equal(getDb().prepare("SELECT status FROM operations_notification_jobs WHERE id=?").get('invalid-phone-test:' + revision)?.status, 'provider-accepted');
  } finally {
    delete process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE;
  }
});
