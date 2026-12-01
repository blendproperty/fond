import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDb, resetDbForTests } from '../src/lib/db';
import { notificationHistory } from '../src/lib/notification-history';

test('History includes older records, masks destinations and uses Johannesburg dates', () => {
  process.env.FOND_DB_PATH = ':memory:';
  resetDbForTests();
  const db = getDb();
  const alert = db.prepare(`
    INSERT INTO operations_notification_jobs (id,channel,event,recipient,status,attempts,provider_id,error,updated_at,details)
    VALUES (?,'email','whatsapp_failure','private@example.test','provider-accepted',1,'receipt',NULL,?,?)
  `);
  const details = JSON.stringify({ reason: 'Order key rejected (HTTP 401)', orders: 'FOND-ABCD-1234' });
  alert.run('yesterday', '2026-11-30T21:59:59.000Z', details);
  for(let count=0;count<51;count++) alert.run(`event-${count}`, '2026-11-30T22:00:00.000Z', details);
  db.prepare("INSERT INTO notification_jobs (id,order_id,template,status,attempts,last_error,next_at,updated_at) VALUES ('historical','order','order_ready','failed',5,'WHATCHIMP_HTTP_401',0,'2026-12-01T12:00:00.000Z')").run();
  const filter = new URLSearchParams({ q: 'fond-abcd', from: '2026-12-01', to: '2026-12-01', audience: 'operations' });
  const page = notificationHistory(filter);
  assert.equal(page.rows.length, 50);
  assert.equal(page.rows[0].destination, 'p•••@example.test');
  assert.match(page.rows[0].detail ?? '', /HTTP 401/);
  filter.set('after', page.next!);
  const older = notificationHistory(filter);
  assert.equal(older.rows.length, 1);
  assert.ok(!page.rows.some(row => row.id === older.rows[0].id));
  const original = notificationHistory(new URLSearchParams({ channel: 'whatsapp', outcome: 'failed' }));
  assert.equal(original.rows[0].error, 'WHATCHIMP_HTTP_401');
  assert.equal(original.rows[0].providerId, null);
  assert.throws(() => notificationHistory(new URLSearchParams({ from: '2026-02-30' })), /valid date/);
  resetDbForTests();
});
