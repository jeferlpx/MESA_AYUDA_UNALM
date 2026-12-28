import { ConfigModel } from '../models/config.model';
import { EettModel } from '../models/eett.model';
import { GeminiService } from './gemini.service';

export interface AutoRefreshBatchResult {
  trigger: 'CRON_NOCTURNO' | 'MANUAL';
  executedAt: string;
  evaluated: number;
  refreshed: number;
  errors: number;
  summary: string;
  details: { id: number; nombre_equipo: string; status: 'RENOVADO' | 'ERROR'; message: string }[];
}

function getLimaNowInfo(): { dateStr: string; hhmm: string } {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return { dateStr, hhmm: timeStr };
}

export class EettSchedulerService {
  private static timer: NodeJS.Timeout | null = null;
  private static isRunning = false;

  static start(): void {
    if (this.timer) return;
    // Revisar cada 20 minutos si corresponde ejecutar el ciclo nocturno
    this.timer = setInterval(() => {
      this.checkAndRunNightlyJob().catch((err) => {
        console.error('[EettScheduler Error]:', err);
      });
    }, 20 * 60 * 1000);

    // Chequeo ligero 45s después de iniciar (solo corre si el día actual aún no corrió y ya pasó la hora programada)
    setTimeout(() => {
      this.checkAndRunNightlyJob().catch(() => {});
    }, 45 * 1000);

    console.log('[EettScheduler] Servicio de renovación automática nocturna EE.TT. inicializado.');
  }

  static stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private static async checkAndRunNightlyJob(): Promise<void> {
    if (this.isRunning) return;
    if (!GeminiService.isConfigured()) return;

    const cfg = await ConfigModel.getAll();
    const autoEnabled = cfg.eett_cron_auto_refresh === 'true' || cfg.eett_cron_auto_refresh === '1';
    if (!autoEnabled) return;

    const targetHora = (cfg.eett_cron_hora || '02:00').trim();
    const { dateStr, hhmm } = getLimaNowInfo();

    // Verificar si ya se ejecutó hoy (Lima)
    const lastRun = cfg.eett_cron_ultima_ejecucion || '';
    if (lastRun.startsWith(dateStr)) {
      return;
    }

    // Solo ejecutar a partir de la hora programada (ej. 02:00 hasta 05:59 para ventana nocturna automática)
    const [curH, curM] = hhmm.split(':').map((n) => parseInt(n, 10));
    const [tgtH, tgtM] = targetHora.split(':').map((n) => parseInt(n, 10));
    if (isNaN(curH) || isNaN(tgtH)) return;

    const curMinutes = curH * 60 + (curM || 0);
    const tgtMinutes = tgtH * 60 + (tgtM || 0);

    // Ventana automática: desde hora programada hasta 3 horas después (para no consumir cuota en horario punta diurno)
    if (curMinutes < tgtMinutes || curMinutes > tgtMinutes + 180) {
      return;
    }

    await this.runBatch('CRON_NOCTURNO');
  }

  static async runBatch(
    trigger: 'CRON_NOCTURNO' | 'MANUAL' = 'MANUAL',
    userId?: number
  ): Promise<AutoRefreshBatchResult> {
    if (this.isRunning) {
      throw new Error('Ya existe un proceso de renovación automática EE.TT. en ejecución.');
    }

    this.isRunning = true;
    const { dateStr, hhmm } = getLimaNowInfo();
    const executedAt = `${dateStr} ${hhmm} (Lima)`;

    try {
      const cfg = await ConfigModel.getAll();
      const ttlMonths = Math.max(1, Math.min(parseInt(cfg.eett_cache_ttl_meses || '6', 10) || 6, 36));
      const preferredModel = cfg.eett_gemini_modelo || 'auto';

      const candidates = await EettModel.listAutoRefreshCandidates(15, 5);
      const details: AutoRefreshBatchResult['details'] = [];
      let refreshed = 0;
      let errors = 0;

      for (const item of candidates) {
        try {
          const fresh = await GeminiService.generateTechnicalSpecs(item.nombre_equipo, {
            modalidadCompra:
              item.modalidad_compra === 'PERU_COMPRAS'
                ? 'PERU_COMPRAS'
                : item.modalidad_compra === 'CONTRATO_MENOR'
                  ? 'CONTRATO_MENOR'
                  : 'MIXTO',
            preferredModel,
          });
          await EettModel.upsertCache(item.clave_busqueda, fresh, ttlMonths, userId, {
            origenFuente: 'IA_GEMINI',
            modalidadCompra: item.modalidad_compra,
            unidadMedida: item.unidad_medida,
            editadoManualmente: false,
          });
          refreshed++;
          details.push({
            id: item.id,
            nombre_equipo: item.nombre_equipo,
            status: 'RENOVADO',
            message: `Actualizado con ${fresh.modelo_ia_usado} (TTL ${ttlMonths} meses)`,
          });
        } catch (err: any) {
          errors++;
          details.push({
            id: item.id,
            nombre_equipo: item.nombre_equipo,
            status: 'ERROR',
            message: err?.message || 'Error consultando Gemini IA',
          });
        }
      }

      const summary =
        candidates.length === 0
          ? `[${trigger}] Sin productos IA próximos a vencer (ventana 15 días).`
          : `[${trigger}] Evaluados: ${candidates.length}, Renovados: ${refreshed}, Errores: ${errors}.`;

      await ConfigModel.set('eett_cron_ultima_ejecucion', `${dateStr}T${hhmm}:00-05:00`);
      await ConfigModel.set('eett_cron_ultimo_resumen', summary);

      return {
        trigger,
        executedAt,
        evaluated: candidates.length,
        refreshed,
        errors,
        summary,
        details,
      };
    } finally {
      this.isRunning = false;
    }
  }
}
