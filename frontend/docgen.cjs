const fs = require('fs');
const PDFDocument = require('pdfkit');
const content = fs.readFileSync('DOCUMENTATION_PROJET.md', 'utf8');
const lines = content.split('\n').filter(l => l.trim());
const fonts = { bold: 'Helvetica-Bold', normal: 'Helvetica', italic: 'Helvetica-Oblique' };
const doc = new PDFDocument({ margin: 30, size: 'A4' });
const stream = doc.pipe(fs.createWriteStream('DOCUMENTATION_PROJET.pdf'));
const page = { w: 595, h: 842, m: 30 };
let y = doc.page.margins.top;
const maxY = doc.page.height - doc.page.margins.bottom;
const truncate = (str, max) => str.length > max ? str.slice(0, max - 1) + '…' : str;
const drawLine = (text, size, color, font, bold) => {
  if (y > maxY - 20) { doc.addPage(); y = doc.page.margins.top; }
  doc.font(font || (bold ? fonts.bold : fonts.normal)).fontSize(size).fillColor(color).text(text, doc.page.margins.left, y, { width: doc.page.width - 2 * doc.page.margins.left });
  y += size * 1.35;
};
let inCode = false;
let codeLines = [];
const flushCode = () => {
  if (!codeLines.length) return;
  if (y > maxY - 60) { doc.addPage(); y = doc.page.margins.top; }
  doc.font(fonts.normal).fontSize(9).fillColor('#333').text(codeLines.join('\n'), doc.page.margins.left + 4, y, { width: doc.page.width - 2 * doc.page.margins.left - 8, align: 'left' });
  y += codeLines.length * 12 + 8;
  codeLines = [];
};
for (const line of lines) {
  if (line.startsWith('```')) { flushCode(); inCode = !inCode; continue; }
  if (inCode) { codeLines.push(line); continue; }
  if (line.startsWith('## ')) { flushCode(); if (y > maxY - 40) { doc.addPage(); y = doc.page.margins.top; } drawLine(line.replace('## ', ''), 15, '#0f1d2c', fonts.bold); y += 6; continue; }
  if (line.startsWith('### ')) { flushCode(); if (y > maxY - 40) { doc.addPage(); y = doc.page.margins.top; } drawLine(line.replace('### ', ''), 12.5, '#1e3a5f', fonts.bold); y += 4; continue; }
  if (line.startsWith('# ')) { flushCode(); if (y > maxY - 40) { doc.addPage(); y = doc.page.margins.top; } drawLine(line.replace('# ', ''), 18, '#0f1d2c', fonts.bold); y += 8; continue; }
  if (line.startsWith('|')) {
    const cells = line.split('|').slice(1, -1).map(c => c.trim());
    if (cells.every(c => c.startsWith('-'))) { y += 4; continue; }
    flushCode();
    if (y > maxY - 30) { doc.addPage(); y = doc.page.margins.top; }
    const colW = (doc.page.width - 2 * doc.page.margins.left) / cells.length;
    let rowH = 14;
    doc.font(fonts.normal).fontSize(9.5).fillColor('#1b2433');
    cells.forEach((c, i) => {
      doc.text(c, doc.page.margins.left + i * colW + 4, y + 2, { width: colW - 8 });
    });
    y += rowH + 2;
    continue;
  }
  if (!line.trim()) { y += 4; continue; }
  flushCode();
  const text = truncate(line, 110);
  if (y > maxY - 16) { doc.addPage(); y = doc.page.margins.top; }
  doc.font(fonts.normal).fontSize(10.5).fillColor('#1b2433').text(text, doc.page.margins.left, y, { width: doc.page.width - 2 * doc.page.margins.left });
  y += 13;
}
flushCode();
doc.end();
