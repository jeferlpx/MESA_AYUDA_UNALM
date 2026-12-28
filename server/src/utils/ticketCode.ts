import { dbPool } from '../config/db';
import { RowDataPacket } from 'mysql2';
import { ModuleArea } from '../types';

/** Obtiene el año calendario vigente en Perú (America/Lima, UTC-5). */
function getLimaYear(): number {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
  }).format(new Date());
  const parsed = parseInt(formatted, 10);
  return Number.isNaN(parsed) ? new Date().getFullYear() : parsed;
}

/**
 * Genera el siguiente código correlativo único para un ticket (OTIC-YYYY-NNNNN o SG-YYYY-NNNNN).
 * Usa MAX numérico sobre sufijos válidos en lugar de ORDER BY id DESC para evitar saltos/colisiones.
 */
export async function generateTicketCode(
  modulo: ModuleArea = 'OTIC',
  retryOffset = 0
): Promise<string> {
  const currentYear = getLimaYear();
  const codePrefix = modulo === 'SERVICIOS_GENERALES' ? 'SG' : 'OTIC';
  const prefix = `${codePrefix}-${currentYear}-`;
  const regexPattern = `^${codePrefix}-${currentYear}-[0-9]+$`;

  const [rows] = await dbPool.query<RowDataPacket[]>(
    `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(codigo_correlativo, '-', -1) AS UNSIGNED)), 0) AS max_seq
     FROM tickets
     WHERE codigo_correlativo REGEXP ?`,
    [regexPattern]
  );

  const currentMax = Number(rows[0]?.max_seq || 0);
  let nextSequence = (Number.isFinite(currentMax) ? currentMax : 0) + 1 + Math.max(0, retryOffset);

  for (let probe = 0; probe < 10; probe += 1) {
    const candidate = `${prefix}${String(nextSequence).padStart(5, '0')}`;
    const [existsRows] = await dbPool.query<RowDataPacket[]>(
      'SELECT 1 FROM tickets WHERE codigo_correlativo = ? LIMIT 1',
      [candidate]
    );
    if (existsRows.length === 0) {
      return candidate;
    }
    nextSequence += 1;
  }

  return `${prefix}${String(nextSequence).padStart(5, '0')}`;
}

/** Detecta colisión de unicidad en codigo_correlativo (ER_DUP_ENTRY / errno 1062) para reintento seguro. */
export function isDuplicateTicketCodeError(error: unknown): boolean {
  const err = error as { code?: string; errno?: number; message?: string } | null;
  if (!err || (err.code !== 'ER_DUP_ENTRY' && err.errno !== 1062)) {
    return false;
  }
  const msg = String(err.message || '');
  return msg.includes('codigo_correlativo') || msg.includes('uq_tickets_codigo_correlativo');
}

