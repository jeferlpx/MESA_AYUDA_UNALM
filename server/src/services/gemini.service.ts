import { env } from '../config/env';

export interface EettSpecRow {
  categoria: string;
  parametro: string;
  requerimiento_minimo: string;
  observacion_tecnica?: string;
}

export interface GeneratedEettPayload {
  nombre_equipo: string;
  categoria_peru_compras: string;
  codigo_referencia: string;
  modalidad_sugerida: 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO';
  unidad_medida_sugerida: string;
  resumen_objeto: string;
  finalidad_publica_sugerida: string;
  objetivo_contratacion_sugerido: string;
  especificaciones: EettSpecRow[];
  garantia_condiciones: string;
  soporte_tecnico_sugerido: string;
  mantenimiento_preventivo_sugerido: string;
  capacitacion_sugerida: string;
  entregables_y_pruebas: string;
  plazo_entrega_sugerido: string;
  observaciones_normativa: string;
  modelo_ia_usado: string;
}

const DEFAULT_MODEL_CASCADE = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3.8-flash',
];

function extractJsonFromText(raw: string): any {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

export class GeminiService {
  static isConfigured(): boolean {
    return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 10);
  }

  private static getModelOrder(preferredModel?: string): string[] {
    const pref = (preferredModel || env.GEMINI_MODEL || 'auto').trim();
    if (!pref || pref === 'auto') {
      return DEFAULT_MODEL_CASCADE;
    }
    return [pref, ...DEFAULT_MODEL_CASCADE.filter((m) => m !== pref)];
  }

  private static async callGenerateContent(
    model: string,
    contents: any[],
    generationConfig?: Record<string, any>
  ): Promise<{ ok: boolean; status: number; data?: any; errorMsg?: string }> {
    const apiKey = env.GEMINI_API_KEY.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: 0.25,
            ...generationConfig,
          },
        }),
        signal: controller.signal,
      });

      const data: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          errorMsg: data?.error?.message || `HTTP ${response.status}`,
        };
      }

      return { ok: true, status: response.status, data };
    } catch (err: any) {
      return {
        ok: false,
        status: 500,
        errorMsg: err?.name === 'AbortError' ? 'Timeout agotado (45s) consultando Gemini' : (err?.message || 'Error de red'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Genera Especificaciones Técnicas (EE.TT.) completas alineadas a normativa de Contrataciones del Estado
   * (Anexo N° 02 Contratos Menores UNALM / Ley N° 32069 y Catálogos Electrónicos de PERÚ COMPRAS como referencia).
   */
  static async generateTechnicalSpecs(
    query: string,
    context?: {
      cantidad?: number;
      dependencia?: string;
      finalidadPublica?: string;
      modalidadCompra?: 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO';
      plantillaNombre?: string;
      baseConocimientoSpecs?: EettSpecRow[];
      preferredModel?: string;
    }
  ): Promise<GeneratedEettPayload> {
    if (!this.isConfigured()) {
      throw new Error('La variable GEMINI_API_KEY no está configurada en el backend.');
    }

    const models = this.getModelOrder(context?.preferredModel);
    const modalidad = context?.modalidadCompra || 'CONTRATO_MENOR';
    const baseSpecsHint =
      Array.isArray(context?.baseConocimientoSpecs) && context.baseConocimientoSpecs.length > 0
        ? `\nBASE DE CONOCIMIENTO INTERNA OTIC (INCORPORAR Y EXPANDIR ESTOS PARÁMETROS BASE):\n${JSON.stringify(context.baseConocimientoSpecs)}`
        : '';

    const prompt = `
Eres un Ingeniero Especialista Senior en Tecnologías de la Información (OTIC) y Contrataciones Públicas del Estado Peruano en la Universidad Nacional Agraria La Molina (UNALM), experto en el formato oficial **ANEXO N° 02: Especificaciones Técnicas de Contratos Menores para la Contratación de Bienes (Ley N° 32069 y D.S. N° 009-2025-EF)** y en los Catálogos Electrónicos de **PERÚ COMPRAS** como referencia técnica.

El usuario solicita redactar las Especificaciones Técnicas (EE.TT.) para adquirir:
"${query.trim()}"
- Modalidad de adquisición seleccionada: ${modalidad}
${context?.plantillaNombre ? `- Plantilla institucional base: ${context.plantillaNombre}` : ''}
${context?.cantidad ? `- Cantidad estimada: ${context.cantidad} unidad(es)` : ''}
${context?.dependencia ? `- Área usuaria / Dependencia: ${context.dependencia}` : ''}
${context?.finalidadPublica ? `- Finalidad referida por el solicitante: ${context.finalidadPublica}` : ''}${baseSpecsHint}

INSTRUCCIONES CRÍTICAS DE CONTRATACIÓN PÚBLICA (UNALM / LEY N° 32069 / PERÚ COMPRAS):
1. MODALIDAD DE COMPRA REALISTA (NO TODO ES PERÚ COMPRAS):
   - Muchos bienes (accesorios, repuestos, insumos, cables, herramientas TI, periféricos menores o bienes especializados) se adquieren mediante **Contrato Menor (Anexo N° 02 UNALM)** y NO figuran en Acuerdos Marco de PERÚ COMPRAS.
   - Si el bien corresponde típicamente a Compra Menor (o la modalidad es CONTRATO_MENOR), indícalo claramente en "categoria_peru_compras" como "Contrato Menor UNALM (Fuera de Catálogo Electrónico - Referencia Comercial Estandarizada)" y en "modalidad_sugerida" coloca "CONTRATO_MENOR".
   - Si el bien suele estar en Acuerdo Marco vigente (Laptops, PCs, Monitores, Impresoras, Escáneres, Proyectores, Switches/APs), usa PERÚ COMPRAS como referencia orientativa de parámetros técnicos e indícalo en "categoria_peru_compras".
2. NEUTRALIDAD TECNOLÓGICA Y PLURALIDAD DE POSTORES: NO menciones marcas comerciales exclusivas ni modelos cerrados; especifica rangos mínimos ("mínimo X", "igual o superior", "estándar abierto").
3. COMPATIBILIDAD ELÉCTRICA PERÚ: Si el bien usa energía eléctrica, especificar 220V / 60Hz y enchufe NEMA 5-15P o Schuko compatible en Perú.
4. ESPECIFICACIONES DETALLADAS: Incluye entre 7 y 14 parámetros técnicos concretos en formato tabular (Categoría, Parámetro, Requerimiento Técnico Mínimo, Criterio/Observación) e integra si corresponde los parámetros de la Base de Conocimiento Interna proporcionada.
5. GARANTÍA, SOPORTE Y ENTREGA: Detallar siempre garantía comercial mínima (en meses, condiciones DOA, on-site o reemplazo), soporte técnico, unidad de medida (Unidad, Caja, Licencia, Kit, Metro, etc.) y plazo realista.

Devuelve ÚNICAMENTE un objeto JSON válido con exactamente esta estructura:
{
  "nombre_equipo": "Denominación técnica formal del bien (sin marcas)",
  "categoria_peru_compras": "Contrato Menor UNALM / Catálogo Electrónico PERÚ COMPRAS aplicable",
  "codigo_referencia": "Código referencial o perfil técnico orientativo",
  "modalidad_sugerida": "CONTRATO_MENOR o PERU_COMPRAS o MIXTO",
  "unidad_medida_sugerida": "Unidad / Caja / Kit / Licencia / Metro",
  "resumen_objeto": "Denominación / Objeto formal de la contratación para la UNALM",
  "finalidad_publica_sugerida": "La presente contratación tiene por finalidad...",
  "objetivo_contratacion_sugerido": "El objetivo de la adquisición de...",
  "especificaciones": [
    {
      "categoria": "Categoría técnica (ej. Procesamiento, Dimensiones, Conectividad, Energía, Calidad)",
      "parametro": "Nombre del parámetro técnico",
      "requerimiento_minimo": "Valor mínimo exacto aceptable (sin marcas cerradas)",
      "observacion_tecnica": "Criterio de verificación en Almacén Central / OTIC"
    }
  ],
  "garantia_condiciones": "Garantía comercial mínima detallada en meses/años y reposición por defecto de fabricación.",
  "soporte_tecnico_sugerido": "Atención ante fallas, DOA o NO APLICA si es consumible.",
  "mantenimiento_preventivo_sugerido": "Mantenimiento preventivo durante garantía o NO APLICA según naturaleza del bien.",
  "capacitacion_sugerida": "Capacitación básica de uso/operación o NO APLICA según corresponda.",
  "entregables_y_pruebas": "Entregables exigidos (guía de remisión, manuales, certificado de garantía, pruebas de operatividad).",
  "plazo_entrega_sugerido": "El plazo de entrega es hasta diez (10) o quince (15) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.",
  "observaciones_normativa": "Nota técnica sobre verificación en Almacén Central UNALM, pluralidad de postores y referencia a Acuerdo Marco PERÚ COMPRAS si aplica."
}
`.trim();

    let lastError = 'No fue posible obtener respuesta de Gemini IA.';

    for (const model of models) {
      const result = await this.callGenerateContent(
        model,
        [{ parts: [{ text: prompt }] }],
        { responseMimeType: 'application/json' }
      );

      if (!result.ok) {
        lastError = `[${model}] ${result.errorMsg || `HTTP ${result.status}`}`;
        continue;
      }

      const rawText = result.data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastError = `[${model}] Respuesta vacía del modelo`;
        continue;
      }

      try {
        const parsed = extractJsonFromText(rawText);
        if (!parsed || !parsed.nombre_equipo || !Array.isArray(parsed.especificaciones)) {
          lastError = `[${model}] Formato JSON incompleto`;
          continue;
        }

        const modSug = ['CONTRATO_MENOR', 'PERU_COMPRAS', 'MIXTO'].includes(String(parsed.modalidad_sugerida || '').toUpperCase())
          ? (String(parsed.modalidad_sugerida).toUpperCase() as 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO')
          : modalidad;

        return {
          nombre_equipo: String(parsed.nombre_equipo || query).trim(),
          categoria_peru_compras: String(parsed.categoria_peru_compras || 'Contrato Menor UNALM').trim(),
          codigo_referencia: String(parsed.codigo_referencia || 'Referencia Técnica Estandarizada').trim(),
          modalidad_sugerida: modSug,
          unidad_medida_sugerida: String(parsed.unidad_medida_sugerida || 'Unidad').trim(),
          resumen_objeto: String(parsed.resumen_objeto || `Adquisición de ${query}`).trim(),
          finalidad_publica_sugerida: String(parsed.finalidad_publica_sugerida || '').trim(),
          objetivo_contratacion_sugerido: String(parsed.objetivo_contratacion_sugerido || `Adquirir ${query} para continuidad operativa de la UNALM.`).trim(),
          especificaciones: parsed.especificaciones.map((s: any) => ({
            categoria: String(s.categoria || 'General').trim(),
            parametro: String(s.parametro || 'Característica').trim(),
            requerimiento_minimo: String(s.requerimiento_minimo || '').trim(),
            observacion_tecnica: s.observacion_tecnica ? String(s.observacion_tecnica).trim() : '',
          })),
          garantia_condiciones: String(parsed.garantia_condiciones || 'Garantía comercial mínima de 12 a 36 meses contra defectos de fabricación.').trim(),
          soporte_tecnico_sugerido: String(parsed.soporte_tecnico_sugerido || 'Soporte técnico y reemplazo por falla de fábrica dentro del periodo de garantía.').trim(),
          mantenimiento_preventivo_sugerido: String(parsed.mantenimiento_preventivo_sugerido || 'NO APLICA').trim(),
          capacitacion_sugerida: String(parsed.capacitacion_sugerida || 'NO APLICA').trim(),
          entregables_y_pruebas: String(parsed.entregables_y_pruebas || 'Manuales, accesorios originales y certificado de garantía comercial.').trim(),
          plazo_entrega_sugerido: String(parsed.plazo_entrega_sugerido || 'El plazo de entrega es hasta diez (10) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.').trim(),
          observaciones_normativa: String(parsed.observaciones_normativa || 'Verificar cumplimiento de requisitos mínimos en Almacén Central UNALM respetando pluralidad de marcas.').trim(),
          modelo_ia_usado: model,
        };
      } catch (parseErr: any) {
        lastError = `[${model}] Error parseando JSON: ${parseErr.message}`;
      }
    }

    throw new Error(`No se pudo generar especificaciones técnicas con Gemini IA (${lastError})`);
  }

  /**
   * Prueba diagnóstica de conectividad con Gemini API sin exponer credenciales.
   */
  static async testConnectivity(preferredModel?: string): Promise<{
    connected: boolean;
    modelUsed: string | null;
    latencyMs: number;
    message: string;
    attempts: { model: string; status: number; detail: string }[];
  }> {
    if (!this.isConfigured()) {
      return {
        connected: false,
        modelUsed: null,
        latencyMs: 0,
        message: 'GEMINI_API_KEY no está configurada en server/.env',
        attempts: [],
      };
    }

    const startedAt = Date.now();
    const models = this.getModelOrder(preferredModel);
    const attempts: { model: string; status: number; detail: string }[] = [];

    for (const model of models) {
      const res = await this.callGenerateContent(model, [{ parts: [{ text: 'Responde únicamente: CONEXION_OK' }] }]);
      if (res.ok) {
        const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || 'OK';
        attempts.push({ model, status: res.status, detail: text.trim().slice(0, 60) });
        return {
          connected: true,
          modelUsed: model,
          latencyMs: Date.now() - startedAt,
          message: `Conexión exitosa con ${model} (${Date.now() - startedAt} ms)`,
          attempts,
        };
      }
      attempts.push({ model, status: res.status, detail: res.errorMsg || 'Error' });
    }

    return {
      connected: false,
      modelUsed: null,
      latencyMs: Date.now() - startedAt,
      message: 'Ninguno de los modelos en cascada pudo responder en este momento.',
      attempts,
    };
  }
}
