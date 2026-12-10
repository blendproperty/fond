import { getDb } from './db';
import { emailConfigured, sendEmailMessage } from './email';
import { buildWhatsAppFailureEmail } from './email-template';
import { providerSecret } from './provider-secrets';
import { whatChimpConfig, WHATCHIMP_CONTACT_OUTSIDE_KEY, WHATCHIMP_CONTACT_OUTSIDE_KEY_MESSAGE } from './whatchimp';

const WINDOW_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const RECENT_FAILURE_MS = 5 * 60 * 1000;
const DETAILED_TEMPLATE = 'fond_notification_failure_detail';

function describeFailure(error: string) {
  const reasons: Record<string, string> = {
    CONTROLLED_ALERT_TEST: 'TEST ONLY — simulated WhatsApp failure',
    WHATCHIMP_HTTP_401: 'WhatChimp rejected the order API key (HTTP 401)',
    WHATCHIMP_HTTP_403: 'WhatChimp denied permission to send order updates (HTTP 403)',
    [WHATCHIMP_CONTACT_OUTSIDE_KEY]: WHATCHIMP_CONTACT_OUTSIDE_KEY_MESSAGE,
    WHATCHIMP_REJECTED: 'WhatChimp rejected the order message (WHATCHIMP_REJECTED)',
    NOT_CONFIGURED: 'The WhatsApp order sender is missing required settings (NOT_CONFIGURED)',
    INVALID_PHONE: 'The order has an invalid WhatsApp number (INVALID_PHONE)',
    NETWORK_ERROR: 'The WhatsApp provider did not confirm the send (NETWORK_ERROR)',
  };
  return reasons[error] ?? (/^[A-Z0-9_]{1,80}$/.test(error)
    ? `WhatsApp order notification failed (${error})`
    : 'The previous WhatsApp send was interrupted or could not be confirmed');
}

export async function alertWhatsAppFailures(now = Date.now()) {
  const email = process.env.FOND_WHATSAPP_ALERT_EMAIL;
  const phone = process.env.FOND_WHATSAPP_ALERT_PHONE;
  const template = process.env.FOND_WHATSAPP_ALERT_TEMPLATE;
  if (!email && !(phone && template)) return;

  const db = getDb();
  const failures = db.prepare(`
    SELECT j.order_id orderId, j.last_error error, o.display_reference reference
    FROM notification_jobs j LEFT JOIN orders o ON o.id=j.order_id
    WHERE j.last_error IS NOT NULL AND j.updated_at >= ?
    ORDER BY j.updated_at DESC,j.id DESC
  `).all(new Date(now - RECENT_FAILURE_MS).toISOString()) as { orderId: string; error: string; reference: string | null }[];
  if (!failures.length) return;

  const group = Math.floor(now / WINDOW_MS);
  const stamp = new Date(now).toISOString();
  const adminUrl = 'https://midpointhub.com/admin?section=notifications';
  const actual = failures.filter(row => row.error !== 'CONTROLLED_ALERT_TEST');
  const test = !actual.length;
  const bucket = test ? `test:${group}` : String(group);
  const marker = (channel: string) => `whatsapp-failure-alert-${channel}${test ? '-test' : ''}`;
  const count = new Set(actual.map(row => row.orderId)).size;
  const refs = [...new Set(actual.flatMap(row => row.reference && /^[A-Z0-9-]{1,40}$/.test(row.reference) ? [row.reference] : []))];
  const reasons = [...new Set((test ? failures : actual).map(row => describeFailure(row.error)))];
  const previous = db.prepare('SELECT details FROM operations_notification_jobs WHERE id IN (?,?) ORDER BY id LIMIT 1')
    .get(`email:${bucket}`, `whatsapp:${bucket}`) as { details: string } | undefined;
  const incident: { test: boolean; reason: string; orders: string; detectedAt?: string; primaryError?: string } = previous ? JSON.parse(previous.details) : {
    test,
    detectedAt: stamp,
    primaryError: (test ? failures : actual)[0].error,
    reason: reasons.length === 1 ? reasons[0] : `${reasons[0]}; ${reasons.length - 1} other issue type(s) in the log`,
    orders: test ? 'None. This was a controlled test' : `${count} order${count === 1 ? '' : 's'}${refs.length ? `, including ${refs.slice(0, 3).join(', ')}` : ''}`,
  };
  const alertText = `${incident.reason}. Affected orders: ${incident.orders}. Open FOND Admin → FOND → Notifications to review the recorded outcome before retrying.`;
  const claim = db.prepare(`
    INSERT INTO app_documents (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
    WHERE app_documents.updated_at < ? AND app_documents.value <> ?
      AND (app_documents.value <> excluded.value OR ?)
  `);
  const claimChannel = (channel: string, retry: boolean) =>
    claim.run(marker(channel), String(-group), stamp,
      new Date(now - RETRY_MS).toISOString(), String(group), Number(retry)).changes > 0;
  const startLog = (channel: string, recipient: string) => db.prepare(`
    INSERT INTO operations_notification_jobs (id,channel,event,recipient,status,attempts,provider_id,error,updated_at,details)
    VALUES (?,?,'whatsapp_failure',?,'sending',1,NULL,NULL,?,?)
    ON CONFLICT(id) DO UPDATE SET status='sending', attempts=attempts+1, error=NULL, updated_at=excluded.updated_at
  `).run(`${channel}:${bucket}`, channel, recipient, stamp, JSON.stringify(incident));
  const finishLog = (channel: string, status: string, providerId: string | null, error: string | null = null) =>
    db.prepare('UPDATE operations_notification_jobs SET status=?,provider_id=?,error=?,updated_at=? WHERE id=?')
      .run(status, providerId, error, new Date().toISOString(), `${channel}:${bucket}`);

  // Resend deduplicates concurrent or retried requests for this group.
  if (email && emailConfigured() && claimChannel('email', true)) {
    startLog('email', email);
    try {
      // An in-flight incident keeps its original payload for Resend idempotency.
      const emailMessage = incident.detectedAt ? buildWhatsAppFailureEmail({
        ...incident, detectedAt: incident.detectedAt, primaryError: incident.primaryError ?? '',
      }, adminUrl) : {
        subject: `${incident.test ? 'TEST — ' : ''}FOND alert: WhatsApp order updates failed`,
        text: `${alertText}\n${adminUrl}`,
        html: `<p>${alertText}</p><p><a href="${adminUrl}">Open FOND Admin</a></p>`,
      };
      const providerId = await sendEmailMessage(email, emailMessage, `fond-whatsapp-failure-${bucket}`);
      if (!providerId) throw new Error('No provider message ID');
      finishLog('email', 'provider-accepted', providerId);
      db.prepare('UPDATE app_documents SET value=? WHERE key=? AND updated_at=?')
        .run(String(group), marker('email'), stamp);
    } catch (error) {
      const rejected = error instanceof Error && /^Email provider rejected this message \(\d{3}\)\.$/.test(error.message);
      finishLog('email', rejected ? 'failed' : 'unknown', null, rejected ? error.message : 'Email provider response unconfirmed');
      console.error('FOND WhatsApp failure alert email was not confirmed.');
    }
  }

  if (phone && template) {
    let claimed = false;
    try {
      const token = providerSecret('whatchimp-alert-api-token');
      if (!token || !claimChannel('whatsapp', false)) return;
      claimed = true;
      startLog('whatsapp', phone);
      const result = await sendWhatChimpAlert(token, phone, template, incident);
      finishLog('whatsapp', result.error ? 'failed' : 'provider-accepted', result.providerId, result.error);
      if (result.error) return;
      db.prepare('UPDATE app_documents SET value=? WHERE key=? AND updated_at=?')
        .run(String(group), marker('whatsapp'), stamp);
    } catch {
      if (claimed) finishLog('whatsapp', 'unknown', null, 'WhatChimp provider response unconfirmed');
      console.error('FOND WhatsApp failure alert via WhatsApp was not confirmed.');
    }
  }
}

