const express = require('express');
const { PDFDocument, rgb } = require('pdf-lib');
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');

const app = express();
app.use(express.raw({ type: '*/*', limit: '50mb' }));

app.post('/fix-pdf', async (req, res) => {
  try {
    const pdfBytes = new Uint8Array(req.body);

    // Leer texto con pdfjs
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    const pdf = await loadingTask.promise;
    const lastPageNum = pdf.numPages;
    const lastPage = await pdf.getPage(lastPageNum);
    const textContent = await lastPage.getTextContent();
    const viewport = lastPage.getViewport({ scale: 1 });

    const items = textContent.items.map(i => ({
      str: i.str.trim(),
      x: i.transform[4],
      y: i.transform[5]
    }));

    const headerTexts = ['PRODUCTO', 'UNIDAD', 'CANTIDAD', 'P.U.', 'IMPORTE'];
    const totalTexts = ['SUBTOTAL', 'IVA', 'TOTAL'];

    const headerItems = items.filter(i => headerTexts.includes(i.str));
    const totalItems = items.filter(i => totalTexts.some(t => i.str.startsWith(t)));

    // Si no hay encabezado en la última página, no hacer nada
    if (headerItems.length === 0) {
      res.set('Content-Type', 'application/pdf');
      return res.send(Buffer.from(pdfBytes));
    }

    const headerY = Math.max(...headerItems.map(i => i.y));
    const totalY = totalItems.length > 0 ? Math.max(...totalItems.map(i => i.y)) : 0;

    // Buscar filas de datos entre el encabezado y los totales
    const dataBetween = items.filter(i =>
      i.y < headerY - 5 &&
      i.y > totalY &&
      !headerTexts.includes(i.str) &&
      !totalTexts.some(t => i.str.startsWith(t)) &&
      i.str !== '' &&
      i.str !== '$' &&
      i.str !== '0.00'
    );

    // Si hay datos entre header y totales, la página está bien
    if (dataBetween.length > 0) {
      res.set('Content-Type', 'application/pdf');
      return res.send(Buffer.from(pdfBytes));
    }

    // Cubrir el encabezado con rectángulo blanco
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const pages = pdfDoc.getPages();
    const page = pages[pages.length - 1];
    const pageHeight = page.getSize().height;
    const pageWidth = page.getSize().width;

    // Convertir coordenada Y de pdfjs a pdf-lib
    const rectY = headerY - 5;
    const rectHeight = 25;

    page.drawRectangle({
      x: 0,
      y: rectY,
      width: pageWidth,
      height: rectHeight,
      color: rgb(1, 1, 1),
    });

    const fixedPdfBytes = await pdfDoc.save();
    res.set('Content-Type', 'application/pdf');
    res.send(Buffer.from(fixedPdfBytes));

  } catch (err) {
    console.error(err);
    res.status(500).send('Error procesando PDF: ' + err.message);
  }
});

app.get('/health', (req, res) => res.send('OK'));

app.listen(3000, () => console.log('Servidor corriendo en puerto 3000'));