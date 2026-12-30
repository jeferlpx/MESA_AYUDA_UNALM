import { Response } from 'express';
import crypto from 'crypto';
import { dbPool } from '../config/db';
import { TicketModel } from '../models/ticket.model';
import { UserModel } from '../models/user.model';
import { CategoryModel } from '../models/category.model';
import { ConfigModel } from '../models/config.model';
import { EmailService } from '../services/email.service';
import { AttendedPdfService } from '../services/attended-pdf.service';
import { AttendedExcelService } from '../services/attended-excel.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { getUserRoles, hasAnyRole, parsePositiveInt } from '../middlewares/security.middleware';
import { generateTicketCode, isDuplicateTicketCodeError } from '../utils/ticketCode';
import { formatInventoryCodes } from '../utils/inventoryCodes';
import { verifyCsatEmailToken } from '../utils/csatToken';
import { calculatePriority, calculateSLADeadlines } from '../utils/sla';
import { TicketStatus, TicketImpact, TicketUrgency, TicketComplejidad, TicketDB, UserTokenPayload } from '../types';

const ALLOWED_IMPACTS: TicketImpact[] = ['BAJO', 'MEDIO', 'ALTO'];
const ALLOWED_URGENCIES: TicketUrgency[] = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'];
const ALLOWED_TYPES = ['INCIDENTE', 'SOLICITUD_SERVICIO', 'MANTENIMIENTO_PREVENTIVO', 'MANTENIMIENTO_CORRECTIVO'];

