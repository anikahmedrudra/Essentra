/** Shared by the store preview, dispatch printout and transactional emails. */
const STORE = 'https://www.myessentra.live';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const money = value => '৳' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const small = 'font-size:12px;color:#56685f;line-height:1.55';
const label = 'font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#806132';
const table = 'width:100%;border-spacing:0;border-collapse:collapse;font-size:inherit;color:inherit';
const cell = 'padding:12px 6px;border-bottom:1px solid #dde4df;vertical-align:middle';
export function invoiceMarkup(order, options = {}) {
  const base = options.email ? STORE : '';
  const customer = order.customer || {};
  const number = order.invoiceNo || 'INV-' + order.id;
  const locality = customer.district || [customer.area,customer.zone,customer.city].filter(Boolean).join(', ');
  const hasTracking=/^ESS-\d{10,16}$/.test(order.id);
  const tracking=hasTracking ? '/?track='+encodeURIComponent(order.id) : '/account/orders';
  const qr=hasTracking ? '/api/order-qr?order='+encodeURIComponent(order.id) : '/images/invoice-orders-qr.png';
  const address = [customer.address,locality].filter(Boolean).join(', ');
  const method = ({cod:'Cash on delivery',bkash:'bKash',nagad:'Nagad',rocket:'Rocket'})[order.payment?.method] || order.payment?.method;
  const cancelled = order.status === 'cancelled';
  const due = cancelled ? 0 : Math.max(0, order.total - (order.paid || 0));
  const verifying = order.payment?.method && order.payment.method !== 'cod' && order.status === 'pending';
  const status = cancelled ? 'Cancelled' : !due ? 'Paid' : order.paid > 0 ? 'Partly paid' : verifying ? 'Verifying payment' : 'Unpaid';
  const color = cancelled || due ? '#963724' : '#146746';
  const rows = order.items.map(item => {
    const info = [item.brand, item.atomizer ? 'Atomizer' : item.intact ? 'Full bottle' : 'Decant', item.ml ? item.ml+' ml' : ''].filter(Boolean).join(' · ');
    const photo = String(item.photo || '');
    const src = /^\/?(?:images\/|api\/perfume-image\?)/.test(photo) ? base+'/'+photo.replace(/^\//,'') : /^https:\/\//.test(photo) ? photo : '';
    return `<tr><td style="${cell};overflow-wrap:anywhere">
      ${src ? `<img src="${esc(src)}" alt="" width="38" height="46" align="left" style="object-fit:contain;margin-right:10px">` : ''}
      <strong>${esc(item.name)}</strong><div style="${small}">${esc(info)}</div></td>
      <td align="center" style="${cell};white-space:nowrap">${esc(item.qty)}</td>
      <td align="right" style="${cell};white-space:nowrap">${money(item.price)}</td>
      <td align="right" style="${cell};white-space:nowrap"><strong>${money(item.qty * item.price)}</strong></td></tr>`;
  }).join('');
  const line = (title, value, style='') => `<tr><td style="padding:5px 0;${style}">${esc(title)}</td><td align="right" style="padding:5px 0;${style}">${value}</td></tr>`;
  const discount = order.tierDiscount || order.coupon;
  const offer = order.tierDiscount ? `Offer (${discount.pct}% off)` : `Coupon ${discount?.code || ''}`;
  return `<div class="invoice-paper" style="color:#17392f;background:white;font:14px/1.5 Arial,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere">
    <table role="presentation" style="${table};border-bottom:2px solid #1e4438"><tr>
      <td style="width:47%;vertical-align:top;padding-bottom:16px">
        <img width="132" class="invoice-logo" src="${base}/images/essentra-crown-240.png" alt="Essentra Fragrances" style="display:block;max-width:95%;height:auto">
        <div style="${small};margin-top:6px">www.myessentra.live${[options.phone, options.address].filter(Boolean).map(v=>'<br>'+esc(v)).join('')}</div>
      </td>
      <td align="right" style="vertical-align:top;padding-bottom:16px">
        <div class="invoice-title" style="font-size:26px;font-weight:700;letter-spacing:2px">INVOICE</div>
        <strong>${esc(number)}</strong><div style="${small}">${esc(order.date)}</div>
      </td>
    </tr></table>
    <table role="presentation" style="${table}"><tr>
      <td style="vertical-align:top;padding:20px 8px 20px 0;width:60%">
        <div style="${label}">Bill to</div><strong>${esc(customer.name)}</strong><br>${esc(customer.phone)}
        <div style="${small}">${esc(address)}</div>
      </td>
      <td align="right" style="vertical-align:top;padding:20px 0">
        <span style="display:inline-block;background:${cancelled||due?'#fff0e8':'#e7f6eb'};border:1px solid ${color};border-radius:5px;padding:3px 9px;font-size:11px;text-transform:uppercase;font-weight:700;color:${color}">${status}</span>
        <div style="${small};margin-top:6px">${esc(method)}</div>
        <div style="${small}">Order #${esc(String(order.id).replace(/^ESS-/,''))}</div>
      </td>
    </tr></table>
    <table class="invoice-lines" aria-label="Order items" style="${table}">
      <thead><tr style="background:#17392f;color:white">${['Item','Qty','Rate','Subtotal'].map((name,i)=>`<th scope="col" align="${!i?'left':i===1?'center':'right'}" style="padding:9px 6px;font-size:12px;white-space:nowrap">${name}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <table role="presentation" style="${table};max-width:330px;margin:12px 0 20px auto;break-inside:avoid">
      <tr><td colspan="2" style="height:6px"></td></tr>
      ${line('Subtotal',money(order.subtotal))}
      ${discount?.discount ? line(offer,'−'+money(discount.discount)) : ''}
      ${order.pointsRedeemed ? line('Essentra Points','−'+money(order.pointsRedeemed)) : ''}
      ${line('Delivery',order.delivery ? money(order.delivery) : 'Free')}
      ${line('Total',money(order.total),'border-top:1px solid #294b40;font-weight:bold;font-size:16px')}
      ${line('Paid',money(order.paid))}
      ${line('Due',money(due),'font-weight:bold;color:'+color)}
    </table>
    ${customer.note ? `<div class="invoice-customer-note" style="margin-bottom:14px;white-space:pre-wrap"><strong>Customer note</strong><br>${esc(customer.note)}</div>` : ''}
    ${options.email ? '' : '<div class="invoice-dispatch-note" hidden style="margin-bottom:14px;white-space:pre-wrap"><strong>Order note</strong><br><span></span></div>'}
    <table role="presentation" style="${table};border-top:1px solid #c8d4cf;break-inside:avoid"><tr>
      <td style="padding-top:15px"><strong>Thank you for choosing Essentra.</strong><br>
        <a style="color:#16583f;font-size:12px" href="${STORE}${options.admin ? '/admin/orders' : tracking}">${options.admin ? 'Open Orders to print the invoice' : 'Track this order'}</a>
      </td>
      <td align="right" style="padding-top:12px;width:88px"><img width="80" height="80" alt="Scan to track your order" style="display:block" src="${base}${qr}"></td>
    </tr></table>
  </div>`;
}

export function invoiceEmail(order, admin = false) {
  const title = admin ? 'New order received' : 'We received your order';
  const message = admin ? 'Open Orders to review payment and print a copy for dispatch.' :
    order.payment?.method === 'cod' ? 'Your invoice is below. Pay the remaining balance on delivery.' :
    'We’ll verify your payment and update your balance in My Orders.';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <style>@media(max-width:520px){.invoice-paper{font-size:12px!important}.invoice-title{font-size:18px!important}.invoice-lines th,.invoice-lines td{padding-left:3px!important;padding-right:3px!important}.invoice-lines img{float:none!important;display:block}.invoice-logo{width:105px!important}}</style>
  </head><body style="background:#edf1ef;margin:0;padding:16px 6px">
  <div style="max-width:680px;margin:auto;background:white;border-radius:12px;overflow:hidden">
    <div style="padding:20px;background:#153e32;color:white;font:14px/1.5 Arial,sans-serif;border-top:4px solid #c8a864">
      <strong style="display:block;font-size:20px;margin-bottom:4px">${title}</strong>${message}
    </div>
    <div style="padding:22px 14px">${invoiceMarkup(order,{email:true,admin})}</div>
  </div></body></html>`;
}
