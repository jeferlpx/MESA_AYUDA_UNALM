import { Response } from 'express';
import { dbPool } from '../config/db';
import { RowDataPacket } from 'mysql2';
import { TicketModel } from '../models/ticket.model';
import { ConfigModel } from '../models/config.model';
import { LoginSecurityService, classifyNetwork, summarizeUserAgent } from '../services/login-security.service';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { parsePositiveInt } from '../middlewares/security.middleware';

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
      return res.json({
        success: true,
        data: rows,
      });
    } catch (error: any) {
      console.error('[getADRequests Error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar solicitudes de cuenta en Directorio Activo' });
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
