const sharp = require('sharp');
const { createCanvas } = require('@napi-rs/canvas');
const { createInvoicePdfService } = require('./invoicePdfService');
const { DeliveryListDraftError } = require('./deliveryListDraftService');

async function renderPdfAsPng(pdfBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(pdfBuffer), useSystemFonts: true });
  const document = await task.promise;
  try {
    if (document.numPages > 10) throw new DeliveryListDraftError('فاکتور بیش از ۱۰ صفحه است و برای ارسال تصویری مناسب نیست', 400);
    const pages = [];
    let width = 0;
    let height = 0;
    for (let index = 1; index <= document.numPages; index += 1) {
      const page = await document.getPage(index);
      const viewport = page.getViewport({ scale: 1.65 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport }).promise;
      const buffer = canvas.toBuffer('image/png');
      pages.push({ input: buffer, left: 0, top: height });
      width = Math.max(width, canvas.width);
      height += canvas.height;
      page.cleanup();
    }
    return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
      .composite(pages).png({ compressionLevel: 9 }).toBuffer();
  } finally {
    await document.destroy();
  }
}

function createInvoiceImageService(db) {
  const pdf = createInvoicePdfService(db);
  return {
    async generate(listId, invoiceId) {
      const result = await pdf.generate(listId, invoiceId);
      return renderPdfAsPng(result.buffer);
    }
  };
}

module.exports = { createInvoiceImageService, renderPdfAsPng };
