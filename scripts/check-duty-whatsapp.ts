import { setTimeout } from 'node:timers/promises';
import { getDb } from '../src/lib/db';
import { alertInvalidWhatsAppNumbers } from '../src/lib/whatsapp-failure-alerts';
import { whatChimpDeliveryStatus } from '../src/lib/whatchimp';

async function verifyDutyAlert() {
  const revision = process.argv[2];
  if (!/^[0-9a-f]{40}$/.test(revision ?? '')) throw new Error('Pass the verified deployment revision.');
  if (process.env.FOND_WHATSAPP_INVALID_PHONE_ALERT_PHONE !== '+27662205519') {
    throw new Error('This delivery check requires the authorised FOND contact ending 5519.');
  }

  await alertInvalidWhatsAppNumbers(Date.now(), revision);
  const result = getDb().prepare('SELECT status, provider_id, error FROM operations_notification_jobs WHERE id=?')
    .get('invalid-phone-test:' + revision);
  if (result?.status !== 'provider-accepted' || typeof result.provider_id !== 'string') {
    const reason = typeof result?.error === 'string' ? ` (${result.error})` : '';
    throw new Error(`WhatChimp did not confirm acceptance of the duty test${reason}.`);
  }
  console.log('WhatChimp accepted the labelled duty test for the contact ending 5519.');

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const delivery = await whatChimpDeliveryStatus(result.provider_id);
    if (delivery.ok && ['delivered', 'read'].includes(delivery.status!)) {
      console.log(`WhatChimp verified ${delivery.status} for the duty test to the contact ending 5519.`);
      return;
    }
    if (delivery.ok && delivery.status === 'failed') throw new Error('WhatChimp reported failed delivery.');
    if (attempt < 11) await setTimeout(5000);
  }
  console.log(`WhatChimp message ID for follow-up: ${result.provider_id}`);
  throw new Error('Delivery to the FOND duty contact was not confirmed in the verification window.');
}

verifyDutyAlert().catch(error => {
  console.error(error instanceof Error ? error.message : 'FOND duty test verification failed.');
  process.exitCode = 1;
});
