const NOISE_TOKENS = new Set([
  'inv',
  'inv.',
  'nro',
  'nro.',
  'n°',
  'no',
  'cod',
  'cod.',
  'codigo',
  'código',
  'patrimonial',
  'patrimonio',
  'bien',
  'bienes',
  'equipo',
  'equipos',
  'de',
  'del',
  'y',
  '-',
  '—',
]);

/**
 * Detecta y separa automáticamente múltiples códigos patrimoniales / de inventario
 * ingresados por espacios, comas, punto y coma, barras o saltos de línea.
 */
export function parseInventoryCodes(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return [];

  const tokens = raw
    .split(/[\s,;|\n\r\t/]+/)
    .map((t) => t.replace(/^[.,:;#]+|[.,:;]+$/g, '').trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (NOISE_TOKENS.has(lower)) continue;
    const clean = tok.slice(0, 120);
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }

  return result;
}
