import crypto from 'crypto';
import { env } from '../config/env';

const CHALLENGE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const MIN_HUMAN_TIME_MS = 3000; // Mínimo 3 segundos entre carga y envío

// Nonces ya consumidos para evitar ataques de repetición (replay attacks)
const usedNonces = new Map<string, number>();

const nonceCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [nonce, expiresAt] of usedNonces.entries()) {
    if (expiresAt <= now) {
      usedNonces.delete(nonce);
    }
  }
}, 5 * 60 * 1000);
nonceCleanupTimer.unref();

function signPayload(nonce: string, issuedAt: number, answer: string): string {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${nonce}.${issuedAt}.${answer}`)
    .digest('hex');
}

export interface AntiBotChallenge {
  challengeToken: string;
  question: string;
}

export function generateAntiBotChallenge(): AntiBotChallenge {
  const a = crypto.randomInt(2, 10);
  const b = crypto.randomInt(1, 10);
  const useSubtraction = a > b && crypto.randomInt(0, 2) === 1;

  const expectedAnswer = useSubtraction ? String(a - b) : String(a + b);
  const question = useSubtraction
    ? `¿Cuánto es ${a} - ${b}?`
    : `¿Cuánto es ${a} + ${b}?`;

  const nonce = crypto.randomBytes(16).toString('hex');
  const issuedAt = Date.now();
  const sig = signPayload(nonce, issuedAt, expectedAnswer);

  return {
    challengeToken: `${nonce}.${issuedAt}.${sig}`,
    question,
  };
}

export interface AntiBotVerificationResult {
  valid: boolean;
  error?: string;
}

export function verifyAntiBotChallenge(params: {
  challengeToken?: unknown;
  challengeAnswer?: unknown;
  honeypot?: unknown;
}): AntiBotVerificationResult {
  // 1. Verificar campo trampa (honeypot): los usuarios reales nunca lo ven ni lo llenan
  if (params.honeypot !== undefined && params.honeypot !== null && String(params.honeypot).trim() !== '') {
    return {
      valid: false,
      error: 'Solicitud rechazada por el filtro de seguridad anti-bots.',
    };
  }

  // 2. Verificar presencia de token y respuesta
  if (
    typeof params.challengeToken !== 'string' ||
    !params.challengeToken.trim() ||
    params.challengeAnswer === undefined ||
    params.challengeAnswer === null ||
    String(params.challengeAnswer).trim() === ''
  ) {
    return {
      valid: false,
      error: 'Debe completar la verificación de seguridad anti-bot antes de enviar la solicitud.',
    };
  }

  const parts = params.challengeToken.trim().split('.');
  if (parts.length !== 3) {
    return {
      valid: false,
      error: 'Token de verificación anti-bot inválido. Recargue el formulario e intente nuevamente.',
    };
  }

  const [nonce, issuedAtStr, providedSig] = parts;
  if (!/^[a-f0-9]{32}$/.test(nonce) || !/^\d+$/.test(issuedAtStr) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return {
      valid: false,
      error: 'Token de verificación anti-bot malformado.',
    };
  }

  const issuedAt = Number(issuedAtStr);
  const now = Date.now();

  // 3. Verificar expiración
  if (now - issuedAt > CHALLENGE_TTL_MS || issuedAt > now + 5000) {
    return {
      valid: false,
      error: 'La verificación de seguridad ha expirado. Por favor actualice el reto matemático e intente de nuevo.',
    };
  }

  // 4. Verificar tiempo mínimo humano (bloquea bots/scripts que envían al instante)
  if (now - issuedAt < MIN_HUMAN_TIME_MS) {
    return {
      valid: false,
      error: 'Envío demasiado rápido detectado. Por favor verifique sus datos e intente nuevamente.',
    };
  }

  // 5. Verificar que el nonce no haya sido usado previamente (anti-replay)
  if (usedNonces.has(nonce)) {
    return {
      valid: false,
      error: 'Esta verificación ya fue utilizada. Por favor genere una nueva verificación anti-bot.',
    };
  }

  // 6. Verificar firma HMAC con la respuesta proporcionada
  const cleanAnswer = String(params.challengeAnswer).trim();
  const expectedSig = signPayload(nonce, issuedAt, cleanAnswer);

  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      valid: false,
      error: 'La respuesta de verificación anti-bot es incorrecta.',
    };
  }

  // Consumir nonce
  usedNonces.set(nonce, issuedAt + CHALLENGE_TTL_MS);

  return { valid: true };
}
