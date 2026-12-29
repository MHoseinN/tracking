const path = require('path');
const PDFDocument = require('pdfkit');

const vazirmatnRoot = path.dirname(require.resolve('vazirmatn/package.json'));
const regularFont = path.join(vazirmatnRoot, 'fonts', 'ttf', 'Vazirmatn-Regular.ttf');
const boldFont = path.join(vazirmatnRoot, 'fonts', 'ttf', 'Vazirmatn-Bold.ttf');
const extraBoldFont = path.join(vazirmatnRoot, 'fonts', 'ttf', 'Vazirmatn-ExtraBold.ttf');
const blackFont = path.join(vazirmatnRoot, 'fonts', 'ttf', 'Vazirmatn-Black.ttf');
const stampReference = path.join(__dirname, '..', '..', 'assets', 'invoice-stamp.png');
const signatureReference = path.join(__dirname, '..', '..', 'assets', 'invoice-signature.png');

const PAGE = { width: 419.53, height: 595.28, margin: 20 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const TABLE_Y = 108;
const HEADER_HEIGHT = 19;
const ROW_HEIGHT = 18;
const ROWS_PER_PAGE = 15;
const columns = [
  { label: 'مبلغ کل', width: 76 },
  { label: 'مبلغ واحد', width: 65 },
  { label: 'روز', width: 34 },
  { label: 'تعداد', width: 34 },
  { label: 'شرح کالا یا خدمات', width: CONTENT_WIDTH - 243 },
  { label: 'ردیف', width: 34 }
];

function digits(value) {
  return String(value ?? '').replace(/[0-9\u0660-\u0669]/g, (digit) => {
    const index = digit.charCodeAt(0) >= 0x660 ? digit.charCodeAt(0) - 0x660 : Number(digit);
    return '۰۱۲۳۴۵۶۷۸۹'[index];
  });
}

function money(value) {
  return digits(Number(value || 0).toLocaleString('en-US'));
}

function persianDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const parts = new Intl.DateTimeFormat('en-u-ca-persian', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran'
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return digits(`${part('year')}/${part('month')}/${part('day')}`);
}

function latestReturnAt(lines) {
  return lines.reduce((latest, line) => {
    const time = new Date(line.billing_to_at).getTime();
    return Number.isNaN(time) || time <= latest.time ? latest : { time, value: line.billing_to_at };
  }, { time: -Infinity, value: null }).value;
}

function text(doc, value, x, y, width, options = {}) {
  // PDFKit's RTL layout reverses Persian numeral runs. Reverse each run once
  // before shaping so the visible PDF keeps the correct digit order.
  const content = digits(value).replaceAll('—', '-').replace(/[A-Za-z]+[A-Za-z۰-۹]*|[۰-۹][۰-۹,./:-]*/g,
    (token) => [...token].reverse().join(''));
  doc.font(options.font || (options.bold ? 'Vazirmatn-Bold' : 'Vazirmatn'))
    .fontSize(options.size || 8)
    .fillColor(options.color || '#171d19')
    .text(content, x, y, {
      width,
      height: options.height,
      align: options.align || 'right',
      lineBreak: options.lineBreak === true,
      ellipsis: options.ellipsis !== false,
      features: ['rlig', 'calt']
    });
}

function cell(doc, x, y, width, height, value, options = {}) {
  doc.save().lineWidth(0.55)
    .rect(x, y, width, height)
    .fillAndStroke(options.fill || '#ffffff', options.stroke || '#b7beb8')
    .restore();
  if (value === '' || value === null || value === undefined) return;
  text(doc, value, x + 3, y + Math.max(2, (height - (options.size || 7.3) * 1.6) / 2), width - 6, {
    size: options.size || 7.3,
    bold: options.bold,
    color: options.color,
    align: options.align || 'center',
    height: height - 3
  });
}

function drawHeader(doc, invoice, lines, mixedReturnDates) {
  text(doc, 'مؤسسة الهدى', 70, 5, PAGE.width - 140,
    { size: 23, font: 'Vazirmatn-Black', align: 'center', height: 34 });
  text(doc, 'للإنتاج الفني', 91, 40, PAGE.width - 182,
    { size: 13, font: 'Vazirmatn-ExtraBold', align: 'center', height: 22 });

  text(doc, `شماره: ${digits(invoice.invoice_number || '')}`, 8, 32, 95,
    { bold: true, size: 7.5 });
  text(doc, `پیوست: ${digits(invoice.parent_invoice_number || '')}`, 8, 45, 95,
    { size: 7.2 });

  text(doc, `تحویل‌گیرنده: ${invoice.customer_name || '—'}`, 132, 68, PAGE.width - PAGE.margin - 132,
    { size: 8.5, bold: true, height: 17 });
  text(doc, `تاریخ تحویل: ${persianDate(invoice.delivered_at)}`, 212, 88, 187,
    { size: 7.6, bold: true, height: 15 });
  text(doc, mixedReturnDates ? 'تاریخ برگشت: مطابق هر ردیف' : `تاریخ برگشت: ${persianDate(latestReturnAt(lines) || invoice.expected_return_at)}`,
    PAGE.margin, 88, 185, { size: 7.6, bold: true, height: 15 });

  let x = PAGE.margin;
  for (const column of columns) {
    cell(doc, x, TABLE_Y, column.width, HEADER_HEIGHT, column.label,
      { fill: '#333b35', stroke: '#27312a', color: '#ffffff', bold: true, size: 7.1 });
    x += column.width;
  }
}

function drawTableRow(doc, index, line, y, mixedReturnDates) {
  const values = line ? [
    money(line.total),
    money(line.unitPrice),
    line.days === '—' ? '—' : digits(line.days),
    digits(line.quantity),
    digits(line.description),
    digits(index)
  ] : ['', '', '', '', '', digits(index)];
  let x = PAGE.margin;
  values.forEach((value, columnIndex) => {
    if (columnIndex === 4 && line && mixedReturnDates && line.returnedAt) {
      cell(doc, x, y, columns[columnIndex].width, ROW_HEIGHT, '');
      text(doc, value, x + 3, y + 1, columns[columnIndex].width - 6,
        { size: 6.7, align: 'right', height: 8 });
      text(doc, `برگشت: ${persianDate(line.returnedAt)}`, x + 3, y + 9, columns[columnIndex].width - 6,
        { size: 5.7, color: '#52645a', align: 'right', height: 8 });
      x += columns[columnIndex].width;
      return;
    }
    cell(doc, x, y, columns[columnIndex].width, ROW_HEIGHT, value, {
      align: columnIndex === 4 ? 'right' : 'center',
      bold: columnIndex === 0 && Boolean(line),
      size: columnIndex === 4 ? 7.1 : 7.3
    });
    x += columns[columnIndex].width;
  });
}

function drawSummary(doc, invoice, showAmounts) {
  const y = TABLE_Y + HEADER_HEIGHT + ROWS_PER_PAGE * ROW_HEIGHT + 5;
  const discount = Number(invoice.discount_amount_toman) || 0;
  const rows = showAmounts ? [
    ['جمع', `${money(Number(invoice.final_amount_toman) + discount)} تومان`],
    ['تخفیف', discount ? `${money(discount)} تومان` : '-'],
    ['جمع کل', `${money(invoice.final_amount_toman)} تومان`]
  ] : [['جمع', ''], ['تخفیف', ''], ['جمع کل', '']];
  rows.forEach(([label, amount], index) => {
    const rowY = y + index * 19;
    cell(doc, PAGE.margin, rowY, 147, 18, amount, { align: 'center', bold: index === 2, size: 8 });
    cell(doc, PAGE.margin + 147, rowY, 68, 18, label,
      { fill: '#333b35', stroke: '#27312a', color: '#ffffff', bold: true, size: 8 });
    if (index === 2) cell(doc, PAGE.margin + 215, rowY, CONTENT_WIDTH - 215, 18, '');
  });
}

function drawStamp(doc, y) {
  doc.image(stampReference, PAGE.margin + 16, y, { width: 70 });
  doc.image(signatureReference, PAGE.margin + 62, y + 6, { width: 100 });
  text(doc, 'مهر و امضا', PAGE.margin + 88, y + 65, 55,
    { size: 6.5, bold: true, align: 'center', height: 12 });
}

function drawNotes(doc, invoice, isProforma, y) {
  const note = isProforma
    ? 'این پیش‌فاکتور برآورد اولیه است و مبلغ نهایی پس از برگشت اقلام تعیین می‌شود.'
    : invoice.notes;
  if (!note) return;
  text(doc, `توضیحات: ${note}`, 202, y + 6, PAGE.width - PAGE.margin - 202,
    { size: 7, height: 62, lineBreak: true });
}

function drawFooter(doc) {
  doc.save().rect(8, PAGE.height - 29, PAGE.width - 16, 23).fill('#333b35').restore();
  text(doc, '09366225960', 14, PAGE.height - 25, 115,
    { size: 7.5, bold: true, color: '#ffffff', align: 'center', height: 15 });
  doc.save().lineWidth(0.7).strokeColor('#ffffff')
    .moveTo(138, PAGE.height - 25).lineTo(138, PAGE.height - 10).stroke().restore();
  text(doc, 'میدان معلم کوچه1 کوچه5 شهید کریمی پلاک 186', 146, PAGE.height - 25, PAGE.width - 160,
    { size: 7.1, bold: true, color: '#ffffff', align: 'right', height: 15 });
}

async function renderInvoicePdf(data) {
  const { invoice, lines, adjustments } = data;
  const mixedReturnDates = new Set(lines.map((line) => persianDate(line.billing_to_at))).size > 1;
  const extraRows = adjustments.filter((item) => ['DAMAGE', 'TRANSPORT', 'OTHER'].includes(item.adjustment_type))
    .map((item) => ({
      description: `${({ DAMAGE: 'خسارت', TRANSPORT: 'حمل و نقل', OTHER: 'سایر' })[item.adjustment_type]} - ${item.description}`,
      quantity: 1, days: '—', unitPrice: item.amount_toman, total: item.amount_toman
    }));
  const rows = [
    ...lines.map((line) => ({
      description: line.description, quantity: line.quantity, days: line.charged_days,
      returnedAt: line.billing_to_at,
      unitPrice: line.unit_price_toman, total: line.line_total_toman
    })),
    ...extraRows
  ];
  const pageCount = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const doc = new PDFDocument({
    size: 'A5', margin: 0, autoFirstPage: false,
    info: {
      Title: `Invoice ${invoice.invoice_number}`,
      Author: invoice.collection_name,
      Subject: `Delivery list ${invoice.list_number}`
    }
  });
  doc.registerFont('Vazirmatn', regularFont);
  doc.registerFont('Vazirmatn-Bold', boldFont);
  doc.registerFont('Vazirmatn-ExtraBold', extraBoldFont);
  doc.registerFont('Vazirmatn-Black', blackFont);
  const chunks = [];
  const promise = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  let offset = 0;
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    doc.addPage();
    const pageRows = rows.slice(offset, offset + ROWS_PER_PAGE);
    drawHeader(doc, invoice, lines, mixedReturnDates);
    for (let slot = 0; slot < ROWS_PER_PAGE; slot += 1) {
      drawTableRow(doc, offset + slot + 1, pageRows[slot], TABLE_Y + HEADER_HEIGHT + slot * ROW_HEIGHT, mixedReturnDates);
    }
    const isLastPage = pageIndex === pageCount - 1;
    drawSummary(doc, invoice, isLastPage);
    if (isLastPage) drawNotes(doc, invoice, invoice._document_type === 'PROFORMA', 465);
    drawStamp(doc, 460);
    drawFooter(doc);
    offset += ROWS_PER_PAGE;
  }
  doc.end();
  return promise;
}

module.exports = { renderInvoicePdf };
