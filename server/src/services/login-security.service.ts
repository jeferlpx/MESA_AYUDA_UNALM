import { RowDataPacket } from 'mysql2';
import { dbPool } from '../config/db';

export interface LockoutStatus {
  blocked: boolean;
  remainingSeconds: number;
  message?: string;
}

export interface NetworkInfo {
  scope: 'RED_INTERNA_UNALM' | 'RED_EXTERNA' | 'DESCONOCIDA';
  label: string;
  ip: string;
}

export interface MatchedUserSummary {
  source: 'USUARIOS' | 'SOLICITUD_AD';
  id: number;
  nombres: string;
  apellidos: string;
  nombreCompleto: string;
  email: string;
  adUsername?: string | null;
  facultadDependencia: string;
  cargo?: string | null;
  rolNombre?: string | null;
  estado?: string | null;
  ultimoAcceso?: string | null;
  dni?: string | null;
}

function normalizeEmailKey(email: string): string {
  return `EMAIL:${String(email || '').trim().toLowerCase().slice(0, 140)}`;
}

function normalizeIpKey(ip: string): string {
  return `IP:${String(ip || 'unknown').trim().slice(0, 140)}`;
}

function stripKeyPrefix(clave: string): string {
  return String(clave || '').replace(/^(EMAIL:|IP:)/i, '').trim();
}

function normalizeIpString(ip?: string | null): string {
  const raw = String(ip || '').trim();
  if (!raw || raw === 'unknown') return '';
  return raw.replace(/^::ffff:/i, '');
}

export function classifyNetwork(ip?: string | null): NetworkInfo {
  const cleanIp = normalizeIpString(ip);
  if (!cleanIp) {
    return { scope: 'DESCONOCIDA', label: 'IP no registrada', ip: '-' };
  }
  if (
    cleanIp === '127.0.0.1' ||
    cleanIp === '::1' ||
    cleanIp.startsWith('10.') ||
    cleanIp.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(cleanIp)
  ) {
    return { scope: 'RED_INTERNA_UNALM', label: 'Red Campus UNALM', ip: cleanIp };
  }
  return { scope: 'RED_EXTERNA', label: 'Red Externa / Internet', ip: cleanIp };
}

export function classifyAccountIdentifier(value: string, tipo: 'EMAIL' | 'IP' | string): {
  cleanValue: string;
  subtipo: 'DNI_POSIBLE' | 'CORREO_INSTITUCIONAL' | 'USUARIO_AD' | 'DIRECCION_IP';
  etiqueta: string;
} {
  const cleanValue = stripKeyPrefix(value);
  if (tipo === 'IP') {
    const net = classifyNetwork(cleanValue);
    return {
      cleanValue: net.ip,
      subtipo: 'DIRECCION_IP',
      etiqueta: net.label,
    };
  }
  if (/^\d{8}$/.test(cleanValue)) {
    return {
      cleanValue,
      subtipo: 'DNI_POSIBLE',
      etiqueta: 'Posible DNI (8 dígitos)',
    };
  }
  if (cleanValue.includes('@')) {
    return {
      cleanValue,
      subtipo: 'CORREO_INSTITUCIONAL',
      etiqueta: 'Correo Electrónico',
    };
  }
  return {
    cleanValue,
    subtipo: 'USUARIO_AD',
    etiqueta: 'Usuario Active Directory',
  };
}

export function summarizeUserAgent(ua?: string | null): string {
  const raw = String(ua || '').trim();
  if (!raw) return 'Navegador no registrado';

  let os = 'Sistema desconocido';
  if (/Windows NT 10\.0|Windows NT 11\.0/i.test(raw)) os = 'Windows 10/11';
  else if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(raw)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(raw)) os = 'macOS';
  else if (/Linux/i.test(raw)) os = 'Linux';

  let browser = 'Cliente Web';
  if (/Edg\/(\d+)/i.test(raw)) browser = `Edge ${raw.match(/Edg\/(\d+)/i)?.[1] || ''}`;
  else if (/Chrome\/(\d+)/i.test(raw)) browser = `Chrome ${raw.match(/Chrome\/(\d+)/i)?.[1] || ''}`;
  else if (/Firefox\/(\d+)/i.test(raw)) browser = `Firefox ${raw.match(/Firefox\/(\d+)/i)?.[1] || ''}`;
  else if (/Safari/i.test(raw) && !/Chrome/i.test(raw)) browser = 'Safari';
  else if (/curl|python|postman|axios|bot/i.test(raw)) browser = `Script/Bot (${raw.slice(0, 32)})`;

  return `${os} • ${browser.trim()}`;
}

