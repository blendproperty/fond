import type { OrderRecord, OrderStatus } from './orders';
import {emailIncludesPromotion,renderMessageText,type EmailBanner,type EmailMessageKey} from './message-template-config';
import {publishedMessageTemplates} from './message-templates';
import {formatCollectionTime} from './fulfilment';

export type EmailMessage = { subject: string; text: string; html: string };

export function buildAccountSecurityEmail(code:string,purpose:'login'|'reset'|'enable'|'disable'):EmailMessage{
 const action={login:'Sign in to FOND',reset:'Reset your FOND password',enable:'Enable two-factor sign-in',disable:'Turn off two-factor sign-in'}[purpose];
 const text=`${action}\n\nYour code is ${code}. It expires in 10 minutes. Enter it only in the FOND app. Never share this code. If you did not request this, ignore this message.\n\n${publicUrl()}/account`;
 return {subject:action,text,html:receiptLayout({preview:action,title:action,statusLine:'Your account security code',content:`<p style="text-align:center;font-size:32px;letter-spacing:8px;font-weight:bold">${escapeHtml(code)}</p><p>This code expires in 10 minutes. Enter it only in the FOND app. Never share it. If you did not request this, ignore this message.</p>`,footer:'FOND account security. This is not a marketing message.'})};
}

const BRAND = {
  ink: '#102f2a',
  green: '#173f37',
  accent: '#a23828',
  aqua: '#69c9e8',
  aquaLight: '#dff4fb',
  mist: '#f2f3f1',
  paper: '#ffffff',
  slate: '#5d6f6b',
  line: '#dfe6e3',
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
}[character] ?? character));

const money = (cents: number) => `R ${(cents / 100).toFixed(2).replace('.', ',')}`;
const publicUrl = () => (process.env.FOND_PUBLIC_URL ?? 'https://fond.mid-point.co.za').replace(/\/$/, '');
const brandLogoUrl = () => `${publicUrl()}/brand/midpoint-cafe-powered-by-fond.png`;
const localDate = (value: string) => new Intl.DateTimeFormat('en-ZA', {
  timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value));

function detailRow(label: string, value: string) {
  return `<tr><td style="padding:3px 12px 3px 0;color:${BRAND.slate};font-size:11px;line-height:16px;font-weight:700;vertical-align:top;white-space:nowrap">${escapeHtml(label)}:</td><td style="padding:3px 0;color:${BRAND.ink};font-size:11px;line-height:16px;vertical-align:top">${escapeHtml(value)}</td></tr>`;
}

function divider() {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="height:1px;background:${BRAND.line};font-size:1px;line-height:1px">&nbsp;</td></tr></table>`;
}

const absoluteUrl=(value:string)=>value.startsWith('/')?`${publicUrl()}${value}`:value;

function promotionPanel(banner:EmailBanner) {
  if(!banner.enabled)return '';
  const image=banner.imageUrl?`<tr><td><img src="${escapeHtml(absoluteUrl(banner.imageUrl))}" width="500" alt="${escapeHtml(banner.imageAlt)}" style="display:block;width:100%;max-width:500px;height:auto;border:0"></td></tr>`:'';
  const button=banner.buttonLabel&&banner.buttonUrl?`<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td bgcolor="${BRAND.aqua}" style="border-radius:20px"><a href="${escapeHtml(absoluteUrl(banner.buttonUrl))}" style="display:inline-block;padding:10px 19px;color:${BRAND.ink};text-decoration:none;font-size:11px;line-height:14px;font-weight:800">${escapeHtml(banner.buttonLabel)}</a></td></tr></table>`:'';
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 0;background:${BRAND.green};border-radius:9px;overflow:hidden">${image}<tr><td style="padding:26px 24px;text-align:center">${banner.eyebrow?`<p style="margin:0 0 6px;color:${BRAND.aqua};font-size:10px;line-height:14px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase">${escapeHtml(banner.eyebrow)}</p>`:''}<p style="margin:0 0 7px;color:#ffffff;font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:31px;font-weight:700">${escapeHtml(banner.title)}</p><p style="margin:0 auto ${button?'18px':'0'};max-width:360px;color:#d9e7e3;font-size:12px;line-height:18px">${escapeHtml(banner.body)}</p>${button}</td></tr></table>`;
}

