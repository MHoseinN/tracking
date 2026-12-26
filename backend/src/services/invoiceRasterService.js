const sharp = require('sharp');
const { createCanvas } = require('@napi-rs/canvas');

// A5 at 300 DPI. Multi-page invoices become one tall image for sendFile.
const SCALE = 300 / 72;

async function rasterizeInvoicePdf(pdfBuffer, format) {
  if (!['PNG', 'JPEG'].includes(format)) throw new Error('Unsupported raster format');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(pdfBuffer), useSystemFonts: true }).promise;
  const pages = [];
  let nextTop = 0;
  try {
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport, canvas }).promise;
      pages.push({ input: canvas.toBuffer('image/png'), left: 0,
        top: nextTop, width: canvas.width, height: canvas.height });
      nextTop += canvas.height;
      page.cleanup();
    }
  } finally { await pdf.destroy(); }
  const width = Math.max(...pages.map((page) => page.width));
  const height = pages.reduce((sum, page) => sum + page.height, 0);
  let pipeline = sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .composite(pages.map(({ input, left, top }) => ({ input, left, top })));
  pipeline = format === 'PNG' ? pipeline.png({ compressionLevel: 8 }) : pipeline.jpeg({ quality: 95 });
  return pipeline.toBuffer();
}

module.exports = { rasterizeInvoicePdf };
