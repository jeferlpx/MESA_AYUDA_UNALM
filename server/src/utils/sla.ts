import { TicketPriority, TicketImpact, TicketUrgency, TicketComplejidad } from '../types';

const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000; // UTC-5 fijo (Perú no tiene horario de verano)
const WORK_START_MIN = 8 * 60; // 08:00
const LUNCH_START_MIN = 12 * 60; // 12:00
const LUNCH_END_MIN = 13 * 60; // 13:00
const WORK_END_MIN = 15 * 60 + 45; // 15:45

export function calculatePriority(impact: TicketImpact, urgency: TicketUrgency): TicketPriority {
  if (urgency === 'CRITICA' || (impact === 'ALTO' && urgency === 'ALTA')) return 'CRITICA';
  if (impact === 'ALTO' || urgency === 'ALTA') return 'ALTA';
  if (impact === 'MEDIO' || urgency === 'MEDIA') return 'MEDIA';
  return 'BAJA';
}

function toLimaComponents(utcDate: Date) {
  const lima = new Date(utcDate.getTime() - LIMA_OFFSET_MS);
  return {
    year: lima.getUTCFullYear(),
    month: lima.getUTCMonth(),
    day: lima.getUTCDate(),
    dow: lima.getUTCDay(), // 0=Dom, 1=Lun .. 5=Vie, 6=Sab
    minuteOfDay: lima.getUTCHours() * 60 + lima.getUTCMinutes(),
  };
}

function fromLimaComponents(year: number, month: number, day: number, minuteOfDay: number): Date {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  const limaMs = Date.UTC(year, month, day, h, m, 0, 0);
  return new Date(limaMs + LIMA_OFFSET_MS);
}

/**
 * Avanza `minutesToAdd` minutos dentro de la jornada hábil institucional (Lun-Vie 08:00-15:45 Lima).
 * Para prioridad CRITICA (servicios críticos 24x7), avanza en tiempo corrido.
 */
export function addBusinessMinutes(
  startDate: Date,
  minutesToAdd: number,
  isCritical24x7 = false
): Date {
  const safeMinutes = Math.max(0, Math.round(minutesToAdd));
  if (safeMinutes === 0) return new Date(startDate.getTime());

  if (isCritical24x7) {
    return new Date(startDate.getTime() + safeMinutes * 60 * 1000);
  }

  let remaining = safeMinutes;
  let cursor = new Date(startDate.getTime());

  // Seguridad contra bucles infinitos (máximo 400 días calendario)
  for (let guard = 0; guard < 400 && remaining > 0; guard += 1) {
    const c = toLimaComponents(cursor);
    const isWeekday = c.dow >= 1 && c.dow <= 5;

    if (!isWeekday || c.minuteOfDay >= WORK_END_MIN) {
      // Saltar al día siguiente 08:00
      cursor = fromLimaComponents(c.year, c.month, c.day + 1, WORK_START_MIN);
      continue;
    }

    // Saltar refrigerio / almuerzo (12:00 - 13:00)
    if (c.minuteOfDay >= LUNCH_START_MIN && c.minuteOfDay < LUNCH_END_MIN) {
      cursor = fromLimaComponents(c.year, c.month, c.day, LUNCH_END_MIN);
      continue;
    }

    const effectiveStart = Math.max(c.minuteOfDay, WORK_START_MIN);
    const segmentEnd = effectiveStart < LUNCH_START_MIN ? LUNCH_START_MIN : WORK_END_MIN;
    const availableInSegment = segmentEnd - effectiveStart;

    if (remaining <= availableInSegment) {
      return fromLimaComponents(c.year, c.month, c.day, effectiveStart + remaining);
    }

    remaining -= availableInSegment;
    cursor =
      segmentEnd === LUNCH_START_MIN
        ? fromLimaComponents(c.year, c.month, c.day, LUNCH_END_MIN)
        : fromLimaComponents(c.year, c.month, c.day + 1, WORK_START_MIN);
  }

  return cursor;
}

/**
 * Calcula los minutos hábiles transcurridos entre dos fechas (Lun-Vie 08:00-15:45 Lima, o 24x7 si es CRITICA).
 */
export function calculateBusinessMinutesBetween(
  startDate: Date,
  endDate: Date,
  isCritical24x7 = false
): number {
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  if (endMs <= startMs) return 0;

  if (isCritical24x7) {
    return Math.round((endMs - startMs) / 60000);
  }

  let total = 0;
  let cursor = new Date(startMs);

  for (let guard = 0; guard < 400 && cursor.getTime() < endMs; guard += 1) {
    const c = toLimaComponents(cursor);
    const isWeekday = c.dow >= 1 && c.dow <= 5;

    if (!isWeekday || c.minuteOfDay >= WORK_END_MIN) {
      cursor = fromLimaComponents(c.year, c.month, c.day + 1, WORK_START_MIN);
      continue;
    }

    // Sumar solo tramos laborables: 08:00-12:00 y 13:00-15:45 (excluye almuerzo 12:00-13:00)
    const segments: Array<[number, number]> = [
      [WORK_START_MIN, LUNCH_START_MIN],
      [LUNCH_END_MIN, WORK_END_MIN],
    ];
    for (const [segStart, segEnd] of segments) {
      const windowStartMs = fromLimaComponents(c.year, c.month, c.day, segStart).getTime();
      const windowEndMs = fromLimaComponents(c.year, c.month, c.day, segEnd).getTime();
      if (endMs <= windowStartMs) break;
      const overlapStart = Math.max(windowStartMs, cursor.getTime());
      const overlapEnd = Math.min(windowEndMs, endMs);
      if (overlapEnd > overlapStart) {
        total += Math.round((overlapEnd - overlapStart) / 60000);
      }
    }

    cursor = fromLimaComponents(c.year, c.month, c.day + 1, WORK_START_MIN);
  }

  return total;
}

export function calculateSLADeadlines(
  baseHoursResponse: number,
  baseHoursResolution: number,
  priority: TicketPriority,
  complexity: TicketComplejidad = 'BAJA',
  baseDate: Date = new Date()
): { fechaLimiteRespuesta: Date; fechaLimiteResolucion: Date } {
  let priorityMultiplier = 1.0;
  switch (priority) {
    case 'CRITICA':
      priorityMultiplier = 0.25;
      break;
    case 'ALTA':
      priorityMultiplier = 0.5;
      break;
    case 'MEDIA':
      priorityMultiplier = 1.0;
      break;
    case 'BAJA':
      priorityMultiplier = 1.5;
      break;
  }

  let complexityMultiplier = 1.0;
  switch (complexity) {
    case 'MEDIA':
      complexityMultiplier = 1.5;
      break;
    case 'ALTA':
      complexityMultiplier = 2.0;
      break;
    case 'COMPLEJA':
      complexityMultiplier = 3.0;
      break;
    case 'BAJA':
    default:
      complexityMultiplier = 1.0;
      break;
  }

  const effectiveHoursResponse = Math.max(1, Math.round(baseHoursResponse * priorityMultiplier));
  const effectiveHoursResolution = Math.max(
    2,
    Math.round(baseHoursResolution * priorityMultiplier * complexityMultiplier)
  );
  const isCritical24x7 = priority === 'CRITICA';

  const fechaLimiteRespuesta = addBusinessMinutes(baseDate, effectiveHoursResponse * 60, isCritical24x7);
  const fechaLimiteResolucion = addBusinessMinutes(baseDate, effectiveHoursResolution * 60, isCritical24x7);

  return {
    fechaLimiteRespuesta,
    fechaLimiteResolucion,
  };
}
