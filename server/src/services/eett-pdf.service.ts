import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface PdfEettInput {
  codigo_correlativo?: string;
  codigo_verificacion_qr?: string;
  estado?: string;
  modalidad_compra?: string;
  unidad_operativa?: string;
  codigo_poi_pei?: string;
  dependencia_solicitante?: string;
  nombre_equipo: string;
  cantidad: number;
  unidad_medida?: string;
  categoria_peru_compras?: string;
  objeto_contratacion: string;
  finalidad_publica?: string;
  objetivo_contratacion?: string;
  especificaciones: {
    categoria: string;
    parametro: string;
    requerimiento_minimo: string;
    observacion_tecnica?: string;
  }[];
  garantia_condiciones?: string;
  entregables_y_pruebas?: string;
  plazo_entrega?: string;
  lugar_entrega?: string;
  horario_entrega?: string;
  requisitos_proveedor?: string;
  tiempo_minimo_experiencia?: string;
  requiere_personal_especializado?: string;
  forma_pago_conformidad?: string;
  total_pagos?: string;
  observaciones_contratacion?: string;
  condiciones_anexo?: Record<string, any>;
  solicitante_nombre?: string;
  validador_nombre?: string | null;
  fecha_validacion?: string | Date | null;
  firma_digital_estado?: string;
  firma_digital_sha256?: string | null;
  firma_digital_metadata?: Record<string, any> | null;
  publicBaseUrl?: string;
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

export class EettPdfService {
  static async generateAnexo02PdfBuffer(input: PdfEettInput): Promise<Buffer> {
    const baseUrl = (input.publicBaseUrl || 'https://mesadeayuda.lamolina.edu.pe').replace(/\/+$/, '');
    const verifyCode = input.codigo_verificacion_qr || input.codigo_correlativo || '';
    const qrUrl =
      verifyCode && verifyCode !== 'BORRADOR-ANEXO02' && verifyCode !== 'BORRADOR'
        ? `${baseUrl}/?verifyEett=${encodeURIComponent(verifyCode)}`
        : `${baseUrl}/?verifyEett=`;

    const qrPngBuffer = await QRCode.toBuffer(qrUrl, { width: 160, margin: 1 });
    const escudoPath = resolveEscudoPath();

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 82, bottom: 38, left: 36, right: 36 },
        bufferPages: true,
        info: {
          Title: `Anexo N° 02 - ${input.codigo_correlativo || 'EE.TT.'} - UNALM`,
          Author: 'OTIC UNALM',
          Subject: input.nombre_equipo || 'Especificaciones Técnicas de Contratos Menores',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const PAGE_W = doc.page.width; // 595.28
      const PAGE_H = doc.page.height; // 841.89
      const LEFT = 36;
      const RIGHT = PAGE_W - 36;
      const FULL_W = RIGHT - LEFT; // 523.28
      const BOTTOM_LIMIT = PAGE_H - 46;

      const cond = input.condiciones_anexo || {};
      const uo =
        input.unidad_operativa ||
        '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)';
      const poi = input.codigo_poi_pei || 'AOI00009600027';
      const jefaturaNombre = cond.jefatura_firmante || 'Ing. Jorge Luis Escobar Espinoza';
      const jefaturaCargo =
        cond.jefatura_cargo || 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)';

      let y = 84;

      const drawHeaderOnCurrentPage = (isFirst: boolean) => {
        if (escudoPath) {
          try {
            doc.image(escudoPath, LEFT, 18, { width: 42 });
          } catch {
            // Ignorar si falla lectura de imagen
          }
        }

        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#000000')
          .text('UNIVERSIDAD NACIONAL AGRARIA LA MOLINA', LEFT + 48, 20, {
            width: FULL_W - 110,
            align: 'center',
          });

        doc.fontSize(8.5).text('ANEXO N° 02', LEFT + 48, 33, {
          width: FULL_W - 110,
          align: 'center',
        });

        doc
          .fontSize(8.5)
          .text('ESPECIFICACIONES TÉCNICAS DE CONTRATOS MENORES PARA LA CONTRATACIÓN DE BIENES', LEFT + 48, 44, {
            width: FULL_W - 110,
            align: 'center',
          });

        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#334155')
          .text(
            `Registro: ${input.codigo_correlativo || 'BORRADOR'}   •   Estado: ${input.estado || 'BORRADOR'}`,
            LEFT + 48,
            64,
            { width: FULL_W - 110, align: 'center' }
          );

        if (isFirst) {
          doc.image(qrPngBuffer, RIGHT - 54, 16, { width: 50, height: 50 });
          doc
            .font('Helvetica')
            .fontSize(5.5)
            .fillColor('#475569')
            .text('Check QR', RIGHT - 54, 67, { width: 50, align: 'center' });
        }

        doc
          .moveTo(LEFT, 76)
          .lineTo(RIGHT, 76)
          .lineWidth(1)
          .strokeColor('#000000')
          .stroke();
      };

      const ensureSpace = (neededH: number) => {
        if (y + neededH > BOTTOM_LIMIT) {
          doc.addPage();
          drawHeaderOnCurrentPage(false);
          y = 84;
        }
      };

      const drawSectionBanner = (numLabel: string, title: string) => {
        const h = 18;
        ensureSpace(h + 26);
        doc.rect(LEFT, y, 22, h).fillAndStroke('#f1f5f9', '#000000');
        doc.rect(LEFT + 22, y, FULL_W - 22, h).fillAndStroke('#e2e8f0', '#000000');
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#000000')
          .text(numLabel, LEFT, y + 5, { width: 22, align: 'center' })
          .text(title.toUpperCase(), LEFT + 27, y + 5, { width: FULL_W - 32 });
        y += h;
      };

      const drawTwoColRow = (label: string, value: string, boldVal = false) => {
        const col1W = 165;
        const col2W = FULL_W - col1W;
        const cleanVal = String(value || '—').trim() || '—';

        doc.font('Helvetica-Bold').fontSize(7.5);
        const hLabel = doc.heightOfString(label.toUpperCase(), { width: col1W - 10 });
        doc.font(boldVal ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        const hVal = doc.heightOfString(cleanVal, { width: col2W - 10 });

        const rowH = Math.max(18, Math.max(hLabel, hVal) + 10);
        if (y + rowH > BOTTOM_LIMIT) {
          doc.addPage();
          drawHeaderOnCurrentPage(false);
          y = 84;
        }

        doc.rect(LEFT, y, col1W, rowH).strokeColor('#000000').lineWidth(0.6).stroke();
        doc.rect(LEFT + col1W, y, col2W, rowH).strokeColor('#000000').lineWidth(0.6).stroke();

        doc
          .font('Helvetica-Bold')
          .fontSize(7.3)
          .fillColor('#0f172a')
          .text(label.toUpperCase(), LEFT + 5, y + 5, { width: col1W - 10 });

        doc
          .font(boldVal ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(7.8)
          .fillColor('#000000')
          .text(cleanVal, LEFT + col1W + 5, y + 5, { width: col2W - 10, align: 'justify' });

        y += rowH;
      };

      // Primera página header
      drawHeaderOnCurrentPage(true);

      // Cuadro ADVERTENCIA
      const advTitle = 'ADVERTENCIA';
      const advText =
        'De conformidad con el artículo 20 del Reglamento, el área usuaria es responsable de formular adecuadamente el requerimiento en coordinación con la dependencia encargada de las contrataciones en base a su desempeño y funcionalidad, el cual debe estar previsto en el Cuadro Multianual de Necesidades.';
      doc.font('Helvetica-Oblique').fontSize(7.5);
      const advH = doc.heightOfString(advText, { width: FULL_W - 14 }) + 22;
      doc.rect(LEFT, y, FULL_W, advH).fillAndStroke('#f8fafc', '#000000');
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#000000').text(advTitle, LEFT + 7, y + 5);
      doc.font('Helvetica-Oblique').fontSize(7.5).text(advText, LEFT + 7, y + 15, { width: FULL_W - 14 });
      y += advH + 8;

      // 1. DETALLE DE LA SOLICITUD
      drawSectionBanner('1.', 'DETALLE DE LA SOLICITUD');
      drawTwoColRow('Denominación de la Contratación', input.objeto_contratacion || input.nombre_equipo);
      drawTwoColRow(
        'Finalidad Pública de la Contratación',
        input.finalidad_publica ||
          `La presente contratación tiene por finalidad asegurar la continuidad operativa de ${input.dependencia_solicitante || 'la UNALM'}.`
      );
      drawTwoColRow(
        'Objetivo de la Contratación',
        input.objetivo_contratacion ||
          `Adquirir ${input.nombre_equipo} cumpliendo parámetros técnicos y de calidad para ${input.dependencia_solicitante || 'el área usuaria'}.`
      );
      y += 6;

      // 2. UNIDAD OPERATIVA Y POI/PEI
      drawSectionBanner(
        '2.',
        'DETALLE DEL COLABORADOR QUE COORDINARÁ CON LA DEPENDENCIA ENCARGADA DE LAS CONTRATACIONES Y PROVEEDOR'
      );
      drawTwoColRow('Unidad Operativa', uo);
      drawTwoColRow('Actividad del POI / Acción Estratégica PEI:', poi, true);
      y += 6;

      // 3. CARACTERÍSTICAS DEL BIEN Y ESPECIFICACIONES
      drawSectionBanner('3.', 'CARACTERÍSTICAS DEL BIEN Y CONDICIONES DE LA CONTRATACIÓN');
      const colItemW = 36;
      const colCantW = 46;
      const colUndW = 72;
      const colDescW = FULL_W - colItemW - colCantW - colUndW;

      ensureSpace(18);
      doc.rect(LEFT, y, colItemW, 16).fillAndStroke('#f8fafc', '#000000');
      doc.rect(LEFT + colItemW, y, colCantW, 16).fillAndStroke('#f8fafc', '#000000');
      doc.rect(LEFT + colItemW + colCantW, y, colDescW, 16).fillAndStroke('#f8fafc', '#000000');
      doc.rect(LEFT + colItemW + colCantW + colDescW, y, colUndW, 16).fillAndStroke('#f8fafc', '#000000');

      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor('#000000')
        .text('Ítem', LEFT, y + 4, { width: colItemW, align: 'center' })
        .text('Cant.', LEFT + colItemW, y + 4, { width: colCantW, align: 'center' })
        .text('Descripción del Bien y Parámetros Técnicos Mínimos', LEFT + colItemW + colCantW + 5, y + 4, {
          width: colDescW - 10,
        })
        .text('Unidad Medida', LEFT + colItemW + colCantW + colDescW, y + 4, {
          width: colUndW,
          align: 'center',
        });
      y += 16;

      // Fila resumen del bien
      const descResumen = `${input.nombre_equipo}${input.categoria_peru_compras ? `\nReferencia: ${input.categoria_peru_compras}` : ''}${input.entregables_y_pruebas ? `\nEntregables: ${input.entregables_y_pruebas}` : ''}`;
      doc.font('Helvetica').fontSize(7.8);
      const itemSummaryH = Math.max(24, doc.heightOfString(descResumen, { width: colDescW - 10 }) + 10);
      ensureSpace(itemSummaryH);
      doc.rect(LEFT, y, colItemW, itemSummaryH).strokeColor('#000000').lineWidth(0.6).stroke();
      doc.rect(LEFT + colItemW, y, colCantW, itemSummaryH).stroke();
      doc.rect(LEFT + colItemW + colCantW, y, colDescW, itemSummaryH).stroke();
      doc.rect(LEFT + colItemW + colCantW + colDescW, y, colUndW, itemSummaryH).stroke();

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('1', LEFT, y + 6, { width: colItemW, align: 'center' })
        .text(String(input.cantidad || 1), LEFT + colItemW, y + 6, { width: colCantW, align: 'center' })
        .text(input.unidad_medida || 'Unidad', LEFT + colItemW + colCantW + colDescW, y + 6, {
          width: colUndW,
          align: 'center',
        });
      doc.font('Helvetica-Bold').fontSize(8).text(input.nombre_equipo, LEFT + colItemW + colCantW + 5, y + 5, {
        width: colDescW - 10,
      });
      const afterTitleY = doc.y;
      if (input.categoria_peru_compras || input.entregables_y_pruebas) {
        const subText = [
          input.categoria_peru_compras ? `Referencia: ${input.categoria_peru_compras}` : null,
          input.entregables_y_pruebas ? `Entregables: ${input.entregables_y_pruebas}` : null,
        ]
          .filter(Boolean)
          .join('\n');
        doc
          .font('Helvetica')
          .fontSize(7.2)
          .fillColor('#334155')
          .text(subText, LEFT + colItemW + colCantW + 5, afterTitleY + 1, { width: colDescW - 10 });
      }
      y += Math.max(itemSummaryH, doc.y - y + 6);

      // Tabla detallada de especificaciones técnicas
      if (Array.isArray(input.especificaciones) && input.especificaciones.length > 0) {
        const sCatW = 95;
        const sParW = 115;
        const sObsW = 105;
        const sReqW = FULL_W - sCatW - sParW - sObsW;

        const drawSpecsHeader = () => {
          ensureSpace(16);
          doc.rect(LEFT, y, sCatW, 15).fillAndStroke('#f1f5f9', '#000000');
          doc.rect(LEFT + sCatW, y, sParW, 15).fillAndStroke('#f1f5f9', '#000000');
          doc.rect(LEFT + sCatW + sParW, y, sReqW, 15).fillAndStroke('#f1f5f9', '#000000');
          doc.rect(LEFT + sCatW + sParW + sReqW, y, sObsW, 15).fillAndStroke('#f1f5f9', '#000000');
          doc
            .font('Helvetica-Bold')
            .fontSize(7)
            .fillColor('#000000')
            .text('Categoría', LEFT + 4, y + 4, { width: sCatW - 8 })
            .text('Parámetro', LEFT + sCatW + 4, y + 4, { width: sParW - 8 })
            .text('Requerimiento Técnico Mínimo', LEFT + sCatW + sParW + 4, y + 4, { width: sReqW - 8 })
            .text('Criterio / Verif.', LEFT + sCatW + sParW + sReqW + 4, y + 4, { width: sObsW - 8 });
          y += 15;
        };

        drawSpecsHeader();
        for (const row of input.especificaciones) {
          doc.font('Helvetica').fontSize(7.2);
          const h1 = doc.heightOfString(row.categoria || '', { width: sCatW - 8 });
          const h2 = doc.heightOfString(row.parametro || '', { width: sParW - 8 });
          const h3 = doc.heightOfString(row.requerimiento_minimo || '', { width: sReqW - 8 });
          const h4 = doc.heightOfString(row.observacion_tecnica || '—', { width: sObsW - 8 });
          const rh = Math.max(15, Math.max(h1, h2, h3, h4) + 8);

          if (y + rh > BOTTOM_LIMIT) {
            doc.addPage();
            drawHeaderOnCurrentPage(false);
            y = 84;
            drawSpecsHeader();
          }

          doc.rect(LEFT, y, sCatW, rh).strokeColor('#334155').lineWidth(0.5).stroke();
          doc.rect(LEFT + sCatW, y, sParW, rh).stroke();
          doc.rect(LEFT + sCatW + sParW, y, sReqW, rh).stroke();
          doc.rect(LEFT + sCatW + sParW + sReqW, y, sObsW, rh).stroke();

          doc
            .font('Helvetica-Bold')
            .fontSize(7.1)
            .fillColor('#000000')
            .text(row.categoria || '', LEFT + 4, y + 4, { width: sCatW - 8 })
            .text(row.parametro || '', LEFT + sCatW + 4, y + 4, { width: sParW - 8 });
          doc
            .font('Helvetica')
            .fontSize(7.2)
            .text(row.requerimiento_minimo || '', LEFT + sCatW + sParW + 4, y + 4, { width: sReqW - 8 });
          doc
            .font('Helvetica')
            .fontSize(6.9)
            .fillColor('#334155')
            .text(row.observacion_tecnica || '—', LEFT + sCatW + sParW + sReqW + 4, y + 4, {
              width: sObsW - 8,
            });
          y += rh;
        }
      }
      y += 6;

      // 4. LUGAR, PLAZO Y HORARIO
      drawSectionBanner('4.', 'LUGAR, PLAZO Y HORARIO DE LA PRESTACIÓN');
      drawTwoColRow(
        'Lugar de Entrega',
        input.lugar_entrega ||
          'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina) Referencia (frente al Huerto).'
      );
      drawTwoColRow(
        'Horario de Entrega',
        input.horario_entrega ||
          'El horario del Almacén Central de la UNALM, de Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.'
      );
      drawTwoColRow(
        'Plazo de Entrega',
        input.plazo_entrega ||
          'El plazo de entrega es hasta diez (10) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.'
      );
      y += 6;

      // 5. REQUISITOS MÍNIMOS DEL PROVEEDOR
      drawSectionBanner('5.', 'REQUISITOS MÍNIMOS DEL PROVEEDOR');
      drawTwoColRow(
        'Requisitos del Proveedor',
        input.requisitos_proveedor ||
          'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.\nPertenecer al rubro objeto de la contratación.'
      );
      drawTwoColRow('Tiempo Mínimo de Experiencia', input.tiempo_minimo_experiencia || 'NO APLICA');
      drawTwoColRow('Requiere Personal Especializado', input.requiere_personal_especializado || 'NO APLICA');
      y += 6;

      // 6. CONFORMIDAD Y FORMA DE PAGO
      drawSectionBanner('6.', 'UNIDAD ORGANIZACIONAL QUE OTORGARÁ LA CONFORMIDAD Y FORMA DE PAGO');
      drawTwoColRow('Unidad Operativa', uo);
      drawTwoColRow(
        'Forma de Pago',
        `${input.forma_pago_conformidad || 'El pago único después de cumplir con la entrega del bien, verificación y puesta en marcha del equipo (en caso de ser necesario), capacitación y conformidad respectiva del usuario.'}\nTotal de Pagos: ${input.total_pagos || 'Pago ÚNICO'}\nEl pago se realizará de acuerdo con lo dispuesto en el artículo 67 de la Ley General de Contrataciones Públicas.`
      );
      y += 6;

      // 7. PENALIDADES A APLICAR
      drawSectionBanner('7.', 'PENALIDADES A APLICAR');
      drawTwoColRow(
        'Tipo de Penalidad a Aplicar',
        'En caso de retraso injustificado del contratista en la ejecución de las prestaciones objeto de la contratación, la UNALM le aplica automáticamente una penalidad por mora por cada día de atraso que le sea imputable.'
      );
      drawTwoColRow(
        'Forma de Cálculo y Monto Máximo',
        'Penalidad diaria = (0.10 x monto) / (F x plazo en días), donde para bienes y servicios F = 0.40.\nLa suma de la aplicación de las penalidades por mora y de otras penalidades no pueden exceder el 10% del monto del entregable correspondiente.'
      );
      drawTwoColRow('Otras Penalidades, de corresponder', cond.otras_penalidades || 'NO APLICA');
      y += 6;

      // 8. CONDICIONES COMPLEMENTARIAS
      drawSectionBanner('8.', 'CONDICIONES COMPLEMENTARIAS');
      drawTwoColRow('Embalaje, Rotulación o Etiquetado', cond.embalaje || 'NO APLICA');
      drawTwoColRow(
        'Transporte',
        cond.transporte ||
          'El proveedor será el único responsable del transporte de los bienes, debiendo garantizar que los mismos sean entregados en el Almacén Central en condiciones óptimas, sin daños y en estado nuevo.'
      );
      drawTwoColRow('Acondicionamiento, Montaje e Instalación', cond.acondicionamiento || 'NO APLICA');
      drawTwoColRow('Capacitación o Entrenamiento', cond.capacitacion || 'NO APLICA');
      drawTwoColRow('Visitas y Muestras', cond.visitas_muestras || 'NO APLICA');
      drawTwoColRow('Mantenimiento Preventivo', cond.mantenimiento_preventivo || 'NO APLICA');
      drawTwoColRow('Soporte Técnico', cond.soporte_tecnico || 'NO APLICA');
      drawTwoColRow('Garantía', cond.garantia || input.garantia_condiciones || 'NO APLICA');
      y += 6;

      // 9. OTRAS OBLIGACIONES DE PARTE DEL PROVEEDOR
      drawSectionBanner('9.', 'OTRAS OBLIGACIONES DE PARTE DEL PROVEEDOR');
      drawTwoColRow('Seguros Aplicables', cond.seguros || 'No corresponde');
      drawTwoColRow(
        'Confidencialidad',
        'a) EL CONTRATISTA se compromete a mantener en reserva y a no revelar a terceros, sin previa autorización escrita de la UNALM, toda información suministrada u obtenida durante el procedimiento o ejecución del contrato.\nb) Mantener a perpetuidad reserva absoluta sobre la documentación e información.\nc-e) Prohibida su difusión o uso publicitario sin autorización de LA UNALM.\nf-h) Los entregables derivados son propiedad de LA UNALM, sometiéndose EL CONTRATISTA a la Ley de Protección de Datos Personales y garantizando la integridad de la información.'
      );
      drawTwoColRow(
        'Propiedad Intelectual',
        'a) No usar el nombre de la UNALM sin autorización; los documentos derivados son propiedad exclusiva de LA UNALM.\nb-e) EL CONTRATISTA indemnizará y eximirá de responsabilidad a LA UNALM ante reclamos de propiedad intelectual, procediendo a su costo previa notificación.'
      );
      drawTwoColRow(
        'Seguridad y Salud en el Trabajo',
        'EL CONTRATISTA cumple con la Ley de Seguridad y Salud en el Trabajo, su Reglamento y el Reglamento Interno de SST de LA UNALM; dotando a su personal de implementos de seguridad y seguros vigentes.'
      );
      drawTwoColRow(
        'Garantías (Art. 139)',
        'De acuerdo con el Artículo 139 del Reglamento de la Ley General de Contrataciones Públicas, no se otorga garantía de fiel cumplimiento ni por prestaciones accesorias en contratos menores o iguales a 50 UIT, ni aplica garantía por adelantos directos.'
      );
      drawTwoColRow(
        'Cláusula Anticorrupción y Antisoborno',
        'EL CONTRATISTA declara no haber ofrecido ni efectuado pago o beneficio ilegal y se obliga a mantener conducta proba e íntegra y denunciar actos de corrupción. Su incumplimiento otorga derecho a resolver el contrato y conlleva exclusión de Catálogos Electrónicos de Acuerdo Marco cuando corresponda.'
      );
      drawTwoColRow(
        'Solución de Controversias / Resolución / Riesgos',
        'Solución de Controversias: Conciliación conforme al artículo 81 de la Ley General de Contrataciones Públicas.\nResolución de Contrato: Conforme al artículo 68 de la Ley N° 32069 y artículo 122 de su Reglamento D.S. N° 009-2025-EF.\nGestión de Riesgos: LAS PARTES realizan gestión de riesgos de acuerdo con la orden de compra y finalidad pública.'
      );
      y += 10;

      // BLOQUE DE FIRMAS OFICIAL + SELLO V°B° ARRIBA DE LA LÍNEA CON ESCUDO UNALM
      const signBoxH = 128;
      ensureSpace(signBoxH);
      doc.rect(LEFT, y, FULL_W, signBoxH).strokeColor('#000000').lineWidth(0.8).stroke();
      doc.font('Helvetica').fontSize(8.5).fillColor('#000000').text('Atentamente,', LEFT + 12, y + 8);

      const sigLineY = y + 72;

      // Sello visual institucional CON ESCUDO UNALM ARRIBA de la línea de firma derecha
      if (input.firma_digital_estado && input.firma_digital_estado !== 'PENDIENTE') {
        const stampX = RIGHT - 235;
        const stampY = y + 18;
        const stampW = 215;
        const stampH = 48;
        doc.rect(stampX, stampY, stampW, stampH).fillAndStroke('#ecfdf5', '#15803d');

        if (escudoPath) {
          try {
            doc.image(escudoPath, stampX + 6, stampY + 7, { width: 32 });
          } catch {
            // Ignorar si falla lectura de imagen
          }
        }

        const textX = escudoPath ? stampX + 42 : stampX + 8;
        const textW = escudoPath ? stampW - 48 : stampW - 14;
        const signerText = String(
          input.firma_digital_metadata?.firmanteNombre || input.validador_nombre || 'Especialista OTIC'
        );

        doc
          .font('Helvetica-Bold')
          .fontSize(6.6)
          .fillColor('#166534')
          .text('V°B° / FIRMA DIGITAL OTIC - UNALM', textX, stampY + 5, { width: textW, lineBreak: false });
        doc
          .font('Helvetica-Bold')
          .fontSize(7)
          .fillColor('#0f172a')
          .text(signerText, textX, stampY + 14, { width: textW, ellipsis: true, lineBreak: false });
        doc
          .font('Helvetica')
          .fontSize(6.1)
          .fillColor('#334155')
          .text(`Estado: ${input.firma_digital_estado}`, textX, stampY + 24, { width: textW, lineBreak: false });
        if (input.firma_digital_sha256) {
          doc
            .font('Courier')
            .fontSize(5.7)
            .fillColor('#047857')
            .text(`SHA256: ${String(input.firma_digital_sha256).slice(0, 22)}...`, textX, stampY + 34, {
              width: textW,
              lineBreak: false,
            });
        }
      }

      // Líneas de firma
      doc.moveTo(LEFT + 30, sigLineY).lineTo(LEFT + 225, sigLineY).strokeColor('#000000').lineWidth(0.7).stroke();
      doc.moveTo(RIGHT - 225, sigLineY).lineTo(RIGHT - 30, sigLineY).strokeColor('#000000').lineWidth(0.7).stroke();

      // Textos debajo de la línea izquierda (Jefatura)
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#000000')
        .text(jefaturaNombre, LEFT + 20, sigLineY + 5, { width: 215, align: 'center' });
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#1e293b')
        .text(jefaturaCargo, LEFT + 20, sigLineY + 16, { width: 215, align: 'center' });

      // Textos debajo de la línea derecha (Área Usuaria / Especialista OTIC)
      doc
        .font('Helvetica-Bold')
        .fontSize(7.8)
        .fillColor('#000000')
        .text('V° B° Área Usuaria / Especialista Técnico OTIC', RIGHT - 235, sigLineY + 5, {
          width: 215,
          align: 'center',
        });
      doc
        .font('Helvetica')
        .fontSize(6.9)
        .fillColor('#1e293b')
        .text(
          `${input.solicitante_nombre || 'Solicitante'}${input.validador_nombre ? ` • Validado: ${input.validador_nombre}` : ''}`,
          RIGHT - 235,
          sigLineY + 16,
          { width: 215, align: 'center' }
        );

      // Pie del cuadro de firmas (Nota + Código QR)
      doc
        .font('Helvetica')
        .fontSize(6.7)
        .fillColor('#000000')
        .text(
          'Nota: Este documento deberá contar íntegramente con V° B° y sello del AU o ATE que formula el requerimiento.',
          LEFT + 10,
          y + 112,
          { width: FULL_W - 155, lineBreak: false }
        );

      doc
        .font('Courier')
        .fontSize(6.4)
        .fillColor('#475569')
        .text(`QR: ${verifyCode || 'BORRADOR'}`, RIGHT - 145, y + 112, {
          width: 135,
          align: 'right',
          lineBreak: false,
        });

      // Numeración de páginas sin crear páginas en blanco adicionales
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748b')
          .text(
            `UNALM - OTIC • Anexo N° 02 (${input.codigo_correlativo || 'BORRADOR'}) • Página ${i + 1} de ${range.count}`,
            LEFT,
            PAGE_H - 22,
            { width: FULL_W, align: 'center', lineBreak: false }
          );
      }

      doc.end();
    });
  }
}
