import ExcelJS from 'exceljs';
import { TicketDB } from '../types';
import { formatAttendedBy } from './attended-pdf.service';

export interface AttendedExcelInput {
  tickets: TicketDB[];
  issuerName: string;
  issuerRole: string;
  issuerEmail: string;
  includeCsat: boolean;
  filterSummary: string[];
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

/**
 * Genera un libro Excel (.xlsx) institucional con estilos, bordes, cabecera congelada y autoajuste.
 */
export class AttendedExcelService {
  static async generateAttendedReportWorkbook(input: AttendedExcelInput): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'OTIC UNALM - Mesa de Ayuda';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Requerimientos Atendidos', {
      views: [{ state: 'frozen', ySplit: 6 }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const totalCols = input.includeCsat ? 10 : 9;
    const lastColLetter = String.fromCharCode(64 + totalCols); // 'I' o 'J'

    // Fila 1: Título Institucional
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = sheet.getCell('A1');
    titleCell.value = 'UNIVERSIDAD NACIONAL AGRARIA LA MOLINA — OFICINA DE TECNOLOGÍAS DE LA INFORMACIÓN (OTIC)';
    titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF064E3B' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(1).height = 28;

    // Fila 2: Subtítulo del Informe
    sheet.mergeCells(`A2:${lastColLetter}2`);
    const subCell = sheet.getCell('A2');
    subCell.value = 'INFORME CONSOLIDADO DE REQUERIMIENTOS ATENDIDOS Y RESUELTOS';
    subCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF065F46' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(2).height = 22;

    const nowLima = new Date().toLocaleString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    // Fila 3: Emisión y responsable
    sheet.mergeCells(`A3:E3`);
    sheet.getCell('A3').value = `Generado por: ${input.issuerName} (${input.issuerRole}) — ${input.issuerEmail}`;
    sheet.getCell('A3').font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF1E293B' } };
    sheet.getCell('A3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    sheet.getCell('A3').alignment = { vertical: 'middle', horizontal: 'left' };

    sheet.mergeCells(`F3:${lastColLetter}3`);
    sheet.getCell('F3').value = `Fecha de Emisión (Lima): ${nowLima}   |   Total Registros: ${input.tickets.length}`;
    sheet.getCell('F3').font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
    sheet.getCell('F3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    sheet.getCell('F3').alignment = { vertical: 'middle', horizontal: 'right' };
    sheet.getRow(3).height = 20;

    // Fila 4: Filtros aplicados
    sheet.mergeCells(`A4:${lastColLetter}4`);
    const filtersCell = sheet.getCell('A4');
    filtersCell.value = `Filtros aplicados: ${
      input.filterSummary.length > 0 ? input.filterSummary.join('  •  ') : 'Todos los requerimientos resueltos'
    }`;
    filtersCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF475569' } };
    filtersCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    filtersCell.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(4).height = 18;

    sheet.getRow(5).height = 8;

    const columnDefs: { header: string; width: number; align: 'center' | 'left' }[] = [
      { header: 'N°', width: 6, align: 'center' },
      { header: 'CÓDIGO', width: 18, align: 'center' },
      { header: 'FECHA RES.', width: 14, align: 'center' },
      { header: 'SOLICITANTE', width: 26, align: 'left' },
      { header: 'ÁREA / DEPENDENCIA', width: 30, align: 'left' },
      { header: 'SERVICIO', width: 26, align: 'left' },
      { header: 'ATENDIDO POR (ESPECIALISTA)', width: 28, align: 'left' },
      { header: 'ASUNTO / TÍTULO', width: 32, align: 'left' },
      { header: 'INFORME TÉCNICO / SOLUCIÓN APLICADA', width: 52, align: 'left' },
    ];
    if (input.includeCsat) {
      columnDefs.push({ header: 'CALIFICACIÓN CSAT', width: 16, align: 'center' });
    }

    columnDefs.forEach((col, i) => {
      sheet.getColumn(i + 1).width = col.width;
    });

    // Fila 6: Cabecera de tabla
    const headerRow = sheet.getRow(6);
    headerRow.values = columnDefs.map((c) => c.header);
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF064E3B' } },
        bottom: { style: 'medium', color: { argb: 'FF064E3B' } },
        left: { style: 'thin', color: { argb: 'FF0D9488' } },
        right: { style: 'thin', color: { argb: 'FF0D9488' } },
      };
    });

    sheet.autoFilter = `A6:${lastColLetter}6`;

    const borderThin = {
      top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    };

    if (input.tickets.length === 0) {
      const emptyRow = sheet.addRow(['No se encontraron requerimientos atendidos con los filtros actuales.']);
      sheet.mergeCells(`A7:${lastColLetter}7`);
      emptyRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
      emptyRow.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
      emptyRow.height = 28;
    } else {
      input.tickets.forEach((t, idx) => {
        const atendido = formatAttendedBy(t);
        const rowValues: (string | number)[] = [
          idx + 1,
          t.codigo_correlativo || '-',
          formatLimaDate(t.fecha_resolucion || t.actualizado_en),
          t.solicitante_nombre || '-',
          t.solicitante_dependencia || 'Comunidad UNALM',
          t.categoria_nombre || 'Soporte Técnico',
          atendido,
          t.titulo || '-',
          t.solucion_detalle || 'Incidencia solucionada y conformidad técnica otorgada.',
        ];
        if (input.includeCsat) {
          rowValues.push(t.encuesta_puntuacion ? `${t.encuesta_puntuacion} / 5` : 'Sin calificar');
        }

        const dataRow = sheet.addRow(rowValues);
        const bgArgb = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

        // Calcular altura dinámica en función del texto más largo
        const longestChars = Math.max(
          String(rowValues[7] || '').length / 28,
          String(rowValues[8] || '').length / 46,
          String(rowValues[4] || '').length / 26,
          1.4
        );
        dataRow.height = Math.min(140, Math.max(22, Math.ceil(longestChars) * 14 + 8));

        dataRow.eachCell((cell, colNumber) => {
          const def = columnDefs[colNumber - 1];
          cell.font = {
            name: 'Calibri',
            size: 9.5,
            bold: colNumber === 2 || colNumber === 7,
            color: { argb: colNumber === 2 ? 'FF065F46' : 'FF0F172A' },
          };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
          cell.alignment = {
            vertical: 'top',
            horizontal: def?.align || 'left',
            wrapText: true,
          };
          cell.border = borderThin;
        });
      });

      // Fila resumen inferior
      const footerRow = sheet.addRow([
        '',
        'TOTAL',
        `${input.tickets.length} req.`,
        '',
        '',
        '',
        '',
        '',
        'Reporte oficial generado desde Mesa de Ayuda OTIC UNALM',
        ...(input.includeCsat ? [''] : []),
      ]);
      footerRow.height = 22;
      footerRow.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF064E3B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF064E3B' } },
          bottom: { style: 'thin', color: { argb: 'FF064E3B' } },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      });
    }

    const arrayBuf = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuf);
  }
}