function receiptLayout(input: {
  preview: string;
  title: string;
  statusLine: string;
  content: string;
  footer: string;
  footerTitle?: string;
  variant?: 'standard' | 'ready' | 'operations';
}) {
  const ready=input.variant==='ready';
  const darkHeader=ready||input.variant==='operations';
  const statusBackground=darkHeader?BRAND.green:BRAND.aqua;
  const statusTitle=darkHeader?'#ffffff':BRAND.ink;
  const statusDetail=darkHeader?BRAND.aqua:BRAND.ink;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.mist};color:${BRAND.ink};font-family:Arial,'Helvetica Neue',sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(input.preview)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${BRAND.mist}"><tr><td align="center" style="padding:30px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:${BRAND.paper}">
<tr><td align="center" style="padding:28px 24px 18px"><img src="${escapeHtml(brandLogoUrl())}" width="300" alt="Midpoint Cafe powered by fond" style="display:block;width:100%;max-width:300px;height:auto;border:0"></td></tr>
<tr><td bgcolor="${statusBackground}" style="padding:${ready?'21px':'13px'} 22px;text-align:center">${ready?`<p style="margin:0 0 7px;color:${BRAND.aqua};font-size:10px;line-height:14px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase">ORDER READY</p>`:''}<p style="margin:0;color:${statusTitle};font-size:${ready?'19px':'15px'};line-height:${ready?'25px':'20px'};font-weight:800">${escapeHtml(input.title)}</p><p style="margin:4px 0 0;color:${statusDetail};font-size:10px;line-height:15px;font-weight:${ready?'700':'400'}">${escapeHtml(input.statusLine)}</p></td></tr>
<tr><td style="padding:28px 30px 26px">${input.content}</td></tr>
<tr><td bgcolor="${BRAND.aqua}" style="padding:22px 28px;text-align:center"><p style="margin:0 0 5px;color:${BRAND.ink};font-size:12px;line-height:17px;font-weight:800">${escapeHtml(input.footerTitle ?? 'Need help with your order?')}</p><p style="margin:0;color:${BRAND.ink};font-size:10px;line-height:16px">${escapeHtml(input.footer)}</p><p style="margin:8px 0 0"><a href="${escapeHtml(publicUrl())}" style="color:${BRAND.ink};font-size:10px;line-height:15px;font-weight:800">${escapeHtml(new URL(publicUrl()).hostname)}</a></p></td></tr>
</table></td></tr></table></body></html>`;
}

export function buildWhatsAppFailureEmail(incident: {
  test: boolean;
  reason: string;
  orders: string;
  detectedAt: string;
  primaryError: string;
}, logUrl: string): EmailMessage {
  const title = incident.test ? 'Test only · WhatsApp failure alert' : 'WhatsApp order updates failed';
  const explanation = incident.test
    ? 'FOND created a simulated failure to check that the alert and notification log work. No customer order or message was affected.'
    : 'FOND recorded a failure while sending one or more WhatsApp order updates. An affected customer may have missed an Accepted or Ready message. The order itself stays in FOND and staff can continue processing it.';
  const nextAction = incident.test
    ? 'No action is required. You can open Notifications to see the test entries for email and WhatsApp.'
    : incident.primaryError === 'WHATCHIMP_HTTP_401' || incident.primaryError === 'WHATCHIMP_HTTP_403'
      ? 'Check the order API key and sending permissions in WhatChimp. In Notifications, review each order’s latest outcome before retrying any update.'
      : incident.primaryError === 'INVALID_PHONE'
        ? 'Check the WhatsApp number on each affected order. Review the latest outcome in Notifications before retrying.'
        : 'Open Notifications, check each affected order’s latest outcome, and confirm any uncertain delivery with the provider before retrying.';
  const fields = [
    ['What happened', incident.reason],
    ['Affected orders', incident.test ? 'None' : incident.orders],
    ['Detected', `${localDate(incident.detectedAt)} SAST`],
    ['Channel', 'WhatsApp order notifications'],
  ];
  const summary = fields.map(([label, value], index) => `<tr bgcolor="${index % 2 ? BRAND.paper : BRAND.mist}"><th scope="row" align="left" valign="top" width="34%" style="padding:12px 10px;color:${BRAND.green};font-size:13px;line-height:19px;border-bottom:1px solid ${BRAND.line}">${escapeHtml(label)}</th><td valign="top" style="padding:12px 10px;color:${BRAND.ink};font-size:13px;line-height:19px;border-bottom:1px solid ${BRAND.line}">${escapeHtml(value)}</td></tr>`).join('');
  const content = `<p style="margin:0 0 20px;font-size:14px;line-height:22px">${escapeHtml(explanation)}</p><table width="100%" cellspacing="0" cellpadding="0" border="0" aria-label="Incident details" style="border:1px solid ${BRAND.line};border-collapse:collapse">${summary}</table><h2 style="margin:23px 0 6px;color:${BRAND.green};font-size:15px;line-height:21px">${incident.test ? 'What to expect' : 'What to do next'}</h2><p style="margin:0 0 20px;font-size:14px;line-height:22px">${escapeHtml(nextAction)}</p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="${BRAND.green}" style="border-radius:6px"><a href="${escapeHtml(logUrl)}" style="display:inline-block;padding:12px 18px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none">Open notification log</a></td></tr></table>`;
  return {
    subject: `${incident.test ? 'TEST — ' : ''}FOND alert: WhatsApp order updates failed`,
    text: [title, explanation, fields.map(([label, value]) => `${label}: ${value}`).join('\n'), nextAction, `Notification log: ${logUrl}`].join('\n\n'),
    html: receiptLayout({ preview: incident.reason, title, statusLine: 'FOND operations', content, footerTitle: 'FOND notification monitoring', footer: 'This email was generated automatically for FOND operations.', variant: 'operations' }),
  };
}

function sectionTitle(value: string) {
  return `<p style="margin:0 0 13px;color:${BRAND.ink};font-size:13px;line-height:18px;font-weight:800">${escapeHtml(value)}</p>`;
}

export function buildControlledTestEmail(recipient = 'Your email address'): EmailMessage {
  const templates=publishedMessageTemplates();
  const subject = 'Your FOND email updates are ready';
  const text = `FOND Midpoint Hub\n\nYour FOND email updates are ready.\n\nTransactional email is connected.\nRecipient: ${recipient}\nSender: FOND Midpoint <orders@fond.mid-point.co.za>\nStatus: Connected\n\nOrder confirmations and status updates will use this verified FOND channel.\n\nVisit FOND: ${publicUrl()}\n\nFOND · Midpoint Hub`;
  const details = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${detailRow('Email', recipient)}${detailRow('From', 'FOND Midpoint')}${detailRow('Address', 'orders@fond.mid-point.co.za')}${detailRow('Status', 'Connected and ready')}</table>`;
  const content = `${sectionTitle('Your email details')}${details}<div style="height:22px;line-height:22px">&nbsp;</div>${divider()}<div style="height:22px;line-height:22px">&nbsp;</div>${sectionTitle('FOND Midpoint')}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding:0 18px 0 0;color:${BRAND.ink};font-size:12px;line-height:18px"><strong>Transactional order updates</strong><br><span style="color:${BRAND.slate};font-size:10px;line-height:16px">Order received · ready for collection or delivery</span></td><td align="right" valign="top" style="color:${BRAND.green};font-size:12px;line-height:18px;font-weight:800">ACTIVE</td></tr></table><div style="height:22px;line-height:22px">&nbsp;</div>${divider()}<p style="margin:20px 0 0;color:${BRAND.ink};font-size:11px;line-height:18px">This controlled message confirms that FOND can send clear order receipts and ready notifications from its verified address. No action is required.</p>${promotionPanel(templates.email.banner)}`;
  return { subject, text, html: receiptLayout({ preview: 'FOND transactional email is connected and ready.', title: 'Your FOND email updates are ready', statusLine: 'Transactional email is connected', content, footer: templates.email.footer }) };
}