function computeLockMinutes(attempts: number, isIpScope: boolean): number {
  if (isIpScope) {
    if (attempts >= 25) return 60;
    if (attempts >= 15) return 30;
    if (attempts >= 10) return 10;
    return 0;
  }
  if (attempts >= 12) return 60;
  if (attempts >= 8) return 15;
  if (attempts >= 5) return 5;
  return 0;
}

async function resolveUsersByIdentifiers(rawIdentifiers: string[]): Promise<Map<string, MatchedUserSummary>> {
  const map = new Map<string, MatchedUserSummary>();
  const cleanSet = Array.from(
    new Set(
      rawIdentifiers
        .map((v) => String(v || '').trim().toLowerCase())
        .filter((v) => v && v !== '-' && v !== 'unknown')
    )
  );
  if (cleanSet.length === 0) return map;

  const expandedCandidates = new Set<string>();
  const dniCandidates = new Set<string>();
  for (const id of cleanSet) {
    expandedCandidates.add(id);
    if (id.includes('@')) {
      expandedCandidates.add(id.split('@')[0]);
    } else {
      expandedCandidates.add(`${id}@lamolina.edu.pe`);
    }
    if (/^\d{8}$/.test(id)) {
      dniCandidates.add(id);
    }
  }

  const candidateList = Array.from(expandedCandidates);
  const [userRows] = await dbPool.query<RowDataPacket[]>(
    `SELECT u.id, u.nombres, u.apellidos, u.email, u.ad_username, u.facultad_dependencia, u.cargo,
            u.estado, u.ultimo_acceso, r.nombre AS rol_nombre
     FROM usuarios u
     LEFT JOIN roles r ON r.id = u.rol_id
     WHERE LOWER(u.email) IN (?)
        OR LOWER(COALESCE(u.ad_username, '')) IN (?)
        OR LOWER(SUBSTRING_INDEX(u.email, '@', 1)) IN (?)
     ORDER BY u.id ASC`,
    [candidateList, candidateList, candidateList]
  );

  for (const row of userRows) {
    const summary: MatchedUserSummary = {
      source: 'USUARIOS',
      id: Number(row.id),
      nombres: row.nombres,
      apellidos: row.apellidos,
      nombreCompleto: `${row.nombres || ''} ${row.apellidos || ''}`.trim(),
      email: row.email,
      adUsername: row.ad_username || null,
      facultadDependencia: row.facultad_dependencia || 'Sin dependencia',
      cargo: row.cargo || null,
      rolNombre: row.rol_nombre || null,
      estado: row.estado || null,
      ultimoAcceso: row.ultimo_acceso || null,
    };

    const emailLower = String(row.email || '').toLowerCase().trim();
    const prefixLower = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
    const adLower = String(row.ad_username || '').toLowerCase().trim();

    if (emailLower && !map.has(emailLower)) map.set(emailLower, summary);
    if (prefixLower && !map.has(prefixLower)) map.set(prefixLower, summary);
    if (adLower && !map.has(adLower)) map.set(adLower, summary);
  }

  if (dniCandidates.size > 0) {
    try {
      const [adReqRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT id, nombres_completos, dni, dependencia_solicitante, correo_personal, estado
         FROM solicitudes_cuenta_ad
         WHERE dni IN (?)
         ORDER BY id DESC`,
        [Array.from(dniCandidates)]
      );
      for (const reqRow of adReqRows) {
        const dniKey = String(reqRow.dni || '').trim().toLowerCase();
        if (dniKey && !map.has(dniKey)) {
          map.set(dniKey, {
            source: 'SOLICITUD_AD',
            id: Number(reqRow.id),
            nombres: reqRow.nombres_completos || '',
            apellidos: '',
            nombreCompleto: reqRow.nombres_completos || `DNI ${dniKey}`,
            email: reqRow.correo_personal || '-',
            facultadDependencia: reqRow.dependencia_solicitante || 'Solicitud Cuenta AD',
            estado: reqRow.estado || null,
            dni: reqRow.dni,
          });
        }
      }
    } catch {
      // Tabla opcional o esquema distinto: no interrumpir análisis principal
    }
  }

  return map;
}

/**
 * Servicio de protección contra fuerza bruta, bloqueo progresivo (IP + usuario),
 * trazabilidad forense e investigación de incidentes.
 */
export class LoginSecurityService {
  static async checkLockout(email: string, ip: string, userAgent?: string): Promise<LockoutStatus> {
    const emailKey = normalizeEmailKey(email);
    const ipKey = normalizeIpKey(ip);

    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT clave, tipo, intentos_fallidos, bloqueado_hasta,
              TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta) AS remaining_sec
       FROM login_intentos_seguridad
       WHERE clave IN (?, ?) AND bloqueado_hasta IS NOT NULL AND bloqueado_hasta > NOW()`,
      [emailKey, ipKey]
    );

    if (rows.length === 0) {
      return { blocked: false, remainingSeconds: 0 };
    }

    const maxRow = rows.reduce((prev, cur) =>
      Number(cur.remaining_sec) > Number(prev.remaining_sec) ? cur : prev
    );
    const remainingSeconds = Math.max(1, Number(maxRow.remaining_sec) || 60);
    const mins = Math.ceil(remainingSeconds / 60);

    await dbPool.query(
      `INSERT INTO security_alertas_acceso (tipo_alerta, email_intentado, ip_origen, user_agent, intentos, detalles)
       VALUES ('INTENTO_CUENTA_BLOQUEADA', ?, ?, ?, ?, ?)`,
      [
        email.trim().toLowerCase().slice(0, 150),
        ip.slice(0, 64),
        (userAgent || '').slice(0, 255),
        Number(maxRow.intentos_fallidos) || 1,
        `Intento rechazado mientras regía bloqueo temporal (${maxRow.tipo}). Restan ~${mins} min.`,
      ]
    );

    return {
      blocked: true,
      remainingSeconds,
      message: `Cuenta o IP bloqueada temporalmente por múltiples intentos fallidos. Intente nuevamente en ${mins} minuto(s).`,
    };
  }

  static async recordFailedAttempt(
    email: string,
    ip: string,
    userAgent?: string,
    reason?: string
  ): Promise<LockoutStatus> {
    const cleanEmail = email.trim().toLowerCase().slice(0, 150);
    const cleanIp = (ip || 'unknown').slice(0, 64);
    const cleanUa = (userAgent || '').slice(0, 255);
    const cleanReason = (reason || 'Credenciales inválidas').slice(0, 255);

    const scopes = [
      { key: normalizeEmailKey(cleanEmail), tipo: 'EMAIL' as const, isIp: false },
      { key: normalizeIpKey(cleanIp), tipo: 'IP' as const, isIp: true },
    ];

    let triggeredMinutes = 0;
    let maxAttempts = 0;
    let anyAlertInserted = false;

    for (const s of scopes) {
      await dbPool.query(
        `INSERT INTO login_intentos_seguridad (
           clave, tipo, intentos_fallidos, bloqueado_hasta, ultimo_intento,
           ultima_ip, ultimo_user_agent, ultimo_email_intentado, ultimo_motivo
         )
         VALUES (?, ?, 1, NULL, NOW(), ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           intentos_fallidos = intentos_fallidos + 1,
           ultimo_intento = NOW(),
           ultima_ip = VALUES(ultima_ip),
           ultimo_user_agent = VALUES(ultimo_user_agent),
           ultimo_email_intentado = VALUES(ultimo_email_intentado),
           ultimo_motivo = VALUES(ultimo_motivo)`,
        [s.key, s.tipo, cleanIp, cleanUa || null, cleanEmail || null, cleanReason]
      );

      const [r] = await dbPool.query<RowDataPacket[]>(
        `SELECT intentos_fallidos FROM login_intentos_seguridad WHERE clave = ? LIMIT 1`,
        [s.key]
      );
      const attempts = Number(r[0]?.intentos_fallidos || 1);
      if (attempts > maxAttempts) maxAttempts = attempts;

      const lockMin = computeLockMinutes(attempts, s.isIp);
      if (lockMin > 0) {
        await dbPool.query(
          `UPDATE login_intentos_seguridad
           SET bloqueado_hasta = DATE_ADD(NOW(), INTERVAL ? MINUTE)
           WHERE clave = ?`,
          [lockMin, s.key]
        );
        if (lockMin > triggeredMinutes) triggeredMinutes = lockMin;

        const alertType = s.isIp ? 'FUERZA_BRUTA_IP' : `BLOQUEO_PROGRESIVO_${lockMin}M`;
        await dbPool.query(
          `INSERT INTO security_alertas_acceso (tipo_alerta, email_intentado, ip_origen, user_agent, intentos, detalles)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            alertType,
            cleanEmail,
            cleanIp,
            cleanUa,
            attempts,
            `Bloqueo progresivo activado por ${lockMin} min tras ${attempts} intentos fallidos (${s.tipo}). Motivo: ${cleanReason}`,
          ]
        );
        anyAlertInserted = true;
      }
    }

    // Registrar traza también antes del bloqueo (para trazabilidad completa en fallos en observación)
    if (!anyAlertInserted) {
      await dbPool.query(
        `INSERT INTO security_alertas_acceso (tipo_alerta, email_intentado, ip_origen, user_agent, intentos, detalles)
         VALUES ('INTENTO_FALLIDO_OBSERVACION', ?, ?, ?, ?, ?)`,
        [
          cleanEmail,
          cleanIp,
          cleanUa,
          maxAttempts,
          `Intento de acceso fallido (#${maxAttempts}). ${cleanReason}`,
        ]
      );
    }

    if (triggeredMinutes > 0) {
      return {
        blocked: true,
        remainingSeconds: triggeredMinutes * 60,
        message: `Por seguridad, el acceso ha sido bloqueado temporalmente durante ${triggeredMinutes} minuto(s) tras ${maxAttempts} intentos fallidos.`,
      };
    }

    return { blocked: false, remainingSeconds: 0 };
  }

  static async recordSuccessfulLogin(email: string, ip: string): Promise<void> {
    const emailKey = normalizeEmailKey(email);
    const ipKey = normalizeIpKey(ip);
    await dbPool.query(
      `UPDATE login_intentos_seguridad
       SET intentos_fallidos = 0, bloqueado_hasta = NULL
       WHERE clave IN (?, ?)`,
      [emailKey, ipKey]
    );
  }

  static async listSecurityAlertsAndLocks(): Promise<{
    activeLocks: any[];
    alerts: any[];
  }> {
    const [activeLocks] = await dbPool.query<RowDataPacket[]>(
      `SELECT clave, tipo, intentos_fallidos, bloqueado_hasta, ultimo_intento,
              ultima_ip, ultimo_user_agent, ultimo_email_intentado, ultimo_motivo,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta)) AS remaining_sec
       FROM login_intentos_seguridad
       WHERE (bloqueado_hasta IS NOT NULL AND bloqueado_hasta > NOW()) OR intentos_fallidos >= 2
       ORDER BY (bloqueado_hasta IS NOT NULL AND bloqueado_hasta > NOW()) DESC, intentos_fallidos DESC, ultimo_intento DESC
       LIMIT 150`
    );

    const [alerts] = await dbPool.query<RowDataPacket[]>(
      `SELECT * FROM security_alertas_acceso ORDER BY id DESC LIMIT 250`
    );

    // Contar cuántas cuentas distintas comparten la misma última IP
    const [ipCountsRows] = await dbPool.query<RowDataPacket[]>(
      `SELECT ultima_ip, COUNT(*) AS total_cuentas
       FROM login_intentos_seguridad
       WHERE tipo = 'EMAIL' AND ultima_ip IS NOT NULL AND intentos_fallidos > 0
       GROUP BY ultima_ip`
    );
    const ipAccountsCountMap = new Map<string, number>();
    for (const r of ipCountsRows) {
      if (r.ultima_ip) ipAccountsCountMap.set(String(r.ultima_ip), Number(r.total_cuentas || 0));
    }

    // Resolver usuarios involucrados para filas y alertas
    const identifiers: string[] = [];
    for (const lk of activeLocks) {
      if (lk.tipo === 'EMAIL') identifiers.push(stripKeyPrefix(lk.clave));
      if (lk.ultimo_email_intentado) identifiers.push(lk.ultimo_email_intentado);
    }
    for (const al of alerts) {
      if (al.email_intentado) identifiers.push(al.email_intentado);
    }
    const usersMap = await resolveUsersByIdentifiers(identifiers);

    const lookupUser = (ident?: string | null): MatchedUserSummary | null => {
      if (!ident) return null;
      const k = ident.trim().toLowerCase();
      return usersMap.get(k) || (k.includes('@') ? usersMap.get(k.split('@')[0]) || null : null);
    };

    const enrichedLocks = activeLocks.map((lk) => {
      const idInfo = classifyAccountIdentifier(lk.clave, lk.tipo);
      const netInfo = classifyNetwork(lk.tipo === 'IP' ? idInfo.cleanValue : lk.ultima_ip);
      const threshold = lk.tipo === 'IP' ? 10 : 5;
      const isBlocked = Number(lk.remaining_sec) > 0;
      const attempts = Number(lk.intentos_fallidos || 0);
      const matchedUser =
        lk.tipo === 'EMAIL'
          ? lookupUser(idInfo.cleanValue)
          : lookupUser(lk.ultimo_email_intentado);

      const severidad = isBlocked
        ? Number(lk.remaining_sec) >= 900 || attempts >= 10
          ? 'CRITICA'
          : 'ALTA'
        : attempts >= 3
          ? 'MEDIA'
          : 'BAJA';

      return {
        ...lk,
        identificador_limpio: idInfo.cleanValue,
        subtipo_identificador: idInfo.subtipo,
        subtipo_etiqueta: idInfo.etiqueta,
        red_info: netInfo,
        umbral_bloqueo: threshold,
        usuario_vinculado: matchedUser,
        dispositivo_resumen: summarizeUserAgent(lk.ultimo_user_agent),
        ip_cuentas_relacionadas: lk.ultima_ip ? ipAccountsCountMap.get(String(lk.ultima_ip)) || 0 : 0,
        severidad,
      };
    });

    const enrichedAlerts = alerts.map((al) => {
      const idInfo = classifyAccountIdentifier(al.email_intentado || '', 'EMAIL');
      const netInfo = classifyNetwork(al.ip_origen);
      return {
        ...al,
        subtipo_identificador: idInfo.subtipo,
        subtipo_etiqueta: idInfo.etiqueta,
        red_info: netInfo,
        usuario_vinculado: lookupUser(al.email_intentado),
        dispositivo_resumen: summarizeUserAgent(al.user_agent),
      };
    });

    return { activeLocks: enrichedLocks, alerts: enrichedAlerts };
  }

  static async getIncidentTrace(params: { clave?: string; email?: string; ip?: string }) {
    let claveParam = String(params.clave || '').trim();
    let targetAccount = String(params.email || '').trim().toLowerCase();
    let targetIp = String(params.ip || '').trim();

    let primaryLock: any = null;
    if (claveParam) {
      const [lockRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT clave, tipo, intentos_fallidos, bloqueado_hasta, ultimo_intento,
                ultima_ip, ultimo_user_agent, ultimo_email_intentado, ultimo_motivo,
                GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta)) AS remaining_sec
         FROM login_intentos_seguridad
         WHERE clave = ? LIMIT 1`,
        [claveParam]
      );
      if (lockRows.length > 0) {
        primaryLock = lockRows[0];
        if (primaryLock.tipo === 'IP') {
          targetIp = targetIp || stripKeyPrefix(primaryLock.clave);
          targetAccount = targetAccount || String(primaryLock.ultimo_email_intentado || '').toLowerCase();
        } else {
          targetAccount = targetAccount || stripKeyPrefix(primaryLock.clave).toLowerCase();
          targetIp = targetIp || String(primaryLock.ultima_ip || '');
        }
      } else if (claveParam.toUpperCase().startsWith('IP:')) {
        targetIp = targetIp || stripKeyPrefix(claveParam);
      } else if (claveParam.toUpperCase().startsWith('EMAIL:')) {
        targetAccount = targetAccount || stripKeyPrefix(claveParam).toLowerCase();
      }
    }

    // Buscar registros complementarios (pareja IP <-> Cuenta)
    const companionKeys: string[] = [];
    if (targetAccount) companionKeys.push(normalizeEmailKey(targetAccount));
    if (targetIp) companionKeys.push(normalizeIpKey(targetIp));

    let companionLocks: any[] = [];
    if (companionKeys.length > 0) {
      const [cRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT clave, tipo, intentos_fallidos, bloqueado_hasta, ultimo_intento,
                ultima_ip, ultimo_user_agent, ultimo_email_intentado, ultimo_motivo,
                GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta)) AS remaining_sec
         FROM login_intentos_seguridad
         WHERE clave IN (?)`,
        [companionKeys]
      );
      companionLocks = cRows.map((r) => {
        const idInfo = classifyAccountIdentifier(r.clave, r.tipo);
        return {
          ...r,
          identificador_limpio: idInfo.cleanValue,
          subtipo_etiqueta: idInfo.etiqueta,
          umbral_bloqueo: r.tipo === 'IP' ? 10 : 5,
        };
      });
    }

    // Timeline de alertas en security_alertas_acceso
    const alertWhere: string[] = [];
    const alertParams: any[] = [];
    if (targetAccount) {
      alertWhere.push('LOWER(email_intentado) = ?');
      alertParams.push(targetAccount);
    }
    if (targetIp) {
      alertWhere.push('ip_origen = ?');
      alertParams.push(targetIp);
    }

    let timeline: any[] = [];
    if (alertWhere.length > 0) {
      const [tRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT * FROM security_alertas_acceso WHERE ${alertWhere.join(' OR ')} ORDER BY id DESC LIMIT 80`,
        alertParams
      );
      timeline = tRows.map((al) => ({
        ...al,
        dispositivo_resumen: summarizeUserAgent(al.user_agent),
        red_info: classifyNetwork(al.ip_origen),
      }));
    }

    // Otras cuentas intentadas desde la misma IP (clave para identificar al usuario detrás de una IP o DNI)
    const correlatedAccountsRaw: Map<string, { account: string; intentos: number; ultimoIntento: string; motivo?: string | null }> = new Map();
    if (targetIp) {
      const [ipLocks] = await dbPool.query<RowDataPacket[]>(
        `SELECT clave, intentos_fallidos, ultimo_intento, ultimo_motivo
         FROM login_intentos_seguridad
         WHERE tipo = 'EMAIL' AND ultima_ip = ?
         ORDER BY ultimo_intento DESC LIMIT 30`,
        [targetIp]
      );
      for (const r of ipLocks) {
        const acc = stripKeyPrefix(r.clave).toLowerCase();
        correlatedAccountsRaw.set(acc, {
          account: acc,
          intentos: Number(r.intentos_fallidos || 0),
          ultimoIntento: r.ultimo_intento,
          motivo: r.ultimo_motivo || null,
        });
      }

      const [ipAlerts] = await dbPool.query<RowDataPacket[]>(
        `SELECT LOWER(email_intentado) AS acc, MAX(intentos) AS max_int, MAX(fecha) AS last_fecha
         FROM security_alertas_acceso
         WHERE ip_origen = ? AND email_intentado IS NOT NULL AND email_intentado != ''
         GROUP BY LOWER(email_intentado)
         ORDER BY last_fecha DESC LIMIT 30`,
        [targetIp]
      );
      for (const r of ipAlerts) {
        const acc = String(r.acc || '').trim();
        if (acc && !correlatedAccountsRaw.has(acc)) {
          correlatedAccountsRaw.set(acc, {
            account: acc,
            intentos: Number(r.max_int || 1),
            ultimoIntento: r.last_fecha,
          });
        }
      }
    }

    // Todas las IPs desde donde se intentó acceder a la cuenta objetivo
    const correlatedIpsMap = new Map<string, { ip: string; eventos: number; ultimoIntento: string; redInfo: NetworkInfo }>();
    if (targetAccount) {
      const [accAlerts] = await dbPool.query<RowDataPacket[]>(
        `SELECT ip_origen, COUNT(*) AS eventos, MAX(fecha) AS last_fecha
         FROM security_alertas_acceso
         WHERE LOWER(email_intentado) = ? AND ip_origen IS NOT NULL AND ip_origen != ''
         GROUP BY ip_origen
         ORDER BY last_fecha DESC LIMIT 20`,
        [targetAccount]
      );
      for (const r of accAlerts) {
        const ipStr = String(r.ip_origen || '').trim();
        if (ipStr) {
          correlatedIpsMap.set(ipStr, {
            ip: ipStr,
            eventos: Number(r.eventos || 1),
            ultimoIntento: r.last_fecha,
            redInfo: classifyNetwork(ipStr),
          });
        }
      }
    }
    if (targetIp && !correlatedIpsMap.has(targetIp)) {
      correlatedIpsMap.set(targetIp, {
        ip: targetIp,
        eventos: Number(primaryLock?.intentos_fallidos || 1),
        ultimoIntento: primaryLock?.ultimo_intento || new Date().toISOString(),
        redInfo: classifyNetwork(targetIp),
      });
    }

    // Resolver usuarios en BD (cuenta objetivo + cuentas correlacionadas desde esa IP)
    const allLookupIds = [
      ...(targetAccount ? [targetAccount] : []),
      ...Array.from(correlatedAccountsRaw.keys()),
    ];
    const usersMap = await resolveUsersByIdentifiers(allLookupIds);
    const findUser = (id: string) =>
      usersMap.get(id) || (id.includes('@') ? usersMap.get(id.split('@')[0]) || null : null);

    const matchedUser = targetAccount ? findUser(targetAccount) : null;
    const correlatedAccountsFromIp = Array.from(correlatedAccountsRaw.values()).map((item) => {
      const cls = classifyAccountIdentifier(item.account, 'EMAIL');
      return {
        ...item,
        subtipo_etiqueta: cls.etiqueta,
        usuario_vinculado: findUser(item.account),
      };
    });

    // Actividad reciente del usuario vinculado (si existe en `usuarios`)
    let recentUserTickets: any[] = [];
    let recentUserAuditLogs: any[] = [];
    if (matchedUser && matchedUser.source === 'USUARIOS') {
      const [tRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT id, codigo_correlativo, titulo, estado, fecha_apertura AS fecha_creacion
         FROM tickets
         WHERE solicitante_id = ? OR tecnico_id = ?
         ORDER BY id DESC LIMIT 5`,
        [matchedUser.id, matchedUser.id]
      );
      recentUserTickets = tRows;

      const [aRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT id, accion, valor_nuevo, ip_origen, fecha
         FROM logs_auditoria
         WHERE usuario_id = ?
         ORDER BY id DESC LIMIT 6`,
        [matchedUser.id]
      );
      recentUserAuditLogs = aRows;
    }

    // También revisar si existe actividad exitosa en logs_auditoria desde esa misma IP!
    let auditActivityFromIp: any[] = [];
    if (targetIp) {
      const [ipLogRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT l.id, l.accion, l.fecha, l.ip_origen,
                u.id AS usuario_id, u.nombres, u.apellidos, u.email, u.facultad_dependencia
         FROM logs_auditoria l
         LEFT JOIN usuarios u ON u.id = l.usuario_id
         WHERE l.ip_origen LIKE ?
         ORDER BY l.id DESC LIMIT 6`,
        [`%${normalizeIpString(targetIp)}%`]
      );
      auditActivityFromIp = ipLogRows;
    }

    // Construir Diagnóstico claro en lenguaje humano para el Admin
    const netInfo = classifyNetwork(targetIp);
    const idInfo = classifyAccountIdentifier(
      targetAccount || targetIp || stripKeyPrefix(claveParam),
      primaryLock?.tipo || (targetAccount ? 'EMAIL' : 'IP')
    );

    const isBlocked = companionLocks.some((c) => Number(c.remaining_sec) > 0);
    const maxAttempts = companionLocks.reduce((m, c) => Math.max(m, Number(c.intentos_fallidos || 0)), 0);

    let nivelRiesgo: 'CRITICO' | 'ALTO' | 'MEDIO' | 'BAJO' = 'BAJO';
    if (isBlocked && netInfo.scope === 'RED_EXTERNA') nivelRiesgo = 'CRITICO';
    else if (isBlocked || maxAttempts >= 8) nivelRiesgo = 'ALTO';
    else if (maxAttempts >= 3 || netInfo.scope === 'RED_EXTERNA') nivelRiesgo = 'MEDIO';

    const probableCausaParts: string[] = [];
    const accionesRecomendadas: string[] = [];

    if (idInfo.subtipo === 'DNI_POSIBLE') {
      probableCausaParts.push(
        `El texto ingresado ("${idInfo.cleanValue}") tiene formato de DNI de 8 dígitos y NO corresponde a un correo ni usuario de Active Directory.`
      );
      accionesRecomendadas.push(
        'Orientar al usuario para que inicie sesión con su usuario institucional de correo/Active Directory (ej. jperez, sin @lamolina.edu.pe o correo completo), NO con su número de DNI.'
      );
    } else if (!matchedUser && targetAccount) {
      probableCausaParts.push(
        `El identificador "${targetAccount}" no existe en la tabla de usuarios registrados ni como cuenta A.D. sincronizada.`
      );
      accionesRecomendadas.push(
        'Verificar en "Usuarios" si la cuenta existe o ejecutar "Sincronizar Directorio Activo" si es personal recién creado en A.D.'
      );
    } else if (matchedUser) {
      probableCausaParts.push(
        `El identificador corresponde a ${matchedUser.nombreCompleto} (${matchedUser.facultadDependencia}). Probablemente ingresó una contraseña incorrecta o vencida en Active Directory.`
      );
      accionesRecomendadas.push(
        `Confirmar si ${matchedUser.nombreCompleto} tiene su clave de Active Directory vigente o si requiere desbloqueo manual.`
      );
    }

    if (netInfo.scope === 'RED_INTERNA_UNALM') {
      probableCausaParts.push(`El tráfico proviene de la red interna del campus (${netInfo.ip}), lo cual suele indicar error de digitación de un usuario en oficina/laboratorio.`);
    } else if (netInfo.scope === 'RED_EXTERNA') {
      probableCausaParts.push(`El tráfico proviene de una IP pública externa (${netInfo.ip}). Vigilar si intenta múltiples usuarios distintos.`);
      accionesRecomendadas.push('Revisar si aparecen múltiples cuentas distintas desde esta misma IP; si no pertenece a un trabajador remoto conocido, mantener el bloqueo.');
    }

    if (correlatedAccountsFromIp.length > 1) {
      const others = correlatedAccountsFromIp
        .filter((c) => c.account !== targetAccount)
        .map((c) => (c.usuario_vinculado ? `${c.account} (${c.usuario_vinculado.nombreCompleto})` : c.account))
        .slice(0, 4);
      if (others.length > 0) {
        probableCausaParts.push(`Desde la misma IP (${netInfo.ip}) también se registraron intentos fallidos con: ${others.join(', ')}.`);
      }
    }

    if (auditActivityFromIp.length > 0) {
      const actor = auditActivityFromIp[0];
      if (actor.nombres) {
        probableCausaParts.push(
          `Nota de trazabilidad: En logs del sistema, desde esta IP (${netInfo.ip}) operó anteriormente ${actor.nombres} ${actor.apellidos} (${actor.email}).`
        );
      }
    }

    if (isBlocked) {
      accionesRecomendadas.unshift('Si verificaste que es un usuario legítimo que ya recordó su clave, puedes pulsar "Desbloquear / Reiniciar Conteo".');
    } else if (maxAttempts > 0) {
      accionesRecomendadas.push('Actualmente está "En observación": el bloqueo automático recién se activa a los 5 fallos (por cuenta) o 10 fallos (por IP).');
    }

    return {
      query: { clave: claveParam || null, email: targetAccount || null, ip: targetIp || null },
      identificadorPrincipal: idInfo,
      redInfo: netInfo,
      dispositivoResumen: summarizeUserAgent(
        primaryLock?.ultimo_user_agent || timeline[0]?.user_agent || null
      ),
      ultimoUserAgentRaw: primaryLock?.ultimo_user_agent || timeline[0]?.user_agent || null,
      ultimoMotivo: primaryLock?.ultimo_motivo || timeline[0]?.detalles || null,
      companionLocks,
      matchedUser,
      correlatedAccountsFromIp,
      correlatedIpsForAccount: Array.from(correlatedIpsMap.values()),
      recentUserTickets,
      recentUserAuditLogs,
      auditActivityFromIp,
      timeline,
      diagnosis: {
        nivelRiesgo,
        isBlocked,
        maxAttempts,
        resumen: probableCausaParts.join(' '),
        accionesRecomendadas,
      },
    };
  }

  static async unlockKey(clave: string): Promise<void> {
    await dbPool.query(
      `UPDATE login_intentos_seguridad SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE clave = ?`,
      [clave]
    );
  }
}
