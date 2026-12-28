import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { TicketDB } from '../types';

export interface AttendedReportPdfInput {
  tickets: TicketDB[];
  issuerName: string;
  issuerRole: string;
  issuerEmail: string;
  issuerDependencia: string;
  filterSummary: string[];
}

function resolveEscudoPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../../client/public/escudo-color.png'),
    path.resolve(__dirname, '../../client/public/escudo-color.png'),
    '/var/www/mesa-ayuda/client/public/escudo-color.png',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function formatLimaDate(value?: string | Date | null): string {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '-';
  }
}

export function formatAttendedBy(ticket: TicketDB): string {
  const primary = ticket.tecnico_nombre?.trim() || 'Sin asignar';
  const supportNames = (ticket.tecnicos_adicionales || [])
    .map((a) => (a.nombre_completo || `${a.nombres || ''} ${a.apellidos || ''}`).trim())
    .filter(Boolean);
  if (supportNames.length > 0) {
    return `${primary} (+ Apoyo: ${supportNames.join(', ')})`;
  }
  return primary;
}

/**
 * Servicio PDFKit para generar el Informe Consolidado de Requerimientos Atendidos y Resueltos (A4 Horizontal).
 */
export class AttendedPdfService {
  static async generateAttendedReportPdf(input: AttendedReportPdfInput): Promise<Buffer> {
    const escudoPath = resolveEscudoPath();

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margins: { top: 28, bottom: 16, left: 28, right: 28 },
        bufferPages: true,
        info: {
          Title: 'Reporte de Requerimientos Atendidos - OTIC UNALM',
          Author: input.issuerName || 'OTIC UNALM',
          Subject: 'Informe Consolidado de Requerimientos Atendidos y Resueltos',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const PAGE_W = doc.page.width; // 841.89
      const PAGE_H = doc.page.height; // 595.28
      const MARGIN_X = 28;
      const CONTENT_W = PAGE_W - MARGIN_X * 2; // 785.89
      const BOTTOM_LIMIT = PAGE_H - 46;

      const COLS = [
        { key: 'num', label: 'N°', width: 28, align: 'center' as const },
        { key: 'codigo', label: 'CÓDIGO', width: 84, align: 'left' as const },
        { key: 'fecha', label: 'FECHA RES.', width: 70, align: 'center' as const },
        { key: 'solicitante', label: 'SOLICITANTE & ÁREA', width: 134, align: 'left' as const },
        { key: 'servicio', label: 'SERVICIO', width: 100, align: 'left' as const },
        { key: 'atendidoPor', label: 'ATENDIDO POR', width: 115, align: 'left' as const },
        { key: 'solucion', label: 'INFORME TÉCNICO / SOLUCIÓN APLICADA', width: 254, align: 'left' as const },
      ];

      const nowLimaDate = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' });
      const nowLimaTime = new Date().toLocaleTimeString('es-PE', {
        timeZone: 'America/Lima',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const drawHeader = (isFirstPage: boolean) => {
        let y = 24;
        if (escudoPath) {
          try {
            doc.image(escudoPath, MARGIN_X, y, { width: 42, height: 42 });
          } catch {
            // Ignorar si falla lectura de escudo
          }
        }

        const textX = escudoPath ? MARGIN_X + 52 : MARGIN_X;
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(
          'UNIVERSIDAD NACIONAL AGRARIA LA MOLINA',
          textX,
          y + 2,
          { width: CONTENT_W - 220 }
        );
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#065f46').text(
          'OFICINA DE TECNOLOGÍAS DE LA INFORMACIÓN Y COMUNICACIONES (OTIC) • MESA DE AYUDA',
          textX,
          y + 16,
          { width: CONTENT_W - 220 }
        );
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
          'INFORME CONSOLIDADO DE REQUERIMIENTOS ATENDIDOS Y RESUELTOS',
          textX,
          y + 29,
          { width: CONTENT_W - 220 }
        );

        // Caja derecha fecha/emisión
        const boxW = 162;
        const boxX = PAGE_W - MARGIN_X - boxW;
        doc.roundedRect(boxX, y, boxW, 40, 4).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text('DOCUMENTO OFICIAL', boxX + 8, y + 5, {
          width: boxW - 16,
          align: 'right',
        });
        doc.font('Helvetica').fontSize(7).fillColor('#334155').text(`Emisión: ${nowLimaDate} ${nowLimaTime}`, boxX + 8, y + 16, {
          width: boxW - 16,
          align: 'right',
        });
        doc.font('Helvetica-Bold').fontSize(7).fillColor('#065f46').text(
          `Total registros: ${input.tickets.length}`,
          boxX + 8,
          y + 27,
          { width: boxW - 16, align: 'right' }
        );

        y += 48;
        doc.moveTo(MARGIN_X, y).lineTo(PAGE_W - MARGIN_X, y).lineWidth(1.2).strokeColor('#0f172a').stroke();
        y += 8;

        if (isFirstPage) {
          const infoBoxH = input.filterSummary.length > 0 ? 44 : 28;
          doc.roundedRect(MARGIN_X, y, CONTENT_W, infoBoxH, 4).fillAndStroke('#f1f5f9', '#cbd5e1');
          doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(
            `Generado por: ${input.issuerName} (${input.issuerRole})`,
            MARGIN_X + 10,
            y + 7,
            { width: 380 }
          );
          doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(
            `Dependencia: ${input.issuerDependencia || 'OTIC UNALM'}  |  Correo: ${input.issuerEmail}`,
            MARGIN_X + 395,
            y + 7,
            { width: CONTENT_W - 405, align: 'right' }
          );

          if (input.filterSummary.length > 0) {
            doc.font('Helvetica-Bold').fontSize(7).fillColor('#065f46').text(
              `Filtros aplicados: ${input.filterSummary.join('  •  ')}`,
              MARGIN_X + 10,
              y + 23,
              { width: CONTENT_W - 20 }
            );
          }

          y += infoBoxH + 8;
        }

        return y;
      };

      const drawTableHeader = (yPos: number): number => {
        const headerH = 22;
        let x = MARGIN_X;
        doc.rect(MARGIN_X, yPos, CONTENT_W, headerH).fillAndStroke('#064e3b', '#064e3b');

        for (const col of COLS) {
          doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff').text(col.label, x + 4, yPos + 7, {
            width: col.width - 8,
            align: col.align,
          });
          x += col.width;
        }
        return yPos + headerH;
      };