export function buildVerificationEmail(code: string): EmailMessage {
  const templates=publishedMessageTemplates();
  const subject = 'Your FOND verification code';
  const text = `FOND Midpoint Hub\n\nVerify your email address\n\nYour verification code is ${code}.\n\nIt expires in 10 minutes. If you did not request this code, you can ignore this email.\n\nOpen your account: ${publicUrl()}/account\n\nFOND · Midpoint Hub`;
  const content = `${sectionTitle('Your verification code')}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${BRAND.aquaLight};border:1px solid #b9e4f2"><tr><td align="center" style="padding:24px"><p style="margin:0;color:${BRAND.ink};font-family:'Courier New',monospace;font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px">${escapeHtml(code)}</p><p style="margin:7px 0 0;color:${BRAND.slate};font-size:10px;line-height:15px">Expires in 10 minutes</p></td></tr></table><p style="margin:20px 0 0;color:${BRAND.ink};font-size:11px;line-height:18px">Enter this six-digit code in your FOND account. If you did not request it, you can safely ignore this message. FOND will never ask you to send this code to anyone.</p>${promotionPanel(templates.email.banner)}`;
  return { subject, text, html: receiptLayout({ preview: `Your FOND verification code is ${code}.`, title: 'Verify your FOND email address', statusLine: 'Use the secure code below within 10 minutes', content, footer: 'This security message was requested from your FOND account.' }) };
}

