import { Response } from 'express';
import { dbPool } from '../config/db';
import { RowDataPacket } from 'mysql2';
import { TicketModel } from '../models/ticket.model';
import { ConfigModel } from '../models/config.model';
import { LoginSecurityService, classifyNetwork, summarizeUserAgent } from '../services/login-security.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { EmailService } from '../services/email.service';
import { parsePositiveInt } from '../middlewares/security.middleware';

function normalizePersonText(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NAME_STOPWORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'san', 'santa']);

function getSignificantTokens(value?: string | null): string[] {
  return normalizePersonText(value)
    .split(' ')
    .filter((t) => t.length >= 2 && !NAME_STOPWORDS.has(t));
}

function findBestADUserMatch(reqRow: any, users: any[]) {
  const reqEmail = String(reqRow.email || '').toLowerCase().trim();
  const reqNameNorm = normalizePersonText(reqRow.nombre_completo);
  const reqTokens = getSignificantTokens(reqRow.nombre_completo);
  const reqTokenSet = new Set(reqTokens);
  const isPersonalMail = /@(gmail|hotmail|outlook|yahoo|live|icloud)\./i.test(reqEmail);
  const reqPrefix = !isPersonalMail && reqEmail.includes('@') ? reqEmail.split('@')[0] : '';

  let best: { matchType: 'EXACTA_CORREO' | 'EXACTA_NOMBRE' | 'PARCIAL_NOMBRE'; score: number; user: any } | null = null;

  for (const u of users) {
    const uEmail = String(u.email || '').toLowerCase().trim();
    const uAdUser = String(u.ad_username || '').toLowerCase().trim();
    const uFullName = `${u.nombres || ''} ${u.apellidos || ''}`.trim();
    const uNameNorm = normalizePersonText(uFullName);

    // 1. Coincidencia exacta por correo institucional o prefijo institucional
    if (reqEmail && uEmail && reqEmail === uEmail) {
      return { matchType: 'EXACTA_CORREO' as const, score: 100, user: u };
    }
    if (reqPrefix && reqPrefix.length >= 3 && (uAdUser === reqPrefix || (uEmail.includes('@') && uEmail.split('@')[0] === reqPrefix))) {
      best = { matchType: 'EXACTA_CORREO', score: 96, user: u };
      continue;
    }

    // 2. Coincidencia exacta de nombre completo normalizado (sin tildes ni mayúsculas)
    if (reqNameNorm && uNameNorm && reqNameNorm === uNameNorm) {
      if (!best || best.score < 95) {
        best = { matchType: 'EXACTA_NOMBRE', score: 95, user: u };
      }
      continue;
    }

    // 3. Coincidencia inteligente por tokens de nombres/apellidos
    if (reqTokens.length >= 2) {
      const uTokens = getSignificantTokens(uFullName);
      if (uTokens.length === 0) continue;
      const uTokenSet = new Set(uTokens);
      const shared = reqTokens.filter((t) => uTokenSet.has(t));
      const unionSize = new Set([...reqTokenSet, ...uTokenSet]).size;
      const overlapMin = shared.length / Math.min(reqTokens.length, uTokens.length);
      const jaccard = unionSize > 0 ? shared.length / unionSize : 0;

      if (shared.length >= 2 && (overlapMin >= 0.65 || jaccard >= 0.5)) {
        const score = Math.min(92, Math.round(50 + jaccard * 42));
        if (!best || score > best.score) {
          best = { matchType: 'PARCIAL_NOMBRE', score, user: u };
        }
      }
    }
  }

  return best;
}

