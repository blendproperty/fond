'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { NotificationHistoryRow } from '@/lib/notification-history';

type Page = { rows: NotificationHistoryRow[]; next: string | null };
const emptyFilters = { q: '', channel: '', audience: '', outcome: '', from: '', to: '' };
const channels = { whatsapp: 'WhatsApp', email: 'Email', sms: 'SMS' };
const outcomes: Record<NotificationHistoryRow['outcome'], string> = {
  queued: 'Queued or sending',
  'provider-accepted': 'Accepted by provider',
  delivered: 'Delivered or read',
  failed: 'Failed attempt',
  unconfirmed: 'Unconfirmed',
  skipped: 'Superseded',
};
const events: Record<string, string> = {
  received: 'Order received', ready: 'Order ready', order_accepted: 'Order accepted',
  order_ready: 'Order ready', whatsapp_failure: 'WhatsApp failure alert',
};
const date = new Intl.DateTimeFormat('en-ZA', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg',
});

export function NotificationHistoryPanel() {
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [data, setData] = useState<Page | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  async function load(query: typeof emptyFilters, cursor?: string, signal?: AbortSignal) {
    setBusy(true);
    setError('');
    const params = new URLSearchParams(query);
    if (cursor) params.set('after', cursor);
    try {
      const response = await fetch(`/api/admin/manage/notifications?${params}`, { cache: 'no-store', signal });
      const page = await response.json();
      if (!response.ok) throw new Error(page.message || 'Could not load notifications.');
      setApplied(query);
      setData(current => cursor && current
        ? { rows: [...current.rows, ...page.rows.filter((row: NotificationHistoryRow) => !current.rows.some(item => item.id === row.id))], next: page.next }
        : page);
    } catch (failure) {
      if (!signal?.aborted) {
        if (!cursor) setData(null);
        setError(failure instanceof Error ? failure.message : 'Could not load notifications.');
      }
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(emptyFilters, undefined, controller.signal);
    return () => controller.abort();
  }, []);

  function apply(event: FormEvent) {
    event.preventDefault();
    void load(filters);
  }

  return <div className="manage-page">
    <section className="manage-card" aria-labelledby="notification-log-heading">
      <h2 id="notification-log-heading">Notification log</h2>
      <p>Search customer order messages and operations alerts. Provider acceptance means the message was handed off. Delivery appears when FOND has a delivery receipt.</p>
      <form onSubmit={apply}>
        <div className="manage-form-grid">
          <label className="field">Order or recipient<input value={filters.q} maxLength={120} placeholder="Order reference, name, email or phone" onChange={e => setFilters({ ...filters, q: e.target.value })}/></label>
          <label className="field">Channel<select aria-label="Channel" value={filters.channel} onChange={e => setFilters({ ...filters, channel: e.target.value })}>
            <option value="">All channels</option>{Object.entries(channels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label className="field">Audience<select aria-label="Audience" value={filters.audience} onChange={e => setFilters({ ...filters, audience: e.target.value })}>
            <option value="">All audiences</option><option value="customer">Customers</option><option value="operations">Operations</option>
          </select></label>
          <label className="field">Status<select aria-label="Status" value={filters.outcome} onChange={e => setFilters({ ...filters, outcome: e.target.value })}>
            <option value="">All statuses</option>{Object.entries(outcomes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label className="field">From date<input type="date" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })}/></label>
          <label className="field">To date<input type="date" value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })}/></label>
        </div>
        <div className="manage-actions">
          <button className="primary" disabled={busy}>Apply filters</button>
          <button className="outline" type="button" disabled={busy} onClick={() => { setFilters(emptyFilters); void load(emptyFilters); }}>Clear filters</button>
          <button className="quiet" type="button" disabled={busy} onClick={() => void load(applied)}>Refresh log</button>
        </div>
      </form>
      {busy && <p role="status">Loading notifications…</p>}
      {error && <p role="alert" className="manage-error">{error}</p>}
      {data && !data.rows.length && !busy && <p>No recorded notifications match these filters.</p>}
      {!!data?.rows.length && <div className="manage-table" tabIndex={0} aria-label="Recorded notifications">
        <table>
          <thead><tr><th scope="col">Updated · SAST</th><th scope="col">Recipient</th><th scope="col">Channel and message</th><th scope="col">Recorded outcome</th><th scope="col">Provider details</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}>
            <td><time dateTime={row.updatedAt}>{date.format(new Date(row.updatedAt))}</time></td>
            <td>{row.customer || (row.audience === 'operations' ? 'Operations' : 'Customer')}<small>{[row.reference, row.destination].filter(Boolean).join(' · ') || '—'}</small></td>
            <td>{channels[row.channel]}<small>{events[row.event] ?? row.event.replaceAll('_', ' ')}</small>{row.detail && <small style={{whiteSpace:'normal',minWidth:190}}>{row.detail}</small>}</td>
            <td>{outcomes[row.outcome]}<small>{[row.status.replaceAll('-', ' '), row.attempts == null ? '' : `${row.attempts} attempt${row.attempts === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</small></td>
            <td>{row.error === 'WHATCHIMP_CONTACT_OUTSIDE_KEY' ? 'Contact is outside the WhatChimp sending key’s allowed channels.' : row.error || '—'}{row.providerId && <details><summary>Provider reference</summary><small>{row.providerId}</small></details>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {data?.next && <div className="manage-actions"><button className="outline" disabled={busy} onClick={() => void load(applied, data.next!)}>Load older notifications</button></div>}
    </section>
  </div>;
}
