import { getDb } from './db';
import { emailConfigured, sendEmailMessage } from './email';
import { providerSecret } from './provider-secrets';
import { whatChimpConfig } from './whatchimp';

const WINDOW_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;

export async function alertWhatsAppFailures(now = Date.now()) {
  const email = process.env.FOND_WHATSAPP_ALERT_EMAIL;
  const phone = process.env.FOND_WHATSAPP_ALERT_PHONE;
  const template = process.env.FOND_WHATSAPP_ALERT_TEMPLATE;
  if (!email && !(phone && template)) return;

  const db = getDb();
  const failure = db.prepare(`
    SELECT 1
    FROM notification_jobs
    WHERE last_error IS NOT NULL AND updated_at >= ?
    LIMIT 1
  `).get(new Date(now - 5 * 60 * 1000).toISOString());
  if (!failure) return;

  const group = Math.floor(now / WINDOW_MS);
  const stamp = new Date(now).toISOString();
  const adminUrl = 'https://midpointhub.com/admin';
  const alertText = 'FOND could not confirm one or more WhatsApp order updates. Open Marketing → Order notification log in FOND Admin to review the failure before retrying.';
  const claim = db.prepare(`
    INSERT INTO app_documents (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
    WHERE app_documents.updated_at < ? AND app_documents.value <> ?
      AND (app_documents.value <> excluded.value OR ?)
  `);
  const claimChannel = (channel: string, retry: boolean) =>
    claim.run(`whatsapp-failure-alert-${channel}`, String(-group), stamp,
      new Date(now - RETRY_MS).toISOString(), String(group), Number(retry)).changes > 0;

  // Resend deduplicates concurrent or retried requests for this group.
  if (email && emailConfigured() && claimChannel('email', true)) {
    try {
      const providerId = await sendEmailMessage(email, {
        subject: 'FOND alert: WhatsApp order updates failed',
        text: `${alertText}\n${adminUrl}`,
        html: `<p>${alertText}</p><p><a href="${adminUrl}">Open FOND Admin</a></p>`,
      }, `fond-whatsapp-failure-${group}`);
      if (!providerId) throw new Error('No provider message ID');
      db.prepare('UPDATE app_documents SET value=? WHERE key=? AND updated_at=?')
        .run(String(group), 'whatsapp-failure-alert-email', stamp);
    } catch {
      console.error('FOND WhatsApp failure alert email was not confirmed.');
    }
  }

  if (phone && template) {
    try {
      const token = providerSecret('whatchimp-alert-api-token');
      if (!token || !claimChannel('whatsapp', false)) return;
      const response = await fetch('https://api.whatchimp.com/api/v1/whatsapp/send/template', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          apiToken: token, phone_number_id: whatChimpConfig().phoneNumberId,
          phone_number: phone.replace(/^\+/, ''), template_id: template,
        }),
      });
      const result = await response.json();
      if (!response.ok || String(result.status) !== '1' || !result.wa_message_id) throw new Error('Alert rejected');
      db.prepare('UPDATE app_documents SET value=? WHERE key=? AND updated_at=?')
        .run(String(group), 'whatsapp-failure-alert-whatsapp', stamp);
    } catch {
      console.error('FOND WhatsApp failure alert via WhatsApp was not confirmed.');
    }
  }
}
