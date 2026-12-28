/**
 * Validadores estrictos de seguridad e integridad para formularios públicos (Anti-inyección / Anti-datos ficticios).
 */

export const ALLOWED_CONDICIONES_AD = new Set<string>([
  'Locador de Servicios',
  'FDA (Fundación para el Desarrollo Agrario)',
  'CAS (Contrato Administrativo de Servicios)',
  'Nombrado (Personal Nombrado)',
  'Contratado (Personal Contratado)',
  'Docente (Docente Ordinario / Contratado)',
  'Alumno (Pregrado / Posgrado)',
  'Practicante (Preprofesional / Profesional)',
  'Personal Externo / Proyecto Especial',
  'Otro',
]);

const FORBIDDEN_DNIS = new Set<string>([
  '00000000',
  '11111111',
  '22222222',
  '33333333',
  '44444444',
  '55555555',
  '66666666',
  '77777777',
  '88888888',
  '99999999',
  '12345678',
  '01234567',
  '23456789',
  '87654321',
  '98765432',
  '76543210',
  '11223344',
  '12121212',
  '12341234',
  '00000001',
]);

const DANGEROUS_PATTERNS: RegExp[] = [
  /<\s*\/?\s*[a-zA-Z][^>]*>/i, // Etiquetas HTML / SVG / Script
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /on\w+\s*=/i, // Event handlers XSS (onload=, onerror=, etc.)
  /\$\{[^}]*\}/, // Template injection ${...}
  /\{\{[^}]*\}\}/, // Template injection {{...}}
  /\b(UNION\s+ALL\s+SELECT|UNION\s+SELECT|DROP\s+TABLE|ALTER\s+TABLE|DELETE\s+FROM|INSERT\s+INTO)\b/i,
  /[\x00-\x08\x0B\x0C\x0E-\x1F]/, // Caracteres de control no imprimibles
];

export function hasDangerousPayload(input: string): boolean {
  return DANGEROUS_PATTERNS.some((rx) => rx.test(input));
}

export function validatePeruvianDni(input: unknown): { isValid: boolean; cleanDni: string; error?: string } {
  if (typeof input !== 'string' && typeof input !== 'number') {
    return { isValid: false, cleanDni: '', error: 'El DNI es obligatorio.' };
  }

  const clean = String(input).trim();
  if (!/^\d{8}$/.test(clean)) {
    return { isValid: false, cleanDni: clean, error: 'El DNI debe contener exactamente 8 dígitos numéricos.' };
  }

  if (FORBIDDEN_DNIS.has(clean)) {
    return { isValid: false, cleanDni: clean, error: 'El DNI ingresado no es válido (secuencia o patrón ficticio detectado).' };
  }

  // Rechazar 6+ dígitos idénticos consecutivos
  if (/(\d)\1{5,}/.test(clean)) {
    return { isValid: false, cleanDni: clean, error: 'El DNI ingresado no es válido (dígitos repetitivos).' };
  }

  // Rechazar 6+ dígitos consecutivos ascendentes o descendentes
  for (let i = 0; i <= clean.length - 6; i++) {
    let asc = true;
    let desc = true;
    for (let j = 1; j < 6; j++) {
      const prev = Number(clean[i + j - 1]);
      const curr = Number(clean[i + j]);
      if (curr !== prev + 1) asc = false;
      if (curr !== prev - 1) desc = false;
    }
    if (asc || desc) {
      return { isValid: false, cleanDni: clean, error: 'El DNI ingresado no es válido (secuencia consecutiva ficticia).' };
    }
  }

  return { isValid: true, cleanDni: clean };
}

export function validateFullName(input: unknown): { isValid: boolean; cleanName: string; error?: string } {
  if (typeof input !== 'string' || !input.trim()) {
    return { isValid: false, cleanName: '', error: 'El nombre y apellidos completos es obligatorio.' };
  }

  const clean = input.trim().replace(/\s+/g, ' ');
  if (hasDangerousPayload(clean)) {
    return { isValid: false, cleanName: clean, error: 'El nombre contiene caracteres o expresiones no permitidas.' };
  }

  if (clean.length < 5 || clean.length > 120) {
    return { isValid: false, cleanName: clean, error: 'El nombre completo debe tener entre 5 y 120 caracteres.' };
  }

  if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'´`\-\.\s]+$/.test(clean)) {
    return { isValid: false, cleanName: clean, error: 'El nombre solo debe contener letras, espacios, tildes o guiones.' };
  }

  const words = clean.split(' ').filter((w) => w.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '').length >= 2);
  if (words.length < 2) {
    return { isValid: false, cleanName: clean, error: 'Debe ingresar sus nombres y apellidos completos (mínimo 2 palabras).' };
  }

  return { isValid: true, cleanName: clean };
}

export function validateStrictEmail(input: unknown): { isValid: boolean; cleanEmail: string; error?: string } {
  if (typeof input !== 'string' || !input.trim()) {
    return { isValid: false, cleanEmail: '', error: 'Debe ingresar un correo válido de contacto o institucional.' };
  }

  const clean = input.trim().toLowerCase();
  if (clean.length > 150 || hasDangerousPayload(clean)) {
    return { isValid: false, cleanEmail: clean, error: 'El correo electrónico contiene caracteres no permitidos o excede la longitud.' };
  }

  if (!/^[^\s@<>()[\]\\,;:\"]+@[^\s@<>()[\]\\,;:\"]+\.[^\s@<>()[\]\\,;:\"]{2,}$/.test(clean)) {
    return { isValid: false, cleanEmail: clean, error: 'El formato del correo electrónico no es válido.' };
  }

  return { isValid: true, cleanEmail: clean };
}

export function validateAnexo(input: unknown): { isValid: boolean; cleanAnexo?: string; error?: string } {
  if (input === undefined || input === null || String(input).trim() === '') {
    return { isValid: true, cleanAnexo: undefined };
  }

  const clean = String(input).trim().replace(/\s+/g, ' ');
  if (hasDangerousPayload(clean)) {
    return { isValid: false, error: 'El anexo telefónico contiene caracteres no permitidos.' };
  }

  if (clean.length > 30 || !/^[A-Za-z0-9\-\s\.#\/]+$/.test(clean)) {
    return { isValid: false, error: 'El anexo telefónico solo permite dígitos, letras, espacios y guiones (máx. 30 caracteres).' };
  }

  return { isValid: true, cleanAnexo: clean };
}
