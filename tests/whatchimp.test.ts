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
import { alertWhatsAppFailures } from '../src/lib/whatsapp-failure-alerts';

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
});

test('A provider rejection sends one alert per channel using distinct credentials', async () => {
  process.env.FOND_WHATSAPP_ALERT_EMAIL = 'ops@example.test';
  process.env.FOND_WHATSAPP_ALERT_PHONE = '+27821234567';
  process.env.FOND_WHATSAPP_ALERT_API_KEY = 'separate-alert-key';
  process.env.FOND_WHATSAPP_ALERT_TEMPLATE = 'fond_notification_failure';
  try {
    saveProviderSecret('email-api', 're_' + 'a'.repeat(40), 'test');
    saveDocument('email-from', 'orders@fond.mid-point.co.za', 'test');
    const now = Date.parse('2026-12-01T12:01:00Z');
    const calls: string[] = [];
    globalThis.fetch = (async (url, options) => {
      calls.push(String(url));
      if (String(url).startsWith('https://api.resend.com/')) {
        assert.deepEqual(JSON.parse(String(options?.body)).to, ['ops@example.test']);
        return Response.json({ id: 'email-test-id' });
      }
      const body = options?.body as URLSearchParams;
      assert.equal(body.get('apiToken'), 'separate-alert-key');
      assert.equal(body.get('phone_number'), '27821234567');
      assert.equal(body.get('template_id'), 'fond_notification_failure');
      return Response.json({ status: '1', wa_message_id: 'wamid.alert' });
    }) as typeof fetch;
    await alertWhatsAppFailures(now);
    assert.equal(calls.length, 0);
    getDb().prepare("INSERT INTO notification_jobs VALUES ('job','order','order_ready','pending',1,'WHATCHIMP_HTTP_401',?,?)")
      .run(now, new Date(now).toISOString());
    await Promise.all([alertWhatsAppFailures(now), alertWhatsAppFailures(now)]);
    await alertWhatsAppFailures(now + 120000);
    assert.deepEqual(calls, ['https://api.resend.com/emails', 'https://api.whatchimp.com/api/v1/whatsapp/send/template']);
  } finally {
    delete process.env.FOND_WHATSAPP_ALERT_EMAIL;
    delete process.env.FOND_WHATSAPP_ALERT_PHONE;
    delete process.env.FOND_WHATSAPP_ALERT_API_KEY;
    delete process.env.FOND_WHATSAPP_ALERT_TEMPLATE;
  }
});