      let cursorY = drawHeader(true);
      cursorY = drawTableHeader(cursorY);

      if (input.tickets.length === 0) {
        doc.rect(MARGIN_X, cursorY, CONTENT_W, 38).fillAndStroke('#ffffff', '#cbd5e1');
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#64748b').text(
          'No se encontraron requerimientos atendidos bajo los filtros seleccionados.',
          MARGIN_X + 12,
          cursorY + 13,
          { width: CONTENT_W - 24, align: 'center' }
        );
        cursorY += 38;
      } else {
        input.tickets.forEach((t, idx) => {
          const solicitanteText = `${t.solicitante_nombre || '-'}${t.solicitante_dependencia ? `\n${t.solicitante_dependencia}` : ''}`;
          const servicioText = t.categoria_nombre || 'Soporte Técnico';
          const atendidoText = formatAttendedBy(t);
          const solucionText = `${t.titulo ? `${t.titulo}\n` : ''}${t.solucion_detalle || 'Incidencia solucionada y conformidad técnica otorgada.'}`;

          const cellTexts = [
            String(idx + 1),
            t.codigo_correlativo || '-',
            formatLimaDate(t.fecha_resolucion),
            solicitanteText,
            servicioText,
            atendidoText,
            solucionText,
          ];

          // Medir altura real necesaria para la fila usando exactamente la misma fuente de renderizado
          let maxTextH = 14;
          COLS.forEach((col, cIdx) => {
            const isBold = cIdx === 0 || cIdx === 1 || cIdx === 5;
            doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.2);
            const h = doc.heightOfString(cellTexts[cIdx], { width: col.width - 8 });
            if (h > maxTextH) maxTextH = h;
          });
          const rowH = Math.max(24, maxTextH + 10);

          if (cursorY + rowH > BOTTOM_LIMIT) {
            doc.addPage();
            cursorY = drawHeader(false);
            cursorY = drawTableHeader(cursorY);
          }

          const bgColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
          doc.rect(MARGIN_X, cursorY, CONTENT_W, rowH).fillAndStroke(bgColor, '#cbd5e1');

          let x = MARGIN_X;
          COLS.forEach((col, cIdx) => {
            if (cIdx > 0) {
              doc.moveTo(x, cursorY).lineTo(x, cursorY + rowH).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
            }
            const isBold = cIdx === 0 || cIdx === 1 || cIdx === 5;
            doc
              .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(7.2)
              .fillColor(cIdx === 1 ? '#065f46' : '#0f172a')
              .text(cellTexts[cIdx], x + 4, cursorY + 5, {
                width: col.width - 8,
                align: col.align,
                height: rowH - 6,
              });
            x += col.width;
          });

          cursorY += rowH;
        });
      }

      // Bloque de firmas al final si hay espacio; si no, en página nueva
      if (cursorY + 72 > BOTTOM_LIMIT) {
        doc.addPage();
        cursorY = drawHeader(false) + 12;
      } else {
        cursorY += 28;
      }

      const sigW = 240;
      const leftSigX = MARGIN_X + 70;
      const rightSigX = PAGE_W - MARGIN_X - sigW - 70;

      doc.moveTo(leftSigX, cursorY + 24).lineTo(leftSigX + sigW, cursorY + 24).lineWidth(0.8).strokeColor('#0f172a').stroke();
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(input.issuerName.toUpperCase(), leftSigX, cursorY + 28, {
        width: sigW,
        align: 'center',
      });
      doc.font('Helvetica').fontSize(6.8).fillColor('#475569').text('Responsable de Emisión / Especialista', leftSigX, cursorY + 38, {
        width: sigW,
        align: 'center',
      });

      doc.moveTo(rightSigX, cursorY + 24).lineTo(rightSigX + sigW, cursorY + 24).lineWidth(0.8).strokeColor('#0f172a').stroke();
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text('V°B° MESA DE AYUDA / JEFATURA OTIC', rightSigX, cursorY + 28, {
        width: sigW,
        align: 'center',
      });
      doc.font('Helvetica').fontSize(6.8).fillColor('#475569').text('Universidad Nacional Agraria La Molina', rightSigX, cursorY + 38, {
        width: sigW,
        align: 'center',
      });

      // Numeración de páginas (sin desbordar el margen inferior para no generar páginas en blanco)
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        const prevBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(
          `Mesa de Ayuda Institucional OTIC - UNALM  |  Página ${i + 1} de ${range.count}`,
          MARGIN_X,
          PAGE_H - 26,
          { width: CONTENT_W, align: 'center', lineBreak: false }
        );
        doc.page.margins.bottom = prevBottomMargin;
      }

      doc.end();
    });
  }
}
