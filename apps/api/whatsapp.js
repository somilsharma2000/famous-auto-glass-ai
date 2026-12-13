'use strict';
/** One-click WhatsApp forward (founder ruling 2026-12-13).
 * No WhatsApp Business API / no money now: wa.me share links open WhatsApp
 * with the message ready — technician taps Send. Real auto-sending is
 * client-paid later. Never claim "sent" from a link; only "link ready".
 * Customer quotation template: NO VIN, NO insurance price promise.
 * Team summary: simplest form, includes VIN + confirmed details so the
 * worker can make the quotation without opening anything technical.
 */
const BUSINESS = { name: 'Famous Auto Glass', phone: '647-513-0423' };
const digits = (p) => String(p || '').replace(/[^0-9]/g, '');
function normalizePhone(phone) {
  let d = digits(phone);
  if (d.length === 10) d = '1' + d; // Canada/US local number needs country code
  return d;
}
function waLink(phone, text) {
  const d = normalizePhone(phone);
  return `https://wa.me/${d ? d : ''}?text=${encodeURIComponent(text)}`;
}
function teamSummaryText(lead) {
  const car = [lead.vehicle_year, lead.vehicle_make, lead.vehicle_model]
    .filter(Boolean).join(' ') || 'Car not told';
  const f = lead.vehicle_features || {};
  const yn = (v) => (v === true ? 'Yes' : v === false ? 'No' : 'Not told');
  const lines = [
    `*${BUSINESS.name} — New customer*`,
    lead.summary_two_lines || '',
    `Name: ${lead.customer_name || 'Not told'}`,
    `Phone: ${lead.customer_phone || 'Not told'}`,
    `Car: ${car}`,
    `Glass: ${[lead.service_needed, lead.glass_position].filter(Boolean).join(' — ') || 'Not told'}`,
    `Damage: ${lead.damage_type || 'Not told'}`,
    `VIN: ${lead.vehicle_vin ? '…' + String(lead.vehicle_vin).slice(-4) + ' (full VIN on technician screen)' : 'Not given'}${lead.vehicle_vin ? ` (${lead.vehicle_vin_status === 'verified' ? 'customer confirmed' : 'PLEASE CHECK'})` : ''}`,
    `Camera/ADAS: ${yn(f.camera_adas)} · Rain sensor: ${yn(f.rain_sensor)} · Heated: ${yn(f.heated_glass)} · HUD: ${yn(f.hud)}`,
    `City: ${lead.city || 'Not told'}${lead.nearest_intersection ? `, near ${lead.nearest_intersection}` : ''}`,
    `Job place: ${lead.mobile_service === true ? 'Come to customer' : lead.mobile_service === false ? 'Customer will come to shop' : 'Not told'}`,
    `Paying: ${lead.paying === 'insurance' ? 'Insurance' : lead.paying === 'customer_himself' ? 'Customer paying' : 'Not asked yet'}`,
    lead.urgency_class === 'critical_safety' ? 'URGENT: safety — call now' : lead.urgency_class === 'accident_related' ? 'URGENT: accident related' : lead.urgency_class === 'high_priority' ? 'Needed today' : '',
    'AI did not tell any price. Please make the quotation.',
  ];
  return lines.filter(Boolean).join('\n');
}
function quoteTemplateText(lead, priceCad) {
  const first = (lead.customer_name || 'there').split(' ')[0];
  const car = [lead.vehicle_year, lead.vehicle_make, lead.vehicle_model]
    .filter(Boolean).join(' ') || 'your car';
  const glass = [lead.service_needed, lead.glass_position].filter(Boolean)
    .join(' — ').toLowerCase() || 'glass work';
  if (lead.paying === 'insurance') {
    return `Hello ${first}, this is ${BUSINESS.name}. We can help with the ${glass} on your ${car} and help with your insurance claim paperwork. Please reply here or call us at ${BUSINESS.phone}, and we will confirm the next step. Thank you.`;
  }
  const price = priceCad ? `$${Number(priceCad).toFixed(2)}` : '$___';
  const place = lead.mobile_service === true
    ? ` at your place${lead.city ? ` in ${lead.city}` : ''}`
    : lead.mobile_service === false ? ' at our shop' : '';
  return `Hello ${first}, this is ${BUSINESS.name}. For your ${car} — ${glass} — the price is ${price}${place}. Please reply to this message to book a time, or call us at ${BUSINESS.phone}. Thank you.`;
}
module.exports = { BUSINESS, waLink, normalizePhone, teamSummaryText, quoteTemplateText };
