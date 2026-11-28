import { Alert, Linking } from 'react-native';
import FileShare from 'react-native-share';

import { showAppActionSheet } from './appModal';

import { convertToPdf, pdfBodyStyle, pdfHeadStyle } from './pdfSizes';
import { shopInfoFrom } from './shopInfo';
import { jobWarranty } from './jobWarranty';

// Builds and shares the job sheet PDF. Used by the job list (the "Share job sheet PDF"
// button on a card) and by the "Job created" screen, so both make the same document.

const esc = v =>
  String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

// The fields the PDF and the share sheet need, from a job record.
export function jobSheetInfo(record) {
  const j = record || {};
  const jobId = j.job_id || j.job_sheet_id || j.id || j.insertId || '';
  const jobCode = j.job_code || j.job_number || (jobId ? `Job #${jobId}` : 'Job Sheet');
  const deviceName = [j.device_brand, j.device_model].filter(Boolean).join(' ') || 'Device';
  const price =
    j.estimated_cost != null && j.estimated_cost !== ''
      ? `₹${Number(j.estimated_cost).toLocaleString('en-IN')}`
      : '';
  return { j, jobId, jobCode, deviceName, price };
}

// `member` is the shop owner's record (useMemberProfile()): its shop name, contact
// number and GST/RC number head the sheet instead of RMTA.
export function buildJobSheetHtml(record, sizeKey, member) {
  const { j, jobId, jobCode, deviceName, price } = jobSheetInfo(record);
  const shop = shopInfoFrom(member);
  const shopName = shop.name || 'Service Record';
  const shopLines = [
    shop.address,
    shop.mobile && `Contact: ${shop.mobile}`,
    shop.gst && `GST / RC No: ${shop.gst}`,
  ].filter(Boolean);
  const row = (label, value) =>
    value !== null && value !== undefined && value !== ''
      ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`
      : '';
  const created = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  return `
    <html>
      <head>${pdfHeadStyle(sizeKey)}<style>
        *{box-sizing:border-box} body{font-family:Helvetica,Arial,sans-serif;color:#17243A;background:#fff}
        .brand{background:#071A3D;color:#fff;padding:22px 24px;border-radius:12px;margin-bottom:22px}
        .brand small{color:#9CCBFF;font-size:10px;letter-spacing:2px;font-weight:bold}
        .shop{font-size:11px;color:#D4DFEF;margin:2px 0 0}
        h1{font-size:24px;margin:8px 0 4px;color:#fff} .meta{font-size:11px;color:#D4DFEF;margin:0}
        h2{font-size:13px;color:#173B82;margin:18px 0 8px;padding-bottom:6px;border-bottom:1px solid #DCE5F1}
        table{width:100%;border-collapse:collapse} tr:nth-child(even){background:#F6F8FB}
        th,td{padding:8px 10px;text-align:left;font-size:11px;border-bottom:1px solid #E8EDF4}
        th{width:36%;color:#64748B;font-weight:normal} td{color:#17243A;font-weight:bold;word-break:break-word}
        .footer{margin-top:24px;padding-top:10px;border-top:1px solid #DCE5F1;color:#64748B;font-size:9px;text-align:center}
        ${sizeKey === 'thermal' ? '.brand{padding:10px;border-radius:6px;margin-bottom:12px}h1{font-size:16px}h2{font-size:11px;margin:10px 0 4px}th,td{font-size:9px;padding:5px 4px}' : ''}
      </style></head>
      <body style="${pdfBodyStyle(sizeKey)}">
        <header class="brand">
          <small>JOB SHEET</small>
          <h1>${esc(shopName)}</h1>
          ${shopLines.map(l => `<p class="shop">${esc(l)}</p>`).join('')}
          <p class="meta" style="margin-top:8px">${esc(jobCode)} · ${esc(created)}</p>
        </header>
        <h2 style="border-bottom:1px solid #E5E7EB;padding-bottom:8px;">Customer</h2>
        <table style="width:100%;border-collapse:collapse;">
          ${row('Job ID', jobId)}
          ${row('Job reference', j.job_code || j.job_number)}
          ${row('Name', j.customer_name)}
          ${row('Mobile', j.customer_mobile)}
        </table>
        <h2 style="border-bottom:1px solid #E5E7EB;padding-bottom:8px;">Device</h2>
        <table style="width:100%;border-collapse:collapse;">
          ${row('Device', deviceName)}
          ${row('Storage', j.storage)}
          ${row('Color', j.color)}
          ${row('IMEI 1', j.imei1)}
          ${row('IMEI 2', j.imei2)}
        </table>
        <h2 style="border-bottom:1px solid #E5E7EB;padding-bottom:8px;">Condition</h2>
        <table style="width:100%;border-collapse:collapse;">
          ${row('Screen', j.screen)}
          ${row('Body', j.body)}
          ${row('Camera', j.camera)}
          ${row('Speaker', j.speaker)}
          ${row('Charging port', j.chargingpoint)}
          ${row('Battery', j.batterey)}
        </table>
        <h2 style="border-bottom:1px solid #E5E7EB;padding-bottom:8px;">Repair</h2>
        <table style="width:100%;border-collapse:collapse;">
          ${row('Category', j.repair_category)}
          ${row('Problem', j.problem_description)}
          ${row('Estimated cost', price)}
          ${row('Estimated delivery', j.estimated_delivery)}
          ${row('Service warranty', jobWarranty(j).service)}
          ${row('Spare part warranty', jobWarranty(j).spare)}
        </table>
        <p class="footer">Thank you for choosing ${esc(shop.name || 'us')}${shop.mobile ? ` · For queries call ${esc(shop.mobile)}` : ''} · Keep this sheet for your service records</p>
      </body>
    </html>`;
}

// Creates the PDF and opens the system share sheet (WhatsApp, Gmail, Drive...). Resolves
// { saved: true, filePath } when the share sheet could not open and the file was only saved.
export async function shareJobSheetPdf(record, sizeKey, member) {
  const { jobCode, deviceName } = jobSheetInfo(record);
  const shop = shopInfoFrom(member);
  const file = await convertToPdf({
    html: buildJobSheetHtml(record, sizeKey, member),
    fileName: `JobSheet-${jobCode}`.replace(/[^A-Za-z0-9_-]/g, '_'),
    sizeKey,
  });
  const url = file.filePath.startsWith('file://') ? file.filePath : `file://${file.filePath}`;
  try {
    await FileShare.open({
      title: `Job Sheet ${jobCode}`,
      message: [
        `Job Sheet ${jobCode} - ${deviceName}`,
        shop.name,
        shop.mobile && `Contact: ${shop.mobile}`,
      ]
        .filter(Boolean)
        .join('\n'),
      url,
      type: 'application/pdf',
      failOnCancel: false,
    });
    return { saved: false, filePath: file.filePath };
  } catch (shareErr) {
    return { saved: true, filePath: file.filePath };
  }
}

// ---------------------------------------------------------------------------
// After the job: the handover receipt (job done, amount received) and the
// "handset ready to deliver" message for the customer.

const rupees = v =>
  v != null && v !== '' && Number.isFinite(Number(v))
    ? `₹${Number(v).toLocaleString('en-IN')}`
    : '';

const longDate = v => {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v).trim().replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
};

// completed_status 3 = repaired and handed over, 4 = returned without repair.
export const isReturnedWithoutRepair = record => Number((record || {}).completed_status) === 4;

const amountPaid = j => rupees(j.final_cost) || rupees(j.estimated_cost);

export function buildReceiptHtml(record, sizeKey, member) {
  const { j, jobId, jobCode, deviceName } = jobSheetInfo(record);
  const shop = shopInfoFrom(member);
  const returned = isReturnedWithoutRepair(j);
  const accent = returned ? '#B45309' : '#16A34A';
  const shopLines = [
    shop.address,
    shop.mobile && `Contact: ${shop.mobile}`,
    shop.gst && `GST / RC No: ${shop.gst}`,
  ].filter(Boolean);
  const row = (label, value) =>
    value !== null && value !== undefined && value !== ''
      ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`
      : '';
  const handedOver =
    longDate(j.completed_at || j.handover_at || j.delivered_at || j.updated_at) ||
    longDate(new Date());
  const paid = amountPaid(j) || '₹0';
  return `
    <html>
      <head>${pdfHeadStyle(sizeKey)}<style>
        *{box-sizing:border-box} body{font-family:Helvetica,Arial,sans-serif;color:#17243A;background:#fff}
        .brand{background:#071A3D;color:#fff;padding:22px 24px;border-radius:12px;margin-bottom:18px}
        .brand small{color:#9CCBFF;font-size:10px;letter-spacing:2px;font-weight:bold}
        .shop{font-size:11px;color:#D4DFEF;margin:2px 0 0}
        h1{font-size:24px;margin:8px 0 4px;color:#fff} .meta{font-size:11px;color:#D4DFEF;margin:0}
        h2{font-size:13px;color:#173B82;margin:18px 0 8px;padding-bottom:6px;border-bottom:1px solid #DCE5F1}
        table{width:100%;border-collapse:collapse} tr:nth-child(even){background:#F6F8FB}
        th,td{padding:8px 10px;text-align:left;font-size:11px;border-bottom:1px solid #E8EDF4}
        th{width:36%;color:#64748B;font-weight:normal} td{color:#17243A;font-weight:bold;word-break:break-word}
        .paid{border:2px solid ${accent};border-radius:12px;padding:14px 16px;text-align:center;margin-bottom:6px}
        .paid small{font-size:10px;letter-spacing:1.5px;color:#64748B;font-weight:bold}
        .paid .amt{font-size:28px;font-weight:bold;color:${accent};margin:4px 0}
        .paid .st{font-size:12px;font-weight:bold;color:#17243A}
        .footer{margin-top:24px;padding-top:10px;border-top:1px solid #DCE5F1;color:#64748B;font-size:9px;text-align:center}
        ${sizeKey === 'thermal' ? '.brand{padding:10px;border-radius:6px;margin-bottom:12px}h1{font-size:16px}h2{font-size:11px;margin:10px 0 4px}th,td{font-size:9px;padding:5px 4px}.paid{padding:8px}.paid .amt{font-size:20px}' : ''}
      </style></head>
      <body style="${pdfBodyStyle(sizeKey)}">
        <header class="brand">
          <small>${returned ? 'RETURN RECEIPT' : 'REPAIR RECEIPT'}</small>
          <h1>${esc(shop.name || 'Service Receipt')}</h1>
          ${shopLines.map(l => `<p class="shop">${esc(l)}</p>`).join('')}
          <p class="meta" style="margin-top:8px">${esc(jobCode)} · ${esc(handedOver)}</p>
        </header>
        <div class="paid">
          <small>AMOUNT RECEIVED</small>
          <div class="amt">${esc(paid)}</div>
          <div class="st">${returned ? 'Device returned without repair' : 'Repair completed · Device delivered'}</div>
        </div>
        <h2>Customer</h2>
        <table>
          ${row('Name', j.customer_name)}
          ${row('Mobile', j.customer_mobile || j.mobile_number)}
        </table>
        <h2>Device</h2>
        <table>
          ${row('Device', deviceName)}
          ${row('IMEI 1', j.imei1)}
          ${row('IMEI 2', j.imei2)}
        </table>
        <h2>Service</h2>
        <table>
          ${row('Job ID', jobId)}
          ${row('Job reference', j.job_code || j.job_number)}
          ${row('Received on', longDate(j.created_at))}
          ${row(returned ? 'Returned on' : 'Delivered on', handedOver)}
          ${row('Complaint', j.problem_description)}
          ${returned ? row('Return reason', j.reason) : ''}
          ${row('Work done', j.technician_notes)}
          ${row('Estimated cost', rupees(j.estimated_cost))}
          ${row('Final amount paid', paid)}
          ${returned ? '' : row('Service warranty', jobWarranty(j).service)}
          ${returned ? '' : row('Spare part warranty', jobWarranty(j).spare)}
        </table>
        <p class="footer">Thank you for choosing ${esc(shop.name || 'us')}${shop.mobile ? ` · For queries call ${esc(shop.mobile)}` : ''} · Keep this receipt for your service records</p>
      </body>
    </html>`;
}

// Creates the receipt PDF and opens the share sheet, like shareJobSheetPdf.
export async function shareReceiptPdf(record, sizeKey, member) {
  const { j, jobCode, deviceName } = jobSheetInfo(record);
  const shop = shopInfoFrom(member);
  const returned = isReturnedWithoutRepair(j);
  const paid = amountPaid(j);
  const file = await convertToPdf({
    html: buildReceiptHtml(record, sizeKey, member),
    fileName: `Receipt-${jobCode}`.replace(/[^A-Za-z0-9_-]/g, '_'),
    sizeKey,
  });
  const url = file.filePath.startsWith('file://') ? file.filePath : `file://${file.filePath}`;
  try {
    await FileShare.open({
      title: `Receipt ${jobCode}`,
      message: [
        `Dear ${j.customer_name || 'Customer'},`,
        returned
          ? `Your ${deviceName} (${jobCode}) has been returned without repair.`
          : `Your ${deviceName} (${jobCode}) repair is completed and delivered.`,
        paid && `Amount received: ${paid}`,
        shop.name && `- ${shop.name}`,
        shop.mobile && `Contact: ${shop.mobile}`,
      ]
        .filter(Boolean)
        .join('\n'),
      url,
      type: 'application/pdf',
      failOnCancel: false,
    });
    return { saved: false, filePath: file.filePath };
  } catch (shareErr) {
    return { saved: true, filePath: file.filePath };
  }
}

// The text telling the customer their handset is repaired and can be collected.
export function readyToDeliverMessage(record, member) {
  const { j, jobCode, deviceName } = jobSheetInfo(record);
  const shop = shopInfoFrom(member);
  const amount = amountPaid(j);
  return [
    `Dear ${j.customer_name || 'Customer'},`,
    `Your ${deviceName} (Job ${jobCode}) has been repaired and is ready for delivery.`,
    amount && `Amount payable: ${amount}`,
    `Please collect it from ${shop.name || 'our shop'}${shop.address ? `, ${shop.address}` : ''}.`,
    shop.mobile && `Contact: ${shop.mobile}`,
    'Thank you!',
  ]
    .filter(Boolean)
    .join('\n');
}

// Sends the "ready to deliver" message. `via` is 'whatsapp' (straight to the customer's
// chat), 'sms', or 'share' (system share sheet). Falls back to the share sheet when the
// customer has no mobile number or the app cannot be opened.
export async function sendReadyToDeliver(record, member, via = 'whatsapp') {
  const { j } = jobSheetInfo(record);
  const text = readyToDeliverMessage(record, member);
  const mobile = String(j.customer_mobile || j.mobile_number || '').replace(/\D/g, '').slice(-10);
  if (mobile.length === 10 && via !== 'share') {
    const url =
      via === 'sms'
        ? `sms:${mobile}?body=${encodeURIComponent(text)}`
        : `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`;
    try {
      await Linking.openURL(url);
      return;
    } catch (e) {
      // fall through to the share sheet
    }
  }
  await FileShare.open({ title: 'Ready to deliver', message: text, failOnCancel: false });
}

// Asks how to send the "ready to deliver" message, then sends it.
export function askSendReadyToDeliver(record, member) {
  const send = via =>
    sendReadyToDeliver(record, member, via).catch(err =>
      Alert.alert('Could not send', (err && err.message) || 'Please try again.'),
    );
  showAppActionSheet(
    'Handset ready to deliver',
    'Tell the customer their handset is repaired and ready for pickup.',
    [
      { text: 'WhatsApp', subtitle: "Opens the customer's chat with the message", icon: '💬', onPress: () => send('whatsapp') },
      { text: 'SMS', subtitle: "Text message to the customer's mobile", icon: '✉️', onPress: () => send('sms') },
      { text: 'Other apps', subtitle: 'Choose any app to send it', icon: '📤', onPress: () => send('share') },
    ],
  );
}
