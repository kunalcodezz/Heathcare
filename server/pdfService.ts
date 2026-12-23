import PDFDocument from 'pdfkit';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { BoundingBox, TextSpan } from '../src/types/clinical.ts';

export interface PdfGenerationSpec {
  headerTitle: string;
  facility: string;
  patientLine: string;
  documentDate: string;
  docTypeLabel: string;
  sections: Array<{
    heading: string;
    lines: string[];
    pageBreakBefore?: boolean;
  }>;
}

/**
 * Generates an authentic, clean clinical PDF buffer using pdfkit.
 */
export async function generateClinicalPdf(spec: PdfGenerationSpec): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: spec.headerTitle,
        Author: spec.facility,
        Subject: spec.docTypeLabel,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F172A').text(spec.facility);
    doc.font('Helvetica').fontSize(10).fillColor('#475569').text(`${spec.docTypeLabel} | Date: ${spec.documentDate}`);
    doc.moveDown(0.4);
    doc
      .moveTo(48, doc.y)
      .lineTo(547, doc.y)
      .strokeColor('#CBD5E1')
      .lineWidth(1)
      .stroke();
    doc.moveDown(0.6);

    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F172A').text(spec.headerTitle);
    doc.font('Helvetica').fontSize(10).fillColor('#334155').text(spec.patientLine);
    doc.moveDown(0.8);

    for (const section of spec.sections) {
      if (section.pageBreakBefore) {
        doc.addPage();
      }
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0F766E').text(section.heading);
      doc.moveDown(0.25);
      doc.font('Helvetica').fontSize(10).fillColor('#0F172A');
      for (const line of section.lines) {
        doc.text(line, { lineGap: 3 });
      }
      doc.moveDown(0.65);
    }

    doc.end();
  });
}

interface RawTextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Extracts text spans with page number, character offsets, and normalized [0..1] bounding boxes
 * from any PDF buffer using pdfjs-dist.
 */
export async function extractSpansFromPdfBuffer(
  buffer: Buffer,
  docId: string
): Promise<{ rawText: string; pageCount: number; spans: TextSpan[] }> {
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  const spans: TextSpan[] = [];
  let fullText = '';
  let spanIdx = 0;

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    const items: RawTextItem[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str || !item.str.trim()) continue;
      const tx = item.transform;
      // PDF coordinate origin is bottom-left; convert to top-left normalized coordinates
      const x = tx[4];
      const yBottom = tx[5];
      const h = Math.max(8, item.height || Math.abs(tx[3]) || 10);
      const w = Math.max(4, item.width || item.str.length * 5);
      const yTop = viewport.height - yBottom - h;
      items.push({
        str: item.str,
        x,
        y: yTop,
        w,
        h,
      });
    }

    // Group items into visual lines (within 4px vertical tolerance)
    items.sort((a, b) => (Math.abs(a.y - b.y) <= 4 ? a.x - b.x : a.y - b.y));
    const lines: RawTextItem[][] = [];
    for (const item of items) {
      const lastLine = lines[lines.length - 1];
      if (lastLine && Math.abs(lastLine[0].y - item.y) <= 4.5) {
        lastLine.push(item);
      } else {
        lines.push([item]);
      }
    }

    for (const lineItems of lines) {
      lineItems.sort((a, b) => a.x - b.x);
      const lineText = lineItems
        .map((it) => it.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!lineText) continue;

      const minX = Math.min(...lineItems.map((it) => it.x));
      const minY = Math.min(...lineItems.map((it) => it.y));
      const maxX = Math.max(...lineItems.map((it) => it.x + it.w));
      const maxY = Math.max(...lineItems.map((it) => it.y + it.h));

      const bbox: BoundingBox = {
        x: Math.max(0, Math.min(1, Number(((minX - 4) / viewport.width).toFixed(4)))),
        y: Math.max(0, Math.min(1, Number(((minY - 2) / viewport.height).toFixed(4)))),
        width: Math.max(0.02, Math.min(1, Number(((maxX - minX + 8) / viewport.width).toFixed(4)))),
        height: Math.max(0.015, Math.min(1, Number(((maxY - minY + 6) / viewport.height).toFixed(4)))),
      };

      const charStart = fullText.length;
      fullText += (fullText ? '\n' : '') + lineText;
      const charEnd = fullText.length;

      spanIdx += 1;
      spans.push({
        id: `${docId}-p${pageNum}-s${spanIdx}`,
        docId,
        page: pageNum,
        charStart,
        charEnd,
        bbox,
        text: lineText,
      });
    }
  }

  return { rawText: fullText, pageCount, spans };
}

/**
 * Extracts line spans with virtual bounding boxes from plain-text clinical notes.
 */
export function extractSpansFromPlainText(
  text: string,
  docId: string
): { rawText: string; pageCount: number; spans: TextSpan[] } {
  const lines = text.split(/\r?\n/);
  const spans: TextSpan[] = [];
  let offset = 0;
  let lineNum = 0;
  const linesPerPage = 28;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed) {
      const page = Math.floor(lineNum / linesPerPage) + 1;
      const lineOnPage = lineNum % linesPerPage;
      const charStart = offset;
      const charEnd = offset + rawLine.length;

      spans.push({
        id: `${docId}-p${page}-s${spans.length + 1}`,
        docId,
        page,
        charStart,
        charEnd,
        bbox: {
          x: 0.05,
          y: Number((0.06 + lineOnPage * 0.031).toFixed(4)),
          width: 0.9,
          height: 0.026,
        },
        text: trimmed,
      });
      lineNum += 1;
    }
    offset += rawLine.length + 1;
  }

  const pageCount = Math.max(1, Math.ceil(lineNum / linesPerPage));
  return { rawText: text, pageCount, spans };
}
