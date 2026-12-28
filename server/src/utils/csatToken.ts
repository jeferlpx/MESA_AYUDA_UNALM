import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface CsatEmailTokenPayload {
  purpose: 'csat_email';
  ticketId: number;
  solicitanteId: number;
  tecnicoId?: number | null;
  score: number;
}

/** Genera un token firmado (30 días) para calificar en 1 clic desde el correo sin iniciar sesión. */
export function signCsatEmailToken(data: Omit<CsatEmailTokenPayload, 'purpose'>): string {
  const safeScore = Math.min(5, Math.max(1, Math.round(data.score)));
  return jwt.sign(
    {
      purpose: 'csat_email',
      ticketId: data.ticketId,
      solicitanteId: data.solicitanteId,
      tecnicoId: data.tecnicoId || null,
      score: safeScore,
    },
    env.JWT_SECRET,
    { expiresIn: '30d' }
  );
}

/** Valida y decodifica un token CSAT proveniente del enlace de correo. */
export function verifyCsatEmailToken(token: string): CsatEmailTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET) as CsatEmailTokenPayload;
  if (!decoded || decoded.purpose !== 'csat_email' || !decoded.ticketId || !decoded.solicitanteId) {
    throw new Error('Token de encuesta CSAT inválido o expirado');
  }
  return {
    ...decoded,
    score: Math.min(5, Math.max(1, Math.round(Number(decoded.score) || 5))),
  };
}
