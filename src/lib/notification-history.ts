import { getDb } from './db';

export const notificationChannels = ['whatsapp', 'email', 'sms'] as const;
export const notificationOutcomes = ['queued', 'provider-accepted', 'delivered', 'failed', 'unconfirmed', 'skipped'] as const;
export const notificationAudiences = ['customer', 'operations'] as const;

export type NotificationHistoryRow = {
  id: string;
  channel: typeof notificationChannels[number];
  audience: typeof notificationAudiences[number];
  event: string;
  customer: string | null;
  reference: string | null;
  destination: string | null;
  status: string;
  outcome: typeof notificationOutcomes[number];
  attempts: number | null;
  providerId: string | null;
  error: string | null;
  detail: string | null;
  updatedAt: string;
};

function localDay(value: string) {
  const day = new Date(`${value}T00:00:00.000+02:00`);
  const localDate = Number.isFinite(day.getTime()) ? new Date(day.getTime() + 7200000).toISOString().slice(0, 10) : '';
  if (localDate !== value) throw new Error('Select a valid date.');
  return day;
}

function maskDestination(value: string | null, channel: NotificationHistoryRow['channel']) {
  if (!value) return null;
  if (channel === 'email') {
    const [name, domain] = value.split('@');
    return name && domain ? `${name[0]}•••@${domain}` : 'Email address recorded';
  }
  return `Ending ${value.replace(/\D/g, '').slice(-4)}`;
}

export function notificationHistory(params: URLSearchParams) {
  const search = params.get('q')?.trim() ?? '';
  const channel = params.get('channel') ?? '';
  const audience = params.get('audience') ?? '';
  const outcome = params.get('outcome') ?? '';
  const from = params.get('from') || null;
  const to = params.get('to') || null;
  const cursor = params.get('after');
  if (search.length > 120 || channel && !notificationChannels.some(value => value === channel)
    || audience && !notificationAudiences.some(value => value === audience)
    || outcome && !notificationOutcomes.some(value => value === outcome)
    || from && to && from > to) throw new Error('Check the notification filters.');
  const start = from ? localDay(from).toISOString() : null;
  const end = to ? new Date(localDay(to).getTime() + 86400000).toISOString() : null;
  const [before, beforeId, extra] = cursor?.split('|') ?? [];
  if (cursor && (!before || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(before)
    || !beforeId || beforeId.length > 150 || extra !== undefined)) throw new Error('Invalid notification page. Refresh the log.');

  const rows = getDb().prepare(`
    WITH entries AS (
      SELECT 'wa:'||j.id id,'whatsapp' channel,'customer' audience,j.template event,
        o.customer_name customer,o.display_reference reference,o.contact_number destination,
        j.status,j.attempts,j.provider_id providerId,j.last_error error,j.updated_at updatedAt,NULL detail
      FROM notification_jobs j LEFT JOIN orders o ON o.id=j.order_id
      UNION ALL
      SELECT 'sms:'||j.id,'sms','customer',j.template,o.customer_name,o.display_reference,o.contact_number,
        j.status,j.attempts,j.provider_id,j.last_error,j.updated_at,NULL
      FROM sms_jobs j LEFT JOIN orders o ON o.id=j.order_id
      UNION ALL
      SELECT 'email:'||j.id,'email','customer',j.event,o.customer_name,o.display_reference,j.recipient,
        j.status,NULL,j.provider_id,j.error,j.updated_at,NULL
      FROM email_jobs j LEFT JOIN orders o ON o.id=j.order_id
      UNION ALL
      SELECT 'ops:'||j.id,j.channel,'operations',j.event,NULL,NULL,j.recipient,
        j.status,j.attempts,j.provider_id,j.error,j.updated_at,
        json_extract(j.details,'$.reason')||' · '||json_extract(j.details,'$.orders')
      FROM operations_notification_jobs j
    ), classified AS (
      SELECT entries.*, CASE
        WHEN status IN ('delivered','read') THEN 'delivered'
        WHEN status IN ('sent','provider-accepted') THEN 'provider-accepted'
        WHEN status IN ('failed','undelivered','not-configured','canceled','cancelled') OR status='pending' AND error IS NOT NULL THEN 'failed'
        WHEN status='unknown' THEN 'unconfirmed'
        WHEN status='superseded' THEN 'skipped'
        ELSE 'queued'
      END outcome
      FROM entries
    )
    SELECT * FROM classified
    WHERE (?='' OR channel=?) AND (?='' OR audience=?) AND (?='' OR outcome=?)
      AND (? IS NULL OR updatedAt>=?) AND (? IS NULL OR updatedAt<?)
      AND (? IS NULL OR (updatedAt,id)<(?,?))
      AND (?='' OR instr(lower(coalesce(reference,'')||' '||coalesce(customer,'')||' '||coalesce(destination,'')||' '||coalesce(detail,'')),lower(?))>0)
    ORDER BY updatedAt DESC,id DESC LIMIT 51
  `).all(channel, channel, audience, audience, outcome, outcome,
    start, start, end, end, before ?? null, before ?? null, beforeId ?? null, search, search) as NotificationHistoryRow[];
  const page = rows.slice(0, 50);
  const last = page.at(-1);
  return {
    rows: page.map(row => ({ ...row, destination: maskDestination(row.destination, row.channel) })),
    next: rows.length > 50 && last ? `${last.updatedAt}|${last.id}` : null,
  };
}