const statusLabel = (status: OrderStatus,fulfilment?:OrderRecord['fulfillment']) => status==='ready'?(fulfilment==='delivery'?'Ready for delivery':fulfilment==='dine_in'?'Ready for table service':'Ready for collection'):status==='out_for_delivery'?'Out for delivery':({ received: 'Received', accepted: 'Accepted', preparing: 'Preparing', completed: 'Completed', cancelled: 'Cancelled' }[status]);

export function buildOrderEmail(order: OrderRecord, event: 'received' | 'accepted' | 'ready' | 'completed'): EmailMessage {
  const templates=publishedMessageTemplates();
  const fulfilment = order.fulfillment === 'delivery' ? 'Delivery' : order.fulfillment==='dine_in'?'Dine in · plated':'Collection';
  const payment = order.paymentMethod === 'yoco_online' ? 'Paid securely online' : (order.fulfillment==='delivery'?'Pay by card on delivery — our team will bring the Yoco card machine':order.fulfillment==='dine_in'?'Pay in person at FOND':'Pay in person on collection');
  const destination = order.fulfillment === 'delivery' ? [order.building, order.company].filter(Boolean).join(' · ') : 'FOND · Midpoint Hub';
  const itemText = order.lines.map(line => `${line.quantity} × ${line.name}${line.note?` (Item note: ${line.note})`:''}${line.modifiers?.length ? ` (${line.modifiers.map(modifier => modifier.name).join(', ')})` : ''} — ${money(line.subtotalCents)}${line.rewardDiscountCents?` (coffee reward: -${money(line.rewardDiscountCents)})`:""}`).join('\n');
  const itemsHtml = order.lines.map(line => `<tr><td style="padding:8px 16px 8px 0;color:${BRAND.ink};font-size:11px;line-height:17px;vertical-align:top"><strong>${line.quantity} × ${escapeHtml(line.name)}</strong>${line.note?`<br><span style="color:${BRAND.slate};font-size:10px">Item note: ${escapeHtml(line.note)}</span>`:''}${line.modifiers?.length ? `<br><span style="color:${BRAND.slate};font-size:10px">${escapeHtml(line.modifiers.map(modifier => modifier.name).join(' · '))}</span>` : ''}</td><td align="right" valign="top" style="padding:8px 0;color:${BRAND.ink};font-size:11px;line-height:17px;font-weight:700;white-space:nowrap">${escapeHtml(money(line.subtotalCents))}${line.rewardDiscountCents?`<br><small>Coffee reward: -${escapeHtml(money(line.rewardDiscountCents))}</small>`:""}</td></tr>`).join('');
  const amountDue = order.paymentMethod === 'yoco_online' ? 0 : order.totalCents;
  const key:EmailMessageKey=event==='ready'?(order.fulfillment==='delivery'?'readyDelivery':order.fulfillment==='dine_in'?'readyDineIn':'readyCollection'):event;
  const collectionTime=formatCollectionTime(order.collectionTime);
  const values={customerName:order.customerName,reference:order.displayReference,prepMinutes:order.estimatedPrepMinutes,collectionTime:collectionTime,destination,total:money(order.totalCents)};
  const configured=templates.email.templates[key],subject=renderMessageText(configured.subject,values),title=renderMessageText(configured.title,values),status=renderMessageText(configured.status,values),intro=renderMessageText(configured.intro,values);
  const text = `FOND Midpoint Hub\n\n${title}\n${status}\n\n${intro}\n\nYOUR ORDER DETAILS\nOrder: ${order.displayReference}\nDate: ${localDate(order.createdAt)}\nName: ${order.customerName}\nEmail: ${order.customerEmail ?? 'Not supplied'}\nMobile: ${order.contactNumber ?? 'Not supplied'}\nStatus: ${statusLabel(event,order.fulfillment)}\nFulfilment: ${fulfilment}\n${fulfilment}: ${collectionTime}\nDestination: ${destination}\nPayment: ${payment}${order.note ? `\nNotes: ${order.note}` : ''}\n\n${itemText}\n\nSubtotal: ${money(order.totalCents)}\nTotal: ${money(order.totalCents)}\nAmount due: ${money(amountDue)}\n\nTrack your order: ${publicUrl()}/account\n\nFOND · Midpoint Hub`;
  const details = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${detailRow('Order', order.displayReference)}${detailRow('Date', localDate(order.createdAt))}${detailRow('Name', order.customerName)}${order.customerEmail ? detailRow('Email', order.customerEmail) : ''}${order.contactNumber ? detailRow('Mobile', order.contactNumber) : ''}${detailRow('Status', statusLabel(event,order.fulfillment))}${detailRow('Fulfilment', fulfilment)}${detailRow(fulfilment, collectionTime)}${detailRow('Destination', destination)}${detailRow('Payment', payment)}${order.note ? detailRow('Notes', order.note) : ''}</table>`;
  const totals = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:10px 0 0"><tr><td style="padding:4px 16px 4px 0;color:${BRAND.slate};font-size:10px;line-height:15px;text-align:right">Subtotal</td><td align="right" style="padding:4px 0;color:${BRAND.ink};font-size:10px;line-height:15px;font-weight:700;white-space:nowrap">${escapeHtml(money(order.totalCents))}</td></tr><tr><td style="padding:4px 16px 4px 0;color:${BRAND.slate};font-size:10px;line-height:15px;text-align:right">Payment</td><td align="right" style="padding:4px 0;color:${BRAND.ink};font-size:10px;line-height:15px;font-weight:700">${escapeHtml(payment)}</td></tr><tr><td style="padding:7px 16px 3px 0;border-top:1px solid ${BRAND.line};color:${BRAND.ink};font-size:11px;line-height:16px;font-weight:800;text-align:right">Total</td><td align="right" style="padding:7px 0 3px;border-top:1px solid ${BRAND.line};color:${BRAND.ink};font-size:12px;line-height:16px;font-weight:800;white-space:nowrap">${escapeHtml(money(order.totalCents))}</td></tr><tr><td style="padding:4px 16px 0 0;color:${BRAND.ink};font-size:11px;line-height:16px;font-weight:800;text-align:right">Amount due</td><td align="right" style="padding:4px 0 0;color:${BRAND.accent};font-size:12px;line-height:16px;font-weight:800;white-space:nowrap">${escapeHtml(money(amountDue))}</td></tr></table>`;
  const content = `${sectionTitle('Your order details')}${details}<div style="height:22px;line-height:22px">&nbsp;</div>${divider()}<div style="height:22px;line-height:22px">&nbsp;</div>${sectionTitle('FOND Midpoint')}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${itemsHtml}</table>${totals}<div style="height:20px;line-height:20px">&nbsp;</div>${divider()}<p style="margin:20px 0 0;color:${BRAND.ink};font-size:11px;line-height:18px">${escapeHtml(intro)} Keep your order number <strong>${escapeHtml(order.displayReference)}</strong> handy if you need help. You can follow the order from your FOND account.</p>${emailIncludesPromotion(key)?promotionPanel(templates.email.banner):''}`;
  const banner=templates.email.banner;
  const promotionText=emailIncludesPromotion(key)&&banner.enabled?`\n\n${banner.eyebrow}\n${banner.title}\n${banner.body}${banner.buttonLabel&&banner.buttonUrl?`\n${banner.buttonLabel}: ${absoluteUrl(banner.buttonUrl)}`:''}`:'';
  return { subject, text:text+promotionText, html: receiptLayout({ preview: `${title}: ${order.displayReference}.`, title, statusLine: status, content, footer: `${templates.email.footer} Quote ${order.displayReference} if you contact the FOND team about this order.`, variant:event==='ready'?'ready':'standard' }) };
}
