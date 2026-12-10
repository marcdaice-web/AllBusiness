// Rendu des exports opérationnels : PDF paysage et classeur Excel (.xlsx).
// Les deux rendus reçoivent exactement les mêmes lignes que le CSV historique,
// afin qu'un export ne diverge jamais de la liste affichée.
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export interface ExportTable {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: unknown[][];
}

const BRAND = '#101d2c';
const ACCENT = '#2563eb';
const LINE = '#d8e2f0';
const MUTED = '#64748b';

const text = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    return value.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  return String(value);
};

export async function renderTablePdf(table: ExportTable): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;
  const colWidth = width / Math.max(1, table.headers.length);

  const header = () => {
    doc.rect(0, 0, doc.page.width, 62).fill(BRAND);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text('ALL BUSINESS', left, 16);
    doc.fillColor('#bfdbfe').font('Helvetica').fontSize(8.5)
      .text('Exports opérationnels — document généré depuis les données de la plateforme', left, 38);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10)
      .text(table.title.toUpperCase(), right - 300, 22, { width: 300, align: 'right' });
    let y = 76;
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(14).text(table.title, left, y);
    y = doc.y + 2;
    if (table.subtitle) {
      doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(table.subtitle, left, y);
    }
    y = doc.y + 8;
    doc.roundedRect(left, y, width, 19, 3).fill('#eef4ff');
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(7.2);
    table.headers.forEach((h, i) => {
      doc.text(h, left + i * colWidth + 4, y + 6, { width: colWidth - 8, lineBreak: false, ellipsis: true });
    });
    return y + 21;
  };

  let y = header();
  const bottom = doc.page.height - 34;

  doc.font('Helvetica').fontSize(7);
  table.rows.forEach((row, index) => {
    const heights = table.headers.map((_, i) =>
      doc.heightOfString(text(row[i]), { width: colWidth - 8, lineGap: 0 }),
    );
    const rowHeight = Math.min(44, Math.max(14, ...heights) + 6);
    if (y + rowHeight > bottom) {
      doc.addPage();
      y = header();
      doc.font('Helvetica').fontSize(7);
    }
    if (index % 2 === 1) {
      doc.rect(left, y, width, rowHeight).fill('#f8fafc');
    }
    doc.fillColor('#1f2937');
    table.headers.forEach((_, i) => {
      doc.text(text(row[i]), left + i * colWidth + 4, y + 3, {
        width: colWidth - 8,
        height: rowHeight - 4,
        ellipsis: true,
        lineGap: 0,
      });
    });
    doc.moveTo(left, y + rowHeight).lineTo(right, y + rowHeight).lineWidth(0.4).strokeColor(LINE).stroke();
    y += rowHeight;
  });

  const footer = `Généré le ${new Date().toLocaleString('fr-FR')} · ${table.rows.length} ligne(s) · ALL BUSINESS`;
  doc.fillColor(MUTED).font('Helvetica').fontSize(7)
    .text(footer, left, doc.page.height - 24, { width, align: 'center' });
  doc.end();
  return done;
}

export async function renderTableXlsx(table: ExportTable): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ALL BUSINESS';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(table.title.slice(0, 30), {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  sheet.mergeCells(1, 1, 1, Math.max(1, table.headers.length));
  sheet.getCell(1, 1).value = 'ALL BUSINESS';
  sheet.getCell(1, 1).font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  sheet.getCell(1, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF101D2C' } };
  sheet.getCell(1, 1).alignment = { vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, Math.max(1, table.headers.length));
  sheet.getCell(2, 1).value = table.title;
  sheet.getCell(2, 1).font = { bold: true, size: 12, color: { argb: 'FF101D2C' } };

  sheet.mergeCells(3, 1, 3, Math.max(1, table.headers.length));
  sheet.getCell(3, 1).value = table.subtitle ?? `Export généré le ${new Date().toLocaleString('fr-FR')}`;
  sheet.getCell(3, 1).font = { size: 9, color: { argb: 'FF64748B' } };

  const headerRow = sheet.addRow(table.headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 9, color: { argb: 'FF101D2C' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF4FF' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFD8E2F0' } } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });

  for (const row of table.rows) {
    const excelRow = sheet.addRow(row.map((value) => (value instanceof Date ? value : text(value))));
    excelRow.eachCell((cell) => {
      cell.font = { size: 9 };
      cell.alignment = { vertical: 'top', wrapText: true };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
    });
  }

  table.headers.forEach((_, i) => {
    sheet.getColumn(i + 1).width = Math.max(14, Math.min(42, 18 + i * 2));
  });
  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: Math.max(1, table.headers.length) },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
