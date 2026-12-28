/**
 * Validador y Formateador de Telefonía Móvil para Perú (MTC / Osiptel - Nivel 1)
 * Reglas:
 * 1. Debe constar exactamente de 9 dígitos.
 * 2. Debe iniciar obligatoriamente con el dígito '9'.
 * 3. Admite prefijos +51 o 51, limpiándolos para formato nacional.
 * 4. Descarte de números falsos, repetitivos o secuencias ficticias obvias.
 */

export interface PhoneValidationResult {
  isValid: boolean;
  cleanNumber: string; // Solo los 9 dígitos limpios
  formattedNumber: string; // Formato visual '9XX XXX XXX'
  error?: string;
}

// Patrones ficticios y secuencias comunes no válidas
const FORBIDDEN_PATTERNS = new Set([
  '999999999',
  '900000000',
  '911111111',
  '922222222',
  '933333333',
  '944444444',
  '955555555',
  '966666666',
  '977777777',
  '988888888',
  '987654321',
  '987654320',
  '912345678',
  '923456789',
  '901234567',
  '909090909',
  '919191919',
  '989898989',
  '912341234',
  '900000001',
]);

/**
 * Valida si un número celular cumple la estructura oficial peruana
 */
export function validatePeruvianPhone(input: string | undefined | null, isRequired = true): PhoneValidationResult {
  if (!input || !input.trim()) {
    if (!isRequired) {
      return { isValid: true, cleanNumber: '', formattedNumber: '' };
    }
    return {
      isValid: false,
      cleanNumber: '',
      formattedNumber: '',
      error: 'El número de celular es obligatorio.',
    };
  }

  // Extraer solo los números
  let digits = input.trim().replace(/\D/g, '');

  // Si tiene prefijo país Perú 51 al inicio y 11 dígitos, remover 51
  if (digits.startsWith('51') && digits.length === 11) {
    digits = digits.slice(2);
  }

  if (digits.length === 0) {
    return {
      isValid: false,
      cleanNumber: '',
      formattedNumber: '',
      error: 'Debe ingresar dígitos numéricos.',
    };
  }

  // En Perú los móviles siempre inician con 9
  if (!digits.startsWith('9')) {
    return {
      isValid: false,
      cleanNumber: digits,
      formattedNumber: formatPhoneDigits(digits),
      error: 'El celular debe iniciar con 9 (móviles Perú).',
    };
  }

  if (digits.length < 9) {
    return {
      isValid: false,
      cleanNumber: digits,
      formattedNumber: formatPhoneDigits(digits),
      error: `Número incompleto: faltan ${9 - digits.length} dígito(s).`,
    };
  }

  if (digits.length > 9) {
    return {
      isValid: false,
      cleanNumber: digits.slice(0, 9),
      formattedNumber: formatPhoneDigits(digits.slice(0, 9)),
      error: 'El número no debe exceder los 9 dígitos.',
    };
  }

  // Comprobar patrones falsos conocidos
  if (FORBIDDEN_PATTERNS.has(digits)) {
    return {
      isValid: false,
      cleanNumber: digits,
      formattedNumber: formatPhoneDigits(digits),
      error: 'Número no auténtico: secuencia ficticia o repetitiva detectada.',
    };
  }

  // Detectar secuencias de más de 5 dígitos consecutivos iguales (ej: 988888812)
  if (/(\d)\1{4,}/.test(digits)) {
    return {
      isValid: false,
      cleanNumber: digits,
      formattedNumber: formatPhoneDigits(digits),
      error: 'Número no válido: demasiados dígitos repetidos consecutivamente.',
    };
  }

  // Detectar secuencias ascendentes/descendentes de 6+ dígitos
  for (let i = 0; i <= digits.length - 6; i++) {
    let asc = true;
    let desc = true;
    for (let j = 1; j < 6; j++) {
      const prev = Number(digits[i + j - 1]);
      const curr = Number(digits[i + j]);
      if (curr !== prev + 1) asc = false;
      if (curr !== prev - 1) desc = false;
    }
    if (asc || desc) {
      return {
        isValid: false,
        cleanNumber: digits,
        formattedNumber: formatPhoneDigits(digits),
        error: 'Número no válido: secuencia numérica consecutiva ficticia.',
      };
    }
  }

  // Detectar patrón alternado repetitivo (ej. 919191919)
  if (/^(\d\d)\1{3,}\d?$/.test(digits)) {
    return {
      isValid: false,
      cleanNumber: digits,
      formattedNumber: formatPhoneDigits(digits),
      error: 'Número no auténtico: patrón repetitivo detectado.',
    };
  }

  return {
    isValid: true,
    cleanNumber: digits,
    formattedNumber: formatPhoneDigits(digits),
  };
}

/**
 * Formatea una cadena de números al formato estándar '9XX XXX XXX'
 */
export function formatPhoneDigits(digits: string): string {
  const clean = digits.replace(/\D/g, '').slice(0, 9);
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 9)}`;
}

/**
 * Limpia y auto-formatea el valor mientras el usuario tipea en un input
 */
export function handlePhoneInputChange(value: string): string {
  // Extraer solo dígitos y limitar a 9
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('51') && digits.length > 9) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 9);
  return formatPhoneDigits(digits);
}

const FORBIDDEN_DNIS = new Set([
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

export function validatePeruvianDni(input: string): { isValid: boolean; cleanDni: string; error?: string } {
  const clean = (input || '').trim().replace(/\D/g, '');
  if (!/^\d{8}$/.test(clean)) {
    return { isValid: false, cleanDni: clean, error: 'El DNI debe contener exactamente 8 dígitos numéricos.' };
  }
  if (FORBIDDEN_DNIS.has(clean) || /(\d)\1{5,}/.test(clean)) {
    return { isValid: false, cleanDni: clean, error: 'El DNI ingresado no es válido (secuencia o patrón ficticio).' };
  }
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
      return { isValid: false, cleanDni: clean, error: 'El DNI ingresado no es válido (secuencia numérica consecutiva).' };
    }
  }
  return { isValid: true, cleanDni: clean };
}
