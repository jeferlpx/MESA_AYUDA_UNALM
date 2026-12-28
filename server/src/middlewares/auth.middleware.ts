import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UserTokenPayload, RoleCode } from '../types';
import { UserModel } from '../models/user.model';
import { dbPool } from '../config/db';

const lastPresenceUpdateMap = new Map<number, number>();
const PRESENCE_THROTTLE_MS = 30_000;

function trackUserPresence(userId: number, ip: string, userAgent: string) {
  const now = Date.now();
  const last = lastPresenceUpdateMap.get(userId) || 0;
  if (now - last < PRESENCE_THROTTLE_MS) return;
  lastPresenceUpdateMap.set(userId, now);

  dbPool
    .query(
      `UPDATE usuarios
       SET ultima_actividad_en = NOW(),
           ultima_ip = ?,
           ultimo_user_agent = ?,
           sesion_activa = 1
       WHERE id = ?`,
      [(ip || '').slice(0, 64) || null, (userAgent || '').slice(0, 255) || null, userId]
    )
    .catch(() => {
      // No bloquear peticiones si falla telemetría de presencia
    });
}

export function clearUserPresenceCache(userId: number) {
  lastPresenceUpdateMap.delete(userId);
}

export interface AuthenticatedRequest extends Request {
  user?: UserTokenPayload;
}

export async function authenticateJWT(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Acceso denegado: Token de autenticación no proporcionado',
    });
  }

  const token = authHeader.split(' ')[1];

  let decoded: UserTokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as UserTokenPayload;
  } catch (jwtError: any) {
    return res.status(401).json({
      success: false,
      message: 'Acceso denegado: Token inválido o expirado',
    });
  }

  try {
    // Obtener el rol actualizado en tiempo real desde la Base de Datos
    const freshUser = await UserModel.findById(decoded.id);
    if (!freshUser) {
      return res.status(401).json({
        success: false,
        message: 'Acceso denegado: Usuario no encontrado en el sistema',
      });
    }

    if (freshUser.estado === 'BLOQUEADO' || freshUser.estado === 'INACTIVO') {
      return res.status(401).json({
        success: false,
        message: 'Usuario no activo o deshabilitado',
      });
    }

    req.user = {
      ...decoded,
      rol: freshUser.rol_codigo,
      rol_id: freshUser.rol_id,
      roles: freshUser.roles && freshUser.roles.length > 0 ? freshUser.roles : [freshUser.rol_codigo],
      roles_ids: freshUser.roles_ids && freshUser.roles_ids.length > 0 ? freshUser.roles_ids : [freshUser.rol_id],
      nombres: freshUser.nombres,
      apellidos: freshUser.apellidos,
      facultad_dependencia: freshUser.facultad_dependencia,
      puede_derivar_area: Boolean(freshUser.puede_derivar_area),
    };

    trackUserPresence(
      freshUser.id,
      req.ip || String(req.headers['x-forwarded-for'] || ''),
      String(req.headers['user-agent'] || '')
    );

    next();
  } catch (dbError: any) {
    console.error('[authenticateJWT DB query error]:', dbError);
    return res.status(500).json({
      success: false,
      message: 'Error interno del servidor al validar credenciales de usuario',
    });
  }
}

export function authorizeRoles(...allowedRoles: RoleCode[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'No autenticado',
      });
    }

    const userRoles: RoleCode[] = req.user.roles && req.user.roles.length > 0
      ? req.user.roles
      : [req.user.rol];

    const hasPermission = userRoles.some((r) => allowedRoles.includes(r));

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        message: `Acceso restringido: Se requiere alguno de los roles [${allowedRoles.join(', ')}]. Sus roles asignados son [${userRoles.join(', ')}]`,
      });
    }

    next();
  };
}

export function validateUnalmEmail(email: string): boolean {
  const clean = email.toLowerCase().trim();
  if (clean === 'admin' || clean === 'admin@lamolina.edu.pe') return true;
  const unalmDomainRegex = /^[a-zA-Z0-9._%+-]+@lamolina\.edu\.pe$/i;
  return unalmDomainRegex.test(email);
}