async function sendWhatChimpAlert(token: string, phone: string, template: string, incident: { reason: string; orders: string }) {
  const response = await fetch('https://api.whatchimp.com/api/v1/whatsapp/send/template', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      apiToken: token, phone_number_id: whatChimpConfig().phoneNumberId,
      phone_number: phone.replace(/^\+/, ''), template_id: template,
      ...(template === DETAILED_TEMPLATE ? {
        'templateVariable-failure_reason-1': incident.reason,
        'templateVariable-order_references-2': incident.orders,
      } : {}),
    }),
  });
  if (!response.ok) return { error: `WHATCHIMP_HTTP_${response.status}`, providerId: null };
  const result = await response.json();
  if (String(result.status) !== '1') return { error: 'WHATCHIMP_REJECTED', providerId: null };
  if (typeof result.wa_message_id !== 'string' || !result.wa_message_id) throw new Error('No provider message ID');
  return { error: null, providerId: result.wa_message_id as string };
}

export async function alertInvalidWhatsAppNumbers(now = Date.now(), controlledTestId?: string) {
  const phone = process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE?.trim();
  if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone)) return;
  const token = providerSecret('whatchimp-alert-api-token');
  if (!token) return;

  const db = getDb();
  const stamp = new Date(now).toISOString();
  const orders = controlledTestId ? [{ id: controlledTestId, reference: 'TEST' }] : db.prepare(`
    SELECT DISTINCT o.id, o.display_reference reference
    FROM notification_jobs j JOIN orders o ON o.id=j.order_id
    WHERE j.status='failed' AND j.last_error='INVALID_PHONE' AND j.updated_at >= ?
      AND o.status NOT IN ('completed','cancelled')
  `).all(new Date(now - RECENT_FAILURE_MS).toISOString()) as { id: string; reference: string }[];
  const claim = db.prepare(`
    INSERT INTO operations_notification_jobs (id,channel,event,recipient,status,attempts,updated_at,details)
    VALUES (?,'whatsapp','whatsapp_failure',?,'sending',1,?,?) ON CONFLICT(id) DO NOTHING
  `);
  const finish = db.prepare(`
    UPDATE operations_notification_jobs SET status=?, provider_id=?, error=?, updated_at=? WHERE id=?
  `);
  db.prepare(`
    UPDATE operations_notification_jobs SET status='unknown', error='Interrupted send; check WhatChimp before retrying', updated_at=?
    WHERE id LIKE 'invalid-phone:%' AND status='sending' AND updated_at < ?
  `).run(stamp, new Date(now - 120000).toISOString());

  await Promise.all(orders.map(async order => {
    if (!/^[A-Z0-9-]{1,40}$/.test(order.reference)) return;
    const id = controlledTestId ? `invalid-phone-test:${order.id}` : `invalid-phone:${order.id}`;
    const incident = controlledTestId
      ? { reason: 'TEST ONLY — simulated invalid WhatsApp number', orders: 'None. This was a controlled test' }
      : { reason: describeFailure('INVALID_PHONE'), orders: `1 order, ${order.reference}` };
    if (!claim.run(id, phone, stamp, JSON.stringify(incident)).changes) return;

    try {
      const result = await sendWhatChimpAlert(token, phone, DETAILED_TEMPLATE, incident);
      finish.run(result.error ? 'failed' : 'provider-accepted', result.providerId, result.error, new Date().toISOString(), id);
    } catch {
      finish.run('unknown', null, 'WhatChimp provider response unconfirmed', new Date().toISOString(), id);
    }
  }));
}