function assertTicketAccess(user: UserTokenPayload, ticket: TicketDB): string | null {
  const roles = getUserRoles(user);
  if (roles.includes('ADMIN') || roles.includes('ESTADISTICA')) return null;

  const isTechOnly =
    roles.some((r) => ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'].includes(r)) &&
    !roles.some((r) => ['MESA_AYUDA', 'MESA_AYUDA_SG', 'SUPERVISOR', 'SUPERVISOR_SG'].includes(r));

  if (roles.every((r) => r === 'SOLICITANTE')) {
    return ticket.solicitante_id === user.id ? null : 'No tiene permiso para acceder a este ticket';
  }

  if (isTechOnly) {
    const isAssigned =
      ticket.tecnico_id === user.id ||
      Boolean(ticket.tecnicos_asignados && ticket.tecnicos_asignados.some((a) => a.id === user.id));
    if (!isAssigned) {
      return 'No tiene permiso para acceder a tickets no asignados a su persona';
    }
  }

  const hasOtic = roles.some((r) => ['MESA_AYUDA', 'SUPERVISOR', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO'].includes(r));
  const hasSG = roles.some((r) => ['MESA_AYUDA_SG', 'SUPERVISOR_SG', 'TECNICO_SG'].includes(r));

  if (ticket.modulo === 'OTIC' && !hasOtic && ticket.solicitante_id !== user.id) {
    return 'Este ticket corresponde al área de OTIC';
  }
  if (ticket.modulo === 'SERVICIOS_GENERALES' && !hasSG && ticket.solicitante_id !== user.id) {
    return 'Este ticket corresponde al área de Servicios Generales e Infraestructura';
  }

  return null;
}

export class TicketController {
  static async getPublicCsatInfo(req: AuthenticatedRequest, res: Response) {
    try {
      const token = String(req.params.token || '').trim();
      if (!token) return res.status(400).json({ success: false, message: 'Token requerido' });

      const payload = verifyCsatEmailToken(token);
      const ticket = await TicketModel.findById(payload.ticketId);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket no encontrado' });
      }

      return res.json({
        success: true,
        data: {
          ticketId: ticket.id,
          codigo_correlativo: ticket.codigo_correlativo,
          titulo: ticket.titulo,
          tecnico_nombre: ticket.tecnico_nombre || 'Especialista OTIC',
          solicitante_nombre: ticket.solicitante_nombre || 'Solicitante',
          preselectedScore: payload.score,
          puntuacionActual: ticket.encuesta_puntuacion || null,
          comentarioActual: ticket.encuesta_comentario || '',
        },
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: 'Enlace de calificación inválido o expirado' });
    }
  }

  static async submitPublicCsat(req: AuthenticatedRequest, res: Response) {
    try {
      const { token, score, comentario } = req.body || {};
      if (!token) return res.status(400).json({ success: false, message: 'Token requerido' });

      const payload = verifyCsatEmailToken(String(token));
      const ticket = await TicketModel.findById(payload.ticketId);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket no encontrado' });
      }

      const finalScore = score !== undefined ? Math.min(5, Math.max(1, Math.round(Number(score) || payload.score))) : payload.score;
      await TicketModel.submitSatisfactionSurvey({
        ticketId: ticket.id,
        tecnicoId: ticket.tecnico_id || payload.tecnicoId || undefined,
        solicitanteId: ticket.solicitante_id || payload.solicitanteId,
        puntuacion: finalScore,
        comentario: comentario ? String(comentario).trim().slice(0, 1000) : undefined,
      });

      await TicketModel.logAudit({
        ticketId: ticket.id,
        usuarioId: ticket.solicitante_id,
        accion: 'ENCUESTA_SATISFACCION',
        valorNuevo: `${finalScore} estrellas vía correo (1 clic)${comentario ? ` - "${String(comentario).trim().slice(0, 200)}"` : ''}`,
        ipOrigen: req.ip,
      });

      return res.json({
        success: true,
        message: `Calificación de ${finalScore} estrellas registrada exitosamente`,
        data: {
          codigo_correlativo: ticket.codigo_correlativo,
          titulo: ticket.titulo,
          tecnico_nombre: ticket.tecnico_nombre || 'Especialista OTIC',
          puntuacion: finalScore,
          comentario: comentario ? String(comentario).trim() : (ticket.encuesta_comentario || ''),
        },
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: 'No se pudo registrar la calificación. Enlace inválido o expirado.' });
    }
  }

  static async listTickets(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const { estado, categoriaId, tecnicoId, search, prioridad, modulo, canal_origen, excluir_canal_origen } = req.query;

      const tickets = await TicketModel.searchTickets({
        userRole: req.user.rol,
        userId: req.user.id,
        modulo: modulo as any,
        estado: estado as TicketStatus,
        categoriaId: categoriaId ? parseInt(categoriaId as string, 10) : undefined,
        tecnicoId: tecnicoId ? parseInt(tecnicoId as string, 10) : undefined,
        searchQuery: search as string,
        prioridad: prioridad as string,
        canalOrigen: canal_origen as string,
        excluirCanalOrigen: excluir_canal_origen as string,
      });

      return res.json({
        success: true,
        data: tickets,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al listar los tickets' });
    }
  }

  /** Resuelve la lista filtrada de tickets atendidos compartida entre PDF y Excel. */
  private static async resolveAttendedReportData(req: AuthenticatedRequest) {
    const user = req.user!;
    const { search, filterRating, categoriaId, tecnicoId, dateFrom, dateTo, modulo } = req.body || {};
    const roles = getUserRoles(user);
    const isTechOnly =
      roles.some((r) => ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'].includes(r)) &&
      !roles.some((r) => ['ADMIN', 'ESTADISTICA', 'MESA_AYUDA', 'MESA_AYUDA_SG', 'SUPERVISOR', 'SUPERVISOR_SG'].includes(r));

    const parsedCatId = categoriaId ? parsePositiveInt(categoriaId) : undefined;
    const parsedTecId = isTechOnly ? user.id : (tecnicoId ? parsePositiveInt(tecnicoId) : undefined);

    const allResolved = await TicketModel.searchTickets({
      userRole: user.rol,
      userId: user.id,
      modulo: modulo && modulo !== 'ALL' ? modulo : undefined,
      estado: 'RESUELTO',
      categoriaId: parsedCatId || undefined,
      tecnicoId: parsedTecId || undefined,
    });

    const toLimaYmd = (dVal?: string | Date | null): string => {
      if (!dVal) return '';
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Lima',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(dVal));
      } catch {
        return '';
      }
    };

    const q = String(search || '').trim().toLowerCase();
    const filtered = allResolved.filter((t) => {
      if (isTechOnly) {
        const assigned =
          t.tecnico_id === user.id ||
          Boolean(t.tecnicos_asignados && t.tecnicos_asignados.some((a) => a.id === user.id));
        if (!assigned) return false;
      }

      if (q) {
        const hay = [
          t.codigo_correlativo,
          t.titulo,
          t.solicitante_nombre,
          t.solicitante_dependencia,
          t.categoria_nombre,
          t.tecnico_nombre,
          t.solucion_detalle,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filterRating === 'RATED' && !(t.encuesta_puntuacion && t.encuesta_puntuacion > 0)) return false;
      if (filterRating === 'UNRATED' && t.encuesta_puntuacion && t.encuesta_puntuacion > 0) return false;
      if (filterRating === '5_STAR' && t.encuesta_puntuacion !== 5) return false;

      if (dateFrom || dateTo) {
        const ymd = toLimaYmd(t.fecha_resolucion || t.actualizado_en);
        if (!ymd) return false;
        if (dateFrom && ymd < String(dateFrom)) return false;
        if (dateTo && ymd > String(dateTo)) return false;
      }

      return true;
    });

    const filterSummary: string[] = [];
    if (dateFrom || dateTo) {
      filterSummary.push(`Rango: ${dateFrom || 'Inicio'} a ${dateTo || 'Hoy'}`);
    }
    if (parsedCatId && filtered[0]?.categoria_nombre) {
      filterSummary.push(`Servicio: ${filtered[0].categoria_nombre}`);
    }
    if (parsedTecId) {
      const tecName = filtered.find((x) => x.tecnico_id === parsedTecId)?.tecnico_nombre;
      filterSummary.push(`Especialista: ${tecName || (isTechOnly ? `${user.nombres} ${user.apellidos}` : `ID #${parsedTecId}`)}`);
    }
    if (q) filterSummary.push(`Búsqueda: "${search}"`);
    if (filterRating && filterRating !== 'ALL') filterSummary.push(`Calificación: ${filterRating}`);

    const todayStr = toLimaYmd(new Date()) || new Date().toISOString().slice(0, 10);
    return { filtered, filterSummary, todayStr, isTechOnly };
  }

  static async downloadAttendedReportPdf(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const { filtered, filterSummary, todayStr } = await TicketController.resolveAttendedReportData(req);

      const pdfBuffer = await AttendedPdfService.generateAttendedReportPdf({
        tickets: filtered,
        issuerName: `${req.user.nombres} ${req.user.apellidos}`.trim(),
        issuerRole: req.user.rol,
        issuerEmail: req.user.email,
        issuerDependencia: 'Oficina de Tecnologías de la Información (OTIC)',
        filterSummary,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="reporte_atendidos_UNALM_${todayStr}.pdf"`);
      return res.send(pdfBuffer);
    } catch (error: any) {
      console.error('[TicketController.downloadAttendedReportPdf] Error:', error);
      return res.status(500).json({ success: false, message: 'Error al generar el PDF del reporte de atendidos' });
    }
  }

  static async downloadAttendedReportExcel(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const { filtered, filterSummary, todayStr, isTechOnly } = await TicketController.resolveAttendedReportData(req);

      const xlsxBuffer = await AttendedExcelService.generateAttendedReportWorkbook({
        tickets: filtered,
        issuerName: `${req.user.nombres} ${req.user.apellidos}`.trim(),
        issuerRole: req.user.rol,
        issuerEmail: req.user.email,
        includeCsat: !isTechOnly,
        filterSummary,
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="reporte_atendidos_UNALM_${todayStr}.xlsx"`);
      return res.send(xlsxBuffer);
    } catch (error: any) {
      console.error('[TicketController.downloadAttendedReportExcel] Error:', error);
      return res.status(500).json({ success: false, message: 'Error al generar el Excel del reporte de atendidos' });
    }
  }

  static async getTicketDetail(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      }
      const ticket = await TicketModel.findById(id);

      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket no encontrado' });
      }

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      // Presencia de revisión técnica: si el especialista asignado abre "Ver Detalle" por primera vez,
      // registramos automáticamente la fecha/hora exacta y el hito en la línea de vida (trazabilidad).
      const actorId = req.user.id;
      const isAssignedSpecialist =
        ticket.tecnico_id === actorId ||
        Boolean((ticket as any).tecnicos_asignados?.some((a: any) => a.id === actorId)) ||
        Boolean((ticket as any).tecnicos_adicionales?.some((a: any) => a.id === actorId));

      if (
        isAssignedSpecialist &&
        !(ticket as any).fecha_revision_tecnico &&
        !['REPORTADO', 'OBSERVADO'].includes(ticket.estado)
      ) {
        try {
          const [upd]: any = await dbPool.query(
            `UPDATE tickets
             SET fecha_revision_tecnico = NOW()
             WHERE id = ? AND fecha_revision_tecnico IS NULL`,
            [id]
          );
          if (upd && upd.affectedRows > 0) {
            (ticket as any).fecha_revision_tecnico = new Date().toISOString();
            await TicketModel.logAudit({
              ticketId: id,
              usuarioId: actorId,
              accion: 'REVISION_TECNICO',
              campoModificado: 'fecha_revision_tecnico',
              valorNuevo: 'El especialista técnico ingresó a revisar el detalle del requerimiento asignado.',
              ipOrigen: req.ip,
            });
          }
        } catch (revErr) {
          console.warn('[TicketController.getTicketDetail revision tracking]:', revErr);
        }
      }

      const comments = await TicketModel.getComments(id, req.user.rol);
      const rawAttachments = await TicketModel.getAttachments(id);
      const auditLogs = await TicketModel.getAuditLogs(id);

      const normalizedAttachments = rawAttachments.map((a) => {
        let webPath = (a.ruta_servidor || '').replace(/\\/g, '/');
        const idx = webPath.indexOf('uploads/');
        if (idx !== -1) {
          webPath = webPath.substring(idx);
        } else if (a.nombre_guardado) {
          webPath = `uploads/${a.nombre_guardado}`;
        }
        return {
          ...a,
          ruta_servidor: webPath,
          ruta_archivo: webPath,
        };
      });

      const historial = auditLogs.map((log) => {
        let evento = 'Registro en Línea de Vida';
        let detalles = log.valor_nuevo || '';

        switch (log.accion) {
          case 'CREACION_TICKET':
            evento = 'Creación del Requerimiento';
            detalles = log.valor_nuevo || 'Apertura y registro inicial del ticket en el sistema.';
            break;
          case 'ASIGNACION_TECNICO':
            evento = 'Asignación de Especialista';
            detalles = log.valor_nuevo || 'Requerimiento asignado a especialista técnico.';
            break;
          case 'REVISION_TECNICO':
            evento = 'Revisión Técnica Iniciada';
            detalles = log.valor_nuevo || 'El especialista técnico revisó el detalle del requerimiento asignado.';
            break;
          case 'DERIVACION_TICKET':
            evento = 'Pase / Derivación con Bitácora';
            detalles = log.valor_nuevo || 'El requerimiento fue derivado a otro especialista técnico.';
            break;
          case 'CAMBIO_ESTADO':
            if (log.valor_nuevo === 'RESUELTO' || log.valor_nuevo?.startsWith('RESUELTO')) {
              evento = 'Resolución del Requerimiento';
              const solDetalle = ticket.solucion_detalle?.trim() || '';
              if (log.valor_nuevo?.includes('Informe Técnico:') || log.valor_nuevo?.includes('Informe:')) {
                detalles = log.valor_anterior ? `${log.valor_anterior} → ${log.valor_nuevo}` : log.valor_nuevo;
              } else if (solDetalle) {
                detalles = `${log.valor_anterior ? `${log.valor_anterior} → ` : ''}RESUELTO\nInforme Técnico: ${solDetalle}`;
              } else {
                detalles = log.valor_anterior ? `${log.valor_anterior} → ${log.valor_nuevo}` : `Estado: ${log.valor_nuevo}`;
              }
            } else {
              evento = 'Cambio de Estado';
              detalles = log.valor_anterior ? `${log.valor_anterior} → ${log.valor_nuevo}` : `Estado: ${log.valor_nuevo}`;
            }
            break;
          case 'ADJUNTAR_ARCHIVO':
            evento = 'Archivo Adjuntado';
            detalles = log.valor_nuevo || 'Nuevo documento o evidencia adjuntada.';
            break;
          case 'COMENTARIO_PUBLICO':
            evento = 'Mensaje Registrado';
            detalles = log.valor_nuevo || 'Comentario de comunicación en el requerimiento.';
            break;
          case 'COMENTARIO_INTERNO':
            evento = 'Nota Técnica Interna';
            detalles = log.valor_nuevo || 'Nota interna de coordinación técnica registrada.';
            break;
          case 'REAPERTURA_TICKET':
            evento = 'Reapertura del Requerimiento';
            if (log.valor_nuevo) {
              detalles = log.valor_nuevo.replace(/^ASIGNADO\s*-\s*Motivo:\s*/i, 'Motivo: ');
            } else {
              detalles = 'Ticket reabierto para atención técnica complementaria.';
            }
            break;
          default:
            evento = log.accion ? log.accion.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ') : 'Evento';
            detalles = log.valor_nuevo || (log.campo_modificado ? `Campo modificado: ${log.campo_modificado}` : '');
            break;
        }

        return {
          id: log.id,
          ticket_id: log.ticket_id,
          evento,
          detalles,
          usuario_id: log.usuario_id,
          usuario_nombre: log.usuario_nombre,
          usuario_rol: log.usuario_rol,
          accion: log.accion,
          campo_modificado: log.campo_modificado,
          valor_anterior: log.valor_anterior,
          valor_nuevo: log.valor_nuevo,
          fecha: log.fecha,
          creado_en: log.fecha,
        };
      });

      return res.json({
        success: true,
        data: {
          ticket,
          comments,
          attachments: normalizedAttachments,
          adjuntos: normalizedAttachments,
          auditLogs,
          historial,
        },
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al obtener detalle del ticket' });
    }
  }

  static async getEquipmentHistory(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const inventoryNumber = req.params.inventoryNumber;
      if (!inventoryNumber || !inventoryNumber.trim() || inventoryNumber.trim().length > 64) {
        return res.status(400).json({ success: false, message: 'Número de inventario inválido' });
      }

      const tickets = await TicketModel.getHistoryByEquipment(inventoryNumber);
      const isSolicitanteOnly = getUserRoles(req.user).every((r) => r === 'SOLICITANTE');
      const sanitized = isSolicitanteOnly
        ? tickets.map(({ solicitante_email, solicitante_telefono, tecnico_email, tecnico_telefono, ...rest }: any) => rest)
        : tickets;

      return res.json({
        success: true,
        data: sanitized,
      });
    } catch (error: any) {
      console.error('[getEquipmentHistory Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar historial de atenciones del bien' });
    }
  }

  static async getEquipmentSummary(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const search = (req.query.search as string) || '';
      const modulo = (req.query.modulo as string) || '';
      const estado = (req.query.estado as string) || '';

      const items = await TicketModel.getEquipmentSummary({ search, modulo, estado });
      return res.json({
        success: true,
        data: items,
      });
    } catch (error: any) {
      console.error('[getEquipmentSummary Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar resumen de bienes institucionales' });
    }
  }

  static async createTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const {
        titulo,
        descripcion,
        tipo,
        impacto,
        urgencia,
        categoriaId,
        ubicacionOficina,
        referenciaUbicacion,
        contactoLocal,
        horarioAcceso,
        subtipoIntervencion,
        datosVehiculares,
        materialesUsados,
        esEquipo,
        es_equipo,
        numeroInventario,
        numero_inventario,
        solicitanteId,
        solicitante_id,
        tecnicoId,
        tecnico_id,
        esEmergencia,
        es_emergencia,
        justificacionEmergencia,
        justificacion_emergencia,
        canalOrigen,
        canal_origen,
      } = req.body;

      const isEquipoFinal = esEquipo === true || esEquipo === 'true' || es_equipo === true || es_equipo === 'true';
      const rawInv = numeroInventario ? String(numeroInventario) : (numero_inventario ? String(numero_inventario) : '');
      const numInventarioFinal = isEquipoFinal ? formatInventoryCodes(rawInv) : null;

      const isEmergenciaFinal =
        esEmergencia === true ||
        esEmergencia === 'true' ||
        es_emergencia === true ||
        es_emergencia === 'true' ||
        es_emergencia === 1 ||
        es_emergencia === '1';

      const justificacionEmergenciaFinal =
        (justificacionEmergencia ? String(justificacionEmergencia).trim() : (justificacion_emergencia ? String(justificacion_emergencia).trim() : '')) || null;

      // Validación estricta: Si es de emergencia / regularización, debe tener justificación
      if (isEmergenciaFinal && (!justificacionEmergenciaFinal || justificacionEmergenciaFinal.length < 5)) {
        return res.status(400).json({
          success: false,
          message: 'Debe ingresar una justificación detallada (mínimo 5 caracteres) para registrar el ticket de emergencia / regularización.',
        });
      }

      if (!titulo || !descripcion || !categoriaId) {
        return res.status(400).json({ success: false, message: 'Título, descripción y categoría de servicio son requeridos' });
      }

      if (String(titulo).trim().length > 250 || String(descripcion).trim().length > 10000) {
        return res.status(400).json({ success: false, message: 'El título o la descripción exceden la longitud máxima permitida' });
      }

      const parsedCatId = parsePositiveInt(categoriaId);
      if (!parsedCatId) {
        return res.status(400).json({ success: false, message: 'Categoría de servicio inválida' });
      }

      const category = await CategoryModel.findById(parsedCatId);
      if (!category) {
        return res.status(404).json({ success: false, message: 'La categoría de servicio no existe' });
      }

      const moduloTicket = category.modulo || 'OTIC';
      const isSG = moduloTicket === 'SERVICIOS_GENERALES';

      const ticketImpact: TicketImpact = ALLOWED_IMPACTS.includes(impacto) ? impacto : 'MEDIO';
      const ticketUrgency: TicketUrgency = ALLOWED_URGENCIES.includes(urgencia)
        ? urgencia
        : (isEmergenciaFinal ? 'ALTA' : 'MEDIA');
      const ticketTipo = ALLOWED_TYPES.includes(tipo) ? tipo : 'INCIDENTE';
      const prioridad = calculatePriority(ticketImpact, ticketUrgency);

      // Si es Servicios Generales, no se aplican SLAs
      const { fechaLimiteRespuesta, fechaLimiteResolucion } = isSG
        ? { fechaLimiteRespuesta: null, fechaLimiteResolucion: null }
        : calculateSLADeadlines(
            category.sla_horas_respuesta,
            category.sla_horas_resolucion,
            prioridad
          );

      // Permisos para crear en representación de otro solicitante
      const userRoles = req.user.roles || [req.user.rol];
      const canManageTickets = userRoles.some((r) =>
        ['MESA_AYUDA', 'MESA_AYUDA_SG', 'ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'].includes(r)
      );

      let finalSolicitanteId = req.user.id;
      const rawSolId = solicitanteId || solicitante_id;
      if (canManageTickets && rawSolId) {
        const parsedSol = parseInt(String(rawSolId), 10);
        if (!isNaN(parsedSol) && parsedSol > 0) {
          finalSolicitanteId = parsedSol;
        }
      }

      // REGLA: El derivar automáticamente no debe estar activado por defecto.
      // Solo se auto-asigna si la opción está activada desde la configuración por el Admin General.
      const isAutoAssign = await ConfigModel.isAutoAssignEnabled();
      let finalTecnicoId = isAutoAssign ? (category.tecnico_defecto_id || null) : null;
      
      const rawTecId = tecnicoId || tecnico_id;
      if (canManageTickets && rawTecId) {
        const parsedTec = parseInt(String(rawTecId), 10);
        if (!isNaN(parsedTec) && parsedTec > 0) {
          finalTecnicoId = parsedTec;
        }
      }

      const finalCanalOrigen = canalOrigen || canal_origen || (isEmergenciaFinal ? 'TELEFONO' : 'PORTAL_WEB');

      // Sincronizar automáticamente celular, anexo y centro de labores en el perfil del usuario si se enviaron
      try {
        const uPhone = req.body.telefono;
        const uAnexo = req.body.anexo;
        const uDep = req.body.facultadDependencia || (ubicacionOficina && !ubicacionOficina.includes('#N/D') ? ubicacionOficina : undefined);
        if (uPhone || uAnexo || uDep) {
          await UserModel.updateProfile(finalSolicitanteId, {
            telefono: uPhone ? String(uPhone).trim() : undefined,
            anexo: uAnexo ? String(uAnexo).trim() : undefined,
            facultadDependencia: uDep ? String(uDep).trim() : undefined,
          });
        }
      } catch (profileSyncErr) {
        console.warn('[TicketController.createTicket] Warning al sincronizar perfil de usuario:', profileSyncErr);
      }

      // Reintento automático ante colisión concurrente de codigo_correlativo (ER_DUP_ENTRY)
      let codigoCorrelativo = '';
      let newTicketId = 0;
      const maxInsertAttempts = 5;
      for (let attempt = 0; attempt < maxInsertAttempts; attempt += 1) {
        codigoCorrelativo = await generateTicketCode(moduloTicket, attempt);
        try {
          newTicketId = await TicketModel.createTicket({
            codigoCorrelativo,
            modulo: moduloTicket,
            titulo: String(titulo).trim().slice(0, 200),
            descripcion: String(descripcion).trim(),
            tipo: ticketTipo,
            prioridad,
            impacto: ticketImpact,
            urgencia: ticketUrgency,
            complejidad: 'BAJA',
            solicitanteId: finalSolicitanteId,
            tecnicoId: finalTecnicoId,
            categoriaId: category.id,
            ubicacionOficina: ubicacionOficina ? String(ubicacionOficina).trim().slice(0, 150) : undefined,
            referenciaUbicacion: referenciaUbicacion ? String(referenciaUbicacion).trim().slice(0, 255) : undefined,
            contactoLocal: contactoLocal || null,
            horarioAcceso: horarioAcceso || null,
            subtipoIntervencion: subtipoIntervencion || null,
            datosVehiculares: datosVehiculares || null,
            materialesUsados: materialesUsados || null,
            canalOrigen: finalCanalOrigen,
            fechaLimiteRespuesta,
            fechaLimiteResolucion,
            esEquipo: isEquipoFinal,
            numeroInventario: numInventarioFinal,
            esEmergencia: isEmergenciaFinal,
            justificacionEmergencia: justificacionEmergenciaFinal,
            creadoPorId: canManageTickets && finalSolicitanteId !== req.user.id ? req.user.id : null,
          });
          break;
        } catch (insertErr) {
          if (isDuplicateTicketCodeError(insertErr) && attempt < maxInsertAttempts - 1) {
            console.warn(
              `[TicketController.createTicket] Colisión concurrente en ${codigoCorrelativo}; reintentando (${attempt + 1}/${maxInsertAttempts})`
            );
            continue;
          }
          throw insertErr;
        }
      }

      // Procesar archivos adjuntos si vienen en la petición (soporte múltiple con deduplicación)
      let rawFiles: Express.Multer.File[] = [];
      if (req.files && Array.isArray(req.files)) {
        rawFiles = req.files;
      } else if (req.file) {
        rawFiles = [req.file];
      }

      const seenFiles = new Set<string>();
      const uploadedFiles = rawFiles.filter((f) => {
        const key = `${f.originalname}_${f.size}`;
        if (seenFiles.has(key)) return false;
        seenFiles.add(key);
        return true;
      });

      for (const f of uploadedFiles) {
        await TicketModel.addAttachment({
          ticketId: newTicketId,
          nombreOriginal: f.originalname,
          nombreGuardado: f.filename,
          rutaServidor: f.path.replace(/\\/g, '/'),
          tamanoBytes: f.size,
          mimeType: f.mimetype,
          subidoPorId: req.user.id,
        });

        await TicketModel.logAudit({
          ticketId: newTicketId,
          usuarioId: req.user.id,
          accion: 'ADJUNTAR_ARCHIVO',
          valorNuevo: `Archivo inicial: ${f.originalname}`,
          ipOrigen: req.ip,
        });
      }

      // Log de auditoría
      if (isEmergenciaFinal) {
        await TicketModel.logAudit({
          ticketId: newTicketId,
          usuarioId: req.user.id,
          accion: 'CREACION_TICKET',
          valorNuevo: `🚨 TICKET DE EMERGENCIA / REGULARIZACIÓN (${codigoCorrelativo}) registrado por ${req.user.nombres} ${req.user.apellidos} vía ${finalCanalOrigen}. Justificación: ${justificacionEmergenciaFinal}`,
          ipOrigen: req.ip,
        });
      } else {
        await TicketModel.logAudit({
          ticketId: newTicketId,
          usuarioId: req.user.id,
          accion: 'CREACION_TICKET',
          valorNuevo: `${codigoCorrelativo} (${titulo})${referenciaUbicacion ? ` - Ref: ${referenciaUbicacion}` : ''}`,
          ipOrigen: req.ip,
        });
      }

      if (finalTecnicoId) {
        await TicketModel.logAudit({
          ticketId: newTicketId,
          usuarioId: req.user.id,
          accion: 'ASIGNACION_TECNICO',
          valorNuevo: `Asignado directamente en creación a especialista técnico ID ${finalTecnicoId}`,
          ipOrigen: req.ip,
        });
      }

      // Disparar notificaciones por correo de forma asíncrona no bloqueante
      (async () => {
        try {
          const solicitanteUser = await UserModel.findById(finalSolicitanteId);
          if (solicitanteUser) {
            EmailService.notificarCreacionTicket(
              {
                id: newTicketId,
                codigo_correlativo: codigoCorrelativo,
                titulo,
                descripcion,
                categoria_nombre: category.nombre,
                urgencia: ticketUrgency,
              },
              {
                nombres: solicitanteUser.nombres,
                apellidos: solicitanteUser.apellidos,
                email: solicitanteUser.email,
                facultadDependencia: solicitanteUser.facultad_dependencia,
              }
            ).catch((err) => console.error('[EmailService createTicket error]:', err));
          }
        } catch (err) {
          console.error('[EmailService createTicket background error]:', err);
        }
      })();

      return res.status(201).json({
        success: true,
        message: isEmergenciaFinal
          ? 'Ticket de Emergencia / Regularización registrado y puesto en cola exitosamente'
          : 'Ticket de requerimiento creado exitosamente',
        data: {
          id: newTicketId,
          codigoCorrelativo,
          titulo,
          categoriaNombre: category.nombre,
          urgencia: ticketUrgency,
          fechaApertura: new Date().toISOString(),
          fechaLimiteResolucion: fechaLimiteResolucion ? fechaLimiteResolucion.toISOString() : null,
          esEmergencia: isEmergenciaFinal,
        },
      });
    } catch (error: any) {
      console.error('[createTicket Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al registrar el ticket' });
    }
  }

  static async changeStatus(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { estado, solucionDetalle, comentario, materialesUsados, materialesSobrantes } = req.body;

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      if (getUserRoles(req.user).every((r) => r === 'SOLICITANTE')) {
        return res.status(403).json({ success: false, message: 'No tiene permisos para cambiar el estado de este ticket' });
      }

      // Validar estados permitidos
      const estadoAnterior = ticket.estado;
      const nuevoEstado: TicketStatus = estado;

      const validStates: TicketStatus[] = [
        'REPORTADO',
        'EVALUACION_INSPECCION',
        'ESPERA_MATERIALES',
        'ESPERA_MATERIALES_SOLICITANTE',
        'ASIGNADO',
        'EN_EJECUCION',
        'RESUELTO',
        'OBSERVADO',
      ];

      if (!validStates.includes(nuevoEstado)) {
        return res.status(400).json({ success: false, message: `Estado inválido. Estados permitidos: ${validStates.join(', ')}` });
      }

      // REGLA: Solo el técnico especialista asignado (o Admin/Supervisor) puede resolver/cerrar su ticket.
      // EXCEPCIÓN: Mesa de Ayuda puede realizar un CIERRE EXCEPCIONAL DIRECTO cuando el ticket aún está en REPORTADO y sin técnico asignado,
      // dejando registro obligatorio del motivo en el comentario/solución.
      const isDirectUnassignedCloseByMesa =
        nuevoEstado === 'RESUELTO' &&
        ticket.estado === 'REPORTADO' &&
        !ticket.tecnico_id &&
        hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG']);

      const isAdminAssignedClose =
        nuevoEstado === 'RESUELTO' &&
        ticket.estado === 'ASIGNADO' &&
        hasAnyRole(req.user, ['ADMIN']);

      if (nuevoEstado === 'RESUELTO') {
        const isMesaOnly =
          hasAnyRole(req.user, ['MESA_AYUDA', 'MESA_AYUDA_SG']) &&
          !hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG']);

        if (isMesaOnly && !isDirectUnassignedCloseByMesa) {
          return res.status(403).json({
            success: false,
            message: 'Solo el técnico especialista asignado puede resolver y cerrar su ticket. Mesa de Ayuda únicamente puede cerrar tickets en estado REPORTADO sin asignación previa.',
          });
        }

        if (isDirectUnassignedCloseByMesa) {
          const motivoText = String(solucionDetalle || comentario || '').trim();
          if (motivoText.length < 5) {
            return res.status(400).json({
              success: false,
              message: 'Debe ingresar un motivo o comentario obligatorio (mínimo 5 caracteres) para realizar el cierre excepcional del ticket.',
            });
          }
        }

        const isTech = hasAnyRole(req.user, ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG']) &&
          !hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG']);
        if (isTech) {
          const userId = req.user.id;
          const isAssigned = ticket.tecnico_id === userId || (ticket.tecnicos_asignados && ticket.tecnicos_asignados.some((a) => a.id === userId));
          if (!isAssigned) {
            return res.status(403).json({
              success: false,
              message: 'Solo el técnico especialista designado para este ticket puede marcarlo como resuelto.',
            });
          }
        }
      }

      const finalSolucionDetalle = isDirectUnassignedCloseByMesa
        ? (String(solucionDetalle || comentario || '').trim().startsWith('[Cierre Excepcional')
            ? String(solucionDetalle || comentario).trim()
            : `[Cierre Excepcional Mesa de Ayuda]: ${String(solucionDetalle || comentario).trim()}`)
        : isAdminAssignedClose && String(solucionDetalle || comentario || '').trim()
          ? (String(solucionDetalle || comentario || '').trim().startsWith('[Cierre Excepcional')
              ? String(solucionDetalle || comentario).trim()
              : `[Cierre Excepcional Admin General]: ${String(solucionDetalle || comentario).trim()}`)
          : solucionDetalle;

      await TicketModel.updateTicketStatus(
        ticketId,
        nuevoEstado,
        finalSolucionDetalle,
        undefined,
        materialesUsados,
        materialesSobrantes
      );

      // Si el ticket se resuelve/cierra sin que el técnico haya abierto "Ver Detalle" previamente,
      // completamos automáticamente el paso de Revisión Técnica con la misma marca de tiempo del cierre.
      if (nuevoEstado === 'RESUELTO' && ticket.tecnico_id && !(ticket as any).fecha_revision_tecnico) {
        try {
          const [upd]: any = await dbPool.query(
            `UPDATE tickets
             SET fecha_revision_tecnico = COALESCE(fecha_revision_tecnico, fecha_resolucion, NOW())
             WHERE id = ? AND fecha_revision_tecnico IS NULL`,
            [ticketId]
          );
          if (upd && upd.affectedRows > 0) {
            await TicketModel.logAudit({
              ticketId,
              usuarioId: req.user.id,
              accion: 'REVISION_TECNICO',
              campoModificado: 'fecha_revision_tecnico',
              valorNuevo: 'Revisión técnica completada automáticamente al cerrar el requerimiento.',
              ipOrigen: req.ip,
            });
          }
        } catch (revErr) {
          console.warn('[TicketController.changeStatus auto revision tracking]:', revErr);
        }
      }

      // Procesar informe técnico o documento adjunto opcional
      const uploadedFiles: Express.Multer.File[] = [];
      if (req.files && Array.isArray(req.files) && req.files.length > 0) {
        uploadedFiles.push(...req.files);
      } else if (req.file) {
        uploadedFiles.push(req.file);
      }

      for (const f of uploadedFiles) {
        await TicketModel.addAttachment({
          ticketId,
          comentarioId: undefined,
          nombreOriginal: f.originalname,
          nombreGuardado: f.filename,
          rutaServidor: f.path,
          tamanoBytes: f.size,
          mimeType: f.mimetype,
          subidoPorId: req.user.id,
        });

        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'ADJUNTAR_ARCHIVO',
          campoModificado: 'adjunto_resolucion',
          valorNuevo: `Informe técnico / documento adjunto: ${f.originalname}`,
          ipOrigen: req.ip,
        });
      }

      if (comentario) {
        await TicketModel.addComment({
          ticketId,
          usuarioId: req.user.id,
          mensaje: comentario,
          esNotaInterna: false,
        });
      } else if (isDirectUnassignedCloseByMesa && finalSolucionDetalle) {
        await TicketModel.addComment({
          ticketId,
          usuarioId: req.user.id,
          mensaje: finalSolucionDetalle,
          esNotaInterna: false,
        });
      }

      let valorNuevoAudit: string = nuevoEstado;
      if (nuevoEstado === 'RESUELTO' && finalSolucionDetalle?.trim()) {
        valorNuevoAudit = isDirectUnassignedCloseByMesa
          ? `RESUELTO - ${finalSolucionDetalle.trim()}`
          : `RESUELTO - Informe Técnico: ${finalSolucionDetalle.trim()}`;
      }

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'CAMBIO_ESTADO',
        campoModificado: 'estado',
        valorAnterior: estadoAnterior,
        valorNuevo: valorNuevoAudit,
        ipOrigen: req.ip,
      });

      // Si el ticket fue marcado como RESUELTO, notificar al solicitante por correo
      if (nuevoEstado === 'RESUELTO') {
        (async () => {
          try {
            const solicitanteUser = await UserModel.findById(ticket.solicitante_id);
            if (solicitanteUser) {
              EmailService.notificarResolucionTicket(
                {
                  id: ticketId,
                  codigo_correlativo: ticket.codigo_correlativo,
                  titulo: ticket.titulo,
                },
                {
                  nombres: solicitanteUser.nombres,
                  apellidos: solicitanteUser.apellidos,
                  email: solicitanteUser.email,
                },
                finalSolucionDetalle || 'Atención completada satisfactoriamente.'
              ).catch((err) => console.error('[EmailService notificarResolucionTicket error]:', err));
            }
          } catch (err) {
            console.error('[EmailService changeStatus background error]:', err);
          }
        })();
      }

      return res.json({
        success: true,
        message: `Estado de ticket actualizado a [${nuevoEstado}]`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al actualizar el estado del ticket' });
    }
  }

  static async assignTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      // Solo Mesa de Ayuda (OTIC y Serv. Generales), Supervisor y Admin pueden asignar
      if (!hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG'])) {
        return res.status(403).json({ success: false, message: 'Solo el personal de Mesa de Ayuda, Supervisor o Administrador puede asignar tickets' });
      }

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { tecnicoId, complejidad, tecnicosAdicionalesIds } = req.body;
      const parsedTecnicoId = parsePositiveInt(tecnicoId);

      if (!parsedTecnicoId) return res.status(400).json({ success: false, message: 'Se requiere seleccionar un técnico especialista válido' });

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      const allowedComplexities: TicketComplejidad[] = ['BAJA', 'MEDIA', 'ALTA', 'COMPLEJA'];
      const comp: TicketComplejidad = allowedComplexities.includes(complejidad) ? complejidad : 'BAJA';

      // REGLA: Designación múltiple solo para Mesa de Ayuda OTIC cuando la complejidad es COMPLEJA
      let parsedAdicionales: number[] = [];
      if (ticket.modulo === 'OTIC' && comp === 'COMPLEJA' && Array.isArray(tecnicosAdicionalesIds)) {
        parsedAdicionales = tecnicosAdicionalesIds
          .map((id: any) => parseInt(id, 10))
          .filter((id: number) => !isNaN(id) && id !== parseInt(tecnicoId, 10));
        parsedAdicionales = Array.from(new Set(parsedAdicionales));
      }

      await TicketModel.assignTechnicianWithComplexity(ticketId, parseInt(tecnicoId, 10), comp, parsedAdicionales);

      const assignedTecUser = await UserModel.findById(parseInt(tecnicoId, 10));
      const assignedTecName = assignedTecUser
        ? `${assignedTecUser.nombres} ${assignedTecUser.apellidos}`
        : `Técnico ID ${tecnicoId}`;

      let additionalNamesText = '';
      const additionalUsersList: any[] = [];
      if (parsedAdicionales.length > 0) {
        const addUsers = await Promise.all(parsedAdicionales.map((id) => UserModel.findById(id)));
        for (const u of addUsers) {
          if (u) additionalUsersList.push(u);
        }
        if (additionalUsersList.length > 0) {
          additionalNamesText = ` | Técnicos de Apoyo: ${additionalUsersList.map((u) => `${u.nombres} ${u.apellidos}`).join(', ')}`;
        }
      }

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'ASIGNACION_TECNICO',
        campoModificado: 'tecnico_id',
        valorAnterior: ticket.tecnico_nombre || 'Sin Asignar',
        valorNuevo: `Asignado al Especialista ${assignedTecName}${additionalNamesText} | Complejidad: ${comp}`,
        ipOrigen: req.ip,
      });

      // Disparar notificaciones por correo de asignación (al técnico principal, adicionales y al solicitante)
      (async () => {
        try {
          const [tecnicoUser, solicitanteUser] = await Promise.all([
            UserModel.findById(parseInt(tecnicoId, 10)),
            UserModel.findById(ticket.solicitante_id),
          ]);

          if (tecnicoUser && solicitanteUser) {
            EmailService.notificarAsignacionTecnico(
              {
                id: ticketId,
                codigo_correlativo: ticket.codigo_correlativo,
                titulo: ticket.titulo,
                descripcion: ticket.descripcion,
                complejidad: comp,
              },
              {
                nombres: tecnicoUser.nombres,
                apellidos: tecnicoUser.apellidos,
                email: tecnicoUser.email,
                facultadDependencia: tecnicoUser.facultad_dependencia,
              },
              {
                nombres: solicitanteUser.nombres,
                apellidos: solicitanteUser.apellidos,
                email: solicitanteUser.email,
                facultadDependencia: solicitanteUser.facultad_dependencia,
              }
            ).catch((err) => console.error('[EmailService assignTicket error]:', err));

            // Notificar a técnicos adicionales de apoyo si los hay
            for (const coTec of additionalUsersList) {
              EmailService.notificarAsignacionTecnico(
                {
                  id: ticketId,
                  codigo_correlativo: ticket.codigo_correlativo,
                  titulo: `${ticket.titulo} (Equipo de Apoyo Técnico)`,
                  descripcion: ticket.descripcion,
                  complejidad: comp,
                },
                {
                  nombres: coTec.nombres,
                  apellidos: coTec.apellidos,
                  email: coTec.email,
                  facultadDependencia: coTec.facultad_dependencia,
                },
                {
                  nombres: solicitanteUser.nombres,
                  apellidos: solicitanteUser.apellidos,
                  email: solicitanteUser.email,
                  facultadDependencia: solicitanteUser.facultad_dependencia,
                }
              ).catch((err) => console.error('[EmailService assignTicket coTec error]:', err));
            }
          }
        } catch (err) {
          console.error('[EmailService assignTicket background error]:', err);
        }
      })();

      return res.json({
        success: true,
        message: `Técnico especialista asignado con complejidad [${comp}] exitosamente`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al asignar el técnico al ticket' });
    }
  }

  static async observeTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      // Solo Mesa de Ayuda (OTIC y Serv. Generales), Supervisor y Admin pueden observar
      if (!hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG'])) {
        return res.status(403).json({ success: false, message: 'Solo el personal de Mesa de Ayuda o Supervisor puede observar requerimientos' });
      }

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { justificacion } = req.body;

      if (!justificacion || !justificacion.trim()) {
        return res.status(400).json({ success: false, message: 'La justificación o motivo de la observación es requerida' });
      }

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      // Cambiar estado a OBSERVADO
      await TicketModel.updateTicketStatus(ticketId, 'OBSERVADO');

      // Registrar comentario con la observación
      const commentId = await TicketModel.addComment({
        ticketId,
        usuarioId: req.user.id,
        mensaje: `[OBSERVACIÓN]: ${justificacion.trim()}`,
        esNotaInterna: false,
      });

      // Si se adjuntó archivo o foto
      if (req.file) {
        await TicketModel.addAttachment({
          ticketId,
          comentarioId: commentId,
          nombreOriginal: req.file.originalname,
          nombreGuardado: req.file.filename,
          rutaServidor: req.file.path,
          tamanoBytes: req.file.size,
          mimeType: req.file.mimetype,
          subidoPorId: req.user.id,
        });

        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'ADJUNTAR_ARCHIVO',
          valorNuevo: `Evidencia de observación adjunta: ${req.file.originalname}`,
          ipOrigen: req.ip,
        });
      }

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'CAMBIO_ESTADO',
        campoModificado: 'estado',
        valorAnterior: ticket.estado,
        valorNuevo: 'OBSERVADO',
        ipOrigen: req.ip,
      });

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'COMENTARIO_PUBLICO',
        valorNuevo: `Observación registrada: ${justificacion.trim()}`,
        ipOrigen: req.ip,
      });

      // Notificar al solicitante por correo electrónico institucional
      const currentUser = req.user;
      (async () => {
        try {
          const solicitanteUser = await UserModel.findById(ticket.solicitante_id);
          if (solicitanteUser && currentUser) {
            EmailService.notificarObservacionTicket(
              {
                id: ticketId,
                codigo_correlativo: ticket.codigo_correlativo,
                titulo: ticket.titulo,
              },
              {
                nombres: solicitanteUser.nombres,
                apellidos: solicitanteUser.apellidos,
                email: solicitanteUser.email,
              },
              {
                nombres: currentUser.nombres,
                apellidos: currentUser.apellidos,
              },
              justificacion.trim()
            ).catch((err) => console.error('[EmailService notificarObservacionTicket error]:', err));
          }
        } catch (err) {
          console.error('[EmailService observeTicket background error]:', err);
        }
      })();

      return res.json({
        success: true,
        message: 'Requerimiento observado exitosamente y notificación enviada al solicitante',
      });
    } catch (error: any) {
      console.error('[observeTicket Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al registrar la observación del ticket' });
    }
  }

  static async deriveTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const isMesaAdminSup = hasAnyRole(req.user, ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG']);
      const hasSpecialistRole = hasAnyRole(req.user, ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG']);
      const { nuevoTecnicoId, nuevaCategoriaId, nuevaComplejidad, motivo, nuevosTecnicosAdicionalesIds, conBitacora } = req.body;
      const isHandoffWithLog = Boolean(conBitacora);

      if (!isMesaAdminSup && !hasSpecialistRole) {
        return res.status(403).json({
          success: false,
          message: 'No tiene permisos habilitados para derivar tickets.',
        });
      }

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const parsedNuevoTecId = parsePositiveInt(nuevoTecnicoId);

      if (!parsedNuevoTecId) {
        return res.status(400).json({ success: false, message: 'Debe indicar un técnico de destino válido' });
      }

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      if (ticket.estado === 'RESUELTO') {
        return res.status(400).json({ success: false, message: 'No se puede derivar un ticket que ya ha sido resuelto.' });
      }

      const isAssignedToActor =
        ticket.tecnico_id === req.user.id ||
        Boolean((ticket as any).tecnicos_asignados?.some((a: any) => a.id === req.user!.id)) ||
        Boolean((ticket as any).tecnicos_adicionales?.some((a: any) => a.id === req.user!.id));

      // Un especialista sin permiso especial solo puede derivar si está asignado y registra bitácora obligatoria
      if (!isMesaAdminSup && !isHandoffWithLog && !req.user.puede_derivar_area) {
        return res.status(403).json({
          success: false,
          message: 'No tiene permisos habilitados para derivar tickets sin bitácora de atención.',
        });
      }

      if (!isMesaAdminSup && isHandoffWithLog) {
        if (!isAssignedToActor) {
          return res.status(403).json({
            success: false,
            message: 'Solo el especialista actualmente asignado puede registrar bitácora y derivar este ticket.',
          });
        }
        if (!String(motivo || '').trim() || String(motivo || '').trim().length < 5) {
          return res.status(400).json({
            success: false,
            message: 'Debe registrar la bitácora del trabajo realizado o motivo del pase (mínimo 5 caracteres).',
          });
        }
      }

      const nuevoTecUser = await UserModel.findById(parsedNuevoTecId);
      if (!nuevoTecUser || nuevoTecUser.estado !== 'ACTIVO') {
        return res.status(404).json({ success: false, message: 'El especialista de destino no existe o no se encuentra activo.' });
      }

      const targetAllRoles = [
        nuevoTecUser.rol_codigo,
        ...(nuevoTecUser.roles || []),
      ].filter(Boolean);
      const isTargetMesaAyuda = targetAllRoles.some((r) =>
        ['MESA_AYUDA', 'MESA_AYUDA_SG'].includes(r)
      );

      // Si es derivación simple por 'puede_derivar_area' (sin bitácora de pase técnico) y el destino NO es Mesa de Ayuda,
      // restringir a la misma especialidad.
      // Si es pase con bitácora (conBitacora = true), permitir derivar a cualquier especialista activo (ej. Soporte -> Redes).
      let effectiveCategoriaId = nuevaCategoriaId ? parseInt(nuevaCategoriaId, 10) : undefined;
      if (!isMesaAdminSup) {
        if (!isHandoffWithLog && !isTargetMesaAyuda) {
          const specialistRoles = ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'];
          const actorSpecialties = getUserRoles(req.user).filter((r) => specialistRoles.includes(r));

          const sharesSameSpecialty = actorSpecialties.some((sr) => targetAllRoles.includes(sr));
          if (!sharesSameSpecialty) {
            return res.status(403).json({
              success: false,
              message: 'Solo tiene permiso para derivar tickets hacia especialistas de su misma área de especialidad.',
            });
          }
        }
        // Restringir cambio de categoría para especialistas (mantiene la categoría actual)
        effectiveCategoriaId = undefined;
      }

      const nuevoTecName = `${nuevoTecUser.nombres} ${nuevoTecUser.apellidos}`.trim();
      const previoTecName = ticket.tecnico_nombre || `${req.user.nombres} ${req.user.apellidos}`.trim();
      const cleanMotivo = String(motivo || '').trim();

      // Si el usuario destino también posee el rol de Mesa de Ayuda (ej. técnico + mesa de ayuda),
      // regresar el ticket a la bandeja REPORTADO sin técnico asignado para nueva asignación.
      if (isTargetMesaAyuda) {
        await TicketModel.returnToReported(
          ticketId,
          effectiveCategoriaId,
          nuevaComplejidad as TicketComplejidad
        );

        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'DERIVACION_TICKET',
          campoModificado: 'estado',
          valorAnterior: `${ticket.estado} (${previoTecName})`,
          valorNuevo: isHandoffWithLog
            ? `Devuelto a bandeja REPORTADO (Mesa de Ayuda: ${nuevoTecName}) desde ${previoTecName} | Bitácora: ${cleanMotivo}`
            : `Devuelto a bandeja REPORTADO (Mesa de Ayuda: ${nuevoTecName}) desde ${previoTecName}${cleanMotivo ? ` - Motivo: ${cleanMotivo}` : ''}`,
          ipOrigen: req.ip,
        });

        return res.json({
          success: true,
          returnedToReported: true,
          message: `Ticket devuelto a la bandeja REPORTADO (Mesa de Ayuda: ${nuevoTecName}) para nueva asignación.`,
        });
      }

      await TicketModel.deriveTicket(
        ticketId,
        parsedNuevoTecId,
        effectiveCategoriaId,
        nuevaComplejidad as TicketComplejidad,
        nuevosTecnicosAdicionalesIds
      );

      // Reiniciar marca de revisión técnica para que el nuevo técnico derivado tenga su propio ciclo
      // Asignado -> Revisado por Técnico -> Solución Aplicada
      await dbPool.query(
        `UPDATE tickets SET fecha_revision_tecnico = NULL, fecha_asignacion = NOW() WHERE id = ?`,
        [ticketId]
      );

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'DERIVACION_TICKET',
        campoModificado: 'tecnico_id',
        valorAnterior: previoTecName,
        valorNuevo: isHandoffWithLog
          ? `Solución parcial por ${previoTecName} → Derivado a ${nuevoTecName} | Bitácora: ${cleanMotivo}`
          : `Derivado al Especialista ${nuevoTecName}${cleanMotivo ? ` - Motivo: ${cleanMotivo}` : ''}`,
        ipOrigen: req.ip,
      });

      // Notificar al nuevo técnico derivado y al solicitante
      (async () => {
        try {
          const [nuevoTecnicoUser, solicitanteUser] = await Promise.all([
            UserModel.findById(parseInt(nuevoTecnicoId, 10)),
            UserModel.findById(ticket.solicitante_id),
          ]);

          if (nuevoTecnicoUser && solicitanteUser) {
            EmailService.notificarAsignacionTecnico(
              {
                id: ticketId,
                codigo_correlativo: ticket.codigo_correlativo,
                titulo: ticket.titulo,
                descripcion: `${ticket.descripcion}${motivo ? `\n[Nota de Derivación]: ${motivo}` : ''}`,
                complejidad: nuevaComplejidad || ticket.complejidad,
              },
              {
                nombres: nuevoTecnicoUser.nombres,
                apellidos: nuevoTecnicoUser.apellidos,
                email: nuevoTecnicoUser.email,
                facultadDependencia: nuevoTecnicoUser.facultad_dependencia,
              },
              {
                nombres: solicitanteUser.nombres,
                apellidos: solicitanteUser.apellidos,
                email: solicitanteUser.email,
                facultadDependencia: solicitanteUser.facultad_dependencia,
              }
            ).catch((err) => console.error('[EmailService deriveTicket error]:', err));
          }
        } catch (err) {
          console.error('[EmailService deriveTicket background error]:', err);
        }
      })();

      return res.json({
        success: true,
        message: 'Ticket derivado correctamente',
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al derivar el ticket' });
    }
  }

  static async reopenTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { motivo } = req.body;

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      if (ticket.estado !== 'RESUELTO') {
        return res.status(400).json({ success: false, message: 'Solo se pueden reabrir tickets que se encuentren en estado RESUELTO' });
      }

      const isSolicitanteOnly = getUserRoles(req.user).every((r) => r === 'SOLICITANTE');
      if (isSolicitanteOnly && ticket.solicitante_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Solo el solicitante titular puede reabrir su ticket' });
      }

      // Regla de 5 días para cierre definitivo sin reapertura
      if (ticket.fecha_resolucion) {
        const diffMs = Date.now() - new Date(ticket.fecha_resolucion).getTime();
        const diffDays = diffMs / (1000 * 60 * 60 * 24);
        if (diffDays > 5 && isSolicitanteOnly) {
          return res.status(400).json({
            success: false,
            message: 'Han transcurrido más de 5 días desde la resolución del ticket. Según la política institucional, el ticket se encuentra cerrado definitivamente y no puede ser reabierto. Por favor genere una nueva solicitud.',
          });
        }
      }

      await TicketModel.reopenTicket(ticketId, motivo, req.user.id);

      // Notificar reapertura al técnico y a Mesa de Ayuda
      (async () => {
        try {
          const [tecnicoUser, solicitanteUser] = await Promise.all([
            ticket.tecnico_id ? UserModel.findById(ticket.tecnico_id) : Promise.resolve(null),
            UserModel.findById(ticket.solicitante_id),
          ]);

          if (solicitanteUser) {
            EmailService.notificarReaperturaTicket(
              {
                id: ticketId,
                codigo_correlativo: ticket.codigo_correlativo,
                titulo: ticket.titulo,
              },
              tecnicoUser ? { email: tecnicoUser.email } : null,
              {
                nombres: solicitanteUser.nombres,
                apellidos: solicitanteUser.apellidos,
              },
              motivo || 'Problema recurrente reportado por el solicitante'
            ).catch((err) => console.error('[EmailService reopenTicket error]:', err));
          }
        } catch (err) {
          console.error('[EmailService reopenTicket background error]:', err);
        }
      })();

      return res.json({
        success: true,
        message: 'El ticket ha sido reabierto exitosamente para continuar su atención',
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al reabrir ticket' });
    }
  }

  static async submitSurvey(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { puntuacion, comentario } = req.body;
      const parsedPuntuacion = Number(puntuacion);

      if (!Number.isInteger(parsedPuntuacion) || parsedPuntuacion < 1 || parsedPuntuacion > 5) {
        return res.status(400).json({ success: false, message: 'La calificación debe ser un entero entre 1 y 5 estrellas' });
      }

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const isSolicitanteOnly = getUserRoles(req.user).every((r) => r === 'SOLICITANTE');
      if (isSolicitanteOnly && ticket.solicitante_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Solo el solicitante titular puede calificar este ticket' });
      }
      if (ticket.estado !== 'RESUELTO') {
        return res.status(400).json({ success: false, message: 'Solo se pueden calificar tickets resueltos' });
      }

      await TicketModel.submitSatisfactionSurvey({
        ticketId,
        tecnicoId: ticket.tecnico_id || undefined,
        solicitanteId: req.user.id,
        puntuacion: parsedPuntuacion,
        comentario: comentario ? String(comentario).trim().slice(0, 2000) : undefined,
      });

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: 'ENCUESTA_SATISFACCION',
        campoModificado: 'calificacion',
        valorNuevo: `${puntuacion} Estrellas ${comentario ? `(${comentario})` : ''}`,
        ipOrigen: req.ip,
      });

      return res.json({
        success: true,
        message: '¡Muchas gracias por calificar la atención del especialista!',
      });
    } catch (error: any) {
      console.error('[submitSurvey error]:', error);
      return res.status(500).json({ success: false, message: 'Error al registrar encuesta de satisfacción' });
    }
  }

  static async addComment(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const { mensaje, esNotaInterna } = req.body;

      if (!mensaje || !String(mensaje).trim()) {
        return res.status(400).json({ success: false, message: 'El mensaje no puede estar vacío' });
      }

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      const isSolicitanteOnly = getUserRoles(req.user).every((r) => r === 'SOLICITANTE');
      const esInterna = isSolicitanteOnly
        ? false
        : (esNotaInterna === true || esNotaInterna === 'true' || esNotaInterna === 1 || esNotaInterna === '1');

      const commentId = await TicketModel.addComment({
        ticketId,
        usuarioId: req.user.id,
        mensaje,
        esNotaInterna: esInterna,
      });

      if (req.file) {
        await TicketModel.addAttachment({
          ticketId,
          comentarioId: commentId,
          nombreOriginal: req.file.originalname,
          nombreGuardado: req.file.filename,
          rutaServidor: req.file.path,
          tamanoBytes: req.file.size,
          mimeType: req.file.mimetype,
          subidoPorId: req.user.id,
        });

        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'ADJUNTAR_ARCHIVO',
          valorNuevo: `Archivo adjunto en comentario: ${req.file.originalname}`,
          ipOrigen: req.ip,
        });
      }

      await TicketModel.logAudit({
        ticketId,
        usuarioId: req.user.id,
        accion: esInterna ? 'NOTA_INTERNA' : 'NUEVO_COMENTARIO',
        valorNuevo: mensaje.length > 80 ? `${mensaje.slice(0, 80)}...` : mensaje,
        ipOrigen: req.ip,
      });

      // Si el ticket estaba en OBSERVADO y el solicitante envía información/aclaración, pasa automáticamente a REPORTADO
      if (ticket.estado === 'OBSERVADO' && req.user.rol === 'SOLICITANTE') {
        await TicketModel.updateTicketStatus(ticketId, 'REPORTADO');
        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'CAMBIO_ESTADO',
          campoModificado: 'estado',
          valorAnterior: 'OBSERVADO',
          valorNuevo: 'REPORTADO',
          ipOrigen: req.ip,
        });
      }

      return res.status(201).json({
        success: true,
        message: esInterna ? 'Nota interna guardada' : 'Comentario registrado',
        data: { commentId },
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al agregar comentario' });
    }
  }

  static async addAttachments(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket no encontrado' });

      const accessError = assertTicketAccess(req.user, ticket);
      if (accessError) {
        return res.status(403).json({ success: false, message: accessError });
      }

      let rawFiles: Express.Multer.File[] = [];
      if (req.files && Array.isArray(req.files)) {
        rawFiles = req.files;
      } else if (req.file) {
        rawFiles = [req.file];
      }

      const seenFiles = new Set<string>();
      const uploadedFiles = rawFiles.filter((f) => {
        const key = `${f.originalname}_${f.size}`;
        if (seenFiles.has(key)) return false;
        seenFiles.add(key);
        return true;
      });

      if (uploadedFiles.length === 0) {
        return res.status(400).json({ success: false, message: 'No se recibieron archivos para adjuntar' });
      }

      const added = [];
      for (const f of uploadedFiles) {
        const attachId = await TicketModel.addAttachment({
          ticketId,
          nombreOriginal: f.originalname,
          nombreGuardado: f.filename,
          rutaServidor: f.path.replace(/\\/g, '/'),
          tamanoBytes: f.size,
          mimeType: f.mimetype,
          subidoPorId: req.user.id,
        });

        added.push({ id: attachId, nombreOriginal: f.originalname });

        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'ADJUNTAR_ARCHIVO',
          valorNuevo: `Archivo adicional: ${f.originalname} (${(f.size / 1024).toFixed(1)} KB)`,
          ipOrigen: req.ip,
        });
      }

      // Si el ticket estaba en OBSERVADO y el solicitante envía archivos/evidencias, pasa automáticamente a REPORTADO
      if (ticket.estado === 'OBSERVADO' && req.user.rol === 'SOLICITANTE') {
        await TicketModel.updateTicketStatus(ticketId, 'REPORTADO');
        await TicketModel.logAudit({
          ticketId,
          usuarioId: req.user.id,
          accion: 'CAMBIO_ESTADO',
          campoModificado: 'estado',
          valorAnterior: 'OBSERVADO',
          valorNuevo: 'REPORTADO',
          ipOrigen: req.ip,
        });
      }

      return res.status(201).json({
        success: true,
        message: `${added.length} archivo(s) adjuntado(s) exitosamente`,
        data: added,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al adjuntar archivos al ticket' });
    }
  }

  static async purgeTickets(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      // Verificar rol ADMIN en rol principal o roles múltiples
      const userRoles = req.user.roles || [req.user.rol];
      if (!userRoles.includes('ADMIN')) {
        return res.status(403).json({
          success: false,
          message: 'Acceso denegado: Esta función de depuración está reservada exclusivamente para el Administrador General.',
        });
      }

      const { pin, action, ticketIds, modulo } = req.body;
      const MASTER_PIN = process.env.ADMIN_PURGE_PIN || '1308';

      const providedBuf = Buffer.from(String(pin || '').trim(), 'utf8');
      const expectedBuf = Buffer.from(String(MASTER_PIN).trim(), 'utf8');
      const isPinValid =
        providedBuf.length > 0 &&
        providedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(providedBuf, expectedBuf);

      if (!isPinValid) {
        console.warn(`[SECURITY] Intento fallido de PIN en purgeTickets por ${req.user.email} (ID: ${req.user.id}) desde IP ${req.ip}`);
        return res.status(400).json({
          success: false,
          message: 'Clave maestra / PIN de seguridad incorrecto. Operación de depuración rechazada.',
        });
      }

      let deletedCount = 0;
      if (action === 'selected') {
        if (!Array.isArray(ticketIds) || ticketIds.length === 0) {
          return res.status(400).json({ success: false, message: 'Debe seleccionar al menos un ticket para eliminar.' });
        }
        const cleanIds = ticketIds
          .map((id: any) => parseInt(id, 10))
          .filter((n: number) => !isNaN(n) && n > 0);

        if (cleanIds.length === 0) {
          return res.status(400).json({ success: false, message: 'IDs de tickets seleccionados no válidos.' });
        }

        deletedCount = await TicketModel.deleteTicketsByIds(cleanIds);
      } else if (action === 'all') {
        deletedCount = await TicketModel.purgeAllTickets(modulo);
      } else {
        return res.status(400).json({
          success: false,
          message: 'Acción de depuración no válida. Debe ser "selected" o "all".',
        });
      }

      console.warn(
        `[ADMIN PURGE] El Administrador General ${req.user.email} (ID: ${req.user.id}) eliminó ${deletedCount} tickets. Acción: ${action}, IP: ${req.ip}`
      );

      return res.json({
        success: true,
        message:
          action === 'all'
            ? `Se han purgado exitosamente todos los tickets del sistema (${deletedCount} tickets eliminados permanentemente).`
            : `Se han eliminado exitosamente ${deletedCount} ticket(s) seleccionado(s).`,
        data: { deletedCount },
      });
    } catch (error: any) {
      console.error('[purgeTickets Error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error interno en el servidor al procesar la eliminación de tickets.',
      });
    }
  }

  static async mergeTickets(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Usuario no autenticado' });
      }

      const { ticketPrincipalId, ticketSecundariosIds, motivo } = req.body;

      const principalId = parsePositiveInt(ticketPrincipalId);
      if (!principalId || !Array.isArray(ticketSecundariosIds) || ticketSecundariosIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Debe seleccionar un ticket principal y al menos un ticket secundario para unificar.',
        });
      }

      if (!motivo || !String(motivo).trim()) {
        return res.status(400).json({
          success: false,
          message: 'Debe ingresar una justificación o motivo para la fusión y anidación de tickets.',
        });
      }

      const principalTicket = await TicketModel.findById(principalId);
      if (!principalTicket) {
        return res.status(404).json({ success: false, message: 'Ticket principal no encontrado' });
      }
      const accessErr = assertTicketAccess(req.user, principalTicket);
      if (accessErr) {
        return res.status(403).json({ success: false, message: accessErr });
      }

      const cleanSecIds = ticketSecundariosIds
        .map((id: any) => parsePositiveInt(id))
        .filter((id: number | null): id is number => id !== null);
      if (cleanSecIds.length === 0) {
        return res.status(400).json({ success: false, message: 'IDs de tickets secundarios inválidos' });
      }

      const result = await TicketModel.mergeTickets({
        ticketPrincipalId: principalId,
        ticketSecundariosIds: cleanSecIds,
        motivo: String(motivo).trim(),
        usuarioId: req.user.id,
        usuarioNombre: `${req.user.nombres} ${req.user.apellidos}`.trim(),
        usuarioRol: req.user.rol,
      });

      return res.json({
        success: true,
        message: `Se unificaron exitosamente ${result.mergedCount} ticket(s) dentro del Ticket Principal #${result.principalCode}.`,
        data: result,
      });
    } catch (error: any) {
      console.error('[mergeTickets Error]:', error);
      return res.status(400).json({
        success: false,
        message: 'No se pudo completar la fusión de los tickets seleccionados',
      });
    }
  }

  static async unmergeTicket(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Usuario no autenticado' });
      }

      const ticketId = parsePositiveInt(req.params.id);
      if (!ticketId) {
        return res.status(400).json({ success: false, message: 'ID de ticket inválido' });
      }

      const ticket = await TicketModel.findById(ticketId);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket no encontrado' });
      }
      const accessErr = assertTicketAccess(req.user, ticket);
      if (accessErr) {
        return res.status(403).json({ success: false, message: accessErr });
      }

      await TicketModel.unmergeTicket({
        ticketId,
        usuarioId: req.user.id,
        usuarioNombre: `${req.user.nombres} ${req.user.apellidos}`.trim(),
      });

      return res.json({
        success: true,
        message: 'Ticket desanidado exitosamente. Ha retornado a su estado de gestión independiente.',
      });
    } catch (error: any) {
      console.error('[unmergeTicket Error]:', error);
      return res.status(400).json({
        success: false,
        message: 'No se pudo desanidar el ticket solicitado',
      });
    }
  }
}