export class AdminController {
  static async getDashboard(req: AuthenticatedRequest, res: Response) {
    try {
      const { modulo } = req.query;
      const metrics = await TicketModel.getDashboardMetrics(modulo as any);
      return res.json({
        success: true,
        data: metrics,
      });
    } catch (error: any) {
      console.error('[getDashboard Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al calcular métricas del dashboard' });
    }
  }

  static async getSecurityAlerts(_req: AuthenticatedRequest, res: Response) {
    try {
      const data = await LoginSecurityService.listSecurityAlertsAndLocks();
      return res.json({ success: true, data });
    } catch (error: any) {
      console.error('[AdminController.getSecurityAlerts Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar alertas de seguridad' });
    }
  }

  static async getSecurityIncidentTrace(req: AuthenticatedRequest, res: Response) {
    try {
      const clave = req.query.clave ? String(req.query.clave).trim() : undefined;
      const email = req.query.email ? String(req.query.email).trim() : undefined;
      const ip = req.query.ip ? String(req.query.ip).trim() : undefined;

      if (!clave && !email && !ip) {
        return res.status(400).json({
          success: false,
          message: 'Debe especificar clave, email o ip para trazar el incidente',
        });
      }

      const trace = await LoginSecurityService.getIncidentTrace({ clave, email, ip });
      return res.json({ success: true, data: trace });
    } catch (error: any) {
      console.error('[AdminController.getSecurityIncidentTrace Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al analizar trazabilidad del incidente' });
    }
  }

  static async unlockSecurityKey(req: AuthenticatedRequest, res: Response) {
    try {
      const clave = String(req.body?.clave || '').trim();
      if (!clave) {
        return res.status(400).json({ success: false, message: 'Clave requerida' });
      }
      await LoginSecurityService.unlockKey(clave);
      return res.json({ success: true, message: 'Bloqueo liberado correctamente' });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al desbloquear acceso' });
    }
  }

  static async getAuditLogs(req: AuthenticatedRequest, res: Response) {
    try {
      const { search, accion, limite } = req.query;
      const logs = await TicketModel.getAuditLogsGlobal({
        search: search as string,
        accion: accion as string,
        limite: limite ? parseInt(limite as string, 10) : 150,
      });

      const enriched = logs.map((l: any) => ({
        ...l,
        red_info: classifyNetwork(l.ip_origen),
      }));

      return res.json({
        success: true,
        data: enriched,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al consultar logs de auditoría' });
    }
  }

  static async getOnlineUsers(req: AuthenticatedRequest, res: Response) {
    try {
      const rawMinutes = Number(req.query.minutes || 10);
      const windowMinutes = Number.isFinite(rawMinutes)
        ? Math.min(120, Math.max(1, Math.round(rawMinutes)))
        : 10;

      const [rows] = await dbPool.query<RowDataPacket[]>(
        `SELECT u.id, u.nombres, u.apellidos, u.email, u.ad_username,
                u.facultad_dependencia, u.cargo, u.foto_perfil, u.estado,
                u.ultimo_acceso, u.ultima_actividad_en, u.ultima_ip, u.ultimo_user_agent,
                u.sesion_activa, r.codigo AS rol_codigo, r.nombre AS rol_nombre,
                (SELECT GROUP_CONCAT(r2.nombre SEPARATOR ', ')
                 FROM usuario_roles ur
                 JOIN roles r2 ON ur.rol_id = r2.id
                 WHERE ur.usuario_id = u.id) AS roles_nombres,
                TIMESTAMPDIFF(SECOND, u.ultima_actividad_en, NOW()) AS segundos_inactivo
         FROM usuarios u
         LEFT JOIN roles r ON u.rol_id = r.id
         WHERE u.sesion_activa = 1
           AND u.ultima_actividad_en IS NOT NULL
           AND u.ultima_actividad_en >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
         ORDER BY u.ultima_actividad_en DESC`,
        [windowMinutes]
      );

      const data = rows.map((u) => ({
        id: Number(u.id),
        nombres: u.nombres,
        apellidos: u.apellidos,
        nombreCompleto: `${u.nombres || ''} ${u.apellidos || ''}`.trim(),
        email: u.email,
        adUsername: u.ad_username || null,
        facultadDependencia: u.facultad_dependencia || 'Sin dependencia',
        cargo: u.cargo || null,
        fotoPerfil: u.foto_perfil || null,
        rolCodigo: u.rol_codigo,
        rolNombre: u.rol_nombre,
        rolesNombres: u.roles_nombres || u.rol_nombre,
        ultimoAcceso: u.ultimo_acceso,
        ultimaActividadEn: u.ultima_actividad_en,
        segundosInactivo: Math.max(0, Number(u.segundos_inactivo || 0)),
        redInfo: classifyNetwork(u.ultima_ip),
        dispositivoResumen: summarizeUserAgent(u.ultimo_user_agent),
      }));

      return res.json({
        success: true,
        data,
        meta: { windowMinutes, total: data.length },
      });
    } catch (error: any) {
      console.error('[AdminController.getOnlineUsers Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar usuarios en línea' });
    }
  }

  static async getAuditLogTrace(req: AuthenticatedRequest, res: Response) {
    try {
      const logId = parsePositiveInt(req.params.id);
      if (!logId) {
        return res.status(400).json({ success: false, message: 'ID de evento de auditoría inválido' });
      }

      const [rows] = await dbPool.query<RowDataPacket[]>(
        `SELECT l.*,
                CONCAT(u.nombres, ' ', u.apellidos) AS usuario_nombre,
                u.email AS usuario_email,
                u.facultad_dependencia AS usuario_dependencia,
                u.cargo AS usuario_cargo,
                u.estado AS usuario_estado,
                u.sesion_activa AS usuario_sesion_activa,
                u.ultima_actividad_en AS usuario_ultima_actividad,
                r.nombre AS usuario_rol,
                t.codigo_correlativo AS ticket_codigo,
                t.titulo AS ticket_titulo,
                t.estado AS ticket_estado,
                t.modulo AS ticket_modulo,
                t.prioridad AS ticket_prioridad
         FROM logs_auditoria l
         LEFT JOIN usuarios u ON l.usuario_id = u.id
         LEFT JOIN roles r ON u.rol_id = r.id
         LEFT JOIN tickets t ON l.ticket_id = t.id
         WHERE l.id = ? LIMIT 1`,
        [logId]
      );

      if (rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Evento de auditoría no encontrado' });
      }

      const log = rows[0];
      const redInfo = classifyNetwork(log.ip_origen);

      let ticketTimeline: any[] = [];
      if (log.ticket_id) {
        const [tLogs] = await dbPool.query<RowDataPacket[]>(
          `SELECT l.id, l.accion, l.campo_modificado, l.valor_anterior, l.valor_nuevo, l.ip_origen, l.fecha,
                  CONCAT(u.nombres, ' ', u.apellidos) AS usuario_nombre
           FROM logs_auditoria l
           LEFT JOIN usuarios u ON l.usuario_id = u.id
           WHERE l.ticket_id = ?
           ORDER BY l.id DESC LIMIT 15`,
          [log.ticket_id]
        );
        ticketTimeline = tLogs;
      }

      let actorRecentActions: any[] = [];
      if (log.usuario_id) {
        const [aLogs] = await dbPool.query<RowDataPacket[]>(
          `SELECT l.id, l.accion, l.ticket_id, l.valor_nuevo, l.fecha, t.codigo_correlativo AS ticket_codigo
           FROM logs_auditoria l
           LEFT JOIN tickets t ON l.ticket_id = t.id
           WHERE l.usuario_id = ? AND l.id != ?
           ORDER BY l.id DESC LIMIT 8`,
          [log.usuario_id, logId]
        );
        actorRecentActions = aLogs;
      }

      // Análisis automático en lenguaje claro
      const actorLabel = log.usuario_nombre || 'el sistema';
      const ticketLabel = log.ticket_codigo || (log.ticket_id ? `Ticket #${log.ticket_id}` : 'registro del sistema');
      const observaciones: string[] = [];

      let resumen = `${actorLabel} ejecutó la acción "${log.accion}" sobre ${ticketLabel}`;
      if (log.campo_modificado) resumen += ` modificando el campo "${log.campo_modificado}"`;
      if (log.valor_anterior && log.valor_nuevo) {
        resumen += ` (de "${log.valor_anterior}" a "${log.valor_nuevo}").`;
      } else if (log.valor_nuevo) {
        resumen += ` con valor "${log.valor_nuevo}".`;
      } else {
        resumen += '.';
      }

      if (redInfo.scope === 'RED_INTERNA_UNALM') {
        observaciones.push(`Operación realizada dentro de la Red Campus UNALM (${redInfo.ip}).`);
      } else if (redInfo.scope === 'RED_EXTERNA') {
        observaciones.push(`Atención: operación realizada desde una IP externa (${redInfo.ip}). Verificar si corresponde a trabajo remoto autorizado.`);
      } else {
        observaciones.push('No se registró dirección IP de origen para este evento (proceso interno o registro histórico).');
      }

      if (['REAPERTURA_TICKET', 'CIERRE_EXCEPCIONAL', 'DERIVACION_TICKET', 'ANULACION_TICKET', 'ELIMINACION_TICKET'].includes(String(log.accion))) {
        observaciones.push('Este tipo de acción altera el ciclo de vida crítico del requerimiento y queda auditado de forma permanente.');
      }
      if (log.ticket_estado) {
        observaciones.push(`Estado actual del requerimiento ${ticketLabel}: ${log.ticket_estado}.`);
      }

      return res.json({
        success: true,
        data: {
          log: { ...log, red_info: redInfo },
          analysis: {
            resumen,
            observaciones,
            esCritica: ['REAPERTURA_TICKET', 'CIERRE_EXCEPCIONAL', 'DERIVACION_TICKET', 'ANULACION_TICKET', 'ELIMINACION_TICKET'].includes(String(log.accion)),
          },
          ticketTimeline,
          actorRecentActions,
        },
      });
    } catch (error: any) {
      console.error('[AdminController.getAuditLogTrace Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al analizar evento de auditoría' });
    }
  }

  static async getConfig(_req: AuthenticatedRequest, res: Response) {
    try {
      const configs = await ConfigModel.getAll();
      return res.json({
        success: true,
        data: configs,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al obtener configuración' });
    }
  }

  static async updateConfig(req: AuthenticatedRequest, res: Response) {
    try {
      const { clave, valor, descripcion } = req.body;
      if (!clave || valor === undefined || !/^[a-z0-9_]{1,64}$/i.test(String(clave).trim())) {
        return res.status(400).json({ success: false, message: 'Clave de configuración inválida o valor faltante' });
      }

      await ConfigModel.set(String(clave).trim(), String(valor), descripcion);

      return res.json({
        success: true,
        message: `Configuración [${clave}] actualizada exitosamente`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al actualizar configuración' });
    }
  }

  static async getADRequests(req: AuthenticatedRequest, res: Response) {
    try {
      const { search, estado } = req.query;
      let sql = `SELECT * FROM solicitudes_cuenta_ad WHERE 1=1`;
      const params: any[] = [];

      if (estado && estado !== 'TODOS') {
        sql += ` AND estado = ?`;
        params.push(estado);
      }

      if (search && typeof search === 'string' && search.trim()) {
        sql += ` AND (nombre_completo LIKE ? OR dni LIKE ? OR email LIKE ? OR facultad_dependencia LIKE ? OR celular LIKE ?)`;
        const q = `%${search.trim()}%`;
        params.push(q, q, q, q, q);
      }

      sql += ` ORDER BY id DESC LIMIT 500`;

      const [rows] = await dbPool.query<RowDataPacket[]>(sql, params);

      // Cruce inteligente contra usuarios registrados / sincronizados de A.D.
      const [adUsers] = await dbPool.query<RowDataPacket[]>(
        `SELECT id, nombres, apellidos, email, ad_username, facultad_dependencia, cargo, telefono, anexo, estado, fecha_registro_ad, creado_en
         FROM usuarios
         WHERE estado != 'ELIMINADO'`
      );

      const enriched = rows.map((row) => {
        const match = findBestADUserMatch(row, adUsers);
        return {
          ...row,
          ad_match: match
            ? {
                matchType: match.matchType,
                score: match.score,
                user: {
                  id: match.user.id,
                  nombres: match.user.nombres,
                  apellidos: match.user.apellidos,
                  email: match.user.email,
                  ad_username: match.user.ad_username || null,
                  facultad_dependencia: match.user.facultad_dependencia || null,
                  cargo: match.user.cargo || null,
                  telefono: match.user.telefono || null,
                  anexo: match.user.anexo || null,
                  estado: match.user.estado,
                  fecha_registro_ad: match.user.fecha_registro_ad || match.user.creado_en || null,
                },
              }
            : null,
        };
      });

      return res.json({
        success: true,
        data: enriched,
      });
    } catch (error: any) {
      console.error('[getADRequests Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar solicitudes de cuenta en Directorio Activo' });
    }
  }

  static async resendADRequest(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return res.status(400).json({ success: false, message: 'ID de solicitud inválido' });
      }

      const [rows] = await dbPool.query<RowDataPacket[]>(
        `SELECT * FROM solicitudes_cuenta_ad WHERE id = ? LIMIT 1`,
        [id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Solicitud no encontrada' });
      }

      const r = rows[0];
      const urgente = req.body?.urgente !== false;
      const nota = String(req.body?.nota || '').trim();
      const adminName = req.user
        ? `${req.user.nombres} ${req.user.apellidos}`.trim()
        : 'Administrador General';

      const condicionEnvio = urgente
        ? `${r.condicion} [REENVÍO URGENTE${nota ? `: ${nota}` : ''}]`
        : `${r.condicion} [REENVÍO]`;

      await EmailService.notificarSolicitudCreacionUsuarioAD({
        nombreCompleto: r.nombre_completo,
        dni: r.dni,
        condicion: condicionEnvio,
        email: r.email,
        facultadDependencia: r.facultad_dependencia,
        celular: r.celular,
        anexo: r.anexo || undefined,
      });

      const fechaHora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
      const logLine = `[Reenvío ${urgente ? 'URGENTE' : ''} ${fechaHora} por ${adminName}]${nota ? ` ${nota}` : ''}`;
      const newObs = r.observacion ? `${r.observacion}\n${logLine}` : logLine;

      await dbPool.query(
        `UPDATE solicitudes_cuenta_ad SET observacion = ? WHERE id = ?`,
        [newObs, id]
      );

      return res.json({
        success: true,
        message: `Solicitud #${id} reenviada ${urgente ? 'con prioridad URGENTE ' : ''}a redes@lamolina.edu.pe.`,
        data: { observacion: newObs },
      });
    } catch (error: any) {
      console.error('[resendADRequest Error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error al reenviar solicitud' });
    }
  }

  static async updateADRequestStatus(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return res.status(400).json({ success: false, message: 'ID de solicitud inválido' });
      }
      const { estado, observacion } = req.body;
      const adminName = req.user
        ? `${req.user.nombres} ${req.user.apellidos}`.trim()
        : 'Administrador General';

      if (!['PENDIENTE', 'CREADO', 'RECHAZADO'].includes(estado)) {
        return res.status(400).json({
          success: false,
          message: 'Estado no válido. Opciones permitidas: PENDIENTE, CREADO, RECHAZADO',
        });
      }

      await dbPool.query(
        `UPDATE solicitudes_cuenta_ad 
         SET estado = ?,
             observacion = ?,
             procesado_en = NOW(),
             procesado_por = ?
         WHERE id = ?`,
        [estado, observacion ? String(observacion).trim() : null, adminName, id]
      );

      return res.json({
        success: true,
        message: `Solicitud #${id} actualizada a estado: ${estado}`,
      });
    } catch (error: any) {
      console.error('[updateADRequestStatus Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al actualizar estado de la solicitud' });
    }
  }
}
