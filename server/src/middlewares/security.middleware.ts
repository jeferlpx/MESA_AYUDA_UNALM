import { Request, Response, NextFunction } from 'express';
import { RoleCode, UserTokenPayload } from '../types';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

const stores: Map<string, RateLimitEntry>[] = [];

// Periodic cleanup of expired rate-limit entries
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const store of stores) {
    for (const [k, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(k);
      }
    }
  }
}, 60 * 1000);
cleanupTimer.unref();

export function createRateLimiter(options: RateLimiterOptions) {
  const store = new Map<string, RateLimitEntry>();
  stores.push(store);

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = options.keyGenerator ? options.keyGenerator(req) : (req.ip || 'unknown');
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message: options.message || 'Demasiadas solicitudes. Por favor espere unos minutos antes de intentar nuevamente.',
      });
    }

    return next();
  };
}

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  keyGenerator: (req) => {
    const ident = String(req.body?.email || req.body?.username || req.body?.identifier || '').toLowerCase().trim().slice(0, 80);
    return `login:${req.ip || 'unknown'}:${ident}`;
  },
  message: 'Demasiados intentos fallidos de inicio de sesión. Por seguridad, espere 15 minutos antes de volver a intentar.',
});

export const loginIpRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `login_ip:${req.ip || 'unknown'}`,
  message: 'Límite de intentos desde su dirección IP excedido temporalmente. Espere unos minutos.',
});

export const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `reg:${req.ip || 'unknown'}`,
  message: 'Límite de solicitudes alcanzado. Por favor intente nuevamente en unos minutos.',
});

export const pinRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req: any) => `pin:${req.user?.id || req.ip || 'unknown'}`,
  message: 'Demasiados intentos con PIN de seguridad. Operación bloqueada temporalmente por 15 minutos.',
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 400,
  keyGenerator: (req) => `api:${req.ip || 'unknown'}`,
  message: 'Límite de peticiones por minuto excedido. Intente nuevamente en un momento.',
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: any, depth: number = 0): any {
  if (depth > 12) return undefined;
  if (typeof value === 'string') {
    return value.replace(/\0/g, '');
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      clean[k] = sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

/**
 * Sanitiza entradas para prevenir null-byte injection y prototype pollution.
 */
export function sanitizeInputMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query);
  }
  next();
}

export function getUserRoles(user?: UserTokenPayload | null): RoleCode[] {
  if (!user) return [];
  if (user.roles && user.roles.length > 0) return user.roles;
  return user.rol ? [user.rol] : [];
}

export function hasAnyRole(user: UserTokenPayload | undefined | null, allowed: RoleCode[]): boolean {
  const roles = getUserRoles(user);
  return roles.some((r) => allowed.includes(r));
}

export function parsePositiveInt(raw: any): number | null {
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function isSafeAvatarPath(rawPath: string): boolean {
  const clean = rawPath.trim().replace(/\\/g, '/');
  if (!clean) return true;
  if (clean.includes('..') || clean.includes('\0')) return false;
  return /^\/?uploads\/[a-f0-9]{16,64}\.(jpg|jpeg|jfif|png|webp|gif)$/i.test(clean);
}
